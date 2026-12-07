package portal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestWordPhraseModePersistsValidatesVotesAndModerates(t *testing.T) {
	app, pool := timelineApp(t)
	ctx := context.Background()

	legacy := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Wörter","description":"","kind":"words"}`), http.StatusCreated)
	if legacy.AllowPhrases {
		t.Fatal("existing word mode did not default to false")
	}
	var storedMode bool
	if err := pool.QueryRow(ctx, "SELECT allow_phrases FROM categories WHERE id=$1", legacy.ID).Scan(&storedMode); err != nil || storedMode {
		t.Fatalf("default mode was not stored false: mode=%v err=%v", storedMode, err)
	}
	legacyPath := "/api/v1/categories/" + legacy.ID
	legacy = decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, legacyPath+"/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, legacy.Version)), http.StatusOK)
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPut, legacyPath+"/ballot", `{"words":["two words"]}`); res.Code != http.StatusBadRequest {
		t.Fatalf("word mode accepted a phrase: %d %s", res.Code, res.Body)
	}

	phrase := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Phrasen","description":"","kind":"words","allow_phrases":true,"max_choices":2}`), http.StatusCreated)
	if !phrase.AllowPhrases {
		t.Fatal("phrase mode was not returned after creation")
	}
	if err := pool.QueryRow(ctx, "SELECT allow_phrases FROM categories WHERE id=$1", phrase.ID).Scan(&storedMode); err != nil || !storedMode {
		t.Fatalf("phrase mode was not persisted: mode=%v err=%v", storedMode, err)
	}
	path := "/api/v1/categories/" + phrase.ID
	// An omitted setting preserves phrase mode on a draft definition edit.
	phrase = decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path, fmt.Sprintf(`{"name":"Phrasen aktualisiert","description":"","kind":"words","max_choices":2,"version":%d}`, phrase.Version)), http.StatusOK)
	if !phrase.AllowPhrases {
		t.Fatal("PATCH without allow_phrases reset an existing word phrase mode")
	}
	phrase = decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, path+"/status", fmt.Sprintf(`{"version":%d,"status":"open"}`, phrase.Version)), http.StatusOK)

	vote := func(actor, body string, want int) {
		t.Helper()
		if res := authenticatedRequest(t, app, pool, actor, http.MethodPut, path+"/ballot", body); res.Code != want {
			t.Fatalf("phrase vote status=%d want=%d: %s", res.Code, want, res.Body)
		}
	}
	vote(MiaID, `{"words":["  WIR, SIND Familie!  ","ÄPFEL"]}`, http.StatusOK)
	vote(LeonID, `{"words":["wir, sind familie!"]}`, http.StatusOK)
	listed, raw := listedCategory(t, app, pool, MiaID, phrase.ID)
	var modeField bool
	if err := json.Unmarshal(raw["allow_phrases"], &modeField); err != nil || !modeField || !listed.AllowPhrases {
		t.Fatalf("mode missing or false on category read: allow_phrases=%s category=%+v err=%v", raw["allow_phrases"], listed, err)
	}
	if len(listed.MyWords) != 2 || !slices.Contains(listed.MyWords, "wir, sind familie!") || !slices.Contains(listed.MyWords, "äpfel") || len(listed.Options) != 0 {
		t.Fatalf("phrase ballot was not normalized or own-only: %+v", listed)
	}
	managerView := categoriesFor(t, app, ManagerID)[phrase.ID]
	if !managerView.AllowPhrases || len(managerView.Options) != 0 || len(managerView.MyWords) != 0 {
		t.Fatalf("phrase mode exposed another voter's entries in a generic category read: %+v", managerView)
	}

	// The category definition locks on first open, including its text-entry mode.
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, path, fmt.Sprintf(`{"name":"Phrasen","description":"","kind":"words","max_choices":2,"allow_phrases":false,"version":%d}`, phrase.Version)); res.Code != http.StatusConflict {
		t.Fatalf("opened phrase definition changed: %d %s", res.Code, res.Body)
	}

	if _, err := pool.Exec(ctx, "UPDATE users SET category_ids=array_append(category_ids,$2::uuid) WHERE id=$1", ManagerID, phrase.ID); err != nil {
		t.Fatal(err)
	}
	var entries []WordEntry
	res := authenticatedRequest(t, app, pool, ManagerID, http.MethodGet, path+"/words", "")
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &entries) != nil {
		t.Fatalf("phrase moderation entries: %d %s", res.Code, res.Body)
	}
	var family WordEntry
	for _, entry := range entries {
		if entry.Word == "wir, sind familie!" {
			family = entry
		}
	}
	if family.OptionID == "" || family.Count != 2 {
		t.Fatalf("full phrase with comma was not kept as one tally entry: %+v", entries)
	}
	moderateBody, _ := json.Marshal(map[string]any{"version": family.Version, "label": "  GEMEINSAM, Stark!  ", "excluded": false})
	moderated := authenticatedRequest(t, app, pool, ManagerID, http.MethodPatch, path+"/words/"+family.OptionID, string(moderateBody))
	var moderatedEntry WordEntry
	if moderated.Code != http.StatusOK || json.Unmarshal(moderated.Body.Bytes(), &moderatedEntry) != nil {
		t.Fatalf("phrase moderation failed: %d %s", moderated.Code, moderated.Body)
	}
	if moderatedEntry.Word != "wir, sind familie!" || moderatedEntry.Label != "gemeinsam, stark!" || moderatedEntry.Count != 2 {
		t.Fatalf("phrase moderation changed the original or lost phrase normalization: %+v", moderatedEntry)
	}
	for _, label := range []string{strings.Repeat("😀", 65), "bad\nphrase"} {
		body, _ := json.Marshal(map[string]any{"version": moderatedEntry.Version, "label": label, "excluded": false})
		if res := authenticatedRequest(t, app, pool, ManagerID, http.MethodPatch, path+"/words/"+family.OptionID, string(body)); res.Code != http.StatusBadRequest {
			t.Fatalf("invalid moderation label accepted (%q): %d %s", label, res.Code, res.Body)
		}
	}

	for _, invalid := range []string{
		`{"words":["bad\nphrase"]}`,
		fmt.Sprintf(`{"words":[%q]}`, strings.Repeat("😀", 65)),
		`{"words":["one","two","three"]}`,
	} {
		vote(MiaID, invalid, http.StatusBadRequest)
	}
	// The cap is on entries, while phrase length counts Unicode codepoints (not bytes).
	longValid, _ := json.Marshal(map[string]any{"words": []string{strings.Repeat("😀", 64)}})
	vote(MiaID, string(longValid), http.StatusOK)
	if got := categoriesFor(t, app, MiaID)[phrase.ID].MyWords; len(got) != 1 || len([]rune(got[0])) != 64 {
		t.Fatalf("64-codepoint phrase was not stored intact: %q", got)
	}

	// A mode cannot be enabled on other kinds, and switching away from words clears it.
	switchPoll := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Umschaltbar","description":"","kind":"words","allow_phrases":true,"max_choices":2}`), http.StatusCreated)
	switchPath := "/api/v1/categories/" + switchPoll.ID
	proposal := `"kind":"proposal","max_choices":2,"options":[{"label":"A"},{"label":"B"}]`
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, switchPath, fmt.Sprintf(`{"name":"Umschaltbar","description":"",%s,"allow_phrases":true,"version":%d}`, proposal, switchPoll.Version)); res.Code != http.StatusBadRequest {
		t.Fatalf("phrase mode accepted for proposal poll: %d %s", res.Code, res.Body)
	}
	switchPoll = decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, switchPath, fmt.Sprintf(`{"name":"Umschaltbar","description":"",%s,"version":%d}`, proposal, switchPoll.Version)), http.StatusOK)
	if switchPoll.Kind != "proposal" || switchPoll.AllowPhrases {
		t.Fatalf("switching away from words did not reset phrase mode: %+v", switchPoll)
	}
	if err := pool.QueryRow(ctx, "SELECT allow_phrases FROM categories WHERE id=$1", switchPoll.ID).Scan(&storedMode); err != nil || storedMode {
		t.Fatalf("switched category retained phrase mode: mode=%v err=%v", storedMode, err)
	}
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Ungültig","description":"","kind":"idea","allow_phrases":true}`); res.Code != http.StatusBadRequest {
		t.Fatalf("phrase mode accepted for a contribution kind: %d %s", res.Code, res.Body)
	}
}
