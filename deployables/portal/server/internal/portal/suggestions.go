package portal

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const suggestionSelect = `SELECT s.id::text,s.target_id::text,t.name,s.author_id::text,a.name,s.question,s.body,s.status,s.version,s.created_at
 FROM steckbrief_suggestions s JOIN users t ON t.id=s.target_id JOIN users a ON a.id=s.author_id`

func scanSuggestion(row scanner) (Suggestion, error) {
	var s Suggestion
	err := row.Scan(&s.ID, &s.TargetID, &s.TargetName, &s.AuthorID, &s.AuthorName, &s.Question, &s.Body, &s.Status, &s.Version, &s.CreatedAt)
	return s, err
}

// Every endpoint shares the kind/feature/visibility gate. Closed collections remain readable.
func (a *App) suggestionCategory(ctx context.Context, db DB, id string, u User, lock bool) (Category, error) {
	if a.Config.HideSteckbrief || !validID(id) {
		return Category{}, missing()
	}
	q := "SELECT " + categoryCols + " FROM categories WHERE id=$1"
	if lock {
		q += " FOR SHARE"
	}
	c, err := scanCategory(db.QueryRow(ctx, q, id, u.ID))
	if err != nil {
		return c, err
	}
	if c.Kind != "steckbrief" || (!editor(u) && (c.Hidden || c.Status == "draft")) {
		return Category{}, missing()
	}
	return c, nil
}

// Identity changes and deletion use the same lock. Reload grants after acquiring it,
// so a request authenticated before a role change cannot retain its old permissions.
func suggestionActor(ctx context.Context, tx pgx.Tx, id string) (User, error) {
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(74120984)"); err != nil {
		return User{}, err
	}
	u, err := scanUser(tx.QueryRow(ctx, "SELECT "+userCols+" FROM users WHERE id=$1 FOR SHARE", id))
	if err != nil {
		return u, err
	}
	if !u.Active() {
		return User{}, forbidden()
	}
	return u, nil
}

func (a *App) suggestions(w http.ResponseWriter, r *http.Request) error {
	ctx, u := r.Context(), current(r)
	tx, err := a.DB.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	c, err := a.suggestionCategory(ctx, tx, r.PathValue("id"), u, false)
	if err != nil {
		return err
	}
	out := SuggestionDirectory{People: []SuggestionPerson{}, Mine: []Suggestion{}, Decisions: []Suggestion{}}
	// Project exactly one answer out of the own submission. CASE avoids casting old
	// malformed bodies; non-string answers and withdrawn submissions expose nothing.
	rows, err := tx.Query(ctx, `SELECT u.id::text,u.name,COALESCE(CASE WHEN pg_input_is_valid(sub.body,'jsonb') THEN
 CASE WHEN jsonb_typeof(sub.body::jsonb->'leistungskurs')='string' THEN sub.body::jsonb->>'leistungskurs' END END,'')
 FROM users u LEFT JOIN LATERAL (SELECT body FROM submissions
 WHERE author_id=u.id AND category_id=$1 AND status<>'withdrawn' ORDER BY created_at DESC,id DESC LIMIT 1) sub ON true
 WHERE u.status<>'deleted' AND u.erased_at IS NULL ORDER BY u.name,u.id`, c.ID)
	if err != nil {
		return err
	}
	people := map[string]int{}
	for rows.Next() {
		p := SuggestionPerson{Contributors: []string{}}
		if err = rows.Scan(&p.ID, &p.Name, &p.LK); err != nil {
			rows.Close()
			return err
		}
		lk := []rune(strings.TrimSpace(p.LK))
		if len(lk) > 60 {
			lk = lk[:60]
		}
		p.LK = string(lk)
		if editor(u) && p.ID != u.ID {
			zero := 0
			p.Pending = &zero
		}
		people[p.ID] = len(out.People)
		out.People = append(out.People, p)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	// Only names are public to the cohort, regardless of workflow status. Deduplicate
	// by displayed name so neither IDs nor the number of texts become observable.
	rows, err = tx.Query(ctx, `SELECT DISTINCT s.target_id::text,a.name FROM steckbrief_suggestions s
 JOIN users a ON a.id=s.author_id WHERE s.category_id=$1 ORDER BY s.target_id::text,a.name`, c.ID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var target, name string
		if err = rows.Scan(&target, &name); err != nil {
			rows.Close()
			return err
		}
		if i, ok := people[target]; ok {
			out.People[i].Contributors = append(out.People[i].Contributors, name)
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if editor(u) {
		rows, err = tx.Query(ctx, "SELECT target_id::text,count(*)::int FROM steckbrief_suggestions WHERE category_id=$1 AND status='pending' AND author_id<>$2 GROUP BY target_id", c.ID, u.ID)
		if err != nil {
			return err
		}
		for rows.Next() {
			var target string
			var n int
			if err = rows.Scan(&target, &n); err != nil {
				rows.Close()
				return err
			}
			if i, ok := people[target]; ok && out.People[i].Pending != nil {
				*out.People[i].Pending = n
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
	}
	rows, err = tx.Query(ctx, suggestionSelect+" WHERE s.category_id=$1 AND (s.author_id=$2 OR (s.target_id=$2 AND s.status='referred')) ORDER BY s.created_at,s.id", c.ID, u.ID)
	if err != nil {
		return err
	}
	for rows.Next() {
		s, scanErr := scanSuggestion(rows)
		if scanErr != nil {
			rows.Close()
			return scanErr
		}
		if s.AuthorID == u.ID {
			out.Mine = append(out.Mine, s)
		} else {
			out.Decisions = append(out.Decisions, s)
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	jsonOut(w, 200, out)
	return nil
}

func (a *App) reviewSuggestions(w http.ResponseWriter, r *http.Request) error {
	u := current(r)
	if _, err := a.suggestionCategory(r.Context(), a.DB, r.PathValue("id"), u, false); err != nil {
		return err
	}
	if !editor(u) {
		return forbidden()
	}
	target := r.URL.Query().Get("target_id")
	if !validID(target) {
		return bad("Eine gültige Person ist erforderlich.")
	}
	if strings.EqualFold(target, u.ID) {
		return forbidden()
	}
	rows, err := a.DB.Query(r.Context(), suggestionSelect+" WHERE s.category_id=$1 AND s.target_id=$2 ORDER BY s.created_at,s.id", r.PathValue("id"), target)
	if err != nil {
		return err
	}
	defer rows.Close()
	out := []Suggestion{}
	for rows.Next() {
		s, err := scanSuggestion(rows)
		if err != nil {
			return err
		}
		out = append(out, s)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	jsonOut(w, 200, out)
	return nil
}

func (a *App) createSuggestion(w http.ResponseWriter, r *http.Request) error {
	if a.Config.HideSteckbrief {
		return missing()
	}
	var in SuggestionInput
	if err := decode(w, r, &in); err != nil {
		return err
	}
	if !validID(in.IdempotencyKey) || !validID(in.TargetID) {
		return bad("Vorschlag: gültige Person und Anfrage-ID erforderlich.")
	}
	if err := normalizeSuggestionAnswers(in.Answers); err != nil {
		return err
	}
	in.TargetID, in.IdempotencyKey = strings.ToLower(in.TargetID), strings.ToLower(in.IdempotencyKey)
	ctx := r.Context()
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	u, err := suggestionActor(ctx, tx, current(r).ID)
	if err != nil {
		return err
	}
	c, err := a.suggestionCategory(ctx, tx, r.PathValue("id"), u, true)
	if err != nil {
		return err
	}
	if in.TargetID == u.ID {
		return bad("Vorschläge sind nur für andere Personen möglich.")
	}
	canonical, err := json.Marshal(in.Answers)
	if err != nil {
		return err
	}
	hash := digest(c.ID + "\x00" + in.TargetID + "\x00" + string(canonical))
	var originalHash string
	err = tx.QueryRow(ctx, "SELECT request_hash FROM steckbrief_suggestions WHERE author_id=$1 AND idempotency_key=$2 LIMIT 1", u.ID, in.IdempotencyKey).Scan(&originalHash)
	if err == nil {
		if originalHash != hash {
			return conflict()
		}
		return finishSuggestionBatch(w, r, tx, u.ID, in.IdempotencyKey)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if c.Hidden || c.Status != "open" {
		return conflict()
	}
	var targetStatus string
	if err = tx.QueryRow(ctx, "SELECT status FROM users WHERE id=$1 AND erased_at IS NULL FOR SHARE", in.TargetID).Scan(&targetStatus); err != nil {
		return err
	}
	if targetStatus == "deleted" {
		return missing()
	}
	for _, answer := range in.Answers {
		id := ID()
		if _, err = tx.Exec(ctx, "INSERT INTO steckbrief_suggestions(id,category_id,target_id,author_id,question,body,idempotency_key,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)", id, c.ID, in.TargetID, u.ID, answer.Question, answer.Body, in.IdempotencyKey, hash); err != nil {
			return err
		}
		if err = audit(ctx, tx, u, "suggestion.created", id); err != nil {
			return err
		}
	}
	return finishSuggestionBatch(w, r, tx, u.ID, in.IdempotencyKey)
}

var suggestionQuestions = map[string]bool{
	"spitzname": true, "drei_worte": true, "erkennungszeichen": true, "talent": true,
	"spruch": true, "pausenort": true, "gruppenarbeit": true, "superlativ": true,
	"erinnerung": true, "dank": true, "in_zehn_jahren": true, "vermissen": true, "wunsch": true,
}

// Canonicalization makes reordered retries the same batch, without limiting how
// many separate batches a person may write about the same target.
func normalizeSuggestionAnswers(answers []SuggestionAnswer) error {
	if len(answers) < 1 || len(answers) > len(suggestionQuestions) {
		return bad("Ein bis 13 Antworten erforderlich.")
	}
	seen := map[string]bool{}
	for i := range answers {
		answer := &answers[i]
		answer.Question, answer.Body = strings.TrimSpace(answer.Question), strings.TrimSpace(answer.Body)
		if !suggestionQuestions[answer.Question] || seen[answer.Question] {
			return bad("Unbekannte oder doppelte Steckbrief-Frage.")
		}
		if !utf8.ValidString(answer.Body) || strings.ContainsRune(answer.Body, 0) || utf8.RuneCountInString(answer.Body) < 1 || utf8.RuneCountInString(answer.Body) > 1000 {
			return bad("Jede Antwort benötigt 1 bis 1000 Zeichen.")
		}
		seen[answer.Question] = true
	}
	sort.Slice(answers, func(i, j int) bool { return answers[i].Question < answers[j].Question })
	return nil
}

func finishSuggestionBatch(w http.ResponseWriter, r *http.Request, tx pgx.Tx, author, key string) error {
	rows, err := tx.Query(r.Context(), suggestionSelect+" WHERE s.author_id=$1 AND s.idempotency_key=$2 ORDER BY s.question", author, key)
	if err != nil {
		return err
	}
	out := []Suggestion{}
	for rows.Next() {
		s, scanErr := scanSuggestion(rows)
		if scanErr != nil {
			rows.Close()
			return scanErr
		}
		out = append(out, s)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if err = tx.Commit(r.Context()); err != nil {
		return err
	}
	jsonOut(w, 201, out)
	return nil
}

func (a *App) decideSuggestion(w http.ResponseWriter, r *http.Request) error {
	if a.Config.HideSteckbrief {
		return missing()
	}
	var in SuggestionDecision
	if err := decode(w, r, &in); err != nil {
		return err
	}
	if !validID(r.PathValue("suggestionID")) {
		return missing()
	}
	if in.Version < 1 || (in.Status != "pending" && in.Status != "accepted" && in.Status != "rejected" && in.Status != "referred" && in.Status != "approved" && in.Status != "declined") {
		return bad("Ungültige Entscheidung.")
	}
	ctx := r.Context()
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	u, err := suggestionActor(ctx, tx, current(r).ID)
	if err != nil {
		return err
	}
	c, err := a.suggestionCategory(ctx, tx, r.PathValue("id"), u, true)
	if err != nil {
		return err
	}
	s, err := scanSuggestion(tx.QueryRow(ctx, suggestionSelect+" WHERE s.id=$1 AND s.category_id=$2 FOR UPDATE OF s", r.PathValue("suggestionID"), c.ID))
	if err != nil {
		return err
	}
	if err = authorizeSuggestionDecision(u, c.ID, s, in.Status); err != nil {
		return err
	}
	if s.Version != in.Version {
		return conflict()
	}
	if !suggestionTransition(s.Status, in.Status) {
		return conflict()
	}
	if _, err = tx.Exec(ctx, "UPDATE steckbrief_suggestions SET status=$2,version=version+1 WHERE id=$1", s.ID, in.Status); err != nil {
		return err
	}
	if err = audit(ctx, tx, u, "suggestion."+in.Status, s.ID); err != nil {
		return err
	}
	return finishSuggestion(w, r, tx, s.ID, 200)
}

// The state machine has two independent decision makers:
//
//	pending -> accepted | rejected | referred       independent assigned editor
//	accepted | rejected -> pending                 independent assigned editor
//	referred -> approved | declined                only the target
//
// Approved and declined are final. Reopening direct editorial decisions makes
// reconsideration explicit; neither editors nor authors can override a referral.
func suggestionTransition(from, to string) bool {
	switch from {
	case "pending":
		return to == "accepted" || to == "rejected" || to == "referred"
	case "accepted", "rejected":
		return to == "pending"
	case "referred":
		return to == "approved" || to == "declined"
	default:
		return false
	}
}

func authorizeSuggestionDecision(u User, category string, s Suggestion, to string) error {
	if (to == "approved" || to == "declined") && s.TargetID == u.ID {
		return nil
	}
	// An unrelated student must not discover a private text via its UUID.
	if !editor(u) && s.AuthorID != u.ID && !(s.TargetID == u.ID && s.Status == "referred") {
		return missing()
	}
	if to == "approved" || to == "declined" {
		return forbidden()
	}
	if s.AuthorID == u.ID || s.TargetID == u.ID || !canEdit(u, category) {
		return forbidden()
	}
	return nil
}

func finishSuggestion(w http.ResponseWriter, r *http.Request, tx pgx.Tx, id string, code int) error {
	s, err := scanSuggestion(tx.QueryRow(r.Context(), suggestionSelect+" WHERE s.id=$1", id))
	if err != nil {
		return err
	}
	if err = tx.Commit(r.Context()); err != nil {
		return err
	}
	jsonOut(w, code, s)
	return nil
}
