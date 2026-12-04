package portal

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// Tickets of the Redaktion: a ticket is its timeline. Managers and admins only (PROJECT_MANAGEMENT); the
// contract lives in docs/implementation-contract.md ("Tickets").
//
// Whoever writes a ticket gives it to one or more Redaktion members and, unless the ticket is only for
// themselves, checks the result (review). The steps, oldest first: created, submitted (a hand-in with an
// optional note and text), approved, changes (what should change; back to work), finished (handed in
// without a check, or by the writer themself) and reopened (a Passt taken back). The stage follows from
// the last step: work -> check -> done.

type UserRef struct {
	ID   string `json:"id" format:"uuid"`
	Name string `json:"name"`
}

// Area is a Bereich: a label tickets are filed under.
type Area struct {
	ID       string `json:"id" format:"uuid"`
	Name     string `json:"name"`
	Position int    `json:"position"`
	Version  int    `json:"version"`
}

// TicketDoc is a text handed in with a ticket (Markdown), frozen with its step.
type TicketDoc struct {
	Title string `json:"title" minLength:"1" maxLength:"200"`
	Body  string `json:"body" maxLength:"100000" description:"Markdown."`
}

type TicketStep struct {
	ID        string     `json:"id" format:"uuid"`
	Kind      string     `json:"kind" enum:"created,submitted,approved,changes,finished,reopened"`
	Actor     UserRef    `json:"actor"`
	Note      string     `json:"note" description:"submitted/finished: the optional note; changes: what should change; empty otherwise."`
	Doc       *TicketDoc `json:"doc" description:"submitted/finished: the text handed in, if any; null otherwise."`
	CreatedAt time.Time  `json:"created_at"`
}

type Ticket struct {
	ID        string       `json:"id" format:"uuid"`
	Number    int64        `json:"number" description:"Internal running number; not shown to people."`
	Title     string       `json:"title"`
	Body      string       `json:"body" description:"The description (Markdown), shown with the created step."`
	AreaID    string       `json:"area_id" format:"uuid"`
	AreaName  string       `json:"area_name"`
	CreatedBy UserRef      `json:"created_by" description:"The writer: checks the result when review is on."`
	Assignees []UserRef    `json:"assignees" description:"Who works on it (at least one), sorted by name."`
	Review    bool         `json:"review" description:"The writer checks hand-ins. Always false when the writer is the only assignee."`
	DueDate   *string      `json:"due_date" format:"date" description:"Optional due day (YYYY-MM-DD)."`
	Stage     string       `json:"stage" enum:"work,check,done" description:"Derived from the last step: created/changes -> work, submitted/reopened -> check, approved/finished -> done."`
	Steps     []TicketStep `json:"steps" description:"The timeline, oldest first."`
	Version   int          `json:"version"`
	CreatedAt time.Time    `json:"created_at"`
	UpdatedAt time.Time    `json:"updated_at"`
}

const (
	maxTicketAssignees = 20
	maxTicketNote      = 10000
	noAssigneeMessage  = "Zuständig können nur freigeschaltete Redaktionsmitglieder sein."
)

func stageOf(steps []TicketStep) string {
	if len(steps) == 0 {
		return "work"
	}
	switch steps[len(steps)-1].Kind {
	case "approved", "finished":
		return "done"
	case "submitted", "reopened":
		return "check"
	}
	return "work"
}

func lastStep(t Ticket) TicketStep { return t.Steps[len(t.Steps)-1] }

func isTicketAssignee(t Ticket, userID string) bool {
	return slices.ContainsFunc(t.Assignees, func(a UserRef) bool { return a.ID == userID })
}

const ticketSelect = `SELECT t.id::text,t.number,t.title,t.body,t.area_id::text,a.name,t.created_by::text,cb.name,t.review,
 to_char(t.due_date,'YYYY-MM-DD'),t.version,t.created_at,t.updated_at,
 COALESCE((SELECT json_agg(json_build_object('id',ta.user_id::text,'name',au.name) ORDER BY au.name,ta.user_id)
  FROM ticket_assignees ta JOIN users au ON au.id=ta.user_id WHERE ta.ticket_id=t.id),'[]')
 FROM tickets t JOIN areas a ON a.id=t.area_id JOIN users cb ON cb.id=t.created_by`

type scanner interface{ Scan(dest ...any) error }

func scanTicket(row scanner) (Ticket, error) {
	t := Ticket{Steps: []TicketStep{}}
	var assignees []byte
	if e := row.Scan(&t.ID, &t.Number, &t.Title, &t.Body, &t.AreaID, &t.AreaName, &t.CreatedBy.ID, &t.CreatedBy.Name, &t.Review,
		&t.DueDate, &t.Version, &t.CreatedAt, &t.UpdatedAt, &assignees); e != nil {
		return t, e
	}
	return t, json.Unmarshal(assignees, &t.Assignees)
}

// attachSteps loads the timelines of the given tickets and derives their stages.
func attachSteps(ctx context.Context, db DB, tickets []Ticket) error {
	if len(tickets) == 0 {
		return nil
	}
	ids := make([]string, len(tickets))
	index := map[string]int{}
	for i, t := range tickets {
		ids[i] = t.ID
		index[t.ID] = i
	}
	rows, e := db.Query(ctx, `SELECT s.id::text,s.ticket_id::text,s.kind,s.actor_id::text,u.name,s.note,s.doc_title,s.doc_body,s.created_at
 FROM ticket_steps s JOIN users u ON u.id=s.actor_id WHERE s.ticket_id=ANY($1::uuid[]) ORDER BY s.created_at,s.id`, ids)
	if e != nil {
		return e
	}
	defer rows.Close()
	for rows.Next() {
		var s TicketStep
		var ticketID, docTitle, docBody string
		if e = rows.Scan(&s.ID, &ticketID, &s.Kind, &s.Actor.ID, &s.Actor.Name, &s.Note, &docTitle, &docBody, &s.CreatedAt); e != nil {
			return e
		}
		if docTitle != "" {
			s.Doc = &TicketDoc{Title: docTitle, Body: docBody}
		}
		i := index[ticketID]
		tickets[i].Steps = append(tickets[i].Steps, s)
	}
	if e = rows.Err(); e != nil {
		return e
	}
	for i := range tickets {
		tickets[i].Stage = stageOf(tickets[i].Steps)
	}
	return nil
}

// loadTicket reads one ticket with its timeline. With lock the row is locked first, so concurrent
// actions on the same ticket serialize and read the committed state afterwards.
func loadTicket(ctx context.Context, db DB, id string, lock bool) (Ticket, error) {
	if !validID(id) {
		return Ticket{}, missing()
	}
	if lock {
		var one int
		if e := db.QueryRow(ctx, "SELECT 1 FROM tickets WHERE id=$1 FOR UPDATE", id).Scan(&one); e != nil {
			return Ticket{}, e
		}
	}
	t, e := scanTicket(db.QueryRow(ctx, ticketSelect+" WHERE t.id=$1", id))
	if e != nil {
		return t, e
	}
	list := []Ticket{t}
	if e = attachSteps(ctx, db, list); e != nil {
		return t, e
	}
	return list[0], nil
}

func ticketActor(r *http.Request) (User, error) {
	u := current(r)
	if !editor(u) {
		return u, forbidden()
	}
	return u, nil
}

// requireEditorUser checks that the id names a currently active manager or admin (row-locked for the transaction).
func requireEditorUser(ctx context.Context, db DB, id, message string) error {
	if !validID(id) {
		return bad(message)
	}
	var one int
	e := db.QueryRow(ctx, "SELECT 1 FROM users WHERE id=$1 AND status='active' AND role IN ('manager','admin') FOR SHARE", id).Scan(&one)
	if errors.Is(e, pgx.ErrNoRows) {
		return bad(message)
	}
	return e
}

func requireArea(ctx context.Context, db DB, areaID string) error {
	var ok bool
	if !validID(areaID) {
		return bad("Unbekannter Bereich.")
	}
	if e := db.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM areas WHERE id=$1)", areaID).Scan(&ok); e != nil {
		return e
	}
	if !ok {
		return bad("Unbekannter Bereich.")
	}
	return nil
}

// ---- Areas ----

func loadAreas(ctx context.Context, db DB, id string) ([]Area, error) {
	query := "SELECT id::text,name,position,version FROM areas"
	args := []any{}
	if id != "" {
		query += " WHERE id=$1"
		args = append(args, id)
	}
	rows, e := db.Query(ctx, query+" ORDER BY position,name", args...)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Area{}
	for rows.Next() {
		var v Area
		if e = rows.Scan(&v.ID, &v.Name, &v.Position, &v.Version); e != nil {
			return nil, e
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (a *App) listAreas(w http.ResponseWriter, r *http.Request) error {
	if _, e := ticketActor(r); e != nil {
		return e
	}
	out, e := loadAreas(r.Context(), a.DB, "")
	if e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}

func areaName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > 100 || strings.ContainsRune(name, 0) {
		return "", bad("Name erforderlich (max. 100 Zeichen).")
	}
	return name, nil
}

func (a *App) createArea(w http.ResponseWriter, r *http.Request) error {
	actor := current(r)
	if actor.Role != "admin" {
		return forbidden()
	}
	var in AreaInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	name, e := areaName(in.Name)
	if e != nil {
		return e
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if _, e = tx.Exec(r.Context(), "SELECT pg_advisory_xact_lock(74120991)"); e != nil {
		return e
	}
	id := ID()
	if _, e = tx.Exec(r.Context(), "INSERT INTO areas(id,name,position) VALUES($1,$2,(SELECT COALESCE(max(position),0)+1 FROM areas))", id, name); e != nil {
		return uniqueArea(e)
	}
	if e = audit(r.Context(), tx, actor, "area.created", id); e != nil {
		return e
	}
	list, e := loadAreas(r.Context(), tx, id)
	if e != nil || len(list) != 1 {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, 201, list[0])
	return nil
}

func (a *App) editArea(w http.ResponseWriter, r *http.Request) error {
	actor := current(r)
	if actor.Role != "admin" {
		return forbidden()
	}
	id := r.PathValue("id")
	if !validID(id) {
		return missing()
	}
	var in AreaEdit
	if e := decode(w, r, &in); e != nil {
		return e
	}
	name, e := areaName(in.Name)
	if e != nil {
		return e
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	var version int
	if e = tx.QueryRow(r.Context(), "SELECT version FROM areas WHERE id=$1 FOR UPDATE", id).Scan(&version); e != nil {
		return e
	}
	if version != in.Version {
		return conflict()
	}
	if _, e = tx.Exec(r.Context(), "UPDATE areas SET name=$2,version=version+1 WHERE id=$1", id, name); e != nil {
		return uniqueArea(e)
	}
	if e = audit(r.Context(), tx, actor, "area.updated", id); e != nil {
		return e
	}
	list, e := loadAreas(r.Context(), tx, id)
	if e != nil || len(list) != 1 {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, 200, list[0])
	return nil
}

func uniqueArea(e error) error {
	if e != nil && strings.Contains(e.Error(), "areas_name_key") {
		return bad("Diesen Bereich gibt es schon.")
	}
	return e
}

// ---- Tickets ----

// ticketPeople lists everyone who can work on tickets (active managers and admins), for the "Für" picker.
func (a *App) ticketPeople(w http.ResponseWriter, r *http.Request) error {
	if _, e := ticketActor(r); e != nil {
		return e
	}
	rows, e := a.DB.Query(r.Context(), "SELECT id::text,name FROM users WHERE status='active' AND role IN ('manager','admin') ORDER BY name,id")
	if e != nil {
		return e
	}
	defer rows.Close()
	out := []UserRef{}
	for rows.Next() {
		var v UserRef
		if e = rows.Scan(&v.ID, &v.Name); e != nil {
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

func (a *App) listTickets(w http.ResponseWriter, r *http.Request) error {
	if _, e := ticketActor(r); e != nil {
		return e
	}
	rows, e := a.DB.Query(r.Context(), ticketSelect+" ORDER BY t.updated_at DESC,t.number DESC")
	if e != nil {
		return e
	}
	out := []Ticket{}
	for rows.Next() {
		t, e := scanTicket(rows)
		if e != nil {
			rows.Close()
			return e
		}
		out = append(out, t)
	}
	rows.Close()
	if e = rows.Err(); e != nil {
		return e
	}
	if e = attachSteps(r.Context(), a.DB, out); e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}

func (a *App) getTicket(w http.ResponseWriter, r *http.Request) error {
	if _, e := ticketActor(r); e != nil {
		return e
	}
	t, e := loadTicket(r.Context(), a.DB, r.PathValue("id"), false)
	if e != nil {
		return e
	}
	jsonOut(w, 200, t)
	return nil
}

// ticketFields are the writer's fields of a ticket, validated and normalized.
type ticketFields struct {
	Title, Body, AreaID string
	Assignees           []string
	Review              bool
	DueDate             *string
}

func checkTicketFields(ctx context.Context, db DB, writer string, title, body, areaID string, assignees []string, review bool, due *string) (ticketFields, error) {
	f := ticketFields{Title: strings.TrimSpace(title), Body: strings.TrimSpace(body), AreaID: areaID}
	if f.Title == "" || utf8.RuneCountInString(f.Title) > 200 || strings.ContainsRune(f.Title, 0) {
		return f, bad("Titel erforderlich (max. 200 Zeichen).")
	}
	if utf8.RuneCountInString(f.Body) > 50000 {
		return f, bad("Beschreibung zu lang (max. 50 000 Zeichen).")
	}
	if e := requireArea(ctx, db, areaID); e != nil {
		return f, e
	}
	if len(assignees) == 0 || len(assignees) > maxTicketAssignees {
		return f, bad("Für wen ist das? Eine bis 20 Personen.")
	}
	seen := map[string]bool{}
	for _, id := range assignees {
		if seen[id] {
			return f, bad("Eine Person ist doppelt ausgewählt.")
		}
		seen[id] = true
		if e := requireEditorUser(ctx, db, id, noAssigneeMessage); e != nil {
			return f, e
		}
	}
	f.Assignees = slices.Clone(assignees)
	slices.Sort(f.Assignees)
	// A ticket only for its writer has nobody else to check it.
	f.Review = review && !(len(f.Assignees) == 1 && f.Assignees[0] == writer)
	if due != nil {
		d := strings.TrimSpace(*due)
		if _, e := time.Parse("2006-01-02", d); e != nil {
			return f, bad("Ungültiges Fälligkeitsdatum (JJJJ-MM-TT).")
		}
		f.DueDate = &d
	}
	return f, nil
}

func setAssignees(ctx context.Context, db DB, ticketID string, ids []string) error {
	if _, e := db.Exec(ctx, "DELETE FROM ticket_assignees WHERE ticket_id=$1", ticketID); e != nil {
		return e
	}
	_, e := db.Exec(ctx, "INSERT INTO ticket_assignees(ticket_id,user_id) SELECT $1,unnest($2::uuid[])", ticketID, ids)
	return e
}

func (a *App) createTicket(w http.ResponseWriter, r *http.Request) error {
	u, e := ticketActor(r)
	if e != nil {
		return e
	}
	var in TicketInput
	if e = decode(w, r, &in); e != nil {
		return e
	}
	review := in.Review == nil || *in.Review
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	f, e := checkTicketFields(r.Context(), tx, u.ID, in.Title, in.Body, in.AreaID, in.AssigneeIDs, review, in.DueDate)
	if e != nil {
		return e
	}
	id := ID()
	if _, e = tx.Exec(r.Context(), "INSERT INTO tickets(id,title,body,area_id,created_by,review,due_date) VALUES($1,$2,$3,$4,$5,$6,$7::date)", id, f.Title, f.Body, f.AreaID, u.ID, f.Review, f.DueDate); e != nil {
		return e
	}
	if e = setAssignees(r.Context(), tx, id, f.Assignees); e != nil {
		return e
	}
	if _, e = tx.Exec(r.Context(), "INSERT INTO ticket_steps(ticket_id,kind,actor_id) VALUES($1,'created',$2)", id, u.ID); e != nil {
		return e
	}
	return a.finishTicket(w, r, tx, u, id, "ticket.created", 201)
}

// editTicket changes the writer's fields; the writer and admins may. The timeline stays as it is.
func (a *App) editTicket(w http.ResponseWriter, r *http.Request) error {
	u, e := ticketActor(r)
	if e != nil {
		return e
	}
	var in TicketEdit
	if e = decode(w, r, &in); e != nil {
		return e
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	t, e := loadTicket(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if t.CreatedBy.ID != u.ID && u.Role != "admin" {
		return forbidden()
	}
	if t.Version != in.Version {
		return conflict()
	}
	f, e := checkTicketFields(r.Context(), tx, t.CreatedBy.ID, in.Title, in.Body, in.AreaID, in.AssigneeIDs, in.Review, in.DueDate)
	if e != nil {
		return e
	}
	if _, e = tx.Exec(r.Context(), "UPDATE tickets SET title=$2,body=$3,area_id=$4,review=$5,due_date=$6::date,version=version+1,updated_at=now() WHERE id=$1", t.ID, f.Title, f.Body, f.AreaID, f.Review, f.DueDate); e != nil {
		return e
	}
	if e = setAssignees(r.Context(), tx, t.ID, f.Assignees); e != nil {
		return e
	}
	return a.finishTicket(w, r, tx, u, t.ID, "ticket.updated", 200)
}

// ticketAction runs one step on a locked ticket at the given version.
func (a *App) ticketAction(w http.ResponseWriter, r *http.Request, version int, step func(tx pgx.Tx, u User, t Ticket) (string, error)) error {
	u, e := ticketActor(r)
	if e != nil {
		return e
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	t, e := loadTicket(r.Context(), tx, r.PathValue("id"), true)
	if e != nil {
		return e
	}
	if t.Version != version {
		return conflict()
	}
	action, e := step(tx, u, t)
	if e != nil {
		return e
	}
	if _, e = tx.Exec(r.Context(), "UPDATE tickets SET version=version+1,updated_at=now() WHERE id=$1", t.ID); e != nil {
		return e
	}
	return a.finishTicket(w, r, tx, u, t.ID, action, 200)
}

func (a *App) finishTicket(w http.ResponseWriter, r *http.Request, tx pgx.Tx, u User, id, action string, status int) error {
	if e := audit(r.Context(), tx, u, action, id); e != nil {
		return e
	}
	t, e := loadTicket(r.Context(), tx, id, false)
	if e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	jsonOut(w, status, t)
	return nil
}

// submitTicket hands in the work: an assignee, while it is being worked on, with an optional note and text.
// With review on it goes to the writer's check; without (or when the writer hands in) it is finished.
func (a *App) submitTicket(w http.ResponseWriter, r *http.Request) error {
	var in TicketHandIn
	if e := decode(w, r, &in); e != nil {
		return e
	}
	return a.ticketAction(w, r, in.Version, func(tx pgx.Tx, u User, t Ticket) (string, error) {
		if !isTicketAssignee(t, u.ID) {
			return "", forbidden()
		}
		if t.Stage != "work" {
			return "", fail(409, "stage", "Das Ticket wartet gerade nicht auf eine Abgabe.")
		}
		note := strings.TrimSpace(in.Note)
		if utf8.RuneCountInString(note) > maxTicketNote {
			return "", bad("Notiz zu lang (max. 10 000 Zeichen).")
		}
		var docTitle, docBody string
		if in.Doc != nil {
			docTitle, docBody = strings.TrimSpace(in.Doc.Title), in.Doc.Body
			if docTitle == "" || utf8.RuneCountInString(docTitle) > 200 || utf8.RuneCountInString(docBody) > 100000 {
				return "", bad("Ein Text braucht einen Titel (max. 200 Zeichen) und höchstens 100 000 Zeichen.")
			}
		}
		kind := "finished"
		if t.Review && u.ID != t.CreatedBy.ID {
			kind = "submitted"
		}
		_, e := tx.Exec(r.Context(), "INSERT INTO ticket_steps(ticket_id,kind,actor_id,note,doc_title,doc_body) VALUES($1,$2,$3,$4,$5,$6)", t.ID, kind, u.ID, note, docTitle, docBody)
		return "ticket." + kind, e
	})
}

// checkStep: only the writer checks, and only while a hand-in waits for it.
func checkStep(u User, t Ticket) error {
	if t.CreatedBy.ID != u.ID {
		return forbidden()
	}
	if t.Stage != "check" {
		return fail(409, "stage", "Es gibt gerade nichts zu prüfen.")
	}
	return nil
}

func (a *App) approveTicket(w http.ResponseWriter, r *http.Request) error {
	var in VersionInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	return a.ticketAction(w, r, in.Version, func(tx pgx.Tx, u User, t Ticket) (string, error) {
		if e := checkStep(u, t); e != nil {
			return "", e
		}
		_, e := tx.Exec(r.Context(), "INSERT INTO ticket_steps(ticket_id,kind,actor_id) VALUES($1,'approved',$2)", t.ID, u.ID)
		return "ticket.approved", e
	})
}

func (a *App) changesTicket(w http.ResponseWriter, r *http.Request) error {
	var in TicketChanges
	if e := decode(w, r, &in); e != nil {
		return e
	}
	return a.ticketAction(w, r, in.Version, func(tx pgx.Tx, u User, t Ticket) (string, error) {
		if e := checkStep(u, t); e != nil {
			return "", e
		}
		text := strings.TrimSpace(in.Text)
		if text == "" || utf8.RuneCountInString(text) > maxTicketNote {
			return "", bad("Was soll sich ändern? (max. 10 000 Zeichen)")
		}
		_, e := tx.Exec(r.Context(), "INSERT INTO ticket_steps(ticket_id,kind,actor_id,note) VALUES($1,'changes',$2,$3)", t.ID, u.ID, text)
		return "ticket.changes", e
	})
}

// takeBackTicket ("Zurückholen"): a hand-in nobody has checked yet goes back to its author's work (the step
// is removed; the client keeps the note and text as the draft), and a Passt can always be taken back (the
// ticket is checked again, the step stays in the timeline as reopened).
func (a *App) takeBackTicket(w http.ResponseWriter, r *http.Request) error {
	var in VersionInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	return a.ticketAction(w, r, in.Version, func(tx pgx.Tx, u User, t Ticket) (string, error) {
		last := lastStep(t)
		switch {
		case last.Kind == "submitted" && last.Actor.ID == u.ID:
			_, e := tx.Exec(r.Context(), "DELETE FROM ticket_steps WHERE id=$1", last.ID)
			return "ticket.taken_back", e
		case last.Kind == "approved" && last.Actor.ID == u.ID:
			_, e := tx.Exec(r.Context(), "INSERT INTO ticket_steps(ticket_id,kind,actor_id) VALUES($1,'reopened',$2)", t.ID, u.ID)
			return "ticket.reopened", e
		}
		return "", fail(409, "stage", "Das lässt sich nicht mehr zurückholen.")
	})
}
