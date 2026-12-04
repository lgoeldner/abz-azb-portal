package portal

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// These tests need TEST_DATABASE_URL (disposable PostgreSQL); they skip without it.
//
// Status codes pinned here: students, guests and pending accounts get 403 on every ticket and area route;
// acting outside one's role on a ticket (handing in without being assigned, checking without being the
// writer, editing someone else's ticket) is 403; a step that does not fit the stage is 409, as is a stale
// version; invalid payloads and unknown or ineligible references are 400.

type ticketFixture struct {
	t    *testing.T
	app  *App
	pool *pgxpool.Pool
	// w writes tickets, a and b work on them, other is an uninvolved manager, pending awaits admission.
	w, a, b, other, pending string
	area                    string
}

func newTicketFixture(t *testing.T) *ticketFixture {
	t.Helper()
	app, pool := timelineApp(t)
	f := &ticketFixture{t: t, app: app, pool: pool}
	f.w, f.a, f.b, f.other = f.user("manager", true), f.user("manager", true), f.user("manager", true), f.user("manager", true)
	f.pending = f.user("manager", false)
	f.area = decodeInto[Area](t, f.do(AdminID, http.MethodPost, "/api/v1/admin/areas", map[string]any{"name": "Bereich " + ID()[:8]}), 201).ID
	return f
}

func (f *ticketFixture) user(role string, admitted bool) string {
	f.t.Helper()
	id := ID()
	if _, err := f.pool.Exec(context.Background(), "INSERT INTO users(id,subject,name,role,status) VALUES($1,$2,$3,$4,CASE WHEN $5::boolean THEN 'active' ELSE 'commissioned' END)", id, "ticket-test-"+id, "Test "+id[:8], role, admitted); err != nil {
		f.t.Fatal(err)
	}
	return id
}

func (f *ticketFixture) do(actor, method, path string, body any) *httptest.ResponseRecorder {
	f.t.Helper()
	raw := ""
	switch v := body.(type) {
	case nil:
	case string:
		raw = v
	default:
		raw = mustJSON(f.t, v)
	}
	return authenticatedRequest(f.t, f.app, f.pool, actor, method, path, raw)
}

func decodeInto[T any](t *testing.T, res *httptest.ResponseRecorder, want int) T {
	t.Helper()
	if res.Code != want {
		t.Fatalf("status=%d want %d: %s", res.Code, want, res.Body)
	}
	var v T
	if err := json.Unmarshal(res.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %s: %v", res.Body, err)
	}
	return v
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func (f *ticketFixture) expect(res *httptest.ResponseRecorder, want int, what string) {
	f.t.Helper()
	if res.Code != want {
		f.t.Fatalf("%s: status=%d want %d: %s", what, res.Code, want, res.Body)
	}
}

func (f *ticketFixture) input(to []string, over map[string]any) map[string]any {
	b := map[string]any{"title": "Text über die Theater-AG", "body": "Eine Seite.", "area_id": f.area, "assignee_ids": to}
	for k, v := range over {
		b[k] = v
	}
	return b
}

func (f *ticketFixture) create(writer string, to []string, over map[string]any) Ticket {
	f.t.Helper()
	return decodeInto[Ticket](f.t, f.do(writer, http.MethodPost, "/api/v1/tickets", f.input(to, over)), 201)
}

func (f *ticketFixture) get(id string) Ticket {
	f.t.Helper()
	return decodeInto[Ticket](f.t, f.do(AdminID, http.MethodGet, "/api/v1/tickets/"+id, nil), 200)
}

func (f *ticketFixture) act(actor string, t Ticket, action string, body map[string]any) *httptest.ResponseRecorder {
	f.t.Helper()
	if body == nil {
		body = map[string]any{}
	}
	body["version"] = t.Version
	return f.do(actor, http.MethodPost, "/api/v1/tickets/"+t.ID+"/"+action, body)
}

func (f *ticketFixture) step(actor string, t Ticket, action string, body map[string]any) Ticket {
	f.t.Helper()
	return decodeInto[Ticket](f.t, f.act(actor, t, action, body), 200)
}

func kinds(t Ticket) string {
	out := make([]string, len(t.Steps))
	for i, s := range t.Steps {
		out[i] = s.Kind
	}
	return strings.Join(out, ",")
}

func (f *ticketFixture) steps(id string) int {
	f.t.Helper()
	return countRows(f.t, f.pool, "SELECT count(*) FROM ticket_steps WHERE ticket_id=$1", id)
}

// The whole round trip: work -> hand-in -> changes -> hand-in -> Passt, and only the right person acts.
func TestTicketTimelineFlow(t *testing.T) {
	f := newTicketFixture(t)
	tk := f.create(f.w, []string{f.a}, map[string]any{"due_date": "2027-01-15"})
	if tk.Stage != "work" || kinds(tk) != "created" || !tk.Review || tk.CreatedBy.ID != f.w || tk.DueDate == nil || *tk.DueDate != "2027-01-15" {
		t.Fatalf("new ticket: %+v", tk)
	}
	// Only assignees hand in; only the writer checks, and only while something waits for the check.
	for _, who := range []string{f.w, f.other, AdminID} {
		f.expect(f.act(who, tk, "submit", nil), 403, "hand-in by non-assignee")
	}
	f.expect(f.act(f.w, tk, "approve", nil), 409, "approve while in work")
	tk = f.step(f.a, tk, "submit", map[string]any{"note": "  Das Ende ist noch lang. ", "doc": map[string]any{"title": "Vorhang auf", "body": "# Text"}})
	last := tk.Steps[len(tk.Steps)-1]
	if tk.Stage != "check" || last.Kind != "submitted" || last.Actor.ID != f.a || last.Note != "Das Ende ist noch lang." || last.Doc == nil || last.Doc.Title != "Vorhang auf" || last.Doc.Body != "# Text" {
		t.Fatalf("hand-in: %+v", tk)
	}
	f.expect(f.act(f.a, tk, "submit", nil), 409, "second hand-in while checked")
	for _, who := range []string{f.a, f.other, AdminID} {
		f.expect(f.act(who, tk, "approve", nil), 403, "approve by non-writer")
		f.expect(f.act(who, tk, "changes", map[string]any{"text": "x"}), 403, "changes by non-writer")
	}
	f.expect(f.act(f.w, tk, "changes", map[string]any{"text": "   "}), 400, "changes without text")
	tk = f.step(f.w, tk, "changes", map[string]any{"text": "Bitte kürzen."})
	if tk.Stage != "work" || tk.Steps[len(tk.Steps)-1].Note != "Bitte kürzen." {
		t.Fatalf("changes: %+v", tk)
	}
	tk = f.step(f.a, tk, "submit", nil)
	tk = f.step(f.w, tk, "approve", nil)
	if tk.Stage != "done" || kinds(tk) != "created,submitted,changes,submitted,approved" {
		t.Fatalf("approved: %s %s", tk.Stage, kinds(tk))
	}
	f.expect(f.act(f.a, tk, "submit", nil), 409, "hand-in after Passt")
	// The handed-in text stays frozen in its step.
	if first := tk.Steps[1]; first.Doc == nil || first.Doc.Body != "# Text" {
		t.Fatalf("first hand-in changed: %+v", first)
	}
	// Steps never change the writer's fields.
	if tk.Title != "Text über die Theater-AG" || tk.Body != "Eine Seite." || len(tk.Assignees) != 1 {
		t.Fatalf("fields changed by steps: %+v", tk)
	}
}

// Without a check a hand-in finishes the ticket; a ticket only for its writer never has a check, and the
// writer handing in among others finishes it too (nobody checks their own work).
func TestTicketWithoutCheck(t *testing.T) {
	f := newTicketFixture(t)
	quiet := f.create(f.w, []string{f.a}, map[string]any{"review": false})
	quiet = f.step(f.a, quiet, "submit", map[string]any{"note": "Fertig."})
	if quiet.Stage != "done" || kinds(quiet) != "created,finished" {
		t.Fatalf("no review: %s %s", quiet.Stage, kinds(quiet))
	}
	self := f.create(f.w, []string{f.w}, map[string]any{"review": true})
	if self.Review {
		t.Fatal("a ticket only for its writer has a check")
	}
	if self = f.step(f.w, self, "submit", nil); kinds(self) != "created,finished" {
		t.Fatalf("self ticket: %s", kinds(self))
	}
	shared := f.create(f.w, []string{f.w, f.a}, nil)
	if shared = f.step(f.w, shared, "submit", nil); kinds(shared) != "created,finished" {
		t.Fatalf("writer handing in among others: %s", kinds(shared))
	}
	// Editing a ticket so it is only for its writer turns the check off.
	other := f.create(f.w, []string{f.a}, nil)
	edited := decodeInto[Ticket](t, f.do(f.w, http.MethodPatch, "/api/v1/tickets/"+other.ID, editBody(other, map[string]any{"assignee_ids": []string{f.w}, "review": true})), 200)
	if edited.Review {
		t.Fatal("edit to a self-only ticket kept the check")
	}
}

// Zurückholen: an unchecked hand-in returns to work (its step disappears), a Passt reopens the check; nothing
// else can be taken back, and only by whoever did it.
func TestTicketTakeBack(t *testing.T) {
	f := newTicketFixture(t)
	tk := f.create(f.w, []string{f.a, f.b}, nil)
	tk = f.step(f.a, tk, "submit", map[string]any{"note": "Entwurf"})
	f.expect(f.act(f.b, tk, "takeback", nil), 409, "co-assignee takes back someone else's hand-in")
	f.expect(f.act(f.w, tk, "takeback", nil), 409, "writer takes back a hand-in")
	back := f.step(f.a, tk, "takeback", nil)
	if back.Stage != "work" || kinds(back) != "created" || back.Version != tk.Version+1 {
		t.Fatalf("taken back: %s %s v%d", back.Stage, kinds(back), back.Version)
	}
	f.expect(f.act(f.a, back, "takeback", nil), 409, "nothing left to take back")
	tk = f.step(f.a, back, "submit", nil)
	tk = f.step(f.w, tk, "changes", map[string]any{"text": "Noch nicht."})
	f.expect(f.act(f.a, tk, "takeback", nil), 409, "hand-in after a request for changes")
	tk = f.step(f.b, tk, "submit", nil)
	tk = f.step(f.w, tk, "approve", nil)
	f.expect(f.act(f.b, tk, "takeback", nil), 409, "assignee takes back the writer's Passt")
	reopened := f.step(f.w, tk, "takeback", nil)
	if reopened.Stage != "check" || !strings.HasSuffix(kinds(reopened), "approved,reopened") {
		t.Fatalf("reopened: %s %s", reopened.Stage, kinds(reopened))
	}
	if done := f.step(f.w, reopened, "approve", nil); done.Stage != "done" {
		t.Fatalf("approve after reopening: %s", done.Stage)
	}
}

func editBody(t Ticket, over map[string]any) map[string]any {
	ids := make([]string, len(t.Assignees))
	for i, a := range t.Assignees {
		ids[i] = a.ID
	}
	b := map[string]any{"title": t.Title, "body": t.Body, "area_id": t.AreaID, "assignee_ids": ids, "review": t.Review, "due_date": t.DueDate, "version": t.Version}
	for k, v := range over {
		b[k] = v
	}
	return b
}

// The writer and admins edit a ticket's fields; the timeline stays.
func TestTicketEditRights(t *testing.T) {
	f := newTicketFixture(t)
	tk := f.create(f.w, []string{f.a}, nil)
	tk = f.step(f.a, tk, "submit", nil)
	for _, who := range []string{f.a, f.other} {
		f.expect(f.do(who, http.MethodPatch, "/api/v1/tickets/"+tk.ID, editBody(tk, map[string]any{"title": "Anders"})), 403, "edit by non-writer")
	}
	edited := decodeInto[Ticket](t, f.do(f.w, http.MethodPatch, "/api/v1/tickets/"+tk.ID, editBody(tk, map[string]any{"title": " Neu ", "assignee_ids": []string{f.a, f.b}, "due_date": "2027-02-01"})), 200)
	if edited.Title != "Neu" || len(edited.Assignees) != 2 || *edited.DueDate != "2027-02-01" || kinds(edited) != kinds(tk) || edited.Stage != "check" {
		t.Fatalf("writer edit: %+v", edited)
	}
	cleared := decodeInto[Ticket](t, f.do(AdminID, http.MethodPatch, "/api/v1/tickets/"+tk.ID, editBody(edited, map[string]any{"due_date": nil})), 200)
	if cleared.DueDate != nil {
		t.Fatalf("admin cleared due date: %+v", cleared.DueDate)
	}
	f.expect(f.do(f.w, http.MethodPatch, "/api/v1/tickets/"+tk.ID, editBody(edited, nil)), 409, "stale edit")
}

func TestTicketValidation(t *testing.T) {
	f := newTicketFixture(t)
	before := countRows(t, f.pool, "SELECT count(*) FROM tickets")
	for what, body := range map[string]map[string]any{
		"empty title":         f.input([]string{f.a}, map[string]any{"title": "  "}),
		"long title":          f.input([]string{f.a}, map[string]any{"title": strings.Repeat("x", 201)}),
		"unknown area":        f.input([]string{f.a}, map[string]any{"area_id": ID()}),
		"nobody":              f.input([]string{}, nil),
		"twice the same":      f.input([]string{f.a, f.a}, nil),
		"student assignee":    f.input([]string{MiaID}, nil),
		"pending assignee":    f.input([]string{f.pending}, nil),
		"bad due date":        f.input([]string{f.a}, map[string]any{"due_date": "15.01.2027"}),
		"unknown field":       f.input([]string{f.a}, map[string]any{"size": "M"}),
		"too many assignees":  f.input(make21(f), nil),
		"long description":    f.input([]string{f.a}, map[string]any{"body": strings.Repeat("x", 50001)}),
		"malformed assignees": f.input([]string{"nope"}, nil),
	} {
		if res := f.do(f.w, http.MethodPost, "/api/v1/tickets", body); res.Code != 400 {
			t.Errorf("%s: status=%d %s", what, res.Code, res.Body)
		}
	}
	if n := countRows(t, f.pool, "SELECT count(*) FROM tickets"); n != before {
		t.Fatalf("rejected tickets persisted: %d -> %d", before, n)
	}
	tk := f.create(f.w, []string{f.a}, nil)
	for what, body := range map[string]map[string]any{
		"text without title": {"doc": map[string]any{"title": " ", "body": "Text"}},
		"long note":          {"note": strings.Repeat("ä", 10001)},
		"long text":          {"doc": map[string]any{"title": "T", "body": strings.Repeat("x", 100001)}},
	} {
		f.expect(f.act(f.a, tk, "submit", body), 400, what)
	}
	stale := tk
	stale.Version--
	f.expect(f.act(f.a, stale, "submit", nil), 409, "stale hand-in")
	if f.steps(tk.ID) != 1 || f.get(tk.ID).Version != tk.Version {
		t.Fatal("rejected steps changed the ticket")
	}
}

func make21(f *ticketFixture) []string {
	out := []string{}
	for range 21 {
		out = append(out, f.user("manager", true))
	}
	return out
}

// Two checks racing on the same version: exactly one wins, the other is a conflict.
func TestTicketConcurrentChecksSerialize(t *testing.T) {
	f := newTicketFixture(t)
	tk := f.step(f.a, f.create(f.w, []string{f.a}, nil), "submit", nil)
	var wg sync.WaitGroup
	codes := make(chan int, 2)
	for _, action := range []string{"approve", "changes"} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			body := map[string]any{}
			if action == "changes" {
				body["text"] = "Bitte ändern."
			}
			codes <- f.act(f.w, tk, action, body).Code
		}()
	}
	wg.Wait()
	close(codes)
	got := map[int]int{}
	for c := range codes {
		got[c]++
	}
	if got[200] != 1 || got[409] != 1 || f.steps(tk.ID) != 3 {
		t.Fatalf("concurrent checks: %v, steps=%d", got, f.steps(tk.ID))
	}
}

func TestTicketsDeniedToNonEditors(t *testing.T) {
	f := newTicketFixture(t)
	tk := f.create(f.w, []string{f.a}, nil)
	calls := []struct{ method, path, body string }{
		{"GET", "/api/v1/areas", ""},
		{"POST", "/api/v1/admin/areas", `{"name":"X"}`},
		{"PATCH", "/api/v1/admin/areas/" + f.area, `{"name":"X","version":1}`},
		{"GET", "/api/v1/tickets", ""},
		{"GET", "/api/v1/tickets/people", ""},
		{"POST", "/api/v1/tickets", mustJSON(t, f.input([]string{f.a}, nil))},
		{"GET", "/api/v1/tickets/" + tk.ID, ""},
		{"PATCH", "/api/v1/tickets/" + tk.ID, mustJSON(t, editBody(tk, nil))},
		{"POST", "/api/v1/tickets/" + tk.ID + "/submit", `{"version":1}`},
		{"POST", "/api/v1/tickets/" + tk.ID + "/approve", `{"version":1}`},
		{"POST", "/api/v1/tickets/" + tk.ID + "/changes", `{"version":1,"text":"x"}`},
		{"POST", "/api/v1/tickets/" + tk.ID + "/takeback", `{"version":1}`},
	}
	for _, who := range []string{MiaID, LeonID, PendingID, DisabledID} {
		for _, c := range calls {
			if res := f.do(who, c.method, c.path, c.body); res.Code != http.StatusForbidden {
				t.Errorf("%s %s as %s: status=%d, want 403", c.method, c.path, who, res.Code)
			}
		}
	}
	for _, c := range calls[1:3] {
		if res := f.do(ManagerID, c.method, c.path, c.body); res.Code != http.StatusForbidden {
			t.Errorf("%s %s as manager: status=%d, want 403", c.method, c.path, res.Code)
		}
	}
	if after := f.get(tk.ID); after.Version != tk.Version || kinds(after) != "created" {
		t.Fatalf("denied requests changed the ticket: %+v", after)
	}
}

func TestTicketPeopleListsOnlyEditors(t *testing.T) {
	f := newTicketFixture(t)
	people := decodeInto[[]UserRef](t, f.do(f.w, http.MethodGet, "/api/v1/tickets/people", nil), 200)
	ids := map[string]bool{}
	for _, p := range people {
		ids[p.ID] = true
	}
	if !ids[f.a] || !ids[AdminID] || !ids[ManagerID] || ids[MiaID] || ids[f.pending] || ids[DisabledID] {
		t.Fatalf("people: %+v", people)
	}
}

// Bereiche are plain labels: admins create and rename them, names stay unique, versions guard renames.
func TestAreasArePlainLabels(t *testing.T) {
	f := newTicketFixture(t)
	created := decodeInto[Area](t, f.do(AdminID, http.MethodPost, "/api/v1/admin/areas", map[string]any{"name": "  Rätsel "}), 201)
	if created.Name != "Rätsel" {
		t.Fatalf("area: %+v", created)
	}
	f.expect(f.do(AdminID, http.MethodPost, "/api/v1/admin/areas", map[string]any{"name": "Rätsel"}), 400, "duplicate area")
	f.expect(f.do(AdminID, http.MethodPost, "/api/v1/admin/areas", map[string]any{"name": "X", "reviewer_ids": []string{}}), 400, "reviewers are gone")
	renamed := decodeInto[Area](t, f.do(AdminID, http.MethodPatch, "/api/v1/admin/areas/"+created.ID, map[string]any{"name": "Rätselseite", "version": created.Version}), 200)
	if renamed.Name != "Rätselseite" || renamed.Version != created.Version+1 {
		t.Fatalf("renamed: %+v", renamed)
	}
	f.expect(f.do(AdminID, http.MethodPatch, "/api/v1/admin/areas/"+created.ID, map[string]any{"name": "Y", "version": created.Version}), 409, "stale rename")
}

// Deleting people (disable first, then a tombstone) keeps their tickets, assignments and steps as team history.
func TestDeleteUserWithTicketHistory(t *testing.T) {
	f := newTicketFixture(t)
	writer, assignee, actor := f.user("manager", true), f.user("manager", true), f.user("manager", true)
	f.create(writer, []string{f.a}, nil)
	f.create(f.w, []string{assignee}, nil)
	tk := f.create(f.w, []string{actor, f.a}, nil)
	f.step(actor, tk, "submit", nil)
	if _, err := f.pool.Exec(context.Background(), "DELETE FROM ticket_assignees WHERE user_id=$1", actor); err != nil {
		t.Fatal(err)
	}
	people := map[string]string{"writer": writer, "assignee": assignee, "step actor": actor}
	// An active person is never deleted straight away (dev's lifecycle: disable first).
	for name, id := range people {
		if res := f.do(AdminID, http.MethodDelete, "/api/v1/admin/users/"+id, nil); res.Code != http.StatusConflict || errorCode(res) != "active_user" {
			t.Errorf("%s: active delete status=%d code=%q", name, res.Code, errorCode(res))
		}
	}
	// Once disabled, the delete leaves a tombstone: the team's ticket history keeps every row and shows the tombstone.
	for name, id := range people {
		if _, err := f.pool.Exec(context.Background(), "UPDATE users SET status='disabled' WHERE id=$1", id); err != nil {
			t.Fatal(err)
		}
		if res := f.do(AdminID, http.MethodDelete, "/api/v1/admin/users/"+id, nil); res.Code != http.StatusNoContent {
			t.Fatalf("%s: delete after disabling: %d %s", name, res.Code, res.Body)
		}
	}
	var created, assigned, stepped int
	if err := f.pool.QueryRow(context.Background(), `SELECT
 (SELECT count(*) FROM tickets t JOIN users u ON u.id=t.created_by WHERE u.id=$1 AND u.status='deleted' AND u.name LIKE 'Gelöschte Person #%'),
 (SELECT count(*) FROM ticket_assignees WHERE user_id=$2),
 (SELECT count(*) FROM ticket_steps WHERE actor_id=$3 AND kind='submitted')`, writer, assignee, actor).Scan(&created, &assigned, &stepped); err != nil {
		t.Fatal(err)
	}
	if created != 1 || assigned != 1 || stepped != 1 {
		t.Fatalf("ticket history after deletes: created=%d assigned=%d submitted=%d", created, assigned, stepped)
	}
	if got := f.get(tk.ID); kinds(got) != "created,submitted" {
		t.Fatalf("timeline after deleting its actor: %s", kinds(got))
	}
}

// The development seed shows every stage, including a hand-in waiting for Alex's check.
func TestSeededTicketsCoverEveryStage(t *testing.T) {
	f := newTicketFixture(t)
	stages := map[string]bool{}
	waiting := false
	for _, tk := range decodeInto[[]Ticket](t, f.do(AdminID, http.MethodGet, "/api/v1/tickets", nil), 200) {
		stages[tk.Stage] = true
		if tk.Stage == "check" && tk.CreatedBy.ID == AdminID {
			waiting = true
		}
		if len(tk.Steps) == 0 || tk.Steps[0].Kind != "created" || len(tk.Assignees) == 0 {
			t.Errorf("seeded ticket %q: %s, %d assignees", tk.Title, kinds(tk), len(tk.Assignees))
		}
	}
	if !stages["work"] || !stages["check"] || !stages["done"] || !waiting {
		t.Fatalf("seeded stages %v, waiting for Alex: %v", stages, waiting)
	}
}

// Migration 026 turns the old board into timelines: people, texts and Bereiche stay, the status becomes steps.
func TestMigration026ConvertsTickets(t *testing.T) {
	pool, _ := migrateTo(t, "025_collection_labels_photo_tags.sql")
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	const (
		writer, worker, reviewer = "50000000-0000-4000-8000-000000000001", "50000000-0000-4000-8000-000000000002", "50000000-0000-4000-8000-000000000003"
		area                     = "60000000-0000-4000-8000-000000000003"
	)
	for _, u := range [][2]string{{writer, "Anna"}, {worker, "Bernd"}, {reviewer, "Carla"}} {
		exec("INSERT INTO users(id,subject,name,role,status) VALUES($1,$2,$3,'manager','active')", u[0], "migration-"+u[1], u[1])
	}
	exec("INSERT INTO area_reviewers(area_id,user_id) VALUES($1,$2)", area, reviewer)
	ticket := func(n int, status string, assignee string) string {
		id := "70000000-0000-4000-8000-00000000000" + string(rune('0'+n))
		exec(`INSERT INTO tickets(id,type,title,body,area_id,created_by,size,goal,status,created_at,status_changed_at)
 VALUES($1,'aufgabe',$2,'Beschreibung',$3,$4,'S','Ziel',$5,now()-interval '5 days',now()-interval '1 day')`, id, "Ticket "+status, area, writer, status)
		if assignee != "" {
			exec("INSERT INTO ticket_assignees(ticket_id,user_id) VALUES($1,$2)", id, assignee)
		}
		exec("INSERT INTO ticket_events(ticket_id,actor_id,kind,body) VALUES($1,$2,'comment','Kommentar')", id, writer)
		return id
	}
	todo, progress, review, approved, done, mine := ticket(1, "todo", ""), ticket(2, "in_progress", worker), ticket(3, "review", worker), ticket(4, "done", worker), ticket(5, "done", worker), ticket(6, "review", writer)
	exec("INSERT INTO ticket_reviews(ticket_id,user_id,round,verdict,binding) VALUES($1,$2,1,'approve',true)", approved, reviewer)
	exec("INSERT INTO ticket_reviews(ticket_id,user_id,round,verdict,binding) VALUES($1,$2,1,'approve',false)", done, writer)
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	type row struct {
		steps, actors, assignees string
		review                   bool
	}
	read := func(id string) row {
		t.Helper()
		var r row
		if err := pool.QueryRow(ctx, `SELECT
 (SELECT string_agg(kind,',' ORDER BY created_at,id) FROM ticket_steps WHERE ticket_id=t.id),
 (SELECT string_agg(u.name,',' ORDER BY s.created_at,s.id) FROM ticket_steps s JOIN users u ON u.id=s.actor_id WHERE s.ticket_id=t.id),
 (SELECT string_agg(u.name,',' ORDER BY u.name) FROM ticket_assignees a JOIN users u ON u.id=a.user_id WHERE a.ticket_id=t.id),
 t.review FROM tickets t WHERE t.id=$1`, id).Scan(&r.steps, &r.actors, &r.assignees, &r.review); err != nil {
			t.Fatal(err)
		}
		return r
	}
	for name, c := range map[string]struct {
		id   string
		want row
	}{
		"todo without assignee": {todo, row{"created", "Anna", "Anna", false}},
		"in progress":           {progress, row{"created", "Anna", "Bernd", true}},
		"in review":             {review, row{"created,submitted", "Anna,Bernd", "Bernd", true}},
		"done and approved":     {approved, row{"created,submitted,approved", "Anna,Bernd,Carla", "Bernd", true}},
		"done, advisory vote":   {done, row{"created,finished", "Anna,Bernd", "Bernd", true}},
		"own ticket in review":  {mine, row{"created,finished", "Anna,Anna", "Anna", false}},
	} {
		if got := read(c.id); got != c.want {
			t.Errorf("%s: got %+v want %+v", name, got, c.want)
		}
	}
	var title, body string
	if err := pool.QueryRow(ctx, "SELECT title,body FROM tickets WHERE id=$1", review).Scan(&title, &body); err != nil || title != "Ticket review" || body != "Beschreibung" {
		t.Fatalf("texts: %q %q %v", title, body, err)
	}
	for _, table := range []string{"ticket_events", "ticket_reviews", "ticket_former_assignees", "area_reviewers"} {
		var exists bool
		if err := pool.QueryRow(ctx, "SELECT to_regclass($1) IS NOT NULL", table).Scan(&exists); err != nil || exists {
			t.Errorf("%s still exists (err %v)", table, err)
		}
	}
}
