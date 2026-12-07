package portal

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const submissionCols = "s.id::text,s.category_id::text,s.author_id::text,u.name,s.title,s.body,s.context,s.tag,s.status,s.version,s.created_at,s.updated_at"

func scanSubmission(row pgx.Row) (Submission, error) {
	s := Submission{Attachments: []Attachment{}}
	e := row.Scan(&s.ID, &s.CategoryID, &s.AuthorID, &s.AuthorName, &s.Title, &s.Body, &s.Context, &s.Tag, &s.Status, &s.Version, &s.CreatedAt, &s.UpdatedAt)
	return s, e
}
func loadSubmission(ctx context.Context, db DB, id string, lock bool) (Submission, error) {
	if !validID(id) {
		return Submission{}, missing()
	}
	q := "SELECT " + submissionCols + " FROM submissions s JOIN users u ON u.id=s.author_id WHERE s.id=$1"
	if lock {
		q += " FOR UPDATE OF s"
	}
	s, e := scanSubmission(db.QueryRow(ctx, q, id))
	if e != nil {
		return s, e
	}
	rows, e := db.Query(ctx, "SELECT id::text,filename,mime_type,size_bytes,caption FROM attachments WHERE submission_id=$1 AND NOT deleted ORDER BY created_at,id", id)
	if e != nil {
		return s, e
	}
	defer rows.Close()
	for rows.Next() {
		var a Attachment
		if e = rows.Scan(&a.ID, &a.Filename, &a.MimeType, &a.SizeBytes, &a.Caption); e != nil {
			return s, e
		}
		a.URL = "/api/v1/attachments/" + a.ID
		a.PreviewURL = a.URL + "/preview"
		s.Attachments = append(s.Attachments, a)
	}
	return s, rows.Err()
}
func readable(ctx context.Context, db DB, id string, u User) (Submission, error) {
	s, e := loadSubmission(ctx, db, id, false)
	if e != nil {
		return s, e
	}
	if !canRead(u, s) {
		return s, missing()
	}
	return s, nil
}
func (a *App) listSubmissions(w http.ResponseWriter, r *http.Request) error {
	u := current(r)
	q := r.URL.Query()
	cat, status, search := q.Get("category_id"), q.Get("status"), q.Get("q")
	if cat != "" && !validID(cat) {
		return bad("Ungültige Kategorie.")
	}
	if status != "" && !validSubmissionStatus(status) {
		return bad("Ungültiger Status.")
	}
	if len(search) > 200 {
		return bad("Suchtext zu lang.")
	}
	rows, e := a.DB.Query(r.Context(), "SELECT s.id::text FROM submissions s JOIN users u ON u.id=s.author_id WHERE ($1 OR s.author_id=$2::uuid) AND ($3='' OR s.category_id::text=$3) AND ($4='' OR s.status=$4) AND ($5='' OR s.title ILIKE '%'||$5||'%' OR s.body ILIKE '%'||$5||'%' OR u.name ILIKE '%'||$5||'%') ORDER BY s.updated_at DESC,s.id", editor(u), u.ID, cat, status, search)
	if e != nil {
		return e
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if e = rows.Scan(&id); e != nil {
			rows.Close()
			return e
		}
		ids = append(ids, id)
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return e
	}
	out := []Submission{}
	for _, id := range ids {
		s, e := loadSubmission(r.Context(), a.DB, id, false)
		if e != nil {
			return e
		}
		out = append(out, s)
	}
	jsonOut(w, 200, out)
	return nil
}
func (a *App) getSubmission(w http.ResponseWriter, r *http.Request) error {
	s, e := readable(r.Context(), a.DB, r.PathValue("id"), current(r))
	if e != nil {
		return e
	}
	jsonOut(w, 200, s)
	return nil
}

type submissionInput struct {
	Version        int    `json:"version"`
	CategoryID     string `json:"category_id"`
	Title          string `json:"title"`
	Body           string `json:"body"`
	Context        string `json:"context"`
	IdempotencyKey string `json:"idempotency_key"`
	// Stichwort of a photo batch. Nil on edit keeps the stored one; an empty tag on create is dropped so retries hash as before.
	Tag *string `json:"tag,omitempty"`
}

const maxTagRunes = 60

// normalizeTag trims the optional Stichwort and checks its shape. Which collections accept one is decided once the kind is known.
func normalizeTag(in *submissionInput) error {
	if in.Tag == nil {
		return nil
	}
	tag := strings.TrimSpace(*in.Tag)
	if utf8.RuneCountInString(tag) > maxTagRunes || strings.ContainsFunc(tag, unicode.IsControl) {
		return bad("Ein Stichwort darf höchstens 60 Zeichen lang sein und keine Steuerzeichen enthalten.")
	}
	in.Tag = &tag
	return nil
}

func validateSubmission(in submissionInput) error {
	if !validID(in.CategoryID) {
		return bad("Kategorie erforderlich.")
	}
	if strings.TrimSpace(in.Title) == "" || utf8.RuneCountInString(in.Title) > 300 || len(in.Body) > 100000 || len(in.Context) > 10000 {
		return bad("Titel erforderlich (max. 300 Zeichen); Text oder Kontext zu lang.")
	}
	return nil
}

const steckbriefTitle = "Steckbrief"

var steckbriefKey = regexp.MustCompile(`^[a-z0-9_]{1,40}$`)

// validateSteckbriefBody checks only the shape of a Steckbrief body (JSON object of string to string); the question list lives in the frontend template.
func validateSteckbriefBody(body string) error {
	d := json.NewDecoder(strings.NewReader(body))
	var answers map[string]*string
	if e := d.Decode(&answers); e != nil || answers == nil || d.Decode(&json.RawMessage{}) != io.EOF || len(answers) > 60 {
		return bad("Ein Steckbrief besteht aus höchstens 60 Antworten als JSON-Objekt aus Text.")
	}
	for k, v := range answers {
		if !steckbriefKey.MatchString(k) || v == nil || utf8.RuneCountInString(*v) > 2000 {
			return bad("Ungültige Steckbrief-Antwort (Schlüssel a-z, 0-9, _; Antwort höchstens 2000 Zeichen).")
		}
	}
	return nil
}

// normalizeSteckbrief forces title and context of a Steckbrief submission and validates its body shape.
// A category's kind cannot change to or from steckbrief, so the answer holds for the later transaction.
func normalizeSteckbrief(ctx context.Context, db DB, in *submissionInput) (bool, error) {
	if !validID(in.CategoryID) {
		return false, nil
	}
	var kind string
	if e := db.QueryRow(ctx, "SELECT kind FROM categories WHERE id=$1", in.CategoryID).Scan(&kind); e != nil && !errors.Is(e, pgx.ErrNoRows) {
		return false, e
	}
	if kind != "steckbrief" {
		return false, nil
	}
	in.Title, in.Context = steckbriefTitle, ""
	return true, validateSteckbriefBody(in.Body)
}

// Serialize one author's creates and category changes before taking row locks.
func lockSubmissionAuthor(ctx context.Context, tx pgx.Tx, authorID string) error {
	_, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", authorID)
	return err
}

func (a *App) createSubmission(w http.ResponseWriter, r *http.Request) error {
	var in submissionInput
	var upload *imageUpload
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType == "multipart/form-data" {
		select {
		case a.imageSlots <- struct{}{}:
			defer func() { <-a.imageSlots }()
		case <-r.Context().Done():
			return r.Context().Err()
		}
		image, e := readImageUpload(w, r, "category_id", "title", "body", "context", "idempotency_key", "caption", "tag")
		if e != nil {
			return e
		}
		upload = &image
		in = submissionInput{CategoryID: r.FormValue("category_id"), Title: r.FormValue("title"), Body: r.FormValue("body"), Context: r.FormValue("context"), IdempotencyKey: r.FormValue("idempotency_key")}
		if _, sent := r.MultipartForm.Value["tag"]; sent {
			tag := r.FormValue("tag")
			in.Tag = &tag
		}
		if strings.TrimSpace(in.Title) == "" {
			in.Title = image.Filename
		}
	} else if e := decode(w, r, &in); e != nil {
		return e
	}
	steckbrief, e := normalizeSteckbrief(r.Context(), a.DB, &in)
	if e != nil {
		return e
	}
	if steckbrief && upload != nil {
		return bad("Ein Steckbrief wird ohne Bild angelegt; Bilder folgen danach.")
	}
	if e := validateSubmission(in); e != nil {
		return e
	}
	if e := normalizeTag(&in); e != nil {
		return e
	}
	if in.Tag != nil && *in.Tag == "" {
		in.Tag = nil // no Stichwort: the request hashes like one without the field
	}
	if len(in.IdempotencyKey) < 8 || len(in.IdempotencyKey) > 200 {
		return bad("Idempotenzschlüssel erforderlich (8–200 Zeichen).")
	}
	u := current(r)
	payload, _ := json.Marshal(in)
	hash := digest(string(payload))
	if upload != nil {
		imagePayload, _ := json.Marshal([]string{hash, upload.Filename, upload.Caption, digest(string(upload.Data))})
		hash = digest(string(imagePayload))
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if e = lockSubmissionAuthor(r.Context(), tx, u.ID); e != nil {
		return e
	}
	var existingID, originalHash string
	e = tx.QueryRow(r.Context(), "SELECT id::text,request_hash FROM submissions WHERE author_id=$1 AND idempotency_key=$2", u.ID, in.IdempotencyKey).Scan(&existingID, &originalHash)
	if e == nil {
		if hash != originalHash {
			return conflict()
		}
		s, e := loadSubmission(r.Context(), tx, existingID, false)
		if e != nil {
			return e
		}
		if e = tx.Commit(r.Context()); e != nil {
			return e
		}
		jsonOut(w, http.StatusOK, s)
		return nil
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		return e
	}
	if e = checkContributionCategory(r.Context(), tx, in.CategoryID, u.ID, "", true); e != nil {
		return e
	}
	var kind string
	if e = tx.QueryRow(r.Context(), "SELECT kind FROM categories WHERE id=$1", in.CategoryID).Scan(&kind); e != nil {
		return e
	}
	if kind == "photo" {
		if upload == nil || in.Body != "" {
			return bad("Fotobeiträge benötigen ein Bild und dürfen keinen Beitragstext enthalten.")
		}
	} else if upload != nil {
		return bad("Dieser Upload ist nur für Fotosammlungen vorgesehen.")
	}
	stichwort := ""
	if in.Tag != nil {
		if kind != "photo" {
			return bad("Ein Stichwort ist nur für Fotosammlungen vorgesehen.")
		}
		stichwort = *in.Tag
	}
	id := ID()
	tag, e := tx.Exec(r.Context(), "INSERT INTO submissions(id,category_id,author_id,title,body,context,tag,idempotency_key,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(author_id,idempotency_key) DO NOTHING", id, in.CategoryID, u.ID, strings.TrimSpace(in.Title), in.Body, in.Context, stichwort, in.IdempotencyKey, hash)
	if e != nil {
		return e
	}
	if tag.RowsAffected() == 0 {
		var originalHash string
		if e = tx.QueryRow(r.Context(), "SELECT id::text,request_hash FROM submissions WHERE author_id=$1 AND idempotency_key=$2", u.ID, in.IdempotencyKey).Scan(&id, &originalHash); e != nil {
			return e
		}
		if hash != originalHash {
			return conflict()
		}
	}
	if tag.RowsAffected() > 0 && upload != nil {
		if e = a.storeImage(r.Context(), tx, id, *upload); e != nil {
			return e
		}
	}
	s, e := loadSubmission(r.Context(), tx, id, false)
	if e != nil {
		return e
	}
	if tag.RowsAffected() > 0 {
		if e = snapshot(r.Context(), tx, u, s); e != nil {
			return e
		}
		if e = audit(r.Context(), tx, u, "submission.created", id); e != nil {
			return e
		}
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	code := 200
	if tag.RowsAffected() > 0 {
		code = 201
	}
	jsonOut(w, code, s)
	return nil
}
func (a *App) editSubmission(w http.ResponseWriter, r *http.Request) error {
	var in submissionInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	if _, e := normalizeSteckbrief(r.Context(), a.DB, &in); e != nil {
		return e
	}
	if e := validateSubmission(in); e != nil {
		return e
	}
	if e := normalizeTag(&in); e != nil {
		return e
	}
	u := current(r)
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if e = lockSubmissionAuthor(r.Context(), tx, u.ID); e != nil {
		return e
	}
	s, e := loadSubmission(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if !canRead(u, s) {
		return missing()
	}
	if !canMutate(u, s) {
		return forbidden()
	}
	if s.Version != in.Version {
		return conflict()
	}
	if e = checkContributionCategory(r.Context(), tx, in.CategoryID, s.AuthorID, s.ID, in.CategoryID != s.CategoryID); e != nil {
		return e
	}
	if in.CategoryID != s.CategoryID && !(u.ID == s.AuthorID && s.Status == "pending") && !canEdit(u, in.CategoryID) {
		return forbidden()
	}
	var kind string
	if e = tx.QueryRow(r.Context(), "SELECT kind FROM categories WHERE id=$1 FOR SHARE", in.CategoryID).Scan(&kind); e != nil {
		return e
	}
	if in.CategoryID != s.CategoryID {
		var from string
		if e = tx.QueryRow(r.Context(), "SELECT kind FROM categories WHERE id=$1", s.CategoryID).Scan(&from); e != nil {
			return e
		}
		if from == "steckbrief" || kind == "steckbrief" {
			return bad("Steckbriefe können nicht in andere Abstimmungen verschoben werden.")
		}
	}
	if in.CategoryID != s.CategoryID && len(s.Attachments) > 0 && kind != "photo" {
		return bad("Beiträge mit Bildern können nur in Fotosammlungen verschoben werden.")
	}
	if kind == "photo" && (in.Body != "" || in.CategoryID != s.CategoryID && len(s.Attachments) == 0) {
		return bad("Fotobeiträge benötigen ein Bild und dürfen keinen Beitragstext enthalten.")
	}
	// Omitted keeps the Stichwort within photo collections; other collections never hold one.
	stichwort := s.Tag
	if in.Tag != nil {
		stichwort = *in.Tag
	}
	if kind != "photo" {
		if stichwort != "" && in.Tag != nil {
			return bad("Ein Stichwort ist nur für Fotosammlungen vorgesehen.")
		}
		stichwort = ""
	}
	_, e = tx.Exec(r.Context(), "UPDATE submissions SET category_id=$2,title=$3,body=$4,context=$5,tag=$6,version=version+1,updated_at=now() WHERE id=$1", s.ID, in.CategoryID, strings.TrimSpace(in.Title), in.Body, in.Context, stichwort)
	if e != nil {
		return e
	}
	return a.finishSubmission(w, r, tx, u, s.ID, "submission.edited")
}
func validSubmissionStatus(s string) bool {
	return s == "pending" || s == "accepted" || s == "rejected" || s == "withdrawn"
}
func allowedTransition(u User, s Submission, next string) bool {
	if s.AuthorID == u.ID && s.Status == "pending" && next == "withdrawn" {
		return true
	}
	if !canEdit(u, s.CategoryID) {
		return false
	}
	return s.Status == "pending" && (next == "accepted" || next == "rejected") || s.Status != "pending" && next == "pending"
}
func (a *App) statusSubmission(w http.ResponseWriter, r *http.Request) error {
	var in StatusInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	if !validSubmissionStatus(in.Status) {
		return bad("Ungültiger Status.")
	}
	u := current(r)
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	s, e := loadSubmission(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if !canRead(u, s) {
		return missing()
	}
	if !(s.AuthorID == u.ID || canEdit(u, s.CategoryID)) {
		return forbidden()
	}
	if s.Version != in.Version || !allowedTransition(u, s, in.Status) {
		return conflict()
	}
	if _, e = tx.Exec(r.Context(), "UPDATE submissions SET status=$2,version=version+1,updated_at=now() WHERE id=$1", s.ID, in.Status); e != nil {
		return e
	}
	return a.finishSubmission(w, r, tx, u, s.ID, "submission.status."+in.Status)
}
func (a *App) finishSubmission(w http.ResponseWriter, r *http.Request, tx pgx.Tx, u User, id, action string) error {
	s, e := loadSubmission(r.Context(), tx, id, false)
	if e != nil {
		return e
	}
	if e = snapshot(r.Context(), tx, u, s); e != nil {
		return e
	}
	if e = audit(r.Context(), tx, u, action, id); e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, 200, s)
	return nil
}
func (a *App) revisions(w http.ResponseWriter, r *http.Request) error {
	s, e := readable(r.Context(), a.DB, r.PathValue("id"), current(r))
	if e != nil {
		return e
	}
	rows, e := a.DB.Query(r.Context(), "SELECT r.id::text,r.version,u.name,r.title,r.body,r.context,r.tag,r.status,r.created_at,r.attachments FROM revisions r JOIN users u ON u.id=r.actor_id WHERE r.submission_id=$1 ORDER BY r.version DESC", s.ID)
	if e != nil {
		return e
	}
	defer rows.Close()
	out := []Revision{}
	for rows.Next() {
		var v Revision
		if e = rows.Scan(&v.ID, &v.Version, &v.ActorName, &v.Title, &v.Body, &v.Context, &v.Tag, &v.Status, &v.CreatedAt, &v.Attachments); e != nil {
			return e
		}
		out = append(out, v)
	}
	if e = rows.Err(); e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}
func (a *App) corrections(w http.ResponseWriter, r *http.Request) error {
	s, e := readable(r.Context(), a.DB, r.PathValue("id"), current(r))
	if e != nil {
		return e
	}
	rows, e := a.DB.Query(r.Context(), "SELECT c.id::text,c.submission_id::text,u.name,c.body,c.created_at,c.resolved FROM corrections c JOIN users u ON u.id=c.author_id WHERE c.submission_id=$1 ORDER BY c.created_at", s.ID)
	if e != nil {
		return e
	}
	defer rows.Close()
	out := []Correction{}
	for rows.Next() {
		var c Correction
		if e = rows.Scan(&c.ID, &c.SubmissionID, &c.AuthorName, &c.Body, &c.CreatedAt, &c.Resolved); e != nil {
			return e
		}
		out = append(out, c)
	}
	if e = rows.Err(); e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}
func (a *App) addCorrection(w http.ResponseWriter, r *http.Request) error {
	var in CommentInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	if strings.TrimSpace(in.Body) == "" || len(in.Body) > 10000 {
		return bad("Korrekturtext erforderlich (max. 10000 Zeichen).")
	}
	u := current(r)
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	s, e := loadSubmission(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if !canRead(u, s) {
		return missing()
	}
	if !canEdit(u, s.CategoryID) {
		if s.AuthorID != u.ID {
			return forbidden()
		}
		if s.Status == "pending" {
			return conflict()
		}
	}
	c := Correction{ID: ID(), SubmissionID: s.ID, AuthorName: u.Name, Body: in.Body}
	e = tx.QueryRow(r.Context(), "INSERT INTO corrections(id,submission_id,author_id,body) VALUES($1,$2,$3,$4) RETURNING created_at", c.ID, s.ID, u.ID, c.Body).Scan(&c.CreatedAt)
	if e != nil {
		return e
	}
	if e = audit(r.Context(), tx, u, "correction.created", s.ID); e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, 201, c)
	return nil
}
func (a *App) resolveCorrection(w http.ResponseWriter, r *http.Request) error {
	u := current(r)
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	s, e := loadSubmission(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if !canRead(u, s) {
		return missing()
	}
	if !canEdit(u, s.CategoryID) {
		return forbidden()
	}
	id := r.PathValue("correctionID")
	if !validID(id) {
		return missing()
	}
	var c Correction
	e = tx.QueryRow(r.Context(), "UPDATE corrections SET resolved=true WHERE id=$1 AND submission_id=$2 RETURNING id::text,submission_id::text,(SELECT name FROM users WHERE id=author_id),body,created_at,resolved", id, s.ID).Scan(&c.ID, &c.SubmissionID, &c.AuthorName, &c.Body, &c.CreatedAt, &c.Resolved)
	if e != nil {
		return e
	}
	if e = audit(r.Context(), tx, u, "correction.resolved", s.ID); e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, 200, c)
	return nil
}
