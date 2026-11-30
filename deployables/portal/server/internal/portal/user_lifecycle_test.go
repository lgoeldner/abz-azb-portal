package portal

import (
	"abizeitbetrug/server/migrations"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"syscall"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

func pgCode(err error) string {
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code
	}
	return ""
}

func scalar[T any](t *testing.T, pool *pgxpool.Pool, sql string, args ...any) T {
	t.Helper()
	var v T
	if err := pool.QueryRow(context.Background(), sql, args...).Scan(&v); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return v
}

// The state machine lives in the database, so it holds for every writer: the API, the CLI and psql.
func TestStatusTransitionsAreEnforcedByTheDatabase(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	newUser := func(status string) string {
		t.Helper()
		id := ID()
		q := "INSERT INTO users(id,subject,name,role,status) VALUES($1,$2,'T','student',$3)"
		if status == "deleted" {
			q = "INSERT INTO users(id,subject,name,role,status,erased_at) VALUES($1,$2,'T','student',$3,now())"
		}
		if _, err := pool.Exec(ctx, q, id, ID(), status); err != nil {
			t.Fatalf("insert %s user: %v", status, err)
		}
		return id
	}
	allowed := map[[2]string]bool{
		{"commissioned", "active"}: true, {"active", "disabled"}: true, {"disabled", "active"}: true,
		{"commissioned", "deleted"}: true, {"disabled", "deleted"}: true,
	}
	states := []string{"commissioned", "active", "disabled"}
	for _, from := range states {
		for _, to := range append(slices.Clone(states), "deleted") {
			id := newUser(from)
			q := "UPDATE users SET status=$2 WHERE id=$1"
			if to == "deleted" {
				q = "UPDATE users SET status=$2, erased_at=now() WHERE id=$1"
			}
			_, err := pool.Exec(ctx, q, id, to)
			if want := from == to || allowed[[2]string{from, to}]; (err == nil) != want {
				t.Errorf("%s -> %s: err=%v, want allowed=%v", from, to, err, want)
			} else if err != nil && pgCode(err) != "23514" {
				t.Errorf("%s -> %s rejected with %s, want check violation 23514", from, to, pgCode(err))
			}
		}
	}
	// A deleted user never changes again.
	gone := newUser("deleted")
	for _, to := range states {
		if _, err := pool.Exec(ctx, "UPDATE users SET status=$2, erased_at=NULL WHERE id=$1", gone, to); err == nil {
			t.Errorf("deleted -> %s accepted", to)
		}
	}
	// Active -> deleted is reserved for the GDPR erase, which declares itself for its own transaction only.
	erase := func(id string, declared bool) error {
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		if declared {
			if _, err = tx.Exec(ctx, "SELECT set_config('portal.gdpr_erase','on',true)"); err != nil {
				t.Fatal(err)
			}
		}
		if _, err = tx.Exec(ctx, "UPDATE users SET status='deleted', erased_at=now() WHERE id=$1", id); err != nil {
			return err
		}
		return tx.Commit(ctx)
	}
	victim := newUser("active")
	if err := erase(victim, false); err == nil {
		t.Error("active -> deleted accepted without the GDPR erase")
	}
	if err := erase(victim, true); err != nil {
		t.Errorf("GDPR erase of an active user rejected: %v", err)
	}
	if err := erase(newUser("active"), false); err == nil {
		t.Error("the GDPR declaration leaked into a later transaction")
	}
	// admitted and login_enabled are derived: nobody can write them, and they always follow the status.
	if _, err := pool.Exec(ctx, "UPDATE users SET admitted=true WHERE id=$1", newUser("commissioned")); pgCode(err) != "428C9" {
		t.Errorf("direct write to admitted: %v", err)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET login_enabled=true WHERE id=$1", newUser("commissioned")); pgCode(err) != "428C9" {
		t.Errorf("direct write to login_enabled: %v", err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO users(id,subject,name,admitted) VALUES($1,$2,'T',true)", ID(), ID()); pgCode(err) != "428C9" {
		t.Errorf("insert with admitted: %v", err)
	}
	// Status and erasure cannot disagree.
	if _, err := pool.Exec(ctx, "UPDATE users SET erased_at=now() WHERE id=$1", newUser("commissioned")); err == nil {
		t.Error("erased_at on a live user accepted")
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET status='bogus' WHERE id=$1", newUser("commissioned")); err == nil {
		t.Error("unknown status accepted")
	}
	rows, err := pool.Query(ctx, "SELECT status,admitted,login_enabled FROM users")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	seen := 0
	for rows.Next() {
		var status string
		var admitted, login bool
		if err = rows.Scan(&status, &admitted, &login); err != nil {
			t.Fatal(err)
		}
		if admitted != (status == "active") || login != (status == "active" || status == "disabled") {
			t.Errorf("status %s has admitted=%v login_enabled=%v", status, admitted, login)
		}
		seen++
	}
	if seen == 0 {
		t.Fatal("no users to check")
	}
}

func TestLastUsableAdministratorSurvivesEveryStatusChange(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	patch := func(id, role, status string) *httptest.ResponseRecorder {
		body := fmt.Sprintf(`{"name":"X","role":%q,"status":%q,"category_ids":[]}`, role, status)
		return authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/admin/users/"+id, body)
	}
	if res := patch(AdminID, "admin", "disabled"); res.Code != http.StatusConflict || errorCode(res) != "last_admin" {
		t.Fatalf("disable last admin: %d %s", res.Code, res.Body)
	}
	if res := patch(AdminID, "manager", "active"); res.Code != http.StatusConflict || errorCode(res) != "last_admin" {
		t.Fatalf("demote last admin: %d %s", res.Code, res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET status='disabled' WHERE id=$1", AdminID); pgCode(err) != "23514" {
		t.Fatalf("database let the last admin be disabled: %v", err)
	}
	// A disabled admin is not usable, so with a second active admin the first may go.
	second := ID()
	if _, err := pool.Exec(ctx, "INSERT INTO users(id,subject,name,role,status) VALUES($1,$2,'Second','admin','active')", second, ID()); err != nil {
		t.Fatal(err)
	}
	if res := patch(AdminID, "admin", "disabled"); res.Code != http.StatusOK {
		t.Fatalf("disable one of two admins: %d %s", res.Code, res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET status='disabled' WHERE id=$1", second); pgCode(err) != "23514" {
		t.Fatalf("database let the last active admin be disabled: %v", err)
	}
}

func TestStatusEditFollowsTheLifecycleAndEndsSessionsOnDisable(t *testing.T) {
	app, pool := timelineApp(t)
	patch := func(id, status string) *httptest.ResponseRecorder {
		body := fmt.Sprintf(`{"name":"X","role":"student","status":%q,"category_ids":[]}`, status)
		return authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/admin/users/"+id, body)
	}
	for _, c := range []struct {
		id, status string
		want       int
		code       string
	}{
		{MiaID, "commissioned", 409, "invalid_transition"},
		{PendingID, "disabled", 409, "invalid_transition"},
		{MiaID, "deleted", 400, "validation"},
		{MiaID, "", 400, "validation"},
	} {
		if res := patch(c.id, c.status); res.Code != c.want || errorCode(res) != c.code {
			t.Errorf("%s -> %q: %d %s", c.id, c.status, res.Code, res.Body)
		}
	}
	if scalar[string](t, pool, "SELECT status FROM users WHERE id=$1", MiaID) != "active" || scalar[string](t, pool, "SELECT status FROM users WHERE id=$1", PendingID) != "commissioned" {
		t.Fatal("a rejected transition changed the user")
	}
	// Disabling ends sessions; the user signs in again and then only sees the appeal screen.
	authenticatedRequest(t, app, pool, MiaID, http.MethodGet, "/api/v1/me", "")
	if scalar[int](t, pool, "SELECT count(*) FROM sessions WHERE user_id=$1", MiaID) == 0 {
		t.Fatal("fixture: no session")
	}
	res := patch(MiaID, "disabled")
	var u User
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &u) != nil || u.Status != "disabled" {
		t.Fatalf("disable: %d %s", res.Code, res.Body)
	}
	if scalar[int](t, pool, "SELECT count(*) FROM sessions WHERE user_id=$1", MiaID) != 0 {
		t.Fatal("sessions survived disabling")
	}
	if res = patch(MiaID, "active"); res.Code != http.StatusOK {
		t.Fatalf("release: %d %s", res.Code, res.Body)
	}
}

func TestCommissionedAndDisabledPeopleAreCandidatesButCannotActOrVote(t *testing.T) {
	app, pool := timelineApp(t)
	do := func(actor, method, path, body string) *httptest.ResponseRecorder {
		return authenticatedRequest(t, app, pool, actor, method, path, body)
	}
	draft := decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Wer?","description":"","kind":"person"}`), 201)
	candidates := func(c Category) []string {
		var ids []string
		for _, o := range c.Options {
			if o.UserID != nil {
				ids = append(ids, *o.UserID)
			}
		}
		return ids
	}
	// Both the draft snapshot and the refresh on opening list them; deleted people never do.
	for _, c := range []Category{draft, decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories/"+draft.ID+"/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, draft.Version)), 200)} {
		got := candidates(c)
		if !slices.Contains(got, PendingID) || !slices.Contains(got, DisabledID) || !slices.Contains(got, MiaID) {
			t.Fatalf("candidates of %s poll: %v", c.Status, got)
		}
	}
	// Explicit options accept them too.
	body := fmt.Sprintf(`{"name":"Explizit","description":"","kind":"person","all_people":false,"max_choices":1,"options":[{"label":"x","user_id":%q},{"label":"y","user_id":%q}]}`, PendingID, DisabledID)
	explicit := decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories", body), 201)
	if labels := []string{explicit.Options[0].Label, explicit.Options[1].Label}; !slices.Contains(labels, "Pat (Freigabe ausstehend)") || !slices.Contains(labels, "Dana Gesperrt") {
		t.Fatalf("explicit options were not labelled with the people's names: %v", labels)
	}
	if res := do(AdminID, http.MethodPost, "/api/v1/categories", fmt.Sprintf(`{"name":"Unbekannt","description":"","kind":"person","all_people":false,"max_choices":1,"options":[{"label":"x","user_id":%q}]}`, ID())); res.Code < 400 {
		t.Fatalf("unknown account accepted as candidate: %d", res.Code)
	}
	// The roster behind the candidate picker lists them as well.
	if res := do(MiaID, http.MethodGet, "/api/v1/roster", ""); !strings.Contains(res.Body.String(), PendingID) || !strings.Contains(res.Body.String(), DisabledID) {
		t.Fatalf("roster misses candidates: %s", res.Body)
	}
	// But neither can use the API or vote, and neither counts towards turnout.
	var option string
	for _, o := range draft.Options {
		if o.UserID != nil && *o.UserID == MiaID {
			option = o.ID
		}
	}
	for _, actor := range []string{PendingID, DisabledID} {
		for _, path := range []string{"/api/v1/categories", "/api/v1/submissions", "/api/v1/me/ballots", "/api/v1/roster"} {
			if res := do(actor, http.MethodGet, path, ""); res.Code != http.StatusForbidden {
				t.Errorf("%s GET %s: %d", actor, path, res.Code)
			}
		}
		if res := do(actor, http.MethodPut, "/api/v1/categories/"+draft.ID+"/ballot", fmt.Sprintf(`{"option_ids":[%q]}`, option)); res.Code != http.StatusForbidden {
			t.Errorf("%s voted: %d", actor, res.Code)
		}
	}
	if n := scalar[int](t, pool, "SELECT count(*) FROM ballots WHERE user_id IN ($1,$2)", PendingID, DisabledID); n != 0 {
		t.Fatalf("%d ballots from people without access", n)
	}
	if p := categoriesFor(t, app, AdminID)[draft.ID].Participation; p == nil || p.Eligible != 4 {
		t.Fatalf("turnout must count only active users (admin, manager, Mia, Leon): %+v", p)
	}
}

func TestDisabledUserSeesOnlyTheAppealScreenData(t *testing.T) {
	app, pool := timelineApp(t)
	me := func(env string) (int, string, string) {
		app.Config.EnvLabel = env
		res := authenticatedRequest(t, app, pool, DisabledID, http.MethodGet, "/api/v1/me", "")
		var body Me
		if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
			t.Fatalf("/me: %v %s", err, res.Body)
		}
		return res.Code, body.User.Status, body.ContactEmail
	}
	for env, want := range map[string]string{"": "test@abizeitbetrug.de", "dev": "test@abizeitbetrug.de", "test": "test@abizeitbetrug.de", "prod": "info@abizeitbetrug.de"} {
		if code, status, contact := me(env); code != 200 || status != "disabled" || contact != want {
			t.Errorf("env %q: /me = %d %s %s, want contact %s", env, code, status, contact, want)
		}
	}
	for _, op := range contractOperations(t) {
		if op.path == "/api/v1/me" || op.path == "/auth/logout" {
			continue
		}
		if res := authenticatedRequest(t, app, pool, DisabledID, op.method, op.path, "{}"); res.Code != http.StatusForbidden {
			t.Errorf("disabled user %s %s: %d", op.method, op.path, res.Code)
		}
	}
	// The sign-in itself still works: login mail goes to disabled users, never to commissioned ones.
	for id, want := range map[string]bool{DisabledID: true, PendingID: false, MiaID: true} {
		got := scalar[bool](t, pool, "SELECT login_enabled FROM users WHERE id=$1", id)
		if got != want {
			t.Errorf("login_enabled of %s = %v", id, got)
		}
	}
}

// Everything that could name a person: every text-like column of every table.
func tablesMentioning(t *testing.T, pool *pgxpool.Pool, needle string) []string {
	t.Helper()
	ctx := context.Background()
	rows, err := pool.Query(ctx, `SELECT c.table_name, c.column_name FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema=c.table_schema AND t.table_name=c.table_name
WHERE c.table_schema=current_schema() AND t.table_type='BASE TABLE' ORDER BY 1,2`)
	if err != nil {
		t.Fatal(err)
	}
	var cols [][2]string
	for rows.Next() {
		var tb, col string
		if err = rows.Scan(&tb, &col); err != nil {
			t.Fatal(err)
		}
		cols = append(cols, [2]string{tb, col})
	}
	rows.Close()
	var hits []string
	for _, c := range cols {
		var found bool
		q := fmt.Sprintf(`SELECT EXISTS(SELECT 1 FROM "%s" WHERE "%s"::text ILIKE $1)`, c[0], c[1])
		if err = pool.QueryRow(ctx, q, "%"+needle+"%").Scan(&found); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		if found {
			hits = append(hits, c[0]+"."+c[1])
		}
	}
	sort.Strings(hits)
	return hits
}

func TestWebDeleteKeepsVotesForThePersonAndNothingElseAboutThem(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	do := func(actor, method, path, body string) *httptest.ResponseRecorder {
		return authenticatedRequest(t, app, pool, actor, method, path, body)
	}
	// A person poll in which Dana is a candidate: Mia and Leon vote for her, Sam for Leon; Dana once voted for Leon herself.
	draft := decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Wer ist am nettesten?","description":"","kind":"person"}`), 201)
	path := "/api/v1/categories/" + draft.ID
	opened := decodeCategory(t, do(AdminID, http.MethodPost, path+"/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, draft.Version)), 200)
	option := map[string]string{}
	for _, o := range opened.Options {
		if o.UserID != nil {
			option[*o.UserID] = o.ID
		}
	}
	vote := func(actor, optionID string) {
		t.Helper()
		if res := do(actor, http.MethodPut, path+"/ballot", fmt.Sprintf(`{"option_ids":[%q]}`, optionID)); res.Code != 200 {
			t.Fatalf("vote: %d %s", res.Code, res.Body)
		}
	}
	vote(MiaID, option[DisabledID])
	vote(LeonID, option[DisabledID])
	vote(ManagerID, option[LeonID])
	exec("INSERT INTO ballots(poll_id,user_id,option_id) VALUES($1,$2,$3)", draft.ID, DisabledID, option[LeonID])
	exec("INSERT INTO ballot_audit(id,poll_id,user_id,option_id) VALUES(gen_random_uuid(),$1,$2,$3)", draft.ID, DisabledID, option[LeonID])
	closed := decodeCategory(t, do(AdminID, http.MethodPost, path+"/status", fmt.Sprintf(`{"version":%d,"status":"closed"}`, opened.Version)), 200)
	if closed.Status != "closed" {
		t.Fatal("poll not closed")
	}
	// Her own contributions, with files, plus the usual personal rows.
	store := app.Blobs
	files := []string{}
	for i := 1; i <= 2; i++ {
		sub := fmt.Sprintf("00000000-0000-4000-8000-00000000d00%d", i)
		exec("INSERT INTO submissions(id,category_id,author_id,title,body,context,idempotency_key,request_hash) VALUES($1,$2,$3,'t','b','c',$4,'h')", sub, categoryID(1), DisabledID, "dana-"+sub)
		for j := 0; j < (i + 1); j++ {
			orig, prev := fmt.Sprintf("dana-%d-%d-original", i, j), fmt.Sprintf("dana-%d-%d-preview", i, j)
			exec("INSERT INTO attachments(id,submission_id,filename,mime_type,size_bytes,sha256,storage_key,preview_key) VALUES(gen_random_uuid(),$1,'f.jpg','image/jpeg',1,'x',$2,$3)", sub, orig, prev)
			for _, key := range []string{orig, prev} {
				if err := store.Put(ctx, key, []byte("x")); err != nil {
					t.Fatal(err)
				}
				files = append(files, key)
			}
		}
	}
	if err := store.Put(ctx, "mia-keeps-this", []byte("x")); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES('dana-session',$1,'c',now()+interval '1 hour')", DisabledID)
	exec("INSERT INTO auth_passkeys(user_id,credential_id,public_key,counter,device_type,backed_up) VALUES($1,'dana-passkey','pk',0,'singleDevice',false)", DisabledID)

	results := func() map[string]PollResult {
		t.Helper()
		res := do(AdminID, http.MethodGet, path+"/results", "")
		var list []PollResult
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &list) != nil {
			t.Fatalf("results: %d %s", res.Code, res.Body)
		}
		out := map[string]PollResult{}
		for _, r := range list {
			out[r.OptionID] = r
		}
		return out
	}
	before := results()
	if before[option[DisabledID]].Count != 2 || before[option[DisabledID]].Label != "Dana Gesperrt" || before[option[LeonID]].Count != 2 {
		t.Fatalf("fixture results: %+v", before)
	}
	if hits := tablesMentioning(t, pool, "Dana Gesperrt"); len(hits) == 0 {
		t.Fatal("name scan finds nothing before the delete, so it proves nothing after it")
	}

	// The preview counts exactly what the delete removes, and carries no names.
	preview := do(AdminID, http.MethodGet, "/api/v1/admin/users/"+DisabledID+"/deletion", "")
	var counts UserDeletionPreview
	rowsOf := func() UserDeletionPreview {
		return UserDeletionPreview{
			Submissions: scalar[int](t, pool, "SELECT count(*) FROM submissions WHERE author_id=$1", DisabledID),
			Files:       len(files),
			Ballots:     scalar[int](t, pool, "SELECT count(*) FROM ballots WHERE user_id=$1", DisabledID),
		}
	}
	wantPreview := rowsOf()
	if wantPreview.Submissions == 0 || wantPreview.Files == 0 || wantPreview.Ballots == 0 {
		t.Fatalf("fixture has nothing to delete: %+v", wantPreview)
	}
	if preview.Code != 200 || json.Unmarshal(preview.Body.Bytes(), &counts) != nil || counts != wantPreview || strings.Contains(preview.Body.String(), "Dana") {
		t.Fatalf("preview: %d %s, want %+v", preview.Code, preview.Body, wantPreview)
	}
	for _, actor := range []string{MiaID, ManagerID} {
		if res := do(actor, http.MethodGet, "/api/v1/admin/users/"+DisabledID+"/deletion", ""); res.Code != http.StatusForbidden {
			t.Fatalf("preview as %s: %d", actor, res.Code)
		}
	}
	if res := do(AdminID, http.MethodGet, "/api/v1/admin/users/00000000-0000-4000-8000-0000000000ee/deletion", ""); res.Code != http.StatusNotFound {
		t.Fatalf("preview of unknown user: %d", res.Code)
	}

	if res := do(AdminID, http.MethodDelete, "/api/v1/admin/users/"+DisabledID, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Code, res.Body)
	}

	// Results: the votes for her are untouched and her option now carries the tombstone name; only her own vote is gone.
	after := results()
	if !regexp.MustCompile(`^Gelöschte Person #\d{3}$`).MatchString(after[option[DisabledID]].Label) {
		t.Fatalf("option label after delete: %q", after[option[DisabledID]].Label)
	}
	if after[option[DisabledID]].Count != before[option[DisabledID]].Count || after[option[LeonID]].Count != before[option[LeonID]].Count-1 || after[option[MiaID]] != before[option[MiaID]] {
		t.Fatalf("results changed beyond the person's own ballot: before=%+v after=%+v", before, after)
	}
	// Her own data is gone, other people's data stays.
	for what, sql := range map[string]string{
		"submissions": "SELECT count(*) FROM submissions WHERE author_id=$1", "attachments": "SELECT count(*) FROM attachments a JOIN submissions s ON s.id=a.submission_id WHERE s.author_id=$1",
		"ballots": "SELECT count(*) FROM ballots WHERE user_id=$1", "ballot history": "SELECT count(*) FROM ballot_audit WHERE user_id=$1",
		"sessions": "SELECT count(*) FROM sessions WHERE user_id=$1", "passkeys": "SELECT count(*) FROM auth_passkeys WHERE user_id=$1", "consents": "SELECT count(*) FROM consents WHERE user_id=$1",
	} {
		if n := scalar[int](t, pool, sql, DisabledID); n != 0 {
			t.Errorf("%s of the deleted person remain: %d", what, n)
		}
	}
	if scalar[int](t, pool, "SELECT count(*) FROM ballots WHERE option_id=$1", option[DisabledID]) != 2 || scalar[int](t, pool, "SELECT count(*) FROM ballot_audit WHERE option_id=$1", option[DisabledID]) != 2 {
		t.Error("other people's votes for the person were removed")
	}
	if scalar[int](t, pool, "SELECT count(*) FROM poll_options WHERE user_id=$1", DisabledID) == 0 {
		t.Error("poll options about the person were removed")
	}
	left := storedKeys(t, app.Config)
	for _, key := range files {
		if slices.Contains(left, key) {
			t.Errorf("upload file %s survived", key)
		}
	}
	if !slices.Contains(left, "mia-keeps-this") {
		t.Error("an unrelated file was removed")
	}
	// The recovery record is the only place that knows her.
	var recName, recEmail, recRole string
	var recBy string
	if err := pool.QueryRow(ctx, "SELECT name,login_email,role,deleted_by::text FROM deleted_users WHERE user_id=$1", DisabledID).Scan(&recName, &recEmail, &recRole, &recBy); err != nil || recName != "Dana Gesperrt" || recEmail != "dana_gesperrt@example.test" || recRole != "student" || recBy != AdminID {
		t.Fatalf("recovery record: %q %q %q %q %v", recName, recEmail, recRole, recBy, err)
	}
	if hits := tablesMentioning(t, pool, "Dana Gesperrt"); !slices.Equal(hits, []string{"deleted_users.name"}) {
		t.Fatalf("the name is stored outside deleted_users: %v", hits)
	}
	if hits := tablesMentioning(t, pool, "dana_gesperrt@"); !slices.Equal(hits, []string{"deleted_users.login_email"}) {
		t.Fatalf("the address is stored outside deleted_users: %v", hits)
	}
	if scalar[int](t, pool, "SELECT count(*) FROM users WHERE id=$1 AND status='deleted' AND subject IS NULL AND login_email IS NULL AND deleted_no IS NOT NULL AND erased_at IS NOT NULL", DisabledID) != 1 {
		t.Fatal("tombstone still carries identity")
	}
	// No API response names her either, and she is gone from the people list.
	reads := []string{"/api/v1/categories", path + "/results", path + "/audit", "/api/v1/admin/users", "/api/v1/admin/audit", "/api/v1/roster"}
	for _, op := range contractOperations(t) {
		if op.method == http.MethodGet && !strings.HasPrefix(op.path, "/api/v1/admin/users/") {
			reads = append(reads, op.path)
		}
	}
	for _, p := range reads {
		res := do(AdminID, http.MethodGet, p, "")
		if body := res.Body.String(); strings.Contains(body, "Dana") || strings.Contains(strings.ToLower(body), "gesperrt") || strings.Contains(body, "dana_gesperrt") {
			t.Errorf("GET %s names the deleted person: %.200s", p, body)
		}
	}
	if users := do(AdminID, http.MethodGet, "/api/v1/admin/users", ""); strings.Contains(users.Body.String(), DisabledID) {
		t.Error("deleted user still listed")
	}
	if audit := do(AdminID, http.MethodGet, "/api/v1/admin/audit", ""); !strings.Contains(audit.Body.String(), "user.deleted") {
		t.Error("deletion not in the audit trail")
	}
	// The GDPR erase finishes the job: options, votes about her and the recovery record go, the tombstone stays as is.
	number := scalar[int](t, pool, "SELECT deleted_no FROM users WHERE id=$1", DisabledID)
	var out bytes.Buffer
	if err := RunEraseCommand(ctx, pool, app.Config, []string{"--id", DisabledID, "--apply"}, &out); err != nil {
		t.Fatalf("erase after web delete: %v %s", err, out.String())
	}
	if scalar[int](t, pool, "SELECT count(*) FROM poll_options WHERE user_id=$1", DisabledID) != 0 || scalar[int](t, pool, "SELECT count(*) FROM ballots WHERE poll_id=$1 AND option_id=$2", draft.ID, option[DisabledID]) != 0 || scalar[int](t, pool, "SELECT count(*) FROM ballot_audit WHERE option_id=$1", option[DisabledID]) != 0 {
		t.Error("GDPR erase left options or votes about the person")
	}
	if scalar[int](t, pool, "SELECT count(*) FROM deleted_users WHERE user_id=$1", DisabledID) != 0 {
		t.Error("GDPR erase left the recovery record")
	}
	if scalar[int](t, pool, "SELECT count(*) FROM users WHERE id=$1 AND status='deleted' AND deleted_no=$2 AND name=$3", DisabledID, number, tombstoneName(number)) != 1 {
		t.Error("GDPR erase changed the tombstone")
	}
	if hits := tablesMentioning(t, pool, "Dana Gesperrt"); len(hits) != 0 {
		t.Errorf("name still stored: %v", hits)
	}
	if err := RunEraseCommand(ctx, pool, app.Config, []string{"--id", DisabledID, "--apply"}, &out); err == nil {
		t.Error("second erase succeeded")
	}
	if got := scalar[int](t, pool, "SELECT count(*) FROM ballots WHERE poll_id=$1", draft.ID); got != 1 {
		t.Errorf("ballots of the poll after erase: %d, want only Sam's", got)
	}
}

func TestWebDeleteWaitsForNoBackupAndRefusesWhileOneRuns(t *testing.T) {
	app, pool := timelineApp(t)
	status := filepath.Join(t.TempDir(), "backup.json")
	app.Config.BackupStatusFile = status
	if err := os.WriteFile(status+".lock", nil, 0o600); err != nil {
		t.Fatal(err)
	}
	lock, err := os.Open(status + ".lock")
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Close()
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		t.Fatal(err)
	}
	del := func() *httptest.ResponseRecorder {
		return authenticatedRequest(t, app, pool, AdminID, http.MethodDelete, "/api/v1/admin/users/"+PendingID, "")
	}
	started := make(chan *httptest.ResponseRecorder)
	go func() { started <- del() }()
	res := <-started // returns immediately instead of waiting for the backup
	if res.Code != http.StatusConflict || errorCode(res) != "backup_running" {
		t.Fatalf("delete during backup: %d %s", res.Code, res.Body)
	}
	if scalar[string](t, pool, "SELECT status FROM users WHERE id=$1", PendingID) != "commissioned" || scalar[int](t, pool, "SELECT count(*) FROM deleted_users") != 0 {
		t.Fatal("refused delete changed data")
	}
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_UN); err != nil {
		t.Fatal(err)
	}
	if res = del(); res.Code != http.StatusNoContent {
		t.Fatalf("delete after backup: %d %s", res.Code, res.Body)
	}
}

func TestDeletedPeopleGetNumberedTombstones(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	// Seeded Pat is commissioned and Dana disabled: both may be deleted, in either order, each with its own number.
	for _, id := range []string{DisabledID, PendingID} {
		if res := authenticatedRequest(t, app, pool, AdminID, http.MethodDelete, "/api/v1/admin/users/"+id, ""); res.Code != http.StatusNoContent {
			t.Fatalf("delete %s: %d %s", id, res.Code, res.Body)
		}
	}
	rows, err := pool.Query(ctx, "SELECT name, deleted_no FROM users WHERE status='deleted' ORDER BY deleted_no")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var names []string
	seen := map[int]bool{}
	for rows.Next() {
		var name string
		var no int
		if err = rows.Scan(&name, &no); err != nil {
			t.Fatal(err)
		}
		if name != tombstoneName(no) || seen[no] {
			t.Errorf("tombstone %q for number %d", name, no)
		}
		seen[no] = true
		names = append(names, name)
	}
	if len(names) != 2 {
		t.Fatalf("tombstones: %v", names)
	}
}

// The migration maps every old flag combination, erased users first.
func TestMigration022MapsEveryOldFlagCombination(t *testing.T) {
	pool := emptySchemaPool(t)
	ctx := context.Background()
	files, err := migrations.Files.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, f := range files {
		names = append(names, f.Name())
	}
	sort.Strings(names)
	apply := func(name string) {
		t.Helper()
		sql, err := migrations.Files.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("migration %s: %v", name, err)
		}
	}
	for _, name := range names {
		if name < "022" {
			apply(name)
		}
	}
	type legacy struct {
		id              string
		admitted, login bool
		erased          string // erased_at, empty for live users
		wantStatus      string
		wantNumber      int
	}
	rows := []legacy{
		{id: "00000000-0000-4000-8000-0000000a0001", admitted: true, login: true, wantStatus: "active"},
		{id: "00000000-0000-4000-8000-0000000a0002", admitted: true, login: false, wantStatus: "commissioned"},
		{id: "00000000-0000-4000-8000-0000000a0003", admitted: false, login: true, wantStatus: "commissioned"},
		{id: "00000000-0000-4000-8000-0000000a0004", admitted: false, login: false, wantStatus: "commissioned"},
		// Erased users are deleted whatever their flags say; numbers follow the erasure time, then the id.
		{id: "00000000-0000-4000-8000-0000000a0006", admitted: false, login: false, erased: "2026-11-02T10:00:00Z", wantStatus: "deleted", wantNumber: 2},
		{id: "00000000-0000-4000-8000-0000000a0005", admitted: false, login: false, erased: "2026-11-01T10:00:00Z", wantStatus: "deleted", wantNumber: 1},
		{id: "00000000-0000-4000-8000-0000000a0007", admitted: true, login: true, erased: "2026-11-03T10:00:00Z", wantStatus: "deleted", wantNumber: 3},
	}
	for _, r := range rows {
		var erased any
		if r.erased != "" {
			erased = r.erased
		}
		if _, err = pool.Exec(ctx, "INSERT INTO users(id,subject,name,role,admitted,login_enabled,erased_at) VALUES($1,$2,'Old name','student',$3,$4,$5::timestamptz)", r.id, "legacy-"+r.id, r.admitted, r.login, erased); err != nil {
			t.Fatal(err)
		}
	}
	apply("022_user_lifecycle.sql")
	for _, r := range rows {
		var status, name string
		var no *int
		var admitted, login bool
		if err = pool.QueryRow(ctx, "SELECT status,name,deleted_no,admitted,login_enabled FROM users WHERE id=$1", r.id).Scan(&status, &name, &no, &admitted, &login); err != nil {
			t.Fatal(err)
		}
		if status != r.wantStatus {
			t.Errorf("admitted=%v login_enabled=%v erased=%q became %s, want %s", r.admitted, r.login, r.erased, status, r.wantStatus)
		}
		if r.wantNumber == 0 && (no != nil || name != "Old name") {
			t.Errorf("live user %s changed: %q %v", r.id, name, no)
		}
		if r.wantNumber != 0 && (no == nil || *no != r.wantNumber || name != tombstoneName(r.wantNumber)) {
			t.Errorf("tombstone %s: %q %v, want #%d", r.id, name, no, r.wantNumber)
		}
		if admitted != (status == "active") || login != (status == "active" || status == "disabled") {
			t.Errorf("derived flags of %s: admitted=%v login_enabled=%v", status, admitted, login)
		}
	}
	// New tombstones continue after the backfilled ones, and provisioning creates commissioned users.
	if next := scalar[int](t, pool, "SELECT nextval('user_deleted_no_seq')::int"); next != 4 {
		t.Errorf("next tombstone number %d, want 4", next)
	}
	id := scalar[string](t, pool, "SELECT portal_provision_user(NULL,'new@example.test','New')::text")
	if scalar[string](t, pool, "SELECT status FROM users WHERE id=$1", id) != "commissioned" {
		t.Error("provisioning did not create a commissioned user")
	}
	if _, err = pool.Exec(ctx, "SELECT portal_provision_user($1::uuid,'new@example.test','New','student',true,true,true)", id); err == nil {
		t.Error("the old provisioning signature still exists")
	}
}

// There is no guest tier: anyone provisioned with defaults and then activated is a full
// member of the Jahrgang without further flags.
func TestActivatedDefaultUserIsFullMember(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	id := scalar[string](t, pool, "SELECT portal_provision_user(NULL,'neu@example.test','Neu Mitglied')::text")
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodGet, "/api/v1/roster", ""); !strings.Contains(res.Body.String(), id) {
		t.Fatalf("commissioned default user is no candidate: %s", res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET status='active' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	if p := categoriesFor(t, app, AdminID)[pollID(1)].Participation; p == nil || p.Eligible != 5 {
		t.Fatalf("activated default user not counted as eligible: %+v", p)
	}
	res := authenticatedRequest(t, app, pool, id, http.MethodPut, "/api/v1/categories/"+pollID(1)+"/ballot", `{"option_id":"40000000-0000-4000-8000-000000000101"}`)
	if res.Code != http.StatusOK {
		t.Fatalf("activated default user cannot vote: %d %s", res.Code, res.Body)
	}
}
