package portal

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

// deleteUser is the admin delete of a commissioned or disabled user: the person becomes a numbered tombstone, their
// own contributions and ballots go, votes for them stay. See eraseUser.
func (a *App) deleteUser(w http.ResponseWriter, r *http.Request) error {
	actor := current(r)
	if actor.Role != "admin" {
		return forbidden()
	}
	id := r.PathValue("id")
	if !validID(id) {
		return missing()
	}
	if id == actor.ID {
		return fail(409, "self_delete", "Du kannst dich nicht selbst löschen.")
	}
	// Taken before any database lock, like the CLI erase, but never waiting: a backup can run for minutes.
	unlock, e := lockBackup(a.Config.BackupStatusFile, false)
	if errors.Is(e, errBackupRunning) {
		return fail(409, "backup_running", "Gerade läuft eine Sicherung. Bitte gleich nochmal versuchen.")
	}
	if e != nil {
		return e
	}
	defer unlock()
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if _, e = tx.Exec(r.Context(), "SELECT pg_advisory_xact_lock(74120984)"); e != nil {
		return e
	}
	target, e := scanUser(tx.QueryRow(r.Context(), "SELECT "+userCols+" FROM users WHERE id=$1 FOR UPDATE", id))
	if e != nil {
		return e
	}
	switch target.Status {
	case "deleted":
		return missing()
	case "active":
		// Also keeps the last usable administrator: an admin only counts as usable while active.
		return fail(409, "active_user", "Erst sperren, dann löschen.")
	}
	_, keys, e := eraseUser(r.Context(), tx, id, true, actor.ID)
	if e != nil {
		return e
	}
	if e = audit(r.Context(), tx, actor, "user.deleted", id); e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	// Files go after the commit; a failure leaves orphaned objects, never a half-deleted person. Only keys are logged.
	if _, failed := removeBlobs(context.WithoutCancel(r.Context()), a.Blobs, keys); len(failed) > 0 {
		slog.Warn("upload files of a deleted user could not be removed", "storage_keys", failed)
	}
	w.WriteHeader(204)
	return nil
}

// deletionPreview counts what deleteUser would remove, so the admin sees the weight of the decision. No names.
func (a *App) deletionPreview(w http.ResponseWriter, r *http.Request) error {
	if current(r).Role != "admin" {
		return forbidden()
	}
	id := r.PathValue("id")
	if !validID(id) {
		return missing()
	}
	var out UserDeletionPreview
	e := a.DB.QueryRow(r.Context(), `SELECT
 (SELECT count(*) FROM submissions WHERE author_id=u.id)::int,
 (SELECT 2*count(*) FROM attachments a JOIN submissions s ON s.id=a.submission_id WHERE s.author_id=u.id)::int,
 (SELECT count(*) FROM ballots WHERE user_id=u.id)::int,
 (SELECT count(*) FROM steckbrief_suggestions WHERE author_id=u.id OR target_id=u.id)::int
 FROM users u WHERE u.id=$1 AND u.status<>'deleted'`, id).Scan(&out.Submissions, &out.Files, &out.Ballots, &out.Suggestions)
	if e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}

// invalidTransition maps the database's status-transition rejection to a 409.
func invalidTransition(e error) error {
	var pe *pgconn.PgError
	if errors.As(e, &pe) && pe.Code == "23514" && strings.HasPrefix(pe.Message, "invalid user status transition") {
		return fail(409, "invalid_transition", "Dieser Statuswechsel ist nicht erlaubt.")
	}
	return e
}
