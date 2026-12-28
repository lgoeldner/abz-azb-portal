package portal

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"syscall"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const erasedName = "Gelöschte Person"

// tombstoneName is the display name of the n-th deleted person: "Gelöschte Person #001".
func tombstoneName(n int) string { return fmt.Sprintf("%s #%03d", erasedName, n) }

// RunEraseCommand handles a GDPR erasure request in one command: `portal erase --id <uuid> [--apply]`.
// It deletes the person's own contributions (with image files), corrections, votes, person-poll options about them
// (including other people's votes for them), sessions, credentials, stored addresses and the deleted_users recovery
// record. The user row stays as an identity-free numbered tombstone, so team records (tickets, edits on other people's
// contributions, audit) keep their references. A user the admin already deleted in the web UI is cleaned of the
// remaining options, votes and recovery record only.
// Without --apply everything rolls back and no file is touched. Backups keep the data until their snapshots expire.
func RunEraseCommand(ctx context.Context, pool *pgxpool.Pool, c Config, args []string, out io.Writer) error {
	fs := flag.NewFlagSet("erase", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var id string
	var apply bool
	fs.StringVar(&id, "id", "", "user UUID")
	fs.BoolVar(&apply, "apply", false, "commit changes and remove files")
	if err := fs.Parse(args); err != nil || fs.NArg() != 0 || !validID(id) {
		return errors.New("usage: portal erase --id <user UUID> [--apply]")
	}
	if apply {
		// Hold the backup lock before taking any database lock, so a running backup never pairs a pre-erase dump with
		// post-erase uploads and identity changes are not blocked while waiting for it.
		unlock, err := lockBackup(c.BackupStatusFile, true)
		if err != nil {
			return err
		}
		defer unlock()
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return errors.New("cannot start erase transaction")
	}
	defer tx.Rollback(ctx)
	counts, keys, err := eraseUser(ctx, tx, id, false, "")
	if err != nil {
		return err
	}
	removed, failed := 0, []string(nil)
	if apply {
		if err = tx.Commit(ctx); err != nil {
			return errors.New("erasure could not be committed")
		}
		removed, failed = removeBlobs(ctx, NewBlobStore(c), keys)
	}
	counts["files_removed"] = removed
	if err = json.NewEncoder(out).Encode(struct {
		Applied bool           `json:"applied"`
		UserID  string         `json:"user_id"`
		Counts  map[string]int `json:"counts"`
		// Storage keys are random names, not personal data; listed so an operator can delete them by hand.
		FailedFiles []string `json:"failed_files,omitempty"`
	}{apply, id, counts, failed}); err != nil {
		return err
	}
	if len(failed) > 0 {
		return errors.New("erasure committed, but some upload files could not be removed; delete failed_files from the upload store (UPLOAD_DIR or S3 bucket) manually")
	}
	return nil
}

// removeBlobs deletes upload files after the database commit. A failure is returned, never fatal, and only storage
// keys (random names, no personal data) are reported.
func removeBlobs(ctx context.Context, blobs BlobStore, keys []string) (removed int, failed []string) {
	for _, key := range keys {
		if e := blobs.Remove(ctx, key); e == nil {
			removed++
		} else {
			failed = append(failed, key)
		}
	}
	return removed, failed
}

// eraseUser turns a user into a numbered tombstone inside tx.
//
// web=false is the GDPR erase: it deletes poll options about the person and every vote for them, sets
// portal.gdpr_erase so even an active user may become deleted, and drops the deleted_users recovery record.
//
// web=true is the admin delete of a commissioned or disabled user (deletedBy is the acting admin): poll options about
// the person stay, relabelled to the tombstone name, and so do other people's votes for them; the original name and
// login email are kept only in the deleted_users recovery record.
//
// An already deleted user (status deleted) is never updated again; the GDPR erase only removes the options, votes and
// recovery record that are left.
func eraseUser(ctx context.Context, tx pgx.Tx, id string, web bool, deletedBy string) (map[string]int, []string, error) {
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(74120984)"); err != nil {
		return nil, nil, errors.New("cannot lock user transaction")
	}
	var name, role, status string
	var loginEmail *string
	if err := tx.QueryRow(ctx, "SELECT name, role, login_email, status FROM users WHERE id=$1 FOR UPDATE", id).Scan(&name, &role, &loginEmail, &status); err != nil {
		return nil, nil, errors.New("unknown user")
	}
	about := "SELECT id FROM poll_options WHERE user_id=$1"
	// The GDPR erase drops the whole ballot (every row sharing poll, voter and ballot_id) when any row names the person,
	// so a duo or multi-select voter never keeps a lone remainder that still counts as a vote. Legacy audit rows without
	// ballot_id are single rows and match on their option only.
	wholeBallots := "DELETE FROM ballots b WHERE b.user_id=$1 OR EXISTS (SELECT 1 FROM ballots x WHERE x.poll_id=b.poll_id AND x.user_id=b.user_id AND x.ballot_id=b.ballot_id AND x.option_id IN (" + about + "))"
	wholeHistory := "DELETE FROM ballot_audit b WHERE b.user_id=$1 OR b.option_id IN (" + about + ") OR (b.ballot_id IS NOT NULL AND EXISTS (SELECT 1 FROM ballot_audit x WHERE x.poll_id=b.poll_id AND x.user_id=b.user_id AND x.ballot_id=b.ballot_id AND x.option_id IN (" + about + ")))"
	if status == "deleted" {
		if web {
			return nil, nil, errors.New("user is already deleted")
		}
		counts := map[string]int{}
		for _, s := range []struct{ key, sql string }{
			{"suggestions", "DELETE FROM steckbrief_suggestions WHERE author_id=$1 OR target_id=$1"},
			{"ballots", wholeBallots},
			{"ballot_history", wholeHistory},
			{"person_options", "DELETE FROM poll_options WHERE user_id=$1"},
			{"recovery_record", "DELETE FROM deleted_users WHERE user_id=$1"},
		} {
			tag, err := tx.Exec(ctx, s.sql, id)
			if err != nil {
				return nil, nil, err
			}
			counts[s.key] = int(tag.RowsAffected())
		}
		if counts["ballots"]+counts["ballot_history"]+counts["person_options"]+counts["recovery_record"]+counts["suggestions"] == 0 {
			return nil, nil, errors.New("user is already erased")
		}
		counts["files"] = 0
		return counts, nil, nil
	}
	if web {
		if status != "commissioned" && status != "disabled" {
			return nil, nil, errors.New("only commissioned or disabled users can be deleted")
		}
	} else if _, err := tx.Exec(ctx, "SELECT set_config('portal.gdpr_erase','on',true)"); err != nil {
		return nil, nil, err
	}
	var no int
	if err := tx.QueryRow(ctx, "SELECT nextval('user_deleted_no_seq')::integer").Scan(&no); err != nil {
		return nil, nil, err
	}
	tomb := tombstoneName(no)
	if web {
		if _, err := tx.Exec(ctx, "INSERT INTO deleted_users(user_id,name,login_email,role,deleted_by) VALUES($1,$2,$3,$4,$5)", id, name, loginEmail, role, deletedBy); err != nil {
			return nil, nil, err
		}
	} else if _, err := tx.Exec(ctx, "DELETE FROM deleted_users WHERE user_id=$1", id); err != nil {
		return nil, nil, err
	}
	var keys []string
	rows, err := tx.Query(ctx, "SELECT a.storage_key, a.preview_key FROM attachments a JOIN submissions s ON s.id=a.submission_id WHERE s.author_id=$1", id)
	if err != nil {
		return nil, nil, err
	}
	for rows.Next() {
		var k, p string
		if err = rows.Scan(&k, &p); err != nil {
			rows.Close()
			return nil, nil, err
		}
		keys = append(keys, k, p)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return nil, nil, err
	}
	own := "SELECT id FROM submissions WHERE author_id=$1"
	ballotsSQL, historySQL := wholeBallots, wholeHistory
	optionsSQL := "DELETE FROM poll_options WHERE user_id=$1"
	var optionsArgs []any
	if web {
		// Other people's votes for the person stay, so the options stay too and show the tombstone name.
		ballotsSQL = "DELETE FROM ballots WHERE user_id=$1"
		historySQL = "DELETE FROM ballot_audit WHERE user_id=$1"
		optionsSQL = "UPDATE poll_options SET label=$2 WHERE user_id=$1"
		optionsArgs = []any{tomb}
	}
	steps := []struct {
		key, sql string
		extra    []any
	}{
		{"suggestions", "DELETE FROM steckbrief_suggestions WHERE author_id=$1 OR target_id=$1", nil},
		{"corrections", "DELETE FROM corrections WHERE author_id=$1 OR submission_id IN (" + own + ")", nil},
		{"", "DELETE FROM revisions WHERE submission_id IN (" + own + ")", nil},
		{"attachments", "DELETE FROM attachments WHERE submission_id IN (" + own + ")", nil},
		{"submissions", "DELETE FROM submissions WHERE author_id=$1", nil},
		{"ballots", ballotsSQL, nil},
		{"ballot_history", historySQL, nil},
		{"person_options", optionsSQL, optionsArgs},
		// Free-text words nobody else chose would otherwise remain as anonymous leftovers of this person's input.
		{"words", "DELETE FROM poll_options o USING categories c WHERE o.poll_id=c.id AND c.kind='words' AND NOT EXISTS(SELECT 1 FROM ballots b WHERE b.option_id=o.id) AND NOT EXISTS(SELECT 1 FROM ballot_audit h WHERE h.option_id=o.id)", nil},
		{"", "DELETE FROM area_reviewers WHERE user_id=$1", nil},
		// Documents the person wrote stay as team records under the tombstone name; only the personal reading marks go.
		{"", "DELETE FROM document_views WHERE user_id=$1", nil},
		{"", "DELETE FROM consents WHERE user_id=$1", nil},
		{"", "DELETE FROM mail_reminder_jobs WHERE user_id=$1", nil},
		{"mail_addresses", "DELETE FROM mail_destinations WHERE message_id IN (SELECT id FROM mail_messages WHERE user_id=$1)", nil},
		{"", "UPDATE mail_messages SET user_id=NULL WHERE user_id=$1", nil},
		{"", "DELETE FROM auth_verifications WHERE CASE WHEN value IS JSON OBJECT THEN lower(value::jsonb->>'email')=(SELECT login_email FROM users WHERE id=$1) ELSE false END", nil},
		// An abandoned passkey enrollment keeps the login email in its challenge row.
		{"", "DELETE FROM auth_verifications WHERE CASE WHEN value IS JSON OBJECT THEN value::jsonb->'userData'->>'id'=$1::text ELSE false END", nil},
		{"", "DELETE FROM auth_accounts WHERE user_id=$1", nil},
		{"", "DELETE FROM auth_passkeys WHERE user_id=$1", nil},
		{"", "DELETE FROM auth_sessions WHERE user_id=$1", nil},
		{"", "DELETE FROM sessions WHERE user_id=$1", nil},
	}
	counts := map[string]int{}
	for _, s := range steps {
		args := []any{id}
		if !strings.Contains(s.sql, "$1") {
			args = nil
		}
		tag, err := tx.Exec(ctx, s.sql, append(args, s.extra...)...)
		if err != nil {
			return nil, nil, err
		}
		if s.key != "" {
			counts[s.key] = int(tag.RowsAffected())
		}
	}
	// Assignment events store names as "old -> new" text.
	if _, err = tx.Exec(ctx, `UPDATE ticket_events SET detail=
 (CASE WHEN split_part(detail,' -> ',1)=$1 THEN $2 ELSE split_part(detail,' -> ',1) END)||' -> '||
 (CASE WHEN split_part(detail,' -> ',2)=$1 THEN $2 ELSE split_part(detail,' -> ',2) END)
 WHERE kind='assign' AND (split_part(detail,' -> ',1)=$1 OR split_part(detail,' -> ',2)=$1)`, name, tomb); err != nil {
		return nil, nil, err
	}
	if _, err = tx.Exec(ctx, `UPDATE users SET name=$2, deleted_no=$3, subject=NULL, login_email=NULL, image=NULL, email_verified=false,
 role='student', category_ids='{}', email_reminders_enabled=false, gender=NULL, status='deleted', erased_at=now()
 WHERE id=$1`, id, tomb, no); err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && strings.Contains(pe.Message, "last usable administrator") {
			return nil, nil, errors.New("erasure rejected; no changes committed (the last usable administrator cannot be erased)")
		}
		return nil, nil, err
	}
	// The revoke trigger quarantines the old address; an erased person's address must not stay behind.
	if _, err = tx.Exec(ctx, "DELETE FROM retired_login_emails WHERE user_id=$1", id); err != nil {
		return nil, nil, err
	}
	action := "user.erased"
	if web {
		action = "user.deleted"
	}
	if _, err = tx.Exec(ctx, "INSERT INTO user_operator_audit(user_id,action) VALUES($1,$2)", id, action); err != nil {
		return nil, nil, err
	}
	counts["files"] = len(keys)
	return counts, keys, nil
}

// errBackupRunning means a backup holds the backup lock and the caller asked not to wait.
var errBackupRunning = errors.New("backup running")

// lockBackup takes the backup script's flock. Without a status file or lock file no backup has run, so there is nothing to race.
// wait=false (web requests) returns errBackupRunning instead of blocking behind a running backup.
func lockBackup(statusFile string, wait bool) (func(), error) {
	if statusFile == "" {
		return func() {}, nil
	}
	f, err := os.Open(statusFile + ".lock")
	if errors.Is(err, os.ErrNotExist) {
		return func() {}, nil
	}
	if err != nil {
		return nil, errors.New("cannot open backup lock; no changes made")
	}
	how := syscall.LOCK_EX
	if !wait {
		how |= syscall.LOCK_NB
	}
	if err = syscall.Flock(int(f.Fd()), how); err != nil {
		f.Close()
		if !wait && errors.Is(err, syscall.EWOULDBLOCK) {
			return nil, errBackupRunning
		}
		return nil, errors.New("cannot take backup lock; no changes made")
	}
	return func() { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); f.Close() }, nil
}
