package portal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"testing"
)

func TestExactPersonPollDefinition(t *testing.T) {
	app, pool := timelineApp(t)
	const path = "/api/v1/categories"
	post := func(body string, want int) Category {
		t.Helper()
		r := authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path, body)
		if want == http.StatusCreated {
			return decodeCategory(t, r, want)
		}
		if r.Code != want {
			t.Fatalf("create category: got %d want %d: %s", r.Code, want, r.Body)
		}
		return Category{}
	}
	post(`{"name":"Paar","kind":"person","duo":true,"exact_choices":true}`, http.StatusBadRequest)
	post(`{"name":"Optionen","kind":"proposal","exact_choices":true,"options":[{"label":"A"},{"label":"B"}]}`, http.StatusBadRequest)
	legacy := post(`{"name":"Offen","kind":"person","max_choices":3,"publish":true}`, http.StatusCreated)
	if legacy.ExactChoices {
		t.Fatal("omitting exact_choices should keep a cap")
	}
	draft := post(`{"name":"Genau drei","kind":"person","exact_choices":true,"max_choices":3}`, http.StatusCreated)
	if !draft.ExactChoices || draft.MaxChoices != 3 {
		t.Fatalf("draft did not persist exact count: %+v", draft)
	}
	patch := func(draft Category, body string) Category {
		t.Helper()
		return decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path+"/"+draft.ID,
			fmt.Sprintf(`{"version":%d,%s}`, draft.Version, body)), http.StatusOK)
	}
	draft = patch(draft, `"name":"Genau drei","kind":"person"`)
	if !draft.ExactChoices || draft.MaxChoices != 3 {
		t.Fatalf("ordinary draft edit lost exact count: %+v", draft)
	}
	draft = patch(draft, `"name":"Pärchen","kind":"person","duo":true`)
	if draft.ExactChoices || !draft.Duo || draft.MaxChoices != 2 {
		t.Fatalf("switching to a pair failed to clear exact_choices: %+v", draft)
	}
	draft = patch(draft, `"name":"Genau zwei","kind":"person","duo":false,"exact_choices":true`)
	draft = patch(draft, `"name":"Optionen","kind":"proposal","options":[{"label":"A"},{"label":"B"}]`)
	if draft.ExactChoices {
		t.Fatal("switching away from person polls kept exact_choices")
	}
	if _, err := pool.Exec(context.Background(), "UPDATE categories SET exact_choices=true WHERE id=$1", draft.ID); err == nil {
		t.Fatal("database accepted exact_choices for a proposal poll")
	}
	r := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path+"/"+legacy.ID,
		fmt.Sprintf(`{"version":%d,"name":"Offen","kind":"person","exact_choices":true}`, legacy.Version))
	if r.Code != http.StatusConflict {
		t.Fatalf("published exact count changed: %d %s", r.Code, r.Body)
	}
}

func TestExactPersonPollPublicationRequiresEnoughOptions(t *testing.T) {
	app, pool := timelineApp(t)
	const path = "/api/v1/categories"
	body := fmt.Sprintf(`"name":"Zwei ohne Eigenstimme","kind":"person","exact_choices":true,"max_choices":2,"all_people":false,"options":[%s]`,
		duoOptionsJSON(MiaID, LeonID))
	r := authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path, "{"+body+`,"publish":true}`)
	if r.Code != http.StatusBadRequest {
		t.Fatalf("impossible definition published: %d %s", r.Code, r.Body)
	}
	var persisted bool
	if err := pool.QueryRow(context.Background(), "SELECT EXISTS(SELECT 1 FROM categories WHERE name='Zwei ohne Eigenstimme')").Scan(&persisted); err != nil || persisted {
		t.Fatalf("failed direct publication left a poll: exists=%v err=%v", persisted, err)
	}
	draft := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path, "{"+body+"}"), http.StatusCreated)
	r = authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path+"/"+draft.ID+"/status",
		fmt.Sprintf(`{"version":%d,"status":"open"}`, draft.Version))
	if r.Code != http.StatusBadRequest {
		t.Fatalf("impossible draft published: %d %s", r.Code, r.Body)
	}
	kept, _ := listedCategory(t, app, pool, AdminID, draft.ID)
	if kept.Status != "draft" || kept.Version != draft.Version || !reflect.DeepEqual(kept.Options, draft.Options) {
		t.Fatalf("failed draft publication changed the draft: %+v", kept)
	}
	open := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path,
		"{"+body+`,"allow_self_vote":true,"publish":true}`), http.StatusCreated)
	if open.Status != "open" || !open.ExactChoices {
		t.Fatalf("feasible exact poll not published: %+v", open)
	}
}

func TestExactPersonBallotsEnforceDistinctEligibleCount(t *testing.T) {
	app, pool := timelineApp(t)
	for _, mode := range []struct {
		name       string
		repeatable bool
		exact      bool
	}{
		{"exact", false, true},
		{"exact repeatable", true, true},
		{"legacy cap", false, false},
	} {
		t.Run(mode.name, func(t *testing.T) {
			body := fmt.Sprintf(`{"name":%q,"kind":"person","allow_self_vote":false,"all_people":false,"repeatable":%t,"exact_choices":%t,"max_choices":2,"options":[%s],"publish":true}`,
				mode.name, mode.repeatable, mode.exact, duoOptionsJSON(MiaID, LeonID, ManagerID, AdminID))
			poll := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", body), http.StatusCreated)
			optionIDs := make(map[string]string, len(poll.Options))
			for _, o := range poll.Options {
				optionIDs[*o.UserID] = o.ID
			}
			vote := func(people []string, ballotID string, want int) {
				t.Helper()
				ids := make([]string, len(people))
				for i, person := range people {
					ids[i] = optionIDs[person]
				}
				request := map[string]any{"option_ids": ids}
				if mode.repeatable {
					request["ballot_id"] = ballotID
				}
				b, err := json.Marshal(request)
				if err != nil {
					t.Fatal(err)
				}
				r := authenticatedRequest(t, app, pool, MiaID, http.MethodPut, "/api/v1/categories/"+poll.ID+"/ballot", string(b))
				if r.Code != want {
					t.Fatalf("vote for %v: got %d want %d: %s", people, r.Code, want, r.Body)
				}
			}
			entry := ID()
			if !mode.exact {
				vote([]string{LeonID}, entry, http.StatusOK)
				return
			}
			vote([]string{LeonID}, entry, http.StatusBadRequest)
			vote([]string{LeonID, AdminID}, entry, http.StatusOK)
			vote([]string{AdminID, LeonID}, entry, http.StatusOK)
			before, _ := listedCategory(t, app, pool, MiaID, poll.ID)
			vote([]string{ManagerID}, ID(), http.StatusBadRequest)
			vote([]string{LeonID, AdminID, ManagerID}, ID(), http.StatusBadRequest)
			vote([]string{AdminID, AdminID}, ID(), http.StatusBadRequest)
			vote([]string{MiaID, ManagerID}, ID(), http.StatusBadRequest)
			after, _ := listedCategory(t, app, pool, MiaID, poll.ID)
			if len(before.MyOptionIDs) != 2 || !reflect.DeepEqual(before.MyOptionIDs, after.MyOptionIDs) {
				t.Fatalf("a rejected ballot changed the stored vote: before=%v after=%v", before.MyOptionIDs, after.MyOptionIDs)
			}
			var ballots, history int
			if err := pool.QueryRow(context.Background(), `SELECT
				(SELECT count(*) FROM ballots WHERE poll_id=$1),
				(SELECT count(*) FROM ballot_audit WHERE poll_id=$1)`, poll.ID).Scan(&ballots, &history); err != nil || ballots != 2 || history != 2 {
				t.Fatalf("rejected votes or replay changed persistence: rows=%d history=%d err=%v", ballots, history, err)
			}
			vote([]string{AdminID, ManagerID}, ID(), http.StatusOK)
		})
	}
}
