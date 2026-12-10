package portal

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func duoOptionsJSON(users ...string) string {
	parts := make([]string, len(users))
	for i, id := range users {
		parts[i] = fmt.Sprintf(`{"label":%q,"user_id":%q}`, "Person "+id[len(id)-1:], id)
	}
	return strings.Join(parts, ",")
}

func TestDuoDefinitionRules(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()
	post := func(body string, want int) Category {
		t.Helper()
		res := authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", body)
		if want != http.StatusCreated {
			if res.Code != want {
				t.Fatalf("status=%d want %d: %s", res.Code, want, res.Body)
			}
			return Category{}
		}
		return decodeCategory(t, res, want)
	}

	// Existing person polls are not Duo polls.
	if seeded := categoriesFor(t, app, AdminID)[pollPerson]; seeded.Duo || seeded.MaxChoices < 1 {
		t.Fatalf("seeded person poll: %+v", seeded)
	}
	var seededDuo bool
	if err := pool.QueryRow(ctx, "SELECT duo FROM categories WHERE id=$1", pollPerson).Scan(&seededDuo); err != nil || seededDuo {
		t.Fatalf("seeded duo column: %v %v", seededDuo, err)
	}

	// Only person polls can be Duo polls.
	post(`{"name":"X","description":"","kind":"proposal","duo":true,"options":[{"label":"A"},{"label":"B"}]}`, http.StatusBadRequest)
	post(`{"name":"X","description":"","kind":"idea","duo":true}`, http.StatusBadRequest)
	post(`{"name":"X","description":"","kind":"words","duo":true}`, http.StatusBadRequest)

	// Duo fixes max_choices at 2, whatever was sent.
	omitted := post(`{"name":"Duo","description":"","kind":"person","duo":true}`, http.StatusCreated)
	sent := post(`{"name":"Duo 5","description":"","kind":"person","duo":true,"max_choices":5}`, http.StatusCreated)
	for _, c := range []Category{omitted, sent} {
		var duo bool
		var max int
		if err := pool.QueryRow(ctx, "SELECT duo,max_choices FROM categories WHERE id=$1", c.ID).Scan(&duo, &max); err != nil || !c.Duo || c.MaxChoices != 2 || !duo || max != 2 {
			t.Fatalf("duo poll: api=%+v stored duo=%v max=%d err=%v", c, duo, max, err)
		}
	}
	plain := post(`{"name":"Einzeln","description":"","kind":"person","max_choices":3}`, http.StatusCreated)
	if plain.Duo || plain.MaxChoices != 3 {
		t.Fatalf("plain person poll: %+v", plain)
	}

	// An omitted value keeps the mode on edit; it can be switched off and on while a draft.
	path := "/api/v1/categories/" + omitted.ID
	patch := func(c Category, extra string) Category {
		t.Helper()
		return decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path, fmt.Sprintf(`{"name":"Duo","description":"","kind":"person","version":%d%s}`, c.Version, extra)), http.StatusOK)
	}
	edited := patch(omitted, "")
	if !edited.Duo || edited.MaxChoices != 2 {
		t.Fatalf("edit without duo changed the mode: %+v", edited)
	}
	edited = patch(edited, `,"duo":false,"max_choices":4`)
	if edited.Duo || edited.MaxChoices != 4 {
		t.Fatalf("switching Duo off: %+v", edited)
	}
	edited = patch(edited, `,"duo":true,"max_choices":4`)
	if !edited.Duo || edited.MaxChoices != 2 {
		t.Fatalf("switching Duo on did not force two choices: %+v", edited)
	}
	// Switching the kind away clears Duo; asking for both is rejected.
	proposal := `"name":"Duo","description":"","kind":"proposal","options":[{"label":"A"},{"label":"B"}]`
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path, fmt.Sprintf(`{%s,"duo":true,"version":%d}`, proposal, edited.Version)); res.Code != http.StatusBadRequest {
		t.Fatalf("proposal with duo: %d %s", res.Code, res.Body)
	}
	cleared := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path, fmt.Sprintf(`{%s,"version":%d}`, proposal, edited.Version)), http.StatusOK)
	var storedDuo bool
	if err := pool.QueryRow(ctx, "SELECT duo FROM categories WHERE id=$1", cleared.ID).Scan(&storedDuo); err != nil || cleared.Duo || storedDuo {
		t.Fatalf("kind switch kept duo: %+v stored=%v err=%v", cleared, storedDuo, err)
	}

	// The database refuses a Duo poll that is not a two-choice person poll.
	for _, sql := range []string{
		"UPDATE categories SET max_choices=3 WHERE id=$1",
		"UPDATE categories SET kind='proposal' WHERE id=$1",
	} {
		if _, err := pool.Exec(ctx, sql, sent.ID); err == nil {
			t.Errorf("%s was accepted for a duo poll", sql)
		}
	}

	// The definition is locked after publication.
	published := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Offen","description":"","kind":"person","duo":true,"publish":true}`), http.StatusCreated)
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+published.ID, fmt.Sprintf(`{"name":"Offen","description":"","kind":"person","duo":false,"version":%d}`, published.Version)); res.Code != http.StatusConflict {
		t.Fatalf("duo changed after publication: %d %s", res.Code, res.Body)
	}
}

type duoFixture struct {
	app  *App
	pool *pgxpool.Pool
	poll Category
	opt  map[string]string // user id -> option id
}

func newDuoFixture(t *testing.T, repeatable bool) duoFixture {
	t.Helper()
	app, pool := timelineApp(t)
	return openDuoPoll(t, app, pool, repeatable)
}

func openDuoPoll(t *testing.T, app *App, pool *pgxpool.Pool, repeatable bool) duoFixture {
	t.Helper()
	body := fmt.Sprintf(`{"name":"Traumpaar","description":"","kind":"person","duo":true,"all_people":false,"repeatable":%v,"options":[%s]}`, repeatable, duoOptionsJSON(MiaID, LeonID, ManagerID, AdminID))
	poll := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", body), http.StatusCreated)
	poll = decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories/"+poll.ID+"/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, poll.Version)), http.StatusOK)
	opt := map[string]string{}
	for _, o := range poll.Options {
		opt[*o.UserID] = o.ID
	}
	return duoFixture{app, pool, poll, opt}
}

func (f duoFixture) vote(t *testing.T, voter string, people []string, ballotID string, want int) {
	t.Helper()
	ids := make([]string, len(people))
	for i, p := range people {
		ids[i] = f.opt[p]
	}
	b, _ := json.Marshal(map[string]any{"option_ids": ids, "ballot_id": ballotID})
	if ballotID == "" {
		b, _ = json.Marshal(map[string]any{"option_ids": ids})
	}
	if res := authenticatedRequest(t, f.app, f.pool, voter, http.MethodPut, "/api/v1/categories/"+f.poll.ID+"/ballot", string(b)); res.Code != want {
		t.Fatalf("vote %v as %s: status=%d want %d: %s", people, voter, res.Code, want, res.Body)
	}
}

func (f duoFixture) results(t *testing.T) []PollResult {
	t.Helper()
	res := authenticatedRequest(t, f.app, f.pool, AdminID, http.MethodGet, "/api/v1/categories/"+f.poll.ID+"/results", "")
	if res.Code != http.StatusOK {
		t.Fatalf("results: %d %s", res.Code, res.Body)
	}
	var out []PollResult
	if err := json.Unmarshal(res.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (f duoFixture) pair(a, b string) string {
	ids := []string{f.opt[a], f.opt[b]}
	slices.Sort(ids)
	return strings.Join(ids, ",")
}

func TestDuoVoteNeedsExactlyTwoDifferentPeople(t *testing.T) {
	f := newDuoFixture(t, false)
	ctx := context.Background()
	f.vote(t, ManagerID, []string{MiaID}, "", http.StatusBadRequest)
	f.vote(t, ManagerID, []string{MiaID, LeonID, AdminID}, "", http.StatusBadRequest)
	// Own entry in the pair is refused unless self votes are allowed.
	f.vote(t, ManagerID, []string{ManagerID, MiaID}, "", http.StatusBadRequest)
	f.vote(t, ManagerID, []string{MiaID, MiaID}, "", http.StatusBadRequest)
	var n int
	if err := f.pool.QueryRow(ctx, "SELECT count(*) FROM ballots WHERE poll_id=$1", f.poll.ID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("rejected votes were stored: n=%d err=%v", n, err)
	}

	f.vote(t, ManagerID, []string{MiaID, LeonID}, "", http.StatusOK)
	var rows, ballots int
	if err := f.pool.QueryRow(ctx, "SELECT count(*),count(DISTINCT ballot_id) FROM ballots WHERE poll_id=$1 AND user_id=$2", f.poll.ID, ManagerID).Scan(&rows, &ballots); err != nil || rows != 2 || ballots != 1 {
		t.Fatalf("a pair is one ballot of two rows: rows=%d ballots=%d err=%v", rows, ballots, err)
	}
	// The viewer gets the pair back as its two option ids.
	mine, _ := listedCategory(t, f.app, f.pool, ManagerID, f.poll.ID)
	want := []string{f.opt[MiaID], f.opt[LeonID]}
	slices.Sort(want)
	if !slices.Equal(mine.MyOptionIDs, want) {
		t.Fatalf("my_option_ids=%v want %v", mine.MyOptionIDs, want)
	}
	// Non-repeatable: a new pair replaces the old one.
	f.vote(t, ManagerID, []string{LeonID, AdminID}, "", http.StatusOK)
	got := f.results(t)
	if len(got) != 1 || got[0].OptionID != f.pair(LeonID, AdminID) || got[0].Count != 1 {
		t.Fatalf("changed pair: %+v", got)
	}

	// With self votes allowed a voter may be part of the pair.
	own := decodeCategory(t, authenticatedRequest(t, f.app, f.pool, AdminID, http.MethodPost, "/api/v1/categories", fmt.Sprintf(`{"name":"Selbst","description":"","kind":"person","duo":true,"allow_self_vote":true,"all_people":false,"options":[%s],"publish":true}`, duoOptionsJSON(MiaID, LeonID))), http.StatusCreated)
	b, _ := json.Marshal(map[string]any{"option_ids": []string{own.Options[0].ID, own.Options[1].ID}})
	if res := authenticatedRequest(t, f.app, f.pool, MiaID, http.MethodPut, "/api/v1/categories/"+own.ID+"/ballot", string(b)); res.Code != http.StatusOK {
		t.Fatalf("self pair with allow_self_vote: %d %s", res.Code, res.Body)
	}
}

func TestDuoResultsCountUnorderedPairsOncePerVoter(t *testing.T) {
	f := newDuoFixture(t, false)
	f.vote(t, ManagerID, []string{MiaID, LeonID}, "", http.StatusOK)
	f.vote(t, AdminID, []string{LeonID, MiaID}, "", http.StatusOK)
	f.vote(t, MiaID, []string{LeonID, ManagerID}, "", http.StatusOK)
	got := f.results(t)
	if len(got) != 2 {
		t.Fatalf("results: %+v", got)
	}
	if got[0].OptionID != f.pair(MiaID, LeonID) || got[0].Count != 2 {
		t.Fatalf("A+B and B+A are one pair with two votes: %+v", got)
	}
	if got[1].OptionID != f.pair(LeonID, ManagerID) || got[1].Count != 1 {
		t.Fatalf("second pair: %+v", got)
	}
	for _, r := range got {
		if !strings.Contains(r.Label, " & ") {
			t.Fatalf("pair label: %q", r.Label)
		}
	}

	rep := newDuoFixture(t, true)
	first, second, other := ID(), ID(), ID()
	rep.vote(t, ManagerID, []string{MiaID, LeonID}, first, http.StatusOK)
	rep.vote(t, ManagerID, []string{LeonID, MiaID}, second, http.StatusOK)
	rep.vote(t, ManagerID, []string{LeonID, AdminID}, other, http.StatusOK)
	got = rep.results(t)
	counts := map[string]int{}
	for _, r := range got {
		counts[r.OptionID] = r.Count
	}
	if len(got) != 2 || counts[rep.pair(MiaID, LeonID)] != 1 || counts[rep.pair(LeonID, AdminID)] != 1 {
		t.Fatalf("a voter repeating a pair counts once: %+v", got)
	}
	rep.vote(t, AdminID, []string{MiaID, LeonID}, ID(), http.StatusOK)
	got = rep.results(t)
	if got[0].OptionID != rep.pair(MiaID, LeonID) || got[0].Count != 2 {
		t.Fatalf("distinct voters add up: %+v", got)
	}
}

func TestDuoErasedPersonLeavesNoPairInResults(t *testing.T) {
	f := newDuoFixture(t, false)
	ctx := context.Background()
	f.vote(t, ManagerID, []string{MiaID, LeonID}, "", http.StatusOK)
	f.vote(t, AdminID, []string{LeonID, MiaID}, "", http.StatusOK)
	f.vote(t, MiaID, []string{LeonID, ManagerID}, "", http.StatusOK)
	f.vote(t, LeonID, []string{ManagerID, AdminID}, "", http.StatusOK)
	if got := f.results(t); len(got) != 3 {
		t.Fatalf("before erasure: %+v", got)
	}

	var out bytes.Buffer
	if err := RunEraseCommand(ctx, f.pool, testStoreConfig(t), []string{"--id", MiaID, "--apply"}, &out); err != nil {
		t.Fatalf("erase: %v %s", err, out.String())
	}
	got := f.results(t)
	for _, r := range got {
		if strings.Contains(r.OptionID, f.opt[MiaID]) {
			t.Fatalf("a pair with the erased person remains: %+v", got)
		}
	}
	if len(got) != 1 || got[0].OptionID != f.pair(ManagerID, AdminID) || got[0].Count != 1 {
		t.Fatalf("only the pair without the erased person remains; the partners' lone halves never count: %+v", got)
	}
	// A voter whose pair named the erased person keeps no lone half: no ballot rows, and a free slate to vote again.
	for _, voter := range []string{ManagerID, AdminID} {
		var n int
		if err := f.pool.QueryRow(ctx, "SELECT count(*) FROM ballots WHERE poll_id=$1 AND user_id=$2", f.poll.ID, voter).Scan(&n); err != nil || n != 0 {
			t.Fatalf("voter %s keeps %d ballot rows after the erase: err=%v", voter, n, err)
		}
		if mine, _ := listedCategory(t, f.app, f.pool, voter, f.poll.ID); len(mine.MyOptionIDs) != 0 {
			t.Fatalf("voter %s still has my_option_ids=%v", voter, mine.MyOptionIDs)
		}
	}
}
