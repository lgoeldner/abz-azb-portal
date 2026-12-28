package portal

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
)

func TestPollDraftReviewAndDirectPublication(t *testing.T) {
	app, pool := timelineApp(t)
	const base = "/api/v1/categories"
	const definition = `"kind":"proposal","options":[{"label":"A"},{"label":"B"}]`
	draft := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, base, `{"name":"Shared draft",`+definition+`}`), http.StatusCreated)
	path := base + "/" + draft.ID
	if got, _ := listedCategory(t, app, pool, ManagerID, draft.ID); got.Status != "draft" || got.OpenedAt != nil {
		t.Fatal("unassigned editor did not see the shared draft")
	}
	if _, found := categoriesFor(t, app, MiaID)[draft.ID]; found {
		t.Fatal("student can discover an unpublished poll")
	}
	for _, req := range []struct {
		actor, method, path, body string
		want                      int
	}{
		{ManagerID, http.MethodPatch, path, fmt.Sprintf(`{"version":%d,"name":"Denied"}`, draft.Version), http.StatusForbidden},
		{ManagerID, http.MethodPost, path + "/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, draft.Version), http.StatusForbidden},
		{MiaID, http.MethodPut, path + "/ballot", fmt.Sprintf(`{"option_id":%q}`, draft.Options[0].ID), http.StatusNotFound},
		{AdminID, http.MethodPost, path + "/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, draft.Version-1), http.StatusConflict},
	} {
		if got := authenticatedRequest(t, app, pool, req.actor, req.method, req.path, req.body); got.Code != req.want {
			t.Fatalf("%s %s returned %d, want %d", req.method, req.path, got.Code, req.want)
		}
	}
	poll := decodeCategory(t, authenticatedRequest(t, app, pool, ManagerID, http.MethodPost, base, `{"name":"Immediate","publish":true,`+definition+`}`), http.StatusCreated)
	if poll.Status != "open" || poll.OpenedAt == nil || poll.Hidden {
		t.Fatalf("direct publication did not open a visible poll: %s", poll.Status)
	}
	listedCategory(t, app, pool, MiaID, poll.ID)
	path = base + "/" + poll.ID
	vote := fmt.Sprintf(`{"option_id":%q}`, poll.Options[0].ID)
	if got := authenticatedRequest(t, app, pool, MiaID, http.MethodPut, path+"/ballot", vote); got.Code != http.StatusOK {
		t.Fatalf("newly published poll rejected voting: %d", got.Code)
	}
	updated := decodeCategory(t, authenticatedRequest(t, app, pool, ManagerID, http.MethodPatch, path, fmt.Sprintf(`{"version":%d,"name":"New title","description":"New description"}`, poll.Version)), http.StatusOK)
	if updated.Name != "New title" || updated.Description != "New description" || updated.Status != "open" || updated.OpenedAt == nil || !updated.OpenedAt.Equal(*poll.OpenedAt) {
		t.Fatal("metadata edit failed to preserve the open lifecycle")
	}
	view, _ := listedCategory(t, app, pool, MiaID, poll.ID)
	if len(view.MyOptionIDs) != 1 || view.MyOptionIDs[0] != poll.Options[0].ID {
		t.Fatal("metadata edit changed the current ballot")
	}
}

func TestDirectPublicationRollsBackPollAndGrant(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	// Force publication itself to fail after the draft insert and creator grant.
	_, err := pool.Exec(ctx, `CREATE FUNCTION refuse_test_publication() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
		IF NEW.name = 'Forced publication failure' AND NEW.status = 'open' THEN
			RAISE EXCEPTION 'test publication failure';
		END IF;
		RETURN NEW;
	END;
	$$;
	CREATE TRIGGER refuse_test_publication BEFORE INSERT OR UPDATE ON categories
	FOR EACH ROW EXECUTE FUNCTION refuse_test_publication();`)
	if err != nil {
		t.Fatal(err)
	}
	var before, after []string
	if err := pool.QueryRow(ctx, "SELECT category_ids::text[] FROM users WHERE id=$1", ManagerID).Scan(&before); err != nil {
		t.Fatal(err)
	}
	res := authenticatedRequest(t, app, pool, ManagerID, http.MethodPost, "/api/v1/categories", `{"name":"Forced publication failure","publish":true,"kind":"proposal","options":[{"label":"A"},{"label":"B"}]}`)
	if res.Code < 400 {
		t.Fatalf("failed publication returned %d", res.Code)
	}
	var remains bool
	if err := pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM categories WHERE name='Forced publication failure'), category_ids::text[] FROM users WHERE id=$1", ManagerID).Scan(&remains, &after); err != nil {
		t.Fatal(err)
	}
	if remains || !slices.Equal(before, after) {
		t.Fatal("failed publication left a poll or changed the creator grants")
	}
}

func TestPollLifecycleMigrationPreservesLegacyRecords(t *testing.T) {
	pool, issuer := migrateTo(t, "026_photo_tags.sql")
	ctx := context.Background()
	if err := SeedWithIssuer(ctx, pool, "development", issuer); err != nil {
		t.Fatal(err)
	}
	draft, legacy, option, entry := ID(), ID(), ID(), ID()
	for _, id := range []string{draft, legacy} {
		if _, err := pool.Exec(ctx, `INSERT INTO categories(id,name,kind,status,opened_at,ongoing,closes_at,version)
			VALUES($1,'Legacy fixture','person','draft',CASE WHEN $1::uuid=$2::uuid THEN now()-interval '2 days' END,false,now()+interval '1 day',4)`, id, legacy); err != nil {
			t.Fatal(err)
		}
	}
	for _, statement := range []struct {
		query string
		args  []any
	}{
		{`UPDATE users SET category_ids=array_append(category_ids,$1::uuid) WHERE id=$2`, []any{legacy, ManagerID}},
		{`INSERT INTO poll_options(id,poll_id,user_id,label,position) VALUES($1,$2,$3,'Frozen roster label',0)`, []any{option, legacy, LeonID}},
	} {
		if _, err := pool.Exec(ctx, statement.query, statement.args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, "INSERT INTO ballots(poll_id,user_id,option_id,ballot_id) VALUES($1,$2,$3,$4)", legacy, MiaID, option, entry); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO ballot_audit(id,poll_id,user_id,option_id,ballot_id) VALUES($1,$2,$3,$4,$5)", ID(), legacy, MiaID, option, entry); err != nil {
		t.Fatal(err)
	}
	preserved := func() string {
		t.Helper()
		var result string
		if err := pool.QueryRow(ctx, `SELECT jsonb_build_object(
			'poll',to_jsonb(c)-'status'-'hidden'-'version'-'duo'-'exact_choices'-'needs_moderation',
			'options',(SELECT jsonb_agg(to_jsonb(o)) FROM poll_options o WHERE poll_id=c.id),
			'ballots',(SELECT jsonb_agg(to_jsonb(b)) FROM ballots b WHERE poll_id=c.id),
			'history',(SELECT jsonb_agg(to_jsonb(h)) FROM ballot_audit h WHERE poll_id=c.id),
			'grants',(SELECT category_ids FROM users WHERE id=$2)
		)::text FROM categories c WHERE id=$1`, legacy, ManagerID).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	before := preserved()
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	if preserved() != before {
		t.Fatal("migration changed legacy poll data beyond status and visibility")
	}
	var duo, exactChoices bool
	if err := pool.QueryRow(ctx, "SELECT duo,exact_choices FROM categories WHERE id=$1", legacy).Scan(&duo, &exactChoices); err != nil || duo || exactChoices {
		t.Fatalf("legacy person poll must retain capped selections: duo=%v exact_choices=%v err=%v", duo, exactChoices, err)
	}
	app := appForPool(t, pool, issuer)
	legacyPoll, _ := listedCategory(t, app, pool, ManagerID, legacy)
	neverPublished, _ := listedCategory(t, app, pool, ManagerID, draft)
	if legacyPoll.NeedsModeration || neverPublished.NeedsModeration {
		t.Fatal("legacy polls must not enter collection moderation")
	}
	if legacyPoll.Status != "closed" || !legacyPoll.Hidden || legacyPoll.Version != 5 || neverPublished.Status != "draft" || neverPublished.Hidden || neverPublished.Version != 4 || neverPublished.OpenedAt != nil {
		t.Fatal("migration did not distinguish hidden published polls from true drafts")
	}
}
