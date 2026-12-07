package portal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func TestPhotoTagIsOptionalTrimmedCappedAndIdempotent(t *testing.T) {
	app, pool := timelineApp(t)
	category := createPhotoCategory(t, app, pool, boolPtr(true))
	data := testJPEG(t)
	create := func(key string, extra map[string]string) *httpResult {
		fields := map[string]string{"category_id": category.ID, "idempotency_key": key}
		for k, v := range extra {
			fields[k] = v
		}
		res := photoRequest(t, app, pool, MiaID, "/api/v1/submissions", fields, "pic.jpg", data)
		return &httpResult{res.Code, res.Body.String()}
	}
	if res := create("tag-none-000001", nil); res.code != 201 {
		t.Fatalf("no tag: %d %s", res.code, res.body)
	}
	var untagged Submission
	_ = json.Unmarshal([]byte(create("tag-none-000001", nil).body), &untagged)
	if untagged.Tag != "" {
		t.Fatalf("optional tag defaults to empty: %q", untagged.Tag)
	}
	if res := create("tag-blank-00001", map[string]string{"tag": "   "}); res.code != 201 {
		t.Fatalf("blank tag counts as none: %d %s", res.code, res.body)
	}
	res := create("tag-trim-000001", map[string]string{"tag": "  Mottowoche \n"})
	var tagged Submission
	if res.code != 201 || json.Unmarshal([]byte(res.body), &tagged) != nil || tagged.Tag != "Mottowoche" {
		t.Fatalf("trimmed tag: %d %s", res.code, res.body)
	}
	// The cap counts characters, not bytes.
	if res := create("tag-cap-0000001", map[string]string{"tag": strings.Repeat("ä", 60)}); res.code != 201 {
		t.Fatalf("60 characters: %d %s", res.code, res.body)
	}
	for name, tag := range map[string]string{"long": strings.Repeat("a", 61), "control": "Motto\x07woche"} {
		if res := create("tag-bad-"+name+"-01", map[string]string{"tag": tag}); res.code != 400 {
			t.Fatalf("%s tag: %d %s", name, res.code, res.body)
		}
	}
	if res := create("tag-trim-000001", map[string]string{"tag": "Mottowoche"}); res.code != 200 {
		t.Fatalf("same payload retry: %d %s", res.code, res.body)
	}
	if res := create("tag-trim-000001", map[string]string{"tag": "Abistreich"}); res.code != 409 {
		t.Fatalf("changed tag retry must conflict: %d %s", res.code, res.body)
	}
}

type httpResult struct {
	code int
	body string
}

func TestPhotoTagRejectedOutsidePhotoCollections(t *testing.T) {
	app, pool := timelineApp(t)
	text := categoryID(1)
	body := func(key, tag string) string {
		return fmt.Sprintf(`{"idempotency_key":%q,"category_id":%q,"title":"Idee","body":"Text","context":"","tag":%q}`, key, text, tag)
	}
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPost, "/api/v1/submissions", body("text-tag-000001", "Mottowoche")); res.Code != 400 {
		t.Fatalf("tag on a text collection: %d %s", res.Code, res.Body)
	}
	created := authenticatedRequest(t, app, pool, MiaID, http.MethodPost, "/api/v1/submissions", body("text-tag-000002", ""))
	sub := decodeSubmission(t, created)
	if sub.Tag != "" {
		t.Fatalf("text contribution carries tag %q", sub.Tag)
	}
	edit := fmt.Sprintf(`{"version":%d,"category_id":%q,"title":"Idee","body":"Text","context":"","tag":"Mottowoche"}`, sub.Version, text)
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/submissions/"+sub.ID, edit); res.Code != 400 {
		t.Fatalf("tag edit on a text collection: %d %s", res.Code, res.Body)
	}
	photo := createPhotoCategory(t, app, pool, boolPtr(true))
	fields := map[string]string{"category_id": text, "idempotency_key": "text-upload-tag-1", "tag": "Mottowoche", "title": "Idee"}
	if res := photoRequest(t, app, pool, MiaID, "/api/v1/submissions", fields, "pic.jpg", testJPEG(t)); res.Code != 400 {
		t.Fatalf("multipart tag on a text collection: %d %s", res.Code, res.Body)
	}
	// A photo batch cannot carry its tag into a text collection either: images never move there.
	batch := decodeSubmission(t, photoRequest(t, app, pool, MiaID, "/api/v1/submissions", map[string]string{"category_id": photo.ID, "idempotency_key": "photo-keep-tag-01", "tag": "Mottowoche"}, "pic.jpg", testJPEG(t)))
	move := fmt.Sprintf(`{"version":%d,"category_id":%q,"title":"x","body":"","context":""}`, batch.Version, text)
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/submissions/"+batch.ID, move); res.Code != 400 {
		t.Fatalf("photo batch into text collection: %d %s", res.Code, res.Body)
	}
}

func TestPhotoTagEditKeepsClearsAndEntersHistory(t *testing.T) {
	app, pool := timelineApp(t)
	category := createPhotoCategory(t, app, pool, boolPtr(true))
	sub := decodeSubmission(t, photoRequest(t, app, pool, MiaID, "/api/v1/submissions", map[string]string{"category_id": category.ID, "idempotency_key": "tag-history-0001", "tag": "Mottowoche"}, "pic.jpg", testJPEG(t)))
	path := "/api/v1/submissions/" + sub.ID
	patch := func(version int, extra string) *httpResult {
		res := authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, path, fmt.Sprintf(`{"version":%d,"category_id":%q,"title":%q,"body":"","context":""%s}`, version, category.ID, sub.Title, extra))
		return &httpResult{res.Code, res.Body.String()}
	}
	decode := func(res *httpResult) Submission {
		var s Submission
		if res.code != 200 || json.Unmarshal([]byte(res.body), &s) != nil {
			t.Fatalf("edit: %d %s", res.code, res.body)
		}
		return s
	}
	if s := decode(patch(1, "")); s.Tag != "Mottowoche" || s.Version != 2 {
		t.Fatalf("an edit without tag keeps it: %+v", s)
	}
	if res := patch(2, `,"tag":"`+strings.Repeat("x", 61)+`"`); res.code != 400 {
		t.Fatalf("overlong tag edit: %d %s", res.code, res.body)
	}
	if s := decode(patch(2, `,"tag":" Abistreich "`)); s.Tag != "Abistreich" || s.Version != 3 {
		t.Fatalf("tag change: %+v", s)
	}
	// Adding a photo keeps the tag in the new revision.
	added := decodeSubmission(t, photoRequest(t, app, pool, MiaID, path+"/attachments", map[string]string{"version": "3"}, "second.jpg", testJPEG(t)))
	if added.Tag != "Abistreich" || added.Version != 4 {
		t.Fatalf("upload keeps tag: %+v", added)
	}
	if s := decode(patch(4, `,"tag":""`)); s.Tag != "" {
		t.Fatalf("empty tag clears: %+v", s)
	}
	res := authenticatedRequest(t, app, pool, MiaID, http.MethodGet, path+"/revisions", "")
	var revisions []Revision
	if err := json.Unmarshal(res.Body.Bytes(), &revisions); err != nil || len(revisions) != 5 {
		t.Fatalf("history: %s err=%v", res.Body, err)
	}
	// Newest first: cleared, upload, changed, kept, created.
	for i, want := range []string{"", "Abistreich", "Abistreich", "Mottowoche", "Mottowoche"} {
		if revisions[i].Tag != want {
			t.Fatalf("revision %d tag %q, want %q", revisions[i].Version, revisions[i].Tag, want)
		}
	}
}

func TestPhotoTagsAreVisibleOnlyToAuthorAndEditors(t *testing.T) {
	app, pool := timelineApp(t)
	category := createPhotoCategory(t, app, pool, boolPtr(true))
	sub := decodeSubmission(t, photoRequest(t, app, pool, MiaID, "/api/v1/submissions", map[string]string{"category_id": category.ID, "idempotency_key": "tag-private-0001", "tag": "Nur Mia"}, "pic.jpg", testJPEG(t)))
	for _, path := range []string{"/api/v1/submissions/" + sub.ID, "/api/v1/submissions/" + sub.ID + "/revisions"} {
		if res := authenticatedRequest(t, app, pool, LeonID, http.MethodGet, path, ""); res.Code != 404 || strings.Contains(res.Body.String(), "Nur Mia") {
			t.Fatalf("another student reads %s: %d %s", path, res.Code, res.Body)
		}
	}
	res := authenticatedRequest(t, app, pool, LeonID, http.MethodGet, "/api/v1/submissions?category_id="+category.ID, "")
	if res.Code != 200 || strings.Contains(res.Body.String(), "Nur Mia") {
		t.Fatalf("another student's list: %d %s", res.Code, res.Body)
	}
	if own := authenticatedRequest(t, app, pool, MiaID, http.MethodGet, "/api/v1/submissions?category_id="+category.ID, ""); !strings.Contains(own.Body.String(), "Nur Mia") {
		t.Fatalf("author list lost the tag: %s", own.Body)
	}
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodGet, "/api/v1/submissions/"+sub.ID, ""); res.Code != 200 || !strings.Contains(res.Body.String(), "Nur Mia") {
		t.Fatalf("editor reads tag: %d %s", res.Code, res.Body)
	}
}

func TestMigration026GivesLegacyRowsNoTagAndCapsIt(t *testing.T) {
	pool, _ := migrateTo(t, "025_word_phrases.sql")
	ctx := context.Background()
	user, category, submission := ID(), ID(), ID()
	for _, statement := range []struct {
		query string
		args  []any
	}{
		{"INSERT INTO users(id,subject,name) VALUES($1,'legacy','Legacy author')", []any{user}},
		{"INSERT INTO categories(id,name,kind) VALUES($1,'Photos','photo')", []any{category}},
		{"INSERT INTO submissions(id,category_id,author_id,title,body,idempotency_key,request_hash) VALUES($1,$2,$3,'Legacy title','','legacy-key','original-hash')", []any{submission, category, user}},
		{"INSERT INTO revisions(id,submission_id,version,actor_id,title,body,context,status) VALUES($1,$2,1,$3,'Legacy title','','','pending')", []any{ID(), submission, user}},
	} {
		if _, err := pool.Exec(ctx, statement.query, statement.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var tag, revisionTag, title string
	if err := pool.QueryRow(ctx, "SELECT s.tag,r.tag,s.title FROM submissions s JOIN revisions r ON r.submission_id=s.id").Scan(&tag, &revisionTag, &title); err != nil || tag != "" || revisionTag != "" || title != "Legacy title" {
		t.Fatalf("legacy rows after 026: tag=%q revision=%q title=%q err=%v", tag, revisionTag, title, err)
	}
	if _, err := pool.Exec(ctx, "UPDATE submissions SET tag=$2 WHERE id=$1", submission, strings.Repeat("x", 61)); err == nil {
		t.Fatal("database accepted a tag over 60 characters")
	}
}
