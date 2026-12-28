package portal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func suggestionPath(category string) string { return "/api/v1/categories/" + category + "/suggestions" }

func postSuggestion(t *testing.T, app *App, pool *pgxpool.Pool, author, category, target, key, body string) *httptest.ResponseRecorder {
	t.Helper()
	return postSuggestionBatch(t, app, pool, author, category, target, key, []SuggestionAnswer{{Question: "spitzname", Body: body}})
}

func postSuggestionBatch(t *testing.T, app *App, pool *pgxpool.Pool, author, category, target, key string, answers []SuggestionAnswer) *httptest.ResponseRecorder {
	t.Helper()
	return authenticatedRequest(t, app, pool, author, http.MethodPost, suggestionPath(category), submissionJSON(map[string]any{"target_id": target, "idempotency_key": key, "answers": answers}))
}

func decodeSuggestionBatch(t *testing.T, res *httptest.ResponseRecorder) []Suggestion {
	t.Helper()
	if res.Code != http.StatusCreated {
		t.Fatalf("suggestion batch status=%d: %s", res.Code, res.Body)
	}
	var result []Suggestion
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func decodeSuggestion(t *testing.T, res *httptest.ResponseRecorder, status int) Suggestion {
	t.Helper()
	if res.Code != status {
		t.Fatalf("suggestion status=%d want %d: %s", res.Code, status, res.Body)
	}
	var s Suggestion
	if status == http.StatusCreated {
		batch := decodeSuggestionBatch(t, res)
		if len(batch) != 1 {
			t.Fatalf("expected one answer, got %d", len(batch))
		}
		return batch[0]
	}
	if err := json.Unmarshal(res.Body.Bytes(), &s); err != nil {
		t.Fatal(err)
	}
	return s
}

func suggestionDirectory(t *testing.T, app *App, pool *pgxpool.Pool, viewer, category string) (SuggestionDirectory, string) {
	t.Helper()
	res := authenticatedRequest(t, app, pool, viewer, http.MethodGet, suggestionPath(category), "")
	if res.Code != 200 {
		t.Fatalf("directory: %d %s", res.Code, res.Body)
	}
	var d SuggestionDirectory
	if err := json.Unmarshal(res.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	return d, res.Body.String()
}

func patchSuggestion(t *testing.T, app *App, pool *pgxpool.Pool, viewer, category string, s Suggestion, to string) *httptest.ResponseRecorder {
	t.Helper()
	return authenticatedRequest(t, app, pool, viewer, http.MethodPatch, suggestionPath(category)+"/"+s.ID, fmt.Sprintf(`{"version":%d,"status":%q}`, s.Version, to))
}

func TestSuggestionStateMachineAndRolesExhaustive(t *testing.T) {
	states := []string{"pending", "accepted", "rejected", "referred", "approved", "declined"}
	allowed := map[string][]string{"pending": {"accepted", "rejected", "referred"}, "accepted": {"pending"}, "rejected": {"pending"}, "referred": {"approved", "declined"}}
	category := categoryID(1)
	s := Suggestion{AuthorID: MiaID, TargetID: LeonID}
	for _, from := range states {
		for _, to := range states {
			t.Run(from+"_to_"+to, func(t *testing.T) {
				if got := suggestionTransition(from, to); got != slices.Contains(allowed[from], to) {
					t.Fatalf("transition allowed=%v", got)
				}
				for _, role := range []string{"student", "manager", "admin"} {
					for _, identity := range []string{"author", "target", "other"} {
						for _, assigned := range []bool{false, true} {
							u := User{ID: AdminID, Role: role, Status: "active"}
							switch identity {
							case "author":
								u.ID = MiaID
							case "target":
								u.ID = LeonID
							}
							if assigned {
								u.CategoryIDs = []string{category}
							}
							s.Status = from
							personal := to == "approved" || to == "declined"
							want := personal && identity == "target" || !personal && identity == "other" && (role == "admin" || role == "manager" && assigned)
							if got := authorizeSuggestionDecision(u, category, s, to) == nil; got != want {
								t.Fatalf("role=%s identity=%s assigned=%v: authorized=%v want %v", role, identity, assigned, got, want)
							}
						}
					}
				}
			})
		}
	}
}

func TestSuggestionDirectoryPrivacyAndRoster(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	self := decodeSubmission(t, createSteckbrief(t, app, pool, LeonID, c.ID, "suggestion-lk-own", "", steckbriefBody("leistungskurs", "  Mathe  ", "privat", "LEON_SECRET")))
	one := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "PRIVATE_PENDING_ONE"), 201)
	decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "PRIVATE_PENDING_TWO"), 201)
	decodeSuggestion(t, postSuggestion(t, app, pool, ManagerID, c.ID, LeonID, ID(), "PRIVATE_EDITORS_OWN"), 201)
	decodeSuggestion(t, postSuggestion(t, app, pool, AdminID, c.ID, PendingID, ID(), "PRIVATE_COMMISSIONED"), 201)
	decodeSuggestion(t, postSuggestion(t, app, pool, AdminID, c.ID, DisabledID, ID(), "PRIVATE_DISABLED"), 201)
	d, raw := suggestionDirectory(t, app, pool, LeonID, c.ID)
	if len(d.Mine) != 0 || len(d.Decisions) != 0 || strings.Contains(raw, "PRIVATE_") || strings.Contains(raw, "LEON_SECRET") || strings.Contains(raw, one.ID) || strings.Contains(raw, `"pending"`) {
		t.Fatalf("directory leaked private data: %s", raw)
	}
	roster := map[string]SuggestionPerson{}
	for _, p := range d.People {
		roster[p.ID] = p
		if p.Pending != nil {
			t.Fatalf("student sees editorial count: %+v", p)
		}
	}
	adminDirectory, _ := suggestionDirectory(t, app, pool, AdminID, c.ID)
	for _, p := range adminDirectory.People {
		if p.ID == LeonID && (p.Pending == nil || *p.Pending != 3) {
			t.Fatalf("another editor's work was incorrectly excluded: %+v", p)
		}
		if p.ID == PendingID && (p.Pending == nil || *p.Pending != 0) {
			t.Fatalf("editor's authored input counted as available work: %+v", p)
		}
	}
	if roster[LeonID].LK != "Mathe" || len(roster[LeonID].Contributors) != 2 || roster[PendingID].ID == "" || roster[DisabledID].ID == "" || roster[MiaID].ID == "" {
		t.Fatalf("incomplete directory or names not deduplicated: %+v", roster)
	}
	d, _ = suggestionDirectory(t, app, pool, MiaID, c.ID)
	if len(d.Mine) != 2 || len(d.Decisions) != 0 {
		t.Fatalf("own texts missing: %+v", d)
	}
	d, raw = suggestionDirectory(t, app, pool, ManagerID, c.ID)
	if strings.Contains(raw, "PRIVATE_PENDING_") {
		t.Fatalf("directory gives editors foreign texts outside review: %s", raw)
	}
	for _, p := range d.People {
		if p.ID == ManagerID && p.Pending != nil || p.ID == LeonID && (p.Pending == nil || *p.Pending != 2) {
			t.Fatalf("wrong editorial count: %+v", p)
		}
	}
	for _, tc := range []struct {
		viewer, query string
		want          int
	}{
		{LeonID, "?target_id=" + LeonID, 403}, {ManagerID, "", 400}, {AdminID, "?target_id=bad", 400},
		{ManagerID, "?target_id=" + ManagerID, 403}, {ManagerID, "?target_id=" + LeonID, 200},
	} {
		res := authenticatedRequest(t, app, pool, tc.viewer, http.MethodGet, suggestionPath(c.ID)+"/review"+tc.query, "")
		if res.Code != tc.want {
			t.Fatalf("review %s %s: %d %s", tc.viewer, tc.query, res.Code, res.Body)
		}
		if res.Code == 200 && (strings.Contains(res.Body.String(), "PRIVATE_DISABLED") || !strings.Contains(res.Body.String(), "PRIVATE_PENDING_ONE")) {
			t.Fatalf("review target scope: %s", res.Body)
		}
	}
	// Legacy malformed JSON, JSON valid but not convertible to jsonb, non-string LK,
	// and withdrawn self submissions must neither break the directory nor expose data.
	for _, body := range []string{"not JSON", `{"leistungskurs":"\u0000"}`, `{"leistungskurs":"\ud800"}`, `{"leistungskurs":{"private":"secret"}}`, `[]`} {
		if _, err := pool.Exec(ctx, "UPDATE submissions SET body=$2 WHERE id=$1", self.ID, body); err != nil {
			t.Fatal(err)
		}
		d, _ := suggestionDirectory(t, app, pool, MiaID, c.ID)
		for _, p := range d.People {
			if p.ID == LeonID && p.LK != "" {
				t.Fatalf("invalid LK exposed from %q: %q", body, p.LK)
			}
		}
	}
	if _, err := pool.Exec(ctx, "UPDATE submissions SET body=$2 WHERE id=$1", self.ID, steckbriefBody("leistungskurs", strings.Repeat("ä", 61))); err != nil {
		t.Fatal(err)
	}
	d, _ = suggestionDirectory(t, app, pool, MiaID, c.ID)
	for _, p := range d.People {
		if p.ID == LeonID && len([]rune(p.LK)) != 60 {
			t.Fatalf("LK not capped by runes: %q", p.LK)
		}
	}
	if _, err := pool.Exec(ctx, "UPDATE submissions SET status='withdrawn' WHERE id=$1", self.ID); err != nil {
		t.Fatal(err)
	}
	d, _ = suggestionDirectory(t, app, pool, MiaID, c.ID)
	for _, p := range d.People {
		if p.ID == LeonID && p.LK != "" {
			t.Fatalf("withdrawn LK exposed: %q", p.LK)
		}
	}
}

func TestSuggestionLifecycleAndPrivateDecisions(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	s := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "PRIVATE_LIFECYCLE"), 201)
	if res := patchSuggestion(t, app, pool, ManagerID, c.ID, s, "accepted"); res.Code != 403 {
		t.Fatalf("unassigned moderation: %d %s", res.Code, res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET category_ids=array_append(category_ids,$2::uuid) WHERE id=$1", ManagerID, c.ID); err != nil {
		t.Fatal(err)
	}
	first := s
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, ManagerID, c.ID, s, "accepted"), 200)
	if res := patchSuggestion(t, app, pool, ManagerID, c.ID, first, "accepted"); res.Code != 409 {
		t.Fatalf("stale decision: %d %s", res.Code, res.Body)
	}
	if res := patchSuggestion(t, app, pool, AdminID, c.ID, s, "rejected"); res.Code != 409 {
		t.Fatalf("direct accepted->rejected: %d %s", res.Code, res.Body)
	}
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, AdminID, c.ID, s, "pending"), 200)
	other := createSteckbriefCategory(t, app, pool, "")
	if res := patchSuggestion(t, app, pool, AdminID, other.ID, s, "referred"); res.Code != 404 {
		t.Fatalf("wrong category: %d %s", res.Code, res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE categories SET status='closed' WHERE id=$1", c.ID); err != nil {
		t.Fatal(err)
	}
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, ManagerID, c.ID, s, "referred"), 200)
	d, _ := suggestionDirectory(t, app, pool, LeonID, c.ID)
	if len(d.Decisions) != 1 || d.Decisions[0].Body != s.Body {
		t.Fatalf("referral unavailable when closed: %+v", d)
	}
	for _, viewer := range []string{AdminID, ManagerID, MiaID} {
		c, raw := listedCategory(t, app, pool, viewer, c.ID)
		if c.MySuggestionDecisions != 0 || raw["my_suggestion_decisions"] != nil {
			t.Fatalf("other viewer sees recipient signal: %+v %s", c, raw)
		}
	}
	category, _ := listedCategory(t, app, pool, LeonID, c.ID)
	if category.MySuggestionDecisions != 1 {
		t.Fatalf("recipient missing category signal: %+v", category)
	}
	for _, viewer := range []string{AdminID, ManagerID, MiaID} {
		if res := patchSuggestion(t, app, pool, viewer, c.ID, s, "approved"); res.Code != 403 {
			t.Fatalf("foreign personal decision: viewer %s %d %s", viewer, res.Code, res.Body)
		}
	}
	if res := patchSuggestion(t, app, pool, AdminID, c.ID, s, "rejected"); res.Code != 409 {
		t.Fatalf("editor overrides referral: %d %s", res.Code, res.Body)
	}
	stale := s
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, LeonID, c.ID, s, "declined"), 200)
	if res := patchSuggestion(t, app, pool, LeonID, c.ID, stale, "declined"); res.Code != 409 {
		t.Fatalf("stale recipient decision: %d %s", res.Code, res.Body)
	}
	for _, to := range []string{"pending", "accepted", "rejected", "referred", "approved", "declined"} {
		viewer := AdminID
		if to == "approved" || to == "declined" {
			viewer = LeonID
		}
		if res := patchSuggestion(t, app, pool, viewer, c.ID, s, to); res.Code != 409 {
			t.Fatalf("final status changed to %s: %d %s", to, res.Code, res.Body)
		}
	}
	d, raw := suggestionDirectory(t, app, pool, LeonID, c.ID)
	if len(d.Decisions) != 0 || strings.Contains(raw, "PRIVATE_LIFECYCLE") || strings.Contains(raw, s.ID) {
		t.Fatalf("final personal text remains visible: %s", raw)
	}
	category, rawCategory := listedCategory(t, app, pool, LeonID, c.ID)
	if category.MySuggestionDecisions != 0 || rawCategory["my_suggestion_decisions"] != nil {
		t.Fatalf("completed referral signal retained: %+v", category)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM audit_events WHERE entity_id=$1", s.ID); n != 5 {
		t.Fatalf("rejected actions or retries wrote audit events: %d", n)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM audit_events WHERE action LIKE '%PRIVATE_%'"); n != 0 {
		t.Fatal("private text entered audit")
	}
	// Authors and targets cannot act as their own independent editor, even as admin.
	for _, tc := range []struct{ author, target, actor string }{{AdminID, MiaID, AdminID}, {MiaID, AdminID, AdminID}} {
		s := decodeSuggestion(t, postSuggestion(t, app, pool, tc.author, other.ID, tc.target, ID(), "conflict of interest"), 201)
		if res := patchSuggestion(t, app, pool, tc.actor, other.ID, s, "referred"); res.Code != 403 {
			t.Fatalf("self editorial decision: %d %s", res.Code, res.Body)
		}
	}
}

func TestSuggestionCreationGatesAndIdempotency(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	key := ID()
	s := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, key, "  Äußerst gut  "), 201)
	if s.Body != "Äußerst gut" || s.Version != 1 {
		t.Fatalf("normalization: %+v", s)
	}
	var wg sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 4)
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- postSuggestion(t, app, pool, MiaID, c.ID, LeonID, key, "Äußerst gut")
		}()
	}
	wg.Wait()
	close(results)
	for res := range results {
		if repeated := decodeSuggestion(t, res, 201); repeated.ID != s.ID {
			t.Fatalf("retry created another record: %+v", repeated)
		}
	}
	for _, tc := range []struct{ target, body string }{{LeonID, "changed"}, {PendingID, s.Body}} {
		if res := postSuggestion(t, app, pool, MiaID, c.ID, tc.target, key, tc.body); res.Code != 409 {
			t.Fatalf("changed retry: %d %s", res.Code, res.Body)
		}
	}
	for _, tc := range []struct{ author, target, key, body string }{
		{MiaID, MiaID, ID(), "self"}, {MiaID, LeonID, "bad", "body"}, {MiaID, "bad", ID(), "body"},
		{MiaID, LeonID, ID(), "  "}, {MiaID, LeonID, ID(), strings.Repeat("ä", 1001)}, {MiaID, LeonID, ID(), "nul\x00body"},
	} {
		if res := postSuggestion(t, app, pool, tc.author, c.ID, tc.target, tc.key, tc.body); res.Code != 400 {
			t.Fatalf("invalid input: %d %s", res.Code, res.Body)
		}
	}
	if res := postSuggestion(t, app, pool, MiaID, c.ID, "00000000-0000-4000-8000-000000000099", ID(), "missing"); res.Code != 404 {
		t.Fatalf("missing target: %d %s", res.Code, res.Body)
	}
	for _, author := range []string{PendingID, DisabledID} {
		if res := postSuggestion(t, app, pool, author, c.ID, LeonID, ID(), "body"); res.Code != 403 {
			t.Fatalf("inactive author: %d %s", res.Code, res.Body)
		}
	}
	if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions"); n != 1 {
		t.Fatalf("invalid requests or retries persisted: %d", n)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM audit_events WHERE entity_id=$1", s.ID); n != 1 {
		t.Fatalf("retry audited twice: %d", n)
	}
	for _, change := range []string{"status='closed'", "status='draft'", "status='open',ongoing=false,closes_at=now()-interval '1 hour'"} {
		if _, err := pool.Exec(ctx, "UPDATE categories SET "+change+" WHERE id=$1", c.ID); err != nil {
			t.Fatal(err)
		}
		for _, author := range []string{MiaID, AdminID} {
			res := postSuggestion(t, app, pool, author, c.ID, LeonID, ID(), "closed new")
			if res.Code != 404 && res.Code != 409 {
				t.Fatalf("creation when %s: %d %s", change, res.Code, res.Body)
			}
		}
	}
	if _, err := pool.Exec(ctx, "UPDATE categories SET status='open',ongoing=true,closes_at=NULL WHERE id=$1", c.ID); err != nil {
		t.Fatal(err)
	}
	for _, category := range []string{categoryID(1), "bad", "10000000-0000-4000-8000-000000000099"} {
		for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPatch} {
			path, body := suggestionPath(category), submissionJSON(map[string]any{"target_id": LeonID, "idempotency_key": ID(), "answers": []SuggestionAnswer{{Question: "spitzname", Body: "x"}}})
			if method == http.MethodPatch {
				path += "/" + s.ID
				body = `{"version":1,"status":"accepted"}`
			}
			if res := authenticatedRequest(t, app, pool, AdminID, method, path, body); res.Code != 404 {
				t.Fatalf("kind/ID gate %s %s: %d %s", method, category, res.Code, res.Body)
			}
		}
	}
	app.Config.HideSteckbrief = true
	for _, tc := range []struct{ method, suffix, body string }{
		{http.MethodGet, "", ""}, {http.MethodGet, "/review?target_id=" + LeonID, ""},
		{http.MethodPost, "", submissionJSON(map[string]any{"target_id": LeonID, "idempotency_key": ID(), "answers": []SuggestionAnswer{{Question: "spitzname", Body: "x"}}})},
		{http.MethodPatch, "/" + s.ID, `{"version":1,"status":"accepted"}`},
	} {
		if res := authenticatedRequest(t, app, pool, AdminID, tc.method, suggestionPath(c.ID)+tc.suffix, tc.body); res.Code != 404 {
			t.Fatalf("feature gate %s: %d %s", tc.method, res.Code, res.Body)
		}
	}
}

func TestSuggestionErasureOnEitherSideAndLateWrites(t *testing.T) {
	for _, erased := range []string{MiaID, LeonID} {
		t.Run(erased, func(t *testing.T) {
			app, pool := timelineApp(t)
			ctx := context.Background()
			c := createSteckbriefCategory(t, app, pool, "")
			s := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "erase this private text"), 201)
			keep := decodeSuggestion(t, postSuggestion(t, app, pool, AdminID, c.ID, DisabledID, ID(), "keep this unrelated text"), 201)
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer tx.Rollback(ctx)
			counts, _, err := eraseUser(ctx, tx, erased, false, "")
			if err != nil || counts["suggestions"] != 1 {
				t.Fatalf("erasure counts: %v %v", counts, err)
			}
			lateCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
			defer cancel()
			done := make(chan error, 1)
			go func() {
				_, err := pool.Exec(lateCtx, `INSERT INTO steckbrief_suggestions /* suggestion_late_write */ (id,category_id,author_id,target_id,question,body,idempotency_key,request_hash) VALUES($1,$2,$3,$4,'spitzname','late',$5,'hash')`, ID(), c.ID, MiaID, LeonID, ID())
				done <- err
			}()
			deadline := time.Now().Add(5 * time.Second)
			for {
				var waiting bool
				if err := pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE 'INSERT INTO steckbrief_suggestions /* suggestion_late_write */%')").Scan(&waiting); err != nil {
					t.Fatal(err)
				}
				if waiting {
					break
				}
				if time.Now().After(deadline) {
					t.Fatal("late write did not wait for erasure")
				}
				time.Sleep(10 * time.Millisecond)
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err = <-done; err == nil {
				t.Fatal("late suggestion survived erasure")
			}
			if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE id=$1", s.ID); n != 0 {
				t.Fatal("erased suggestion survived")
			}
			if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE id=$1", keep.ID); n != 1 {
				t.Fatal("unrelated suggestion was deleted")
			}
			d, raw := suggestionDirectory(t, app, pool, AdminID, c.ID)
			if strings.Contains(raw, s.ID) || strings.Contains(raw, "erase this private text") {
				t.Fatalf("erased text exposed: %s", raw)
			}
			for _, p := range d.People {
				if p.ID == erased {
					t.Fatal("deleted person still appears in directory")
				}
			}
		})
	}
}

func TestSuggestionWebDeletionAndPreview(t *testing.T) {
	for _, erased := range []string{MiaID, LeonID} {
		t.Run(erased, func(t *testing.T) {
			app, pool := timelineApp(t)
			ctx := context.Background()
			c := createSteckbriefCategory(t, app, pool, "")
			s := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "PRIVATE_WEB_DELETE"), 201)
			kept := decodeSuggestion(t, postSuggestion(t, app, pool, AdminID, c.ID, DisabledID, ID(), "PRIVATE_KEEP"), 201)
			res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, "/api/v1/admin/users/"+erased+"/deletion", "")
			var preview UserDeletionPreview
			if err := json.Unmarshal(res.Body.Bytes(), &preview); res.Code != 200 || err != nil || preview.Suggestions != 1 {
				t.Fatalf("deletion preview: %d %s %v", res.Code, res.Body, err)
			}
			if _, err := pool.Exec(ctx, "UPDATE users SET status='disabled' WHERE id=$1", erased); err != nil {
				t.Fatal(err)
			}
			res = authenticatedRequest(t, app, pool, AdminID, http.MethodDelete, "/api/v1/admin/users/"+erased, "")
			if res.Code != 204 {
				t.Fatalf("web deletion: %d %s", res.Code, res.Body)
			}
			if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE id=$1", s.ID); n != 0 {
				t.Fatal("web deletion kept suggestion about or by deleted person")
			}
			if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE id=$1", kept.ID); n != 1 {
				t.Fatal("web deletion removed unrelated suggestion")
			}
			if n := countRows(t, pool, "SELECT count(*) FROM deleted_users WHERE user_id=$1", erased); n != 1 {
				t.Fatal("recoverable web deletion lost identity recovery record")
			}
			if _, err := pool.Exec(ctx, `INSERT INTO steckbrief_suggestions(id,category_id,author_id,target_id,question,body,idempotency_key,request_hash) VALUES($1,$2,$3,$4,'spitzname','late',$5,'hash')`, ID(), c.ID, MiaID, LeonID, ID()); err == nil {
				t.Fatal("web-deleted person regained suggestion through a late write")
			}
		})
	}
}

func TestSuggestionCommittedConcurrentWriterIsIncludedInErasure(t *testing.T) {
	for _, erased := range []string{MiaID, LeonID} {
		t.Run(erased, func(t *testing.T) {
			app, pool := timelineApp(t)
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			c := createSteckbriefCategory(t, app, pool, "")
			writer, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer writer.Rollback(ctx)
			id := ID()
			if _, err = writer.Exec(ctx, `INSERT INTO steckbrief_suggestions(id,category_id,author_id,target_id,question,body,idempotency_key,request_hash) VALUES($1,$2,$3,$4,'spitzname','in flight',$5,'hash')`, id, c.ID, MiaID, LeonID, ID()); err != nil {
				t.Fatal(err)
			}
			done := make(chan error, 1)
			go func() {
				tx, err := pool.Begin(ctx)
				if err == nil {
					defer tx.Rollback(ctx)
					_, _, err = eraseUser(ctx, tx, erased, false, "")
					if err == nil {
						err = tx.Commit(ctx)
					}
				}
				done <- err
			}()
			deadline := time.Now().Add(5 * time.Second)
			for {
				var waiting bool
				if err = pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE 'SELECT name, role, login_email, status FROM users%')").Scan(&waiting); err != nil {
					t.Fatal(err)
				}
				if waiting {
					break
				}
				if time.Now().After(deadline) {
					t.Fatal("erasure did not wait for concurrent writer")
				}
				time.Sleep(10 * time.Millisecond)
			}
			if err = writer.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err = <-done; err != nil {
				t.Fatalf("erasure after concurrent commit: %v", err)
			}
			if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE id=$1", id); n != 0 {
				t.Fatal("concurrent write committed before erasure but survived it")
			}
		})
	}
}

func TestSuggestionBatchIdempotencyAndSelectiveReferral(t *testing.T) {
	app, pool := timelineApp(t)
	c := createSteckbriefCategory(t, app, pool, "")
	key := ID()
	answers := []SuggestionAnswer{{Question: "wunsch", Body: "PRIVATE_SIBLING_WISH"}, {Question: "talent", Body: "  PRIVATE_TALENT  "}, {Question: "spitzname", Body: "PRIVATE_SIBLING_NAME"}}
	batch := decodeSuggestionBatch(t, postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, answers))
	if len(batch) != 3 || batch[0].Question != "spitzname" || batch[1].Question != "talent" || batch[1].Body != "PRIVATE_TALENT" || batch[2].Question != "wunsch" {
		t.Fatalf("batch did not return normalized separate answers: %+v", batch)
	}
	canonicalIDs := map[string]string{}
	for _, s := range batch {
		canonicalIDs[s.Question] = s.ID
	}
	reversed := []SuggestionAnswer{answers[2], answers[1], answers[0]}
	var wg sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 4)
	for i := range 4 {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			payload := answers
			if i%2 == 0 {
				payload = reversed
			}
			results <- postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, payload)
		}(i)
	}
	wg.Wait()
	close(results)
	for res := range results {
		ret := decodeSuggestionBatch(t, res)
		if len(ret) != 3 {
			t.Fatalf("batch retry lost answers: %+v", ret)
		}
		for _, s := range ret {
			if canonicalIDs[s.Question] != s.ID {
				t.Fatalf("retry created another answer: %+v", s)
			}
		}
	}
	for _, changed := range [][]SuggestionAnswer{
		{{Question: "wunsch", Body: "changed"}, answers[1], answers[2]},
		{answers[0], answers[1]},
		{answers[0], answers[1], {Question: "dank", Body: answers[2].Body}},
	} {
		if res := postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, changed); res.Code != 409 {
			t.Fatalf("changed batch retry: %d %s", res.Code, res.Body)
		}
	}
	if res := postSuggestionBatch(t, app, pool, MiaID, c.ID, PendingID, key, answers); res.Code != 409 {
		t.Fatalf("changed batch target: %d %s", res.Code, res.Body)
	}
	other := createSteckbriefCategory(t, app, pool, "")
	if res := postSuggestionBatch(t, app, pool, MiaID, other.ID, LeonID, key, answers); res.Code != 409 {
		t.Fatalf("changed batch category: %d %s", res.Code, res.Body)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE author_id=$1 AND idempotency_key=$2", MiaID, key); n != 3 {
		t.Fatalf("batch retries added or lost answers: %d", n)
	}
	d, _ := suggestionDirectory(t, app, pool, MiaID, c.ID)
	if len(d.Mine) != 3 {
		t.Fatalf("author cannot see all batch fields: %+v", d)
	}
	for _, p := range d.People {
		if p.ID == LeonID && len(p.Contributors) != 1 {
			t.Fatalf("one author's batch repeated contributor names: %+v", p)
		}
	}
	d, raw := suggestionDirectory(t, app, pool, LeonID, c.ID)
	if len(d.Decisions) != 0 || strings.Contains(raw, "PRIVATE_") {
		t.Fatalf("target received pending batch: %s", raw)
	}
	selected := decodeSuggestion(t, patchSuggestion(t, app, pool, AdminID, c.ID, batch[1], "referred"), 200)
	d, raw = suggestionDirectory(t, app, pool, LeonID, c.ID)
	if len(d.Decisions) != 1 || d.Decisions[0].Question != "talent" || d.Decisions[0].ID != selected.ID || strings.Contains(raw, "PRIVATE_SIBLING_") || strings.Contains(raw, batch[0].ID) || strings.Contains(raw, batch[2].ID) {
		t.Fatalf("referring one answer exposed its siblings: %s", raw)
	}
	listed, _ := listedCategory(t, app, pool, LeonID, c.ID)
	if listed.MySuggestionDecisions != 1 {
		t.Fatalf("batch produced wrong personal decision count: %+v", listed)
	}
	decodeSuggestion(t, patchSuggestion(t, app, pool, LeonID, c.ID, selected, "approved"), 200)
	ret := decodeSuggestionBatch(t, postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, reversed))
	if len(ret) != 3 || ret[1].Status != "approved" || ret[0].Status != "pending" || ret[2].Status != "pending" {
		t.Fatalf("batch retry changed individual answer lifecycle: %+v", ret)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM audit_events WHERE action LIKE 'suggestion.%'"); n != 5 {
		t.Fatalf("batch retries or rejected changes added audits: %d", n)
	}
	// Erasure removes the entire private batch, including already decided answers.
	tx, err := pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	counts, _, err := eraseUser(context.Background(), tx, LeonID, false, "")
	if err != nil || counts["suggestions"] != 3 {
		t.Fatalf("batch erasure: %v %v", counts, err)
	}
	if err = tx.Commit(context.Background()); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions WHERE idempotency_key=$1", key); n != 0 {
		t.Fatal("batch retained private fields after target erasure")
	}
}

func TestSuggestionBatchValidationAndAtomicRollback(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	valid := SuggestionAnswer{Question: "spitzname", Body: "valid first answer"}
	tooMany := make([]SuggestionAnswer, 14)
	for i := range tooMany {
		tooMany[i] = valid
	}
	for _, answers := range [][]SuggestionAnswer{
		nil, {}, tooMany, {valid, valid}, {valid, {Question: "spitzname ", Body: "duplicate after trimming"}},
		{valid, {Question: "unknown", Body: "text"}}, {valid, {Question: "", Body: "text"}},
		{valid, {Question: "talent", Body: "  "}}, {valid, {Question: "talent", Body: strings.Repeat("ä", 1001)}},
		{valid, {Question: "talent", Body: "nul\x00body"}},
	} {
		if res := postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, ID(), answers); res.Code != 400 {
			t.Fatalf("invalid answers accepted: %d %s", res.Code, res.Body)
		}
		if countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions") != 0 || countRows(t, pool, "SELECT count(*) FROM audit_events WHERE action='suggestion.created'") != 0 {
			t.Fatal("invalid later answer persisted earlier batch fields")
		}
	}
	// Force a database failure on the second canonical field: the first field and
	// its audit must roll back, and retrying the same key must be possible later.
	if _, err := pool.Exec(ctx, `CREATE FUNCTION reject_test_batch_field() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.question='talent' THEN RAISE EXCEPTION 'test batch insert failure' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
 CREATE TRIGGER reject_test_batch_field BEFORE INSERT ON steckbrief_suggestions FOR EACH ROW EXECUTE FUNCTION reject_test_batch_field()`); err != nil {
		t.Fatal(err)
	}
	key := ID()
	answers := []SuggestionAnswer{valid, {Question: "talent", Body: "second answer"}}
	if res := postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, answers); res.Code != 400 {
		t.Fatalf("forced SQL failure: %d %s", res.Code, res.Body)
	}
	if countRows(t, pool, "SELECT count(*) FROM steckbrief_suggestions") != 0 || countRows(t, pool, "SELECT count(*) FROM audit_events WHERE action='suggestion.created'") != 0 {
		t.Fatal("database failure partially committed a batch")
	}
	if _, err := pool.Exec(ctx, "DROP TRIGGER reject_test_batch_field ON steckbrief_suggestions"); err != nil {
		t.Fatal(err)
	}
	if ret := decodeSuggestionBatch(t, postSuggestionBatch(t, app, pool, MiaID, c.ID, LeonID, key, answers)); len(ret) != 2 {
		t.Fatalf("rolled-back key could not retry: %+v", ret)
	}
	full := []SuggestionAnswer{}
	for _, question := range []string{"spitzname", "drei_worte", "erkennungszeichen", "talent", "spruch", "pausenort", "gruppenarbeit", "superlativ", "erinnerung", "dank", "in_zehn_jahren", "vermissen", "wunsch"} {
		full = append(full, SuggestionAnswer{Question: question, Body: strings.Repeat("ä", 1000)})
	}
	if ret := decodeSuggestionBatch(t, postSuggestionBatch(t, app, pool, AdminID, c.ID, DisabledID, ID(), full)); len(ret) != 13 {
		t.Fatalf("full 13-answer Steckbrief batch rejected: %d answers", len(ret))
	}
}
