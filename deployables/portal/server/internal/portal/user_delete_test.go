package portal

import (
	"abizeitbetrug/auth-mock/authmock"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAdminUserDeleteInvariants(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	provider := mockProvider(t, "", "http://localhost:8080", []authmock.User{{Subject: FixtureSubject(MiaID), Name: "Mia", DisplaySlug: "mia_weber"}})
	if err := SeedWithIssuer(ctx, pool, "development", provider.URL); err != nil {
		t.Fatal(err)
	}
	c := Config{Env: "development", DatabaseURL: "postgres://unused", PublicURL: "http://localhost:8080", UploadDir: t.TempDir(), StaticDir: t.TempDir(), AuthMode: "mock", Issuer: provider.URL, ClientID: "portal-dev", ClientSecret: "dev-only", SessionSecret: strings.Repeat("s", 32)}
	app, err := New(ctx, c, pool)
	if err != nil {
		t.Fatal(err)
	}
	del := func(actor, id string) *httptest.ResponseRecorder {
		return authenticatedRequest(t, app, pool, actor, http.MethodDelete, "/api/v1/admin/users/"+id, "")
	}
	status := func(id string) string {
		var s string
		if err := pool.QueryRow(ctx, "SELECT status FROM users WHERE id=$1", id).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	listed := func(id string) bool {
		res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, "/api/v1/admin/users", "")
		if res.Code != http.StatusOK {
			t.Fatalf("list users status=%d", res.Code)
		}
		return strings.Contains(res.Body.String(), id)
	}
	code := func(res *httptest.ResponseRecorder) string {
		if i := strings.Index(res.Body.String(), `"code":"`); i >= 0 {
			rest := res.Body.String()[i+8:]
			return rest[:strings.Index(rest, `"`)]
		}
		return ""
	}
	fresh := "00000000-0000-4000-8000-0000000000f1"
	if _, err := pool.Exec(ctx, "INSERT INTO users(id,subject,name,role,status) VALUES($1,'fresh-subject','Fresh','student','commissioned')", fresh); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES('fresh-session',$1,'c',now()+interval '1 hour')", fresh); err != nil {
		t.Fatal(err)
	}

	// Non-admins are refused and nothing is deleted.
	for _, actor := range []string{MiaID, ManagerID} {
		if res := del(actor, fresh); res.Code != http.StatusForbidden || status(fresh) != "commissioned" {
			t.Fatalf("non-admin %s delete status=%d user=%s", actor, res.Code, status(fresh))
		}
	}
	// Unknown and malformed ids are 404.
	for _, id := range []string{"00000000-0000-4000-8000-0000000000ee", "not-an-id"} {
		if res := del(AdminID, id); res.Code != http.StatusNotFound {
			t.Fatalf("delete %q status=%d", id, res.Code)
		}
	}
	// Self-delete is refused.
	if res := del(AdminID, AdminID); res.Code != http.StatusConflict || code(res) != "self_delete" || status(AdminID) != "active" {
		t.Fatalf("self delete status=%d body=%s", res.Code, res.Body)
	}
	// An active user (here with contributions) must be disabled first.
	if res := del(AdminID, MiaID); res.Code != http.StatusConflict || code(res) != "active_user" || status(MiaID) != "active" {
		t.Fatalf("active user status=%d body=%s", res.Code, res.Body)
	}
	// A second active admin cannot be deleted either; only after being disabled.
	second := "00000000-0000-4000-8000-0000000000f2"
	if _, err := pool.Exec(ctx, "INSERT INTO users(id,subject,name,role,status) VALUES($1,'second-admin','Second','admin','active')", second); err != nil {
		t.Fatal(err)
	}
	if res := del(AdminID, second); res.Code != http.StatusConflict || code(res) != "active_user" {
		t.Fatalf("active admin status=%d body=%s", res.Code, res.Body)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET status='disabled' WHERE id=$1", second); err != nil {
		t.Fatal(err)
	}
	if res := del(AdminID, second); res.Code != http.StatusNoContent || status(second) != "deleted" {
		t.Fatalf("delete disabled admin status=%d body=%s", res.Code, res.Body)
	}

	// A commissioned user is deleted: sessions go, audit is written, the listing no longer shows them.
	if res := del(AdminID, fresh); res.Code != http.StatusNoContent || res.Body.Len() != 0 {
		t.Fatalf("delete status=%d body=%s", res.Code, res.Body)
	}
	if status(fresh) != "deleted" || listed(fresh) {
		t.Fatal("deleted user still active or listed")
	}
	var sessions, events int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM sessions WHERE user_id=$1", fresh).Scan(&sessions); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE action='user.deleted' AND entity_id=$1 AND actor_id=$2", fresh, AdminID).Scan(&events); err != nil {
		t.Fatal(err)
	}
	if sessions != 0 || events != 1 {
		t.Fatalf("sessions=%d audit events=%d", sessions, events)
	}
	// Repeating the delete is a 404, and a deleted user cannot be edited.
	if res := del(AdminID, fresh); res.Code != http.StatusNotFound {
		t.Fatalf("repeat delete status=%d", res.Code)
	}
	body := `{"name":"Zombie","role":"student","status":"active","cohort_member":true,"category_ids":[]}`
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/admin/users/"+fresh, body); res.Code != http.StatusNotFound || status(fresh) != "deleted" {
		t.Fatalf("edit of a deleted user status=%d", res.Code)
	}
}
