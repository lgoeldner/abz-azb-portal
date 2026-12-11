package portal

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
)

func TestWordCloudAndDuoFeatureOff(t *testing.T) {
	app, pool := timelineApp(t)
	create := func(a *App, body string, want int) {
		t.Helper()
		if res := authenticatedRequest(t, a, pool, AdminID, http.MethodPost, "/api/v1/categories", body); res.Code != want {
			t.Fatalf("create %s: %d %s", body, res.Code, res.Body)
		}
	}
	const words, duo = `{"name":"W","description":"","kind":"words","publish":true}`, `{"name":"D","description":"","kind":"person","duo":true,"publish":true}`
	create(app, words, 201)
	create(app, duo, 201)
	cfg := app.Config
	cfg.HideWordCloud, cfg.HideDuo = true, true
	off, err := New(context.Background(), cfg, pool)
	if err != nil {
		t.Fatal(err)
	}
	before := countRows(t, pool, "SELECT count(*) FROM categories")
	create(off, words, 400)
	create(off, duo, 400)
	if n := countRows(t, pool, "SELECT count(*) FROM categories"); n != before {
		t.Fatalf("rejected create persisted: %d -> %d", before, n)
	}
	create(off, `{"name":"P","description":"","kind":"person"}`, 201)
	for _, user := range []string{AdminID, MiaID} {
		for _, c := range categoriesFor(t, off, user) {
			if c.Kind == "words" || c.Duo {
				t.Fatalf("disabled poll listed: %+v", c)
			}
		}
	}
	var me Me
	res := authenticatedRequest(t, off, pool, MiaID, http.MethodGet, "/api/v1/me", "")
	if err = json.Unmarshal(res.Body.Bytes(), &me); err != nil || !me.HideWordCloud || !me.HideDuo {
		t.Fatalf("/me flags: %s", res.Body)
	}
}
