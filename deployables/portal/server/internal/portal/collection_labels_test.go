package portal

import (
	"abizeitbetrug/server/migrations"
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Memory and idea collections carry a pill label and a placeholder; photo collections a Stichwort list.
// Each field belongs to its kinds only, survives edits that omit it and is dropped when the kind leaves
// its group.
func TestCollectionLabelsBelongToTheirKinds(t *testing.T) {
	app, pool := timelineApp(t)
	post := func(body string) Category {
		t.Helper()
		return decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", body), http.StatusCreated)
	}
	memory := post(`{"name":"Peinlichste Momente","description":"","kind":"memory","short_name":"  Peinlichster Moment ","prompt":"Der Moment, über den die Stufe heute noch lacht …"}`)
	if memory.ShortName != "Peinlichster Moment" || memory.Prompt != "Der Moment, über den die Stufe heute noch lacht …" || len(memory.PhotoTags) != 0 {
		t.Fatalf("memory labels: %+v", memory)
	}
	for _, body := range []string{
		`{"name":"Zitate","description":"","kind":"quote","short_name":"Zitat"}`,
		`{"name":"Fotos","description":"","kind":"photo","prompt":"Text"}`,
		`{"name":"Ideen","description":"","kind":"idea","photo_tags":["Mottowoche"]}`,
		`{"name":"Ideen","description":"","kind":"idea","short_name":"` + strings.Repeat("x", 61) + `"}`,
		`{"name":"Fotos","description":"","kind":"photo","photo_tags":["Mottowoche","  mottowoche "]}`,
		`{"name":"Fotos","description":"","kind":"photo","photo_tags":["  "]}`,
		`{"name":"Fotos","description":"","kind":"photo","photo_tags":["` + strings.Repeat("ä", 61) + `"]}`,
		`{"name":"Fotos","description":"","kind":"photo","photo_tags":["` + strings.Join(make([]string, 52), `x","`) + `"]}`,
	} {
		before := countRows(t, pool, "SELECT count(*) FROM categories")
		if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPost, "/api/v1/categories", body); res.Code != http.StatusBadRequest {
			t.Fatalf("invalid labels accepted %s: %d %s", body, res.Code, res.Body)
		}
		if countRows(t, pool, "SELECT count(*) FROM categories") != before {
			t.Fatalf("rejected collection persisted: %s", body)
		}
	}

	// An edit that omits the labels keeps them.
	edited := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+memory.ID, `{"version":1,"name":"Peinliche Momente","description":"","kind":"memory"}`), http.StatusOK)
	if edited.ShortName != memory.ShortName || edited.Prompt != memory.Prompt {
		t.Fatalf("omitted labels changed: %+v", edited)
	}
	// Moving to another contribution kind drops them; the database refuses labels on other kinds.
	quote := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+memory.ID, `{"version":2,"name":"Zitate","description":"","kind":"quote"}`), http.StatusOK)
	if quote.ShortName != "" || quote.Prompt != "" {
		t.Fatalf("labels kept after leaving memory: %+v", quote)
	}
	if _, err := pool.Exec(context.Background(), "UPDATE categories SET short_name='x' WHERE id=$1", quote.ID); err == nil {
		t.Fatal("database accepted a pill label on a quote collection")
	}

	photos := post(`{"name":"Fotos","description":"","kind":"photo","photo_tags":[" Abifahrt ","Mottowoche"]}`)
	if strings.Join(photos.PhotoTags, "|") != "Abifahrt|Mottowoche" {
		t.Fatalf("photo tags: %q", photos.PhotoTags)
	}
	kept := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+photos.ID, `{"version":1,"name":"Fotos","description":"","kind":"photo"}`), http.StatusOK)
	if strings.Join(kept.PhotoTags, "|") != "Abifahrt|Mottowoche" {
		t.Fatalf("omitted photo tags changed: %q", kept.PhotoTags)
	}
	cleared := decodeCategory(t, authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+photos.ID, `{"version":2,"name":"Fotos","description":"","kind":"photo","photo_tags":[]}`), http.StatusOK)
	if len(cleared.PhotoTags) != 0 {
		t.Fatalf("photo tags not cleared: %q", cleared.PhotoTags)
	}
	// Students read the labels (they pick by them) but cannot change them.
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/categories/"+photos.ID, `{"version":3,"name":"Fotos","description":"","kind":"photo","photo_tags":["Meins"]}`); res.Code != http.StatusForbidden {
		t.Fatalf("student edited photo tags: %d %s", res.Code, res.Body)
	}
}

// New photo batches carry a Stichwort; it is trimmed, versioned with the batch and never removed by an
// edit. Only photo batches have one. Memories and ideas need no title, a quote names its source.
func TestPhotoStichwortAndTitleRules(t *testing.T) {
	app, pool := timelineApp(t)
	category := createPhotoCategory(t, app, pool, boolPtr(true))
	data := testJPEG(t)
	fields := func(key, tag string) map[string]string {
		return map[string]string{"category_id": category.ID, "idempotency_key": key, "tag": tag}
	}
	for _, tag := range []string{"", "   ", strings.Repeat("ß", 61)} {
		before := countRows(t, pool, "SELECT count(*) FROM submissions")
		if res := photoRequest(t, app, pool, MiaID, "/api/v1/submissions", fields("tagless-photo-0001", tag), "pic.jpg", data); res.Code != http.StatusBadRequest {
			t.Fatalf("photo with Stichwort %q: %d %s", tag, res.Code, res.Body)
		}
		if countRows(t, pool, "SELECT count(*) FROM submissions") != before || countRows(t, pool, "SELECT count(*) FROM attachments") != 0 {
			t.Fatalf("rejected photo batch persisted (Stichwort %q)", tag)
		}
	}
	sub := decodeSubmission(t, photoRequest(t, app, pool, MiaID, "/api/v1/submissions", fields("tagged-photo-0001", "  Mottowoche "), "pic.jpg", data))
	if sub.Tag != "Mottowoche" {
		t.Fatalf("Stichwort not trimmed: %q", sub.Tag)
	}
	// An edit without a Stichwort keeps it; a new one replaces it and both are in the history.
	kept := decodeSubmission(t, authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/submissions/"+sub.ID, submissionJSON(map[string]any{"version": sub.Version, "category_id": category.ID, "title": sub.Title, "body": "", "context": "", "tag": ""})))
	if kept.Tag != "Mottowoche" {
		t.Fatalf("edit removed the Stichwort: %q", kept.Tag)
	}
	changed := decodeSubmission(t, authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/submissions/"+sub.ID, submissionJSON(map[string]any{"version": kept.Version, "category_id": category.ID, "title": sub.Title, "body": "", "context": "", "tag": "Abifahrt"})))
	if changed.Tag != "Abifahrt" {
		t.Fatalf("Stichwort not changed: %q", changed.Tag)
	}
	var history string
	if err := pool.QueryRow(context.Background(), "SELECT string_agg(tag,'|' ORDER BY version) FROM revisions WHERE submission_id=$1", sub.ID).Scan(&history); err != nil || history != "Mottowoche|Mottowoche|Abifahrt" {
		t.Fatalf("Stichwort history %q err=%v", history, err)
	}
	// Other kinds have no Stichwort.
	for i, category := range []string{categoryID(1), categoryID(2), categoryID(3)} {
		body := submissionJSON(map[string]any{"category_id": category, "idempotency_key": "tagged-text-000" + string(rune('1'+i)), "title": "Quelle", "body": "Text", "context": "", "tag": "Mottowoche"})
		if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPost, "/api/v1/submissions", body); res.Code != http.StatusBadRequest {
			t.Fatalf("Stichwort on kind %s: %d %s", category, res.Code, res.Body)
		}
	}
	// Memories and ideas need no title; a quote names who said it.
	for _, category := range []string{categoryID(1), categoryID(3)} {
		res := authenticatedRequest(t, app, pool, MiaID, http.MethodPost, "/api/v1/submissions", submissionJSON(map[string]any{"category_id": category, "idempotency_key": "untitled-" + category[len(category)-4:], "title": "", "body": "Nur Text", "context": ""}))
		if created := decodeSubmission(t, res); created.Title != "" || created.Body != "Nur Text" {
			t.Fatalf("untitled text: %+v", created)
		}
	}
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPost, "/api/v1/submissions", submissionJSON(map[string]any{"category_id": categoryID(2), "idempotency_key": "untitled-quote-0001", "title": "  ", "body": "Gesagt", "context": ""})); res.Code != http.StatusBadRequest {
		t.Fatalf("quote without source: %d %s", res.Code, res.Body)
	}
}

// Migration 025 only adds empty labels and Stichwörter: existing collections, batches and history keep
// every stored value.
func TestMigration025KeepsExistingRows(t *testing.T) {
	pool, _ := migrateTo(t, "024_no_guests.sql")
	ctx := context.Background()
	const (
		author = "50000000-0000-4000-8000-000000000003"
		photo  = "10000000-0000-4000-8000-000000000004"
		sub    = "20000000-0000-4000-8000-000000000001"
	)
	for _, query := range []string{
		"INSERT INTO users(id,subject,name,role,status,category_ids) VALUES ('" + author + "','author','Author','student','active','{}')",
		"INSERT INTO categories(id,name,description,kind,status) VALUES ('" + photo + "','Fotos','Alte Sammlung','photo','open')",
		"INSERT INTO submissions(id,category_id,author_id,title,body,context,status,version,idempotency_key,request_hash) VALUES ('" + sub + "','" + photo + "','" + author + "','Bootstour','','Tag 3','pending',2,'seed-00000001','saved-hash')",
		"INSERT INTO revisions(id,submission_id,version,actor_id,title,body,context,status) VALUES (gen_random_uuid(),'" + sub + "',1,'" + author + "','Boot','','','pending')",
	} {
		if _, err := pool.Exec(ctx, query); err != nil {
			t.Fatalf("prepare pre-025 records: %v", err)
		}
	}
	queries := []string{
		`SELECT jsonb_agg(to_jsonb(c))::text FROM categories c`,
		`SELECT jsonb_agg(to_jsonb(s))::text FROM submissions s`,
		`SELECT jsonb_agg(to_jsonb(r))::text FROM revisions r`,
	}
	// Every row as JSON, without the columns migration 025 adds (absent before, empty after).
	snapshot := func(query string) string {
		t.Helper()
		var data string
		if err := pool.QueryRow(ctx, "SELECT jsonb_agg(x-'short_name'-'prompt'-'photo_tags'-'tag')::text FROM (SELECT jsonb_array_elements(("+query+")::jsonb) x) e").Scan(&data); err != nil {
			t.Fatal(err)
		}
		return data
	}
	before := []string{snapshot(queries[0]), snapshot(queries[1]), snapshot(queries[2])}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	for i, query := range queries {
		if after := snapshot(query); after != before[i] {
			t.Fatalf("migration 025 changed existing rows (query %d): before %s after %s", i, before[i], after)
		}
	}
	var shortName, prompt, tag, revTag string
	var tags []string
	if err := pool.QueryRow(ctx, "SELECT c.short_name,c.prompt,c.photo_tags,s.tag,r.tag FROM categories c JOIN submissions s ON s.category_id=c.id JOIN revisions r ON r.submission_id=s.id").Scan(&shortName, &prompt, &tags, &tag, &revTag); err != nil {
		t.Fatal(err)
	}
	if shortName != "" || prompt != "" || len(tags) != 0 || tag != "" || revTag != "" {
		t.Fatalf("migration 021 defaults: %q %q %q %q %q", shortName, prompt, tags, tag, revTag)
	}
}

// Reminder emails are a per-collection opt-in: only bounded collections keep it, edits that omit it keep it,
// and on a published poll (whose definition is locked) a sparse request changes it without touching
// the deadline, the status or the options. Students cannot change it.
func TestCollectionReminderOptIn(t *testing.T) {
	app, pool := timelineApp(t)
	future := time.Now().Add(72 * time.Hour).UTC().Format(time.RFC3339)
	req := func(user, method, path, body string, status int) Category {
		t.Helper()
		return decodeCategory(t, authenticatedRequest(t, app, pool, user, method, path, body), status)
	}
	poll := req(AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Wer wird Lehrer?","description":"","kind":"proposal","ongoing":false,"closes_at":"`+future+`","email_reminders":true,"options":[{"label":"A"},{"label":"B"}]}`, http.StatusCreated)
	if !poll.EmailReminders {
		t.Fatalf("bounded poll lost its reminders: %+v", poll)
	}
	ongoing := req(AdminID, http.MethodPost, "/api/v1/categories", `{"name":"Zitate","description":"","kind":"quote","email_reminders":true}`, http.StatusCreated)
	if ongoing.EmailReminders {
		t.Fatal("ongoing collection stored reminders")
	}
	kept := req(AdminID, http.MethodPatch, "/api/v1/categories/"+poll.ID, `{"version":1,"name":"Wer wird Lehrerin?","description":"","kind":"proposal","options":[{"label":"A"},{"label":"B"}]}`, http.StatusOK)
	if !kept.EmailReminders {
		t.Fatal("edit without the flag dropped the reminders")
	}
	open := req(AdminID, http.MethodPost, "/api/v1/categories/"+poll.ID+"/status", `{"status":"open","version":2}`, http.StatusOK)
	if res := authenticatedRequest(t, app, pool, MiaID, http.MethodPatch, "/api/v1/categories/"+poll.ID, `{"version":3,"email_reminders":false}`); res.Code != http.StatusForbidden {
		t.Fatalf("student changed reminders: %d %s", res.Code, res.Body)
	}
	off := req(AdminID, http.MethodPatch, "/api/v1/categories/"+poll.ID, `{"version":3,"email_reminders":false}`, http.StatusOK)
	if off.EmailReminders || off.Status != "open" || !off.ClosesAt.Equal(*open.ClosesAt) || len(off.Options) != 2 || off.Name != "Wer wird Lehrerin?" {
		t.Fatalf("sparse reminder edit changed more than the flag: %+v", off)
	}
	if res := authenticatedRequest(t, app, pool, AdminID, http.MethodPatch, "/api/v1/categories/"+ongoing.ID, `{"version":1,"email_reminders":true}`); res.Code != http.StatusBadRequest {
		t.Fatalf("ongoing collection took reminders: %d %s", res.Code, res.Body)
	}
}

// The redesign's migrations first reached preview databases as 021 and 022, before dev's 021–024 existed there.
// Such a database must not run them again under their new numbers, and still gets dev's migrations.
func TestRenumberedRedesignMigrationsStayApplied(t *testing.T) {
	pool, _ := migrateTo(t, "020_ticket_assignees.sql")
	ctx := context.Background()
	for old, renamed := range map[string]string{"021_collection_labels_photo_tags.sql": "025_collection_labels_photo_tags.sql", "022_ticket_timeline.sql": "026_ticket_timeline.sql"} {
		sql, err := migrations.Files.ReadFile(renamed)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("%s: %v", renamed, err)
		}
		if _, err = pool.Exec(ctx, "INSERT INTO schema_migrations(version) VALUES($1)", old); err != nil {
			t.Fatal(err)
		}
	}
	// Running them twice would fail (columns and ticket_steps exist already).
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var versions []string
	if err := pool.QueryRow(ctx, "SELECT array_agg(version ORDER BY version) FROM schema_migrations WHERE version >= '021'").Scan(&versions); err != nil {
		t.Fatal(err)
	}
	want := "021_google_revoke.sql 022_user_lifecycle.sql 023_google_account_email.sql 024_no_guests.sql 025_collection_labels_photo_tags.sql 026_ticket_timeline.sql"
	if got := strings.Join(versions, " "); got != want {
		t.Fatalf("applied migrations %q, want %q", got, want)
	}
	if err := Migrate(ctx, pool); err != nil {
		t.Fatalf("second run: %v", err)
	}
}
