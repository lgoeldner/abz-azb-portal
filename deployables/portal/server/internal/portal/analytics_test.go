package portal

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

const analyticsPath = "/api/v1/admin/analytics"

func decodeAnalytics[T any](t *testing.T, res *httptest.ResponseRecorder) T {
	t.Helper()
	var result T
	if res.Code != http.StatusOK {
		t.Fatalf("analytics status %d: %s", res.Code, res.Body)
	}
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func TestAnalyticsMigrationWindowsAndPagination(t *testing.T) {
	ctx := context.Background()
	pool, issuer := migrateTo(t, "031_provision_gender.sql")
	if err := SeedWithIssuer(ctx, pool, "development", issuer); err != nil {
		t.Fatal(err)
	}
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(loc)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	firstDay := today.AddDate(0, 0, -6)
	old := today.AddDate(0, 0, -91)
	beforeWindow := firstDay.Add(-time.Microsecond)
	const insert = `
		INSERT INTO auth_sessions(user_id,token,expires_at,created_at,ip_address,user_agent)
		VALUES($1,$2,now()+interval '1 hour',$3,'192.0.2.111','analytics-client-secret')`
	// Most recent first and older sessions still present in Better Auth, plus an old legacy session.
	for i := 20; i >= 0; i-- {
		if _, err := pool.Exec(ctx, insert, MiaID, ID(), firstDay.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	for _, instant := range []time.Time{beforeWindow, old} {
		if _, err := pool.Exec(ctx, insert, MiaID, ID(), instant); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, insert, LeonID, ID(), firstDay); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, insert, ManagerID, ID(), old); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES('legacy-before-migration',$1,'csrf',now()+interval '1 hour')", DisabledID); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	app := appForPool(t, pool, issuer)
	token, csrf := sessionFor(t, app, AdminID)
	get := func(path string) *httptest.ResponseRecorder {
		return send(app, contractOperation{http.MethodGet, path}, token, csrf, "")
	}
	out := decodeAnalytics[Analytics](t, get(analyticsPath+"?days=7"))
	if out.TrackingStartedAt.IsZero() || out.TrackingStartedAt.Before(now) || len(out.Daily) != 7 {
		t.Fatalf("tracking start or window: %v, %d days", out.TrackingStartedAt, len(out.Daily))
	}
	if out.Daily[0] != (AnalyticsDay{firstDay.Format("2006-01-02"), 22, 2}) ||
		out.Daily[1] != (AnalyticsDay{firstDay.AddDate(0, 0, 1).Format("2006-01-02"), 0, 0}) ||
		out.Daily[6] != (AnalyticsDay{today.Format("2006-01-02"), 1, 1}) {
		t.Fatalf("Berlin daily series lost a boundary, empty day or distinct person: %+v", out.Daily)
	}
	people := map[string]AnalyticsPerson{}
	for _, row := range out.People {
		people[row.UserID] = row
	}
	mia := people[MiaID]
	latest := firstDay.Add(20 * time.Second)
	if mia.SignInCount != 21 || mia.FirstSignInAt == nil || !mia.FirstSignInAt.Equal(old) ||
		mia.LastSignInAt == nil || !mia.LastSignInAt.Equal(latest) || mia.CreatedAt.IsZero() {
		t.Fatalf("backfilled Mia summary: %+v", mia)
	}
	if disabled := people[DisabledID]; disabled.Status != "disabled" || disabled.FirstSignInAt != nil || disabled.LastSignInAt != nil || disabled.SignInCount != 0 {
		t.Fatalf("legacy session guessed a creation time: %+v", disabled)
	}
	if manager := people[ManagerID]; manager.SignInCount != 0 || manager.LastSignInAt == nil || !manager.LastSignInAt.Equal(old) {
		t.Fatalf("out-of-retention backfill lost latest sign-in: %+v", manager)
	}

	path := analyticsPath + "/sign-ins?user_id=" + MiaID
	page1 := decodeAnalytics[AnalyticsSignIns](t, get(path+"&days=7"))
	page2 := decodeAnalytics[AnalyticsSignIns](t, get(path+"&days=7&page=2"))
	page3 := decodeAnalytics[AnalyticsSignIns](t, get(path+"&days=7&page=3"))
	if !page1.HasMore || len(page1.Timestamps) != 20 || page2.HasMore || len(page2.Timestamps) != 1 ||
		!page2.Timestamps[0].Equal(firstDay) || page3.HasMore || page3.Timestamps == nil || len(page3.Timestamps) != 0 {
		t.Fatalf("timestamp pages: %+v %+v %+v", page1, page2, page3)
	}
	for i, instant := range page1.Timestamps {
		if !instant.Equal(latest.Add(-time.Duration(i) * time.Second)) {
			t.Fatalf("page 1 order: timestamp %d is %v", i, instant)
		}
	}
	for _, days := range []int{30, 90} {
		out = decodeAnalytics[Analytics](t, get(fmt.Sprintf("%s?days=%d", analyticsPath, days)))
		if len(out.Daily) != days || out.Daily[days-8].SignIns != 1 {
			t.Fatalf("days=%d: %d daily entries or preceding day lost its one sign-in", days, len(out.Daily))
		}
	}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	repeated := get(analyticsPath)
	for _, secret := range []string{"192.0.2.111", "analytics-client-secret", "login_email", "example.test", "token"} {
		if strings.Contains(repeated.Body.String(), secret) {
			t.Fatalf("analytics returned a private auth field: %q", secret)
		}
	}
	if defaultWindow := decodeAnalytics[Analytics](t, repeated); len(defaultWindow.Daily) != 30 || !defaultWindow.TrackingStartedAt.Equal(out.TrackingStartedAt) {
		t.Fatalf("default window or tracking start changed after migration: %+v", defaultWindow)
	}
	for _, path := range []string{analyticsPath + "?days=31", analyticsPath + "?days=", analyticsPath + "/sign-ins", path + "&page=0", path + "&page=9999999999999999999999", path + "&days=31"} {
		if res := get(path); res.Code != http.StatusBadRequest {
			t.Fatalf("invalid query %q: %d", path, res.Code)
		}
	}
}

func TestAnalyticsSignInLifecycle(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	assertRetained := func(id string, wantDetails, wantSummary int) {
		t.Helper()
		var details, summary int
		err := pool.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM analytics_sign_ins WHERE user_id=$1),
			(SELECT count(*) FROM analytics_sign_in_summary WHERE user_id=$1)`, id).Scan(&details, &summary)
		if err != nil || details != wantDetails || summary != wantSummary {
			t.Fatalf("retention for %s: %d details, %d summary, %v", id, details, summary, err)
		}
	}
	const legacySession = "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'test-csrf',now()+interval '1 hour')"
	exec(legacySession, "active-test", MiaID)
	exec(legacySession+" ON CONFLICT DO NOTHING", "active-test", MiaID)
	exec(legacySession, "disabled-test", DisabledID)
	exec(legacySession, "commissioned-test", PendingID)
	exec("UPDATE sessions SET expires_at=now()+interval '1 day' WHERE user_id=$1", MiaID)
	exec("DELETE FROM sessions WHERE user_id=$1", MiaID)
	assertRetained(MiaID, 1, 1)
	assertRetained(DisabledID, 1, 1)
	assertRetained(PendingID, 0, 0)

	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, legacySession, "rollback-test", MiaID); err != nil {
		t.Fatal(err)
	}
	// While the sign-in is uncommitted, a concurrent lifecycle update cannot
	// tombstone the user before the detail and summary are written.
	_, err = pool.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE NOWAIT", MiaID)
	var lockError *pgconn.PgError
	if !errors.As(err, &lockError) || lockError.Code != "55P03" {
		t.Fatalf("session issuance did not synchronize with lifecycle changes: %v", err)
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	assertRetained(MiaID, 1, 1)

	exec(`INSERT INTO auth_sessions(user_id,token,expires_at,created_at)
		VALUES ($1,'old-better-auth',now()-interval '89 days',portal_analytics_day_start(90)),
		       ($1,'last-retained-better-auth',now()-interval '88 days',portal_analytics_day_start(89))`, MiaID)
	exec("DELETE FROM auth_sessions WHERE user_id=$1", MiaID)
	assertRetained(MiaID, 3, 1)
	if err := app.pruneSignIns(ctx); err != nil {
		t.Fatal(err)
	}
	assertRetained(MiaID, 2, 1)
	var keptFirst bool
	if err := pool.QueryRow(ctx, "SELECT first_sign_in_at=portal_analytics_day_start(90) FROM analytics_sign_in_summary WHERE user_id=$1", MiaID).Scan(&keptFirst); err != nil || !keptFirst {
		t.Fatalf("pruning lost the first known sign-in: %v", err)
	}
	// Someone whose every timestamp expired still has both lifetime dates.
	exec("INSERT INTO auth_sessions(user_id,token,expires_at,created_at) VALUES ($1,'only-old',now()-interval '89 days',portal_analytics_day_start(90))", LeonID)
	if err := app.pruneSignIns(ctx); err != nil {
		t.Fatal(err)
	}
	assertRetained(LeonID, 0, 1)

	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodDelete, "/api/v1/admin/users/"+DisabledID, ""); res.Code != http.StatusNoContent {
		t.Fatalf("web delete: %d %s", res.Code, res.Body)
	}
	if err := RunEraseCommand(ctx, pool, app.Config, []string{"--id", MiaID, "--apply"}, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	exec(legacySession, "late-test", DisabledID)
	for _, deleted := range []string{MiaID, DisabledID} {
		assertRetained(deleted, 0, 0)
		if res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, analyticsPath+"/sign-ins?user_id="+deleted, ""); res.Code != http.StatusNotFound {
			t.Fatalf("deleted detail: %d", res.Code)
		}
	}
	assertRetained(LeonID, 0, 1)
	res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, analyticsPath, "")
	decodeAnalytics[Analytics](t, res)
	for _, deleted := range []string{MiaID, DisabledID} {
		if strings.Contains(res.Body.String(), deleted) {
			t.Fatalf("deleted user %s still appears in analytics", deleted)
		}
	}
}

func TestAnalyticsParticipationOnlyReportsLatestCurrentVotes(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	do := func(id, method, path, body string) *httptest.ResponseRecorder {
		return authenticatedRequest(t, app, pool, id, method, path, body)
	}
	duo := openDuoPoll(t, app, pool, true)
	first, latest := ID(), ID()
	duo.vote(t, MiaID, []string{LeonID, ManagerID}, first, http.StatusOK)
	duo.vote(t, MiaID, []string{LeonID, AdminID}, latest, http.StatusOK)
	duo.vote(t, MiaID, []string{LeonID, AdminID}, latest, http.StatusOK)
	if _, err := pool.Exec(ctx, "UPDATE ballots SET created_at=now()-interval '1 day' WHERE ballot_id=$1", first); err != nil {
		t.Fatal(err)
	}
	hidden := fmt.Sprintf(`{"version":%d,"hidden":true}`, duo.poll.Version)
	decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories/"+duo.poll.ID+"/status", hidden), http.StatusOK)

	words := decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Wörter","kind":"words","publish":true}`), http.StatusCreated)
	vote := func(id, poll, body string) {
		t.Helper()
		if res := do(id, http.MethodPut, "/api/v1/categories/"+poll+"/ballot", body); res.Code != http.StatusOK {
			t.Fatalf("vote: %d %s", res.Code, res.Body)
		}
	}
	vote(LeonID, words.ID, `{"words":["geheimauswahl","zweiteauswahl"]}`)
	closed := fmt.Sprintf(`{"version":%d,"status":"closed"}`, words.Version)
	decodeCategory(t, do(AdminID, http.MethodPost, "/api/v1/categories/"+words.ID+"/status", closed), http.StatusOK)
	if _, err := pool.Exec(ctx, "UPDATE users SET status='disabled' WHERE id=$1", LeonID); err != nil {
		t.Fatal(err)
	}

	proposal := pollID(1)
	vote(MiaID, proposal, `{"option_id":"40000000-0000-4000-8000-000000000101"}`)
	vote(MiaID, proposal, `{"option_id":"40000000-0000-4000-8000-000000000102"}`)
	if _, err := pool.Exec(ctx, "UPDATE categories SET ongoing=false,closes_at=now()-interval '1 minute' WHERE id=$1", proposal); err != nil {
		t.Fatal(err)
	}

	res := do(AdminID, http.MethodGet, analyticsPath+"/participation", "")
	out := decodeAnalytics[AnalyticsParticipation](t, res)
	for _, private := range []string{"geheimauswahl", "zweiteauswahl", "40000000-0000-4000-8000-000000000102", "option_id", "ballot_id", first, latest} {
		if strings.Contains(res.Body.String(), private) {
			t.Fatalf("participation leaked ballot field %q", private)
		}
	}
	polls := map[string]AnalyticsPoll{}
	for _, poll := range out.Polls {
		polls[poll.ID] = poll
	}
	if _, ok := polls[pollID(3)]; ok {
		t.Fatal("draft poll included")
	}
	if _, ok := polls[categoryID(1)]; ok {
		t.Fatal("contribution included")
	}
	if p := polls[duo.poll.ID]; !p.Hidden || p.Status != "open" || polls[proposal].Status != "expired" || polls[words.ID].Status != "closed" {
		t.Fatalf("published poll statuses: %+v", out.Polls)
	}
	wantVoters := map[string]string{duo.poll.ID: MiaID, proposal: MiaID, words.ID: LeonID}
	for _, vote := range out.Votes {
		if wantVoters[vote.PollID] != vote.UserID {
			t.Fatalf("duplicate or unrelated vote: %+v", vote)
		}
		delete(wantVoters, vote.PollID)
		var want time.Time
		if err := pool.QueryRow(ctx, "SELECT max(created_at) FROM ballots WHERE user_id=$1 AND poll_id=$2", vote.UserID, vote.PollID).Scan(&want); err != nil || !vote.LastVotedAt.Equal(want) {
			t.Fatalf("latest current vote: got %v want %v (%v)", vote.LastVotedAt, want, err)
		}
	}
	if len(wantVoters) != 0 {
		t.Fatalf("missing participation: %+v", wantVoters)
	}
	app.Config.HideWordCloud = true
	app.Config.HideDuo = true
	filtered := decodeAnalytics[AnalyticsParticipation](t, do(AdminID, http.MethodGet, analyticsPath+"/participation", ""))
	for _, poll := range filtered.Polls {
		if poll.ID == words.ID || poll.ID == duo.poll.ID {
			t.Fatalf("feature-disabled poll returned: %+v", poll)
		}
	}
	if len(filtered.Votes) != 1 || filtered.Votes[0].PollID != proposal {
		t.Fatalf("feature-disabled votes returned: %+v", filtered.Votes)
	}
}

func TestAnalyticsRequiresAdminConsent(t *testing.T) {
	app, pool := timelineApp(t)
	token, csrf := sessionFor(t, app, AdminID)
	if _, err := pool.Exec(context.Background(), "DELETE FROM consents WHERE user_id=$1", AdminID); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{analyticsPath, analyticsPath + "/sign-ins?user_id=" + MiaID, analyticsPath + "/participation"} {
		res := send(app, contractOperation{http.MethodGet, path}, token, csrf, "")
		if res.Code != http.StatusForbidden || errorCode(res) != "consent_required" {
			t.Fatalf("%s without consent: %d %s", path, res.Code, res.Body)
		}
	}
}
