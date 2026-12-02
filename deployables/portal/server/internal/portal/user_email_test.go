package portal

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

// The sign-in address is shown to the person themselves and to admins only: the admin list carries everyone's,
// /me carries your own, and the routes other people can read about you never do.
func TestUserEmailVisibleToSelfAndAdminsOnly(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "UPDATE users SET login_email='mia@example.test' WHERE id=$1", MiaID); err != nil {
		t.Fatal(err)
	}
	res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, "/api/v1/admin/users", "")
	var users []User
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &users) != nil {
		t.Fatalf("list users: %d %s", res.Code, res.Body)
	}
	found := false
	for _, u := range users {
		if u.ID == MiaID {
			found = u.Email == "mia@example.test"
		}
	}
	if !found {
		t.Fatalf("admin list misses Mia's address: %s", res.Body)
	}
	res = authenticatedRequest(t, app, pool, MiaID, http.MethodGet, "/api/v1/me", "")
	var me Me
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &me) != nil || me.User.Email != "mia@example.test" {
		t.Fatalf("own address on /me: %d %s", res.Code, res.Body)
	}
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodGet, "/api/v1/admin/users", ""); res.Code != http.StatusForbidden {
		t.Fatalf("student reads the user list: %d", res.Code)
	}
	for _, path := range []string{"/api/v1/roster", "/api/v1/tickets/people"} {
		res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, path, "")
		if res.Code == http.StatusOK && json.Valid(res.Body.Bytes()) && containsBytes(res.Body.Bytes(), "mia@example.test") {
			t.Fatalf("%s leaks a sign-in address: %s", path, res.Body)
		}
	}
}

func containsBytes(b []byte, s string) bool { return strings.Contains(string(b), s) }
