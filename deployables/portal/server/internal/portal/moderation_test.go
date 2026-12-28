package portal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func putModeration(t *testing.T, app *App, pool *pgxpool.Pool, actor string, c Category, needed bool) *httptest.ResponseRecorder {
	t.Helper()
	return authenticatedRequest(t, app, pool, actor, http.MethodPut, "/api/v1/categories/"+c.ID+"/moderation", fmt.Sprintf(`{"version":%d,"needs_moderation":%t}`, c.Version, needed))
}

func TestCollectionModerationProjectionAndLifecycle(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	for _, kind := range []string{"idea", "quote", "memory", "photo", "steckbrief"} {
		t.Run(kind, func(t *testing.T) {
			c := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", fmt.Sprintf(`{"name":"Moderation %s","description":"","kind":%q}`, kind, kind)), 201)
			if c.NeedsModeration {
				t.Fatal("new collection starts marked")
			}
			old := c
			c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, true), 200)
			if !c.NeedsModeration || c.Version != old.Version+1 || c.Status != old.Status || c.Hidden != old.Hidden || c.Ongoing != old.Ongoing || c.ClosesAt != old.ClosesAt {
				t.Fatalf("mark changed lifecycle: old=%+v marked=%+v", old, c)
			}
			for _, viewer := range []string{AdminID, ManagerID} {
				listed, raw := listedCategory(t, app, pool, viewer, c.ID)
				if !listed.NeedsModeration || string(raw["needs_moderation"]) != "true" {
					t.Fatalf("editor missing moderation marker: %+v %v", listed, raw)
				}
			}
			student, raw := listedCategory(t, app, pool, MiaID, c.ID)
			if student.NeedsModeration || raw["needs_moderation"] != nil {
				t.Fatalf("editorial marker leaked to student: %+v %v", student, raw)
			}
			projected, err := loadCategory(ctx, pool, c.ID, User{ID: MiaID, Role: "admin", Status: "active"}, false)
			if err != nil || projected.NeedsModeration {
				t.Fatalf("category projection trusts stale role: %+v %v", projected, err)
			}
			if res := putModeration(t, app, pool, AdminID, old, false); res.Code != 409 {
				t.Fatalf("stale moderation write: %d %s", res.Code, res.Body)
			}
			before := c.Version
			c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, true), 200)
			if c.Version != before || countRows(t, pool, "SELECT count(*) FROM audit_events WHERE entity_id=$1 AND action='category.moderation'", c.ID) != 1 {
				t.Fatal("same-value PUT created a new version or audit")
			}
			// Intake lifecycle does not turn the editorial marker off.
			if _, err := pool.Exec(ctx, "UPDATE categories SET status='closed' WHERE id=$1", c.ID); err != nil {
				t.Fatal(err)
			}
			c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, false), 200)
			if c.NeedsModeration || c.Status != "closed" || c.Version != before+1 {
				t.Fatalf("unmark reopened collection: %+v", c)
			}
			if _, err := pool.Exec(ctx, "UPDATE categories SET status='draft' WHERE id=$1", c.ID); err != nil {
				t.Fatal(err)
			}
			c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, true), 200)
			if !c.NeedsModeration || c.Status != "draft" {
				t.Fatalf("mark published draft: %+v", c)
			}
			if _, err := pool.Exec(ctx, "UPDATE categories SET status='open',ongoing=false,closes_at=now()-interval '1 hour' WHERE id=$1", c.ID); err != nil {
				t.Fatal(err)
			}
			c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, false), 200)
			if c.NeedsModeration || c.Status != "closed" || c.Ongoing || c.ClosesAt == nil {
				t.Fatalf("unmark changed expired deadline: %+v", c)
			}
		})
	}
}

func TestCollectionModerationPermissionAndValidation(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	for _, viewer := range []string{MiaID, ManagerID, PendingID, DisabledID} {
		if res := putModeration(t, app, pool, viewer, c, true); res.Code != 403 {
			t.Fatalf("ungranted moderation %s: %d %s", viewer, res.Code, res.Body)
		}
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET category_ids=array_append(category_ids,$2::uuid) WHERE id=$1", ManagerID, c.ID); err != nil {
		t.Fatal(err)
	}
	c = decodeCategory(t, putModeration(t, app, pool, ManagerID, c, true), 200)
	if !c.NeedsModeration {
		t.Fatal("granted manager could not mark")
	}
	for _, body := range []string{`{}`, `{"version":1}`, `{"version":1,"needs_moderation":null}`, `{"version":0,"needs_moderation":false}`, `{"version":2,"needs_moderation":"yes"}`, `{"version":2,"needs_moderation":false,"status":"closed"}`} {
		res := authenticatedRequest(t, app, pool, AdminID, http.MethodPut, "/api/v1/categories/"+c.ID+"/moderation", body)
		if res.Code != 400 {
			t.Fatalf("invalid moderation payload %s: %d %s", body, res.Code, res.Body)
		}
	}
	// Bypass authentication's earlier read to simulate a request whose grant was
	// revoked while in flight. The mutation must reload and lock current permission.
	staleActor := User{ID: ManagerID, Role: "manager", Status: "active", CategoryIDs: []string{c.ID}}
	for _, change := range []string{"category_ids='{}'", "category_ids='{}',role='student'", "status='disabled'"} {
		if _, err := pool.Exec(ctx, "UPDATE users SET "+change+" WHERE id=$1", ManagerID); err != nil {
			t.Fatal(err)
		}
		body := fmt.Sprintf(`{"version":%d,"needs_moderation":false}`, c.Version)
		request := httptest.NewRequest(http.MethodPut, "/api/v1/categories/"+c.ID+"/moderation", strings.NewReader(body))
		request = request.WithContext(context.WithValue(request.Context(), contextKey{}, requestUser{User: staleActor}))
		request.SetPathValue("id", c.ID)
		res := httptest.NewRecorder()
		app.endpoint(app.setModeration)(res, request)
		if res.Code != 403 {
			t.Fatalf("stale grant %s: %d %s", change, res.Code, res.Body)
		}
	}
	if countRows(t, pool, "SELECT count(*) FROM categories WHERE id=$1 AND needs_moderation AND version=$2", c.ID, c.Version) != 1 {
		t.Fatal("rejected moderation changed persisted flag/version")
	}
	for _, id := range []string{pollID(1), pollID(2), pollID(3), "bad", "10000000-0000-4000-8000-000000000099"} {
		c := Category{ID: id, Version: 1}
		res := putModeration(t, app, pool, AdminID, c, true)
		if validID(id) && countRows(t, pool, "SELECT count(*) FROM categories WHERE id=$1", id) > 0 {
			if res.Code != 400 {
				t.Fatalf("poll moderation: %d %s", res.Code, res.Body)
			}
			if _, err := pool.Exec(ctx, "UPDATE categories SET needs_moderation=true WHERE id=$1", id); err == nil {
				t.Fatal("database accepted moderation on a poll")
			}
		} else if res.Code != 404 {
			t.Fatalf("invalid/missing collection: %d %s", res.Code, res.Body)
		}
	}
	app.Config.HideSteckbrief = true
	if res := putModeration(t, app, pool, AdminID, c, false); res.Code != 404 {
		t.Fatalf("feature-off moderation: %d %s", res.Code, res.Body)
	}
}

func TestUnmarkingModerationPreservesReferralAndSeparateWorkflow(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	c := createSteckbriefCategory(t, app, pool, "")
	s := decodeSuggestion(t, postSuggestion(t, app, pool, MiaID, c.ID, LeonID, ID(), "private referral"), 201)
	c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, true), 200)
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, AdminID, c.ID, s, "referred"), 200)
	c = decodeCategory(t, putModeration(t, app, pool, AdminID, c, false), 200)
	listed, raw := listedCategory(t, app, pool, LeonID, c.ID)
	if listed.MySuggestionDecisions != 1 || raw["needs_moderation"] != nil {
		t.Fatalf("unmark removed personal decision signal or leaked centre flag: %+v", listed)
	}
	if _, err := pool.Exec(ctx, "UPDATE categories SET status='closed' WHERE id=$1", c.ID); err != nil {
		t.Fatal(err)
	}
	s = decodeSuggestion(t, patchSuggestion(t, app, pool, LeonID, c.ID, s, "approved"), 200)
	if s.Status != "approved" {
		t.Fatalf("unmarked closed collection blocked recipient: %+v", s)
	}
	res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, suggestionPath(c.ID)+"/review?target_id="+LeonID, "")
	var review []Suggestion
	if err := json.Unmarshal(res.Body.Bytes(), &review); res.Code != 200 || err != nil || len(review) != 1 {
		t.Fatalf("unmarked review unavailable: %d %s %v", res.Code, res.Body, err)
	}
}

func TestMigration035PreservesCollectionData(t *testing.T) {
	pool, _ := migrateTo(t, "034_steckbrief_suggestions.sql")
	ctx := context.Background()
	if err := Seed(ctx, pool, "development"); err != nil {
		t.Fatal(err)
	}
	snapshot := func() string {
		t.Helper()
		var data string
		if err := pool.QueryRow(ctx, "SELECT jsonb_agg(to_jsonb(c)-'needs_moderation' ORDER BY id)::text FROM categories c").Scan(&data); err != nil {
			t.Fatal(err)
		}
		return data
	}
	before := snapshot()
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	if after := snapshot(); after != before {
		t.Fatal("moderation migration changed existing collection data")
	}
	if countRows(t, pool, "SELECT count(*) FROM categories WHERE needs_moderation") != 0 {
		t.Fatal("migration marked existing collections without an editor's action")
	}
	if _, err := pool.Exec(ctx, "UPDATE categories SET needs_moderation=true WHERE id=$1", categoryID(1)); err != nil {
		t.Fatalf("contribution flag rejected: %v", err)
	}
	if _, err := pool.Exec(ctx, "UPDATE categories SET needs_moderation=true WHERE id=$1", pollID(1)); err == nil {
		t.Fatal("database accepted moderation flag for poll")
	}
}

func TestSubmissionModerationNeedsAnotherEditor(t *testing.T) {
	app, pool := timelineApp(t)
	for _, author := range []string{AdminID, ManagerID} {
		sub := decodeSubmission(t, createContribution(t, app, pool, author, categoryID(1), ID(), "Test"))
		change := func(actor, status string, version int) int {
			return authenticatedRequest(t, app, pool, actor, http.MethodPost, "/api/v1/submissions/"+sub.ID+"/status",
				fmt.Sprintf(`{"version":%d,"status":%q}`, version, status)).Code
		}
		for _, status := range []string{"accepted", "rejected"} {
			if got := change(author, status, 1); got != http.StatusConflict {
				t.Fatalf("own decision %s returned %d", status, got)
			}
		}
		if got := change(author, "withdrawn", 1); got != http.StatusOK {
			t.Fatalf("author withdrawal returned %d", got)
		}
		if got := change(author, "pending", 2); got != http.StatusConflict {
			t.Fatalf("own reopening returned %d", got)
		}
		other := ManagerID
		if author == ManagerID {
			other = AdminID
		}
		if change(other, "pending", 2) != http.StatusOK || change(other, "accepted", 3) != http.StatusOK {
			t.Fatal("independent editor could not reopen and accept a submission")
		}
	}
}
