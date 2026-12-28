package portal

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// $2 is the viewer. Keep the home page's approval signal in the same snapshot
// as the collection, without fetching or exposing any of the suggested text.
const categoryCols = `id::text,name,description,kind,template,repeatable,ongoing,closes_at,status,allow_self_vote,all_people,max_choices,allow_phrases,duo,exact_choices,version,created_at,opened_at,hidden,
 CASE WHEN kind='steckbrief' THEN (
  SELECT count(*) FROM steckbrief_suggestions s
  WHERE s.category_id=categories.id AND s.target_id=$2 AND s.status='referred'
 ) ELSE 0 END,
 CASE WHEN EXISTS (SELECT 1 FROM users viewer WHERE viewer.id=$2 AND viewer.status='active'
 AND viewer.role IN ('manager','admin')) THEN needs_moderation ELSE false END`

func validKind(k string) bool {
	return k == "idea" || k == "quote" || k == "memory" || k == "photo" || k == "steckbrief" || k == "person" || k == "proposal" || k == "words"
}
func contributionKind(k string) bool {
	return k == "idea" || k == "quote" || k == "memory" || k == "photo" || k == "steckbrief"
}

// steckbriefSlots is the single source of valid Steckbrief templates and, per template, the image slots
// (the attachment caption names the slot). Templates are code, not data: the question list lives in the frontend.
var steckbriefSlots = map[string][]string{"standard": {"foto", "kinderfoto"}}

func ballotKind(k string) bool { return k == "person" || k == "proposal" || k == "words" }

func deadlineReached(closesAt *time.Time, now time.Time) bool {
	return closesAt != nil && !now.Before(*closesAt)
}

func pollStatusAt(status string, closesAt *time.Time, now time.Time) string {
	if status == "open" && deadlineReached(closesAt, now) {
		return "expired"
	}
	return status
}

func scanCategory(row pgx.Row) (Category, error) {
	c := Category{Options: []PollOption{}, MyWords: []string{}, MyOptionIDs: []string{}}
	e := row.Scan(&c.ID, &c.Name, &c.Description, &c.Kind, &c.Template, &c.Repeatable, &c.Ongoing, &c.ClosesAt, &c.Status, &c.AllowSelfVote, &c.AllPeople, &c.MaxChoices, &c.AllowPhrases, &c.Duo, &c.ExactChoices, &c.Version, &c.CreatedAt, &c.OpenedAt, &c.Hidden, &c.MySuggestionDecisions, &c.NeedsModeration)
	if e == nil {
		now := time.Now()
		if ballotKind(c.Kind) {
			c.Status = pollStatusAt(c.Status, c.ClosesAt, now)
		} else if c.Status == "open" && deadlineReached(c.ClosesAt, now) {
			c.Status = "closed"
		}
	}
	return c, e
}

// fillBallots adds options, the viewer's own choice and (editors only) ballot counts and participation to the
// ballot categories of cs using one query each, however many categories there are.
func fillBallots(ctx context.Context, db DB, u User, cs []Category) error {
	idx := map[string]int{}
	ids := []string{}
	optionIDs := []string{}
	for i := range cs {
		if ballotKind(cs[i].Kind) {
			idx[cs[i].ID] = i
			ids = append(ids, cs[i].ID)
			if cs[i].Kind != "words" {
				optionIDs = append(optionIDs, cs[i].ID)
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	var rows pgx.Rows
	var e error
	if len(optionIDs) > 0 {
		rows, e = db.Query(ctx, "SELECT poll_id::text,id::text,label,user_id::text FROM poll_options WHERE poll_id=ANY($1::uuid[]) ORDER BY poll_id,position", optionIDs)
		if e != nil {
			return e
		}
		for rows.Next() {
			var pid string
			var o PollOption
			if e = rows.Scan(&pid, &o.ID, &o.Label, &o.UserID); e != nil {
				rows.Close()
				return e
			}
			cs[idx[pid]].Options = append(cs[idx[pid]].Options, o)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return e
		}
	}
	rows, e = db.Query(ctx, `WITH latest AS (
		SELECT poll_id,ballot_id FROM (
			SELECT poll_id,ballot_id,row_number() OVER (PARTITION BY poll_id ORDER BY max(created_at) DESC,ballot_id DESC) AS rank
			FROM ballots WHERE user_id=$1 AND poll_id=ANY($2::uuid[])
			GROUP BY poll_id,ballot_id
		) grouped WHERE rank=1
	)
	SELECT b.poll_id::text,b.option_id::text,o.label
	FROM ballots b JOIN latest l USING(poll_id,ballot_id)
	JOIN poll_options o ON o.poll_id=b.poll_id AND o.id=b.option_id
	WHERE b.user_id=$1
	ORDER BY b.poll_id,b.option_id`, u.ID, ids)
	if e != nil {
		return e
	}
	for rows.Next() {
		var pid, oid, label string
		if e = rows.Scan(&pid, &oid, &label); e != nil {
			rows.Close()
			return e
		}
		if cs[idx[pid]].MyOptionID == nil {
			cs[idx[pid]].MyOptionID = &oid
		}
		cs[idx[pid]].MyOptionIDs = append(cs[idx[pid]].MyOptionIDs, oid)
		if cs[idx[pid]].Kind == "words" {
			cs[idx[pid]].MyWords = append(cs[idx[pid]].MyWords, label)
		}
	}
	e = rows.Err()
	rows.Close()
	if e != nil || !editor(u) {
		return e
	}
	// Count current eligibility and ballots in the same statement snapshot. Stored
	// ballots remain in ballot_count, while participation only counts eligible voters.
	rows, e = db.Query(ctx, `SELECT p.id::text,count(DISTINCT b.user_id)::int,
		count(DISTINCT b.user_id) FILTER (WHERE u.admitted)::int,
		(SELECT count(*)::int FROM users WHERE admitted)
		FROM unnest($1::uuid[]) AS p(id)
		LEFT JOIN ballots b ON b.poll_id=p.id
		LEFT JOIN users u ON u.id=b.user_id
		GROUP BY p.id`, ids)
	if e != nil {
		return e
	}
	defer rows.Close()
	for rows.Next() {
		var pid string
		var n int
		var participation VotingParticipation
		if e = rows.Scan(&pid, &n, &participation.Voted, &participation.Eligible); e != nil {
			return e
		}
		cs[idx[pid]].BallotCount = &n
		cs[idx[pid]].Participation = &participation
	}
	return rows.Err()
}

// loadCategory returns the category as seen by u. It does not hide drafts; callers decide.
func loadCategory(ctx context.Context, db DB, id string, u User, lock bool) (Category, error) {
	if !validID(id) {
		return Category{}, missing()
	}
	q := "SELECT " + categoryCols + " FROM categories WHERE id=$1"
	if lock {
		q += " FOR UPDATE"
	}
	c, e := scanCategory(db.QueryRow(ctx, q, id, u.ID))
	if e != nil {
		return c, e
	}
	cs := []Category{c}
	if e = fillBallots(ctx, db, u, cs); e != nil {
		return c, e
	}
	return cs[0], nil
}

// checkContributionCategory validates the category and enforces its per-author cap.
// Callers serialize writes for authorID before taking category or submission row locks.
func checkContributionCategory(ctx context.Context, db DB, id, authorID, excludeID string, requireOpen bool) error {
	var kind string
	var repeatable bool
	var status string
	var closesAt *time.Time
	e := db.QueryRow(ctx, "SELECT kind,repeatable,status,closes_at FROM categories WHERE id=$1 FOR SHARE", id).Scan(&kind, &repeatable, &status, &closesAt)
	if errors.Is(e, pgx.ErrNoRows) {
		return bad("Abstimmung nicht gefunden.")
	}
	if e != nil {
		return e
	}
	if !contributionKind(kind) {
		return bad("In dieser Abstimmung können keine Beiträge eingereicht werden.")
	}
	if requireOpen && (status != "open" || closesAt != nil && !closesAt.After(time.Now())) {
		return bad("In diese Abstimmung können nur bei geöffnetem Status Beiträge eingereicht oder verschoben werden.")
	}
	if !repeatable {
		var exists bool
		if e = db.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM submissions WHERE category_id=$1 AND author_id=$2 AND ($3='' OR id::text<>$3))", id, authorID, excludeID).Scan(&exists); e != nil {
			return e
		}
		if exists {
			return bad("Für diese Abstimmung ist nur ein Beitrag pro Person möglich.")
		}
	}
	return nil
}

func (a *App) listCategories(w http.ResponseWriter, r *http.Request) error {
	u := current(r)
	rows, e := a.DB.Query(r.Context(), "SELECT "+categoryCols+" FROM categories WHERE $1 OR (status<>'draft' AND NOT hidden) ORDER BY name,id", editor(u), u.ID)
	if e != nil {
		return e
	}
	out := []Category{}
	for rows.Next() {
		c, e := scanCategory(rows)
		if e != nil {
			rows.Close()
			return e
		}
		if !a.featureOff(c.Kind, c.Duo) {
			out = append(out, c)
		}
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return e
	}
	if e = fillBallots(r.Context(), a.DB, u, out); e != nil {
		return e
	}
	jsonOut(w, 200, out)
	return nil
}

// featureOff reports whether a feature flag unlists this kind of collection and refuses to create it.
func (a *App) featureOff(kind string, duo bool) bool {
	return a.Config.HideSteckbrief && kind == "steckbrief" || a.Config.HideWordCloud && kind == "words" || a.Config.HideDuo && duo
}

type categoryInput struct {
	Name          string     `json:"name"`
	Description   string     `json:"description"`
	Kind          string     `json:"kind"`
	Template      string     `json:"template"`
	Repeatable    *bool      `json:"repeatable"`
	Ongoing       *bool      `json:"ongoing"`
	ClosesAt      *time.Time `json:"closes_at"`
	AllowSelfVote bool       `json:"allow_self_vote"`
	AllPeople     *bool      `json:"all_people"`
	MaxChoices    *int       `json:"max_choices"`
	AllowPhrases  *bool      `json:"allow_phrases"`
	Duo           *bool      `json:"duo"`
	ExactChoices  *bool      `json:"exact_choices"`
	Options       []struct {
		Label  string  `json:"label"`
		UserID *string `json:"user_id,omitempty"`
	} `json:"options"`
	Version        int  `json:"version"`
	Publish        bool `json:"publish"`
	metadataOnly   bool
	hasClosesAt    bool
	hasName        bool
	hasDescription bool
}

func (in *categoryInput) UnmarshalJSON(data []byte) error {
	type input categoryInput
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if e := d.Decode((*input)(in)); e != nil {
		return e
	}
	var fields map[string]json.RawMessage
	if e := json.Unmarshal(data, &fields); e != nil {
		return e
	}
	in.hasClosesAt = fields["closes_at"] != nil
	in.hasName = fields["name"] != nil
	in.hasDescription = fields["description"] != nil
	in.metadataOnly = in.hasName || in.hasDescription || in.hasClosesAt
	for name := range fields {
		switch name {
		case "version", "name", "description", "closes_at":
		default:
			in.metadataOnly = false
		}
	}
	if string(fields["name"]) == "null" || string(fields["description"]) == "null" {
		return bad("Name und Beschreibung müssen Text sein.")
	}
	return nil
}

func validateCategoryMetadata(name, description string) error {
	if strings.TrimSpace(name) == "" || utf8.RuneCountInString(name) > 100 || utf8.RuneCountInString(description) > 500 {
		return bad("Name erforderlich (max. 100 Zeichen); Beschreibung höchstens 500 Zeichen.")
	}
	return nil
}

func validateCategory(in categoryInput) error {
	if err := validateCategoryMetadata(in.Name, in.Description); err != nil {
		return err
	}
	if !validKind(in.Kind) {
		return bad("Ungültiger Abstimmungstyp.")
	}
	if in.MaxChoices != nil && (*in.MaxChoices < 1 || *in.MaxChoices > 500 || contributionKind(in.Kind) && *in.MaxChoices != 1) {
		return bad("Maximale Auswahl muss 1 bis 500 betragen; Beitragssammlungen haben keine Mehrfachauswahl.")
	}
	if in.Kind == "steckbrief" {
		if steckbriefSlots[in.Template] == nil {
			return bad("Ungültige Steckbrief-Vorlage.")
		}
		if in.Repeatable != nil && *in.Repeatable {
			return bad("Ein Steckbrief ist pro Person nur einmal möglich.")
		}
	} else if in.Template != "" {
		return bad("Vorlagen gibt es nur für Steckbriefe.")
	}
	if in.Kind != "person" && in.AllPeople != nil && *in.AllPeople {
		return bad("Alle Personen ist nur für Personenabstimmungen erlaubt.")
	}
	if in.Kind != "words" && in.AllowPhrases != nil && *in.AllowPhrases {
		return bad("Phrasenmodus ist nur für Wortwolken erlaubt.")
	}
	if in.Kind != "person" && in.Duo != nil && *in.Duo {
		return bad("Pärchen sind nur für Personenwahlen erlaubt.")
	}
	if in.ExactChoices != nil && *in.ExactChoices && (in.Kind != "person" || in.Duo != nil && *in.Duo) {
		return bad("Eine genaue Stimmenzahl ist nur bei einer Einzelwahl möglich.")
	}
	if contributionKind(in.Kind) {
		if len(in.Options) != 0 {
			return bad("Diese Abstimmung hat keine Optionen.")
		}
		return nil
	}
	if in.Kind == "words" {
		if len(in.Options) != 0 {
			return bad("Diese Abstimmung erstellt Optionen aus den abgegebenen Wörtern.")
		}
		return nil
	}
	if in.Kind == "person" && in.AllPeople != nil && *in.AllPeople {
		return nil
	}
	if len(in.Options) < 2 || len(in.Options) > 500 {
		return bad("Eine Abstimmung benötigt 2 bis 500 Optionen.")
	}
	seen := map[string]bool{}
	for _, o := range in.Options {
		label := strings.TrimSpace(o.Label)
		if label == "" || len(label) > 300 {
			return bad("Optionsname erforderlich (max. 300 Zeichen).")
		}
		key := strings.ToLower(label)
		if in.Kind == "person" {
			if o.UserID == nil || !validID(*o.UserID) {
				return bad("Personenoption benötigt ein Mitglied.")
			}
			key = *o.UserID
		} else if o.UserID != nil {
			return bad("Vorschlagsoptionen dürfen keine Person zuordnen.")
		}
		if seen[key] {
			return bad("Optionen dürfen nicht doppelt vorkommen.")
		}
		seen[key] = true
	}
	return nil
}

func (a *App) writeCategory(w http.ResponseWriter, r *http.Request) error {
	u := current(r)
	if !editor(u) {
		return forbidden()
	}
	var in categoryInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	id := r.PathValue("id")
	create := id == ""
	var closesAt *time.Time
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if !create {
		// Authorization on the stored record precedes input validation.
		old, e := loadCategory(r.Context(), tx, id, u, true)
		if e != nil {
			return e
		}
		if ballotKind(old.Kind) {
			u, e = lockPollEditor(r.Context(), tx, u.ID, id)
			if e != nil {
				return e
			}
		} else if !canEdit(u, id) {
			return forbidden()
		}
		if in.Version != old.Version {
			return conflict()
		}
		if in.Publish {
			return bad("Veröffentlichen ist hier nur beim Anlegen möglich.")
		}
		if in.metadataOnly {
			if e = updatePollMetadata(r.Context(), tx, u, old, in); e != nil {
				return e
			}
			return finishCategory(w, r, tx, u, id, http.StatusOK)
		}
		if in.AllPeople == nil {
			all := in.Kind == "person" && old.AllPeople
			in.AllPeople = &all
		}
		if in.AllowPhrases == nil {
			allowPhrases := in.Kind == "words" && old.Kind == "words" && old.AllowPhrases
			in.AllowPhrases = &allowPhrases
		}
		if in.Duo == nil {
			duo := in.Kind == "person" && old.Duo
			in.Duo = &duo
		}
		if in.ExactChoices == nil {
			exactChoices := in.Kind == "person" && !*in.Duo && old.ExactChoices
			in.ExactChoices = &exactChoices
		}
		if in.Repeatable == nil {
			repeatable := old.Repeatable
			in.Repeatable = &repeatable
		}
		if in.Template == "" {
			in.Template = old.Template
		}
		hasOngoing := in.Ongoing != nil
		if in.Ongoing == nil {
			ongoing := old.Ongoing
			in.Ongoing = &ongoing
		}
		if in.MaxChoices == nil {
			max := 1
			if ballotKind(in.Kind) {
				max = old.MaxChoices
			}
			in.MaxChoices = &max
		}
		if e = validateCategory(in); e != nil {
			return e
		}
		if contributionKind(in.Kind) != contributionKind(old.Kind) || (in.Kind == "steckbrief") != (old.Kind == "steckbrief") {
			return bad("Der Typ darf nur innerhalb seiner Gruppe geändert werden.")
		}
		if in.Template != old.Template {
			return bad("Die Steckbrief-Vorlage kann nach dem Anlegen nicht geändert werden.")
		}
		if ballotKind(old.Kind) && (old.Status != "draft" || old.OpenedAt != nil) {
			return conflict()
		}
		if in.Kind == "photo" && old.Kind != "photo" {
			var incompatible bool
			if e = tx.QueryRow(r.Context(), "SELECT EXISTS(SELECT 1 FROM submissions s WHERE category_id=$1 AND (body<>'' OR NOT EXISTS(SELECT 1 FROM attachments a WHERE a.submission_id=s.id AND NOT a.deleted)))", id).Scan(&incompatible); e != nil {
				return e
			}
			if incompatible {
				return bad("Eine Fotosammlung darf nur Beiträge mit Bild und ohne Beitragstext enthalten.")
			}
		}
		if old.Kind == "photo" && in.Kind != "photo" {
			var hasPhotos bool
			if e = tx.QueryRow(r.Context(), "SELECT EXISTS(SELECT 1 FROM submissions s JOIN attachments a ON a.submission_id=s.id WHERE s.category_id=$1 AND NOT a.deleted)", id).Scan(&hasPhotos); e != nil {
				return e
			}
			if hasPhotos {
				return bad("Eine Fotosammlung mit Bildern kann nicht in eine andere Abstimmungsart geändert werden.")
			}
		}
		if *in.Repeatable != old.Repeatable {
			return bad("Die Häufigkeit der Beiträge kann nach dem Anlegen nicht geändert werden.")
		}
		closesAt = old.ClosesAt
		if ballotKind(old.Kind) {
			if in.hasClosesAt {
				closesAt = in.ClosesAt
				if e = validatePollDeadline(closesAt, old.ClosesAt); e != nil {
					return e
				}
			} else if hasOngoing && *in.Ongoing {
				closesAt = nil
			}
			ongoing := closesAt == nil
			if hasOngoing && *in.Ongoing != ongoing {
				return bad("Endzeitpunkt und Laufzeit widersprechen sich.")
			}
			in.Ongoing = &ongoing
		} else if *in.Ongoing != old.Ongoing || in.ClosesAt != nil && (closesAt == nil || !in.ClosesAt.Equal(*closesAt)) {
			return bad("Der Endzeitpunkt kann nach dem Anlegen nicht geändert werden.")
		}
	} else {
		if in.Repeatable == nil {
			repeatable := contributionKind(in.Kind) && in.Kind != "steckbrief"
			in.Repeatable = &repeatable
		}
		if in.Kind == "steckbrief" && in.Template == "" {
			in.Template = "standard"
		}
		if in.Publish && !ballotKind(in.Kind) {
			return bad("Direktes Veröffentlichen ist nur für Abstimmungen möglich.")
		}
		if in.Ongoing == nil {
			ongoing := !ballotKind(in.Kind) || in.ClosesAt == nil
			in.Ongoing = &ongoing
		}
		if !*in.Ongoing {
			if in.ClosesAt == nil || !in.ClosesAt.After(time.Now()) {
				return bad("Für eine nicht fortlaufende Abstimmung ist ein zukünftiger Endzeitpunkt erforderlich.")
			}
			closesAt = in.ClosesAt
		}
		if in.AllPeople == nil {
			all := in.Kind == "person"
			in.AllPeople = &all
		}
		if in.MaxChoices == nil && in.Kind == "words" {
			max := 3
			in.MaxChoices = &max
		}
		if e = validateCategory(in); e != nil {
			return e
		}
	}
	rep := *in.Repeatable
	ongoing := *in.Ongoing
	selfVote := in.AllowSelfVote && ballotKind(in.Kind)
	allPeople := in.Kind == "person" && in.AllPeople != nil && *in.AllPeople
	allowPhrases := in.Kind == "words" && in.AllowPhrases != nil && *in.AllowPhrases
	duo := in.Kind == "person" && in.Duo != nil && *in.Duo
	if a.featureOff(in.Kind, duo) {
		return bad("Diese Art der Abstimmung ist derzeit deaktiviert.")
	}
	exactChoices := in.ExactChoices != nil && *in.ExactChoices
	maxChoices := 1
	if in.MaxChoices != nil {
		maxChoices = *in.MaxChoices
	}
	if duo {
		maxChoices = 2
	}
	name := strings.TrimSpace(in.Name)
	if create {
		id = ID()
		status := "draft"
		if contributionKind(in.Kind) && ongoing {
			status = "open"
		}
		_, e = tx.Exec(r.Context(), "INSERT INTO categories(id,name,description,kind,template,repeatable,ongoing,closes_at,status,allow_self_vote,all_people,max_choices,allow_phrases,duo,exact_choices,opened_at) VALUES($1,$2,$3,$4,$12,$5,$6,$7,$8,$9,$10,$11,$13,$14,$15,CASE WHEN $8='open' THEN now() END)", id, name, in.Description, in.Kind, rep, ongoing, closesAt, status, selfVote, allPeople, maxChoices, in.Template, allowPhrases, duo, exactChoices)
		if e == nil && u.Role == "manager" {
			_, e = tx.Exec(r.Context(), "UPDATE users SET category_ids=array_append(category_ids,$2::uuid) WHERE id=$1", u.ID, id)
		}
	} else {
		_, e = tx.Exec(r.Context(), "UPDATE categories SET name=$2,description=$3,kind=$4,repeatable=$5,ongoing=$6,closes_at=$7,allow_self_vote=$8,all_people=$9,max_choices=$10,allow_phrases=$11,duo=$12,exact_choices=$13,version=version+1 WHERE id=$1", id, name, in.Description, in.Kind, rep, ongoing, closesAt, selfVote, allPeople, maxChoices, allowPhrases, duo, exactChoices)
		if e == nil && ballotKind(in.Kind) {
			_, e = tx.Exec(r.Context(), "DELETE FROM poll_options WHERE poll_id=$1", id)
		}
	}
	if e != nil {
		return e
	}
	if allPeople && !in.Publish {
		if e = refreshPeopleOptions(r.Context(), tx, id); e != nil {
			return e
		}
	}
	if allPeople {
		in.Options = nil
	}
	for i, o := range in.Options {
		label := strings.TrimSpace(o.Label)
		if o.UserID != nil {
			e = tx.QueryRow(r.Context(), "SELECT name FROM users WHERE id=$1 AND status IN ('commissioned','active','disabled')", *o.UserID).Scan(&label)
			if errors.Is(e, pgx.ErrNoRows) {
				return bad("Person ist kein zugelassenes Jahrgangsmitglied.")
			}
			if e != nil {
				return e
			}
		}
		if _, e = tx.Exec(r.Context(), "INSERT INTO poll_options(id,poll_id,label,user_id,position) VALUES($1,$2,$3,$4,$5)", ID(), id, label, o.UserID, i); e != nil {
			return e
		}
	}
	action := "poll.saved"
	if !ballotKind(in.Kind) {
		action = "category.saved"
	}
	if e = audit(r.Context(), tx, u, action, id); e != nil {
		return e
	}
	if in.Publish {
		actor, e := lockPollEditor(r.Context(), tx, u.ID, id)
		if e != nil {
			return e
		}
		c, e := loadCategory(r.Context(), tx, id, actor, false)
		if e != nil {
			return e
		}
		if e = publishPoll(r.Context(), tx, actor, c, c.ClosesAt); e != nil {
			return e
		}
	}
	code := http.StatusOK
	if create {
		code = http.StatusCreated
	}
	return finishCategory(w, r, tx, u, id, code)
}

// The category lock precedes the user lock, as in ballot writes. Hold the
// current grant until commit so revocation and poll changes serialize.
func lockPollEditor(ctx context.Context, tx pgx.Tx, userID, pollID string) (User, error) {
	actor, err := scanUser(tx.QueryRow(ctx, "SELECT "+userCols+" FROM users WHERE id=$1 FOR SHARE", userID))
	if err != nil {
		return User{}, err
	}
	if !actor.Active() || !canEdit(actor, pollID) {
		return User{}, forbidden()
	}
	return actor, nil
}

func finishCategory(w http.ResponseWriter, r *http.Request, tx pgx.Tx, u User, id string, code int) error {
	c, err := loadCategory(r.Context(), tx, id, u, false)
	if err != nil {
		return err
	}
	if err = tx.Commit(r.Context()); err != nil {
		return err
	}
	jsonOut(w, code, c)
	return nil
}

// setModeration offers contribution collections as editorial work. The marker is
// independent of intake status: unmarking never hides a pending personal decision.
func (a *App) setModeration(w http.ResponseWriter, r *http.Request) error {
	ctx, actor := r.Context(), current(r)
	if !editor(actor) {
		return forbidden()
	}
	var in ModerationInput
	if err := decode(w, r, &in); err != nil {
		return err
	}
	if in.Version < 1 || in.NeedsModeration == nil {
		return bad("Version und Moderationsmarkierung erforderlich.")
	}
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	c, err := loadCategory(ctx, tx, r.PathValue("id"), actor, true)
	if err != nil {
		return err
	}
	if a.featureOff(c.Kind, c.Duo) {
		return missing()
	}
	if !contributionKind(c.Kind) {
		return bad("Nur Beitragssammlungen können zur Moderation markiert werden.")
	}
	actor, err = lockPollEditor(ctx, tx, actor.ID, c.ID)
	if err != nil {
		return err
	}
	if c.Version != in.Version {
		return conflict()
	}
	// An unchanged PUT is idempotent; stale requests still conflict above.
	if c.NeedsModeration == *in.NeedsModeration {
		return finishCategory(w, r, tx, actor, c.ID, http.StatusOK)
	}
	if _, err = tx.Exec(ctx, "UPDATE categories SET needs_moderation=$2,version=version+1 WHERE id=$1", c.ID, *in.NeedsModeration); err != nil {
		return err
	}
	if err = audit(ctx, tx, actor, "category.moderation", c.ID); err != nil {
		return err
	}
	return finishCategory(w, r, tx, actor, c.ID, http.StatusOK)
}

func validatePollDeadline(closesAt, previous *time.Time) error {
	if deadlineReached(closesAt, time.Now()) && (previous == nil || !closesAt.Equal(*previous)) {
		return bad("Ein zukünftiger Endzeitpunkt ist erforderlich.")
	}
	return nil
}

func updatePollMetadata(ctx context.Context, tx pgx.Tx, actor User, poll Category, in categoryInput) error {
	if !ballotKind(poll.Kind) {
		return bad("Diese Bearbeitung ist nur für Abstimmungen möglich.")
	}
	if in.hasName {
		poll.Name = strings.TrimSpace(in.Name)
	}
	if in.hasDescription {
		poll.Description = in.Description
	}
	if err := validateCategoryMetadata(poll.Name, poll.Description); err != nil {
		return err
	}
	if in.hasClosesAt {
		if err := validatePollDeadline(in.ClosesAt, poll.ClosesAt); err != nil {
			return err
		}
		poll.ClosesAt = in.ClosesAt
	}
	if _, err := tx.Exec(ctx, "UPDATE categories SET name=$2,description=$3,closes_at=$4,ongoing=($4::timestamptz IS NULL),version=version+1 WHERE id=$1", poll.ID, poll.Name, poll.Description, poll.ClosesAt); err != nil {
		return err
	}
	return audit(ctx, tx, actor, "poll.saved", poll.ID)
}

func (a *App) statusCategory(w http.ResponseWriter, r *http.Request) error {
	ctx, actor := r.Context(), current(r)
	if !editor(actor) {
		return forbidden()
	}
	var in CategoryStatusInput
	if err := decode(w, r, &in); err != nil {
		return err
	}
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	c, err := loadCategory(ctx, tx, r.PathValue("id"), actor, true)
	if err != nil {
		return err
	}
	if ballotKind(c.Kind) {
		actor, err = lockPollEditor(ctx, tx, actor.ID, c.ID)
		if err != nil {
			return err
		}
	} else if !canEdit(actor, c.ID) {
		return forbidden()
	}
	if in.Version != c.Version {
		return conflict()
	}
	if ballotKind(c.Kind) {
		err = transitionPoll(ctx, tx, actor, c, in)
	} else {
		err = transitionContributionCategory(ctx, tx, actor, c, in)
	}
	if err != nil {
		return err
	}
	return finishCategory(w, r, tx, actor, c.ID, http.StatusOK)
}

func transitionPoll(ctx context.Context, tx pgx.Tx, actor User, poll Category, in CategoryStatusInput) error {
	if in.Hidden != nil {
		if in.Status != "" || in.hasClosesAt {
			return bad("Sichtbarkeit kann nur einzeln geändert werden.")
		}
		if poll.Status == "draft" || poll.Hidden == *in.Hidden {
			return conflict()
		}
		if _, err := tx.Exec(ctx, "UPDATE categories SET hidden=$2,version=version+1 WHERE id=$1", poll.ID, *in.Hidden); err != nil {
			return err
		}
		action := "poll.shown"
		if *in.Hidden {
			action = "poll.hidden"
		}
		return audit(ctx, tx, actor, action, poll.ID)
	}
	if in.hasClosesAt && in.Status != "open" {
		return bad("Ein neuer Endzeitpunkt kann hier nur beim Öffnen gesetzt werden.")
	}
	closesAt := poll.ClosesAt
	if in.hasClosesAt {
		closesAt = in.ClosesAt
		if err := validatePollDeadline(closesAt, poll.ClosesAt); err != nil {
			return err
		}
	}
	switch in.Status {
	case "open":
		switch poll.Status {
		case "draft":
			return publishPoll(ctx, tx, actor, poll, closesAt)
		case "closed":
			if deadlineReached(closesAt, time.Now()) {
				return conflict()
			}
			return setCategoryStatus(ctx, tx, actor, poll.ID, "open", closesAt)
		default:
			return conflict()
		}
	case "closed":
		if poll.Status != "open" && poll.Status != "expired" {
			return conflict()
		}
	case "draft":
		return conflict()
	default:
		return bad("Ungültiger Status.")
	}
	return setCategoryStatus(ctx, tx, actor, poll.ID, "closed", closesAt)
}

func publishPoll(ctx context.Context, tx pgx.Tx, actor User, poll Category, closesAt *time.Time) error {
	optionCount := len(poll.Options)
	if poll.AllPeople {
		if err := refreshPeopleOptions(ctx, tx, poll.ID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, "SELECT count(*) FROM poll_options WHERE poll_id=$1", poll.ID).Scan(&optionCount); err != nil {
			return err
		}
	}
	if poll.Kind != "words" && optionCount < 2 {
		return bad("Mindestens zwei Optionen erforderlich.")
	}
	if poll.ExactChoices && poll.MaxChoices > optionCount {
		return bad("Für die genaue Stimmenzahl sind zu wenige Personen zur Wahl zugelassen.")
	}
	if poll.ExactChoices && !poll.AllowSelfVote && poll.MaxChoices == optionCount {
		return bad("Ohne Eigenstimmen muss die genaue Stimmenzahl kleiner als die Zahl der zur Wahl zugelassenen Personen sein.")
	}
	if deadlineReached(closesAt, time.Now()) {
		return conflict()
	}
	return setCategoryStatus(ctx, tx, actor, poll.ID, "open", closesAt)
}

func transitionContributionCategory(ctx context.Context, tx pgx.Tx, actor User, c Category, in CategoryStatusInput) error {
	if in.Hidden != nil || in.hasClosesAt || in.Status != "draft" && in.Status != "open" && in.Status != "closed" {
		return bad("Ungültiger Status.")
	}
	if in.Status == "open" && deadlineReached(c.ClosesAt, time.Now()) {
		return conflict()
	}
	validTransition := c.Status == "draft" && in.Status == "open" ||
		c.Status == "open" && (in.Status == "closed" || in.Status == "draft") ||
		c.Status == "closed" && in.Status == "draft"
	if !validTransition {
		return conflict()
	}
	return setCategoryStatus(ctx, tx, actor, c.ID, in.Status, c.ClosesAt)
}

func setCategoryStatus(ctx context.Context, tx pgx.Tx, actor User, id, status string, closesAt *time.Time) error {
	if _, err := tx.Exec(ctx, `UPDATE categories SET status=$2,version=version+1,
		opened_at=CASE WHEN $2='open' AND opened_at IS NULL THEN clock_timestamp() ELSE opened_at END,
		closes_at=$3,ongoing=($3::timestamptz IS NULL) WHERE id=$1`, id, status, closesAt); err != nil {
		return err
	}
	return audit(ctx, tx, actor, "poll.status."+status, id)
}

func (a *App) deleteCategory(w http.ResponseWriter, r *http.Request) error {
	actor := current(r)
	if actor.Role != "admin" {
		return forbidden()
	}
	var in VersionInput
	if e := decode(w, r, &in); e != nil {
		return e
	}
	id := r.PathValue("id")
	if !validID(id) {
		return missing()
	}
	tx, e := a.DB.Begin(r.Context())
	if e != nil {
		return e
	}
	defer tx.Rollback(r.Context())
	if _, e = tx.Exec(r.Context(), "SELECT pg_advisory_xact_lock(74120984)"); e != nil {
		return e
	}
	var kind string
	var version int
	e = tx.QueryRow(r.Context(), "SELECT kind,version FROM categories WHERE id=$1 FOR UPDATE", id).Scan(&kind, &version)
	if e != nil {
		return e
	}
	if version != in.Version {
		return conflict()
	}
	if !ballotKind(kind) {
		return bad("Beitragssammlungen können hier nicht gelöscht werden.")
	}
	for _, table := range []string{"ballots", "ballot_audit", "poll_options"} {
		if _, e = tx.Exec(r.Context(), "DELETE FROM "+table+" WHERE poll_id=$1", id); e != nil {
			return e
		}
	}
	if _, e = tx.Exec(r.Context(), "UPDATE users SET category_ids=array_remove(category_ids,$1::uuid) WHERE $1::uuid=ANY(category_ids)", id); e != nil {
		return e
	}
	if _, e = tx.Exec(r.Context(), "DELETE FROM categories WHERE id=$1", id); e != nil {
		return e
	}
	if e = audit(r.Context(), tx, actor, "poll.deleted", id); e != nil {
		return e
	}
	if e = tx.Commit(r.Context()); e != nil {
		return e
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// All-person polls snapshot the admitted roster when saved and once more when opened.
// Open polls keep their option IDs and labels even if a candidate's status later changes.
func refreshPeopleOptions(ctx context.Context, tx pgx.Tx, id string) error {
	if _, err := tx.Exec(ctx, "DELETE FROM poll_options WHERE poll_id=$1", id); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, "SELECT id::text,name FROM users WHERE status IN ('commissioned','active','disabled') ORDER BY name,id")
	if err != nil {
		return err
	}
	options := []PollOption{}
	for rows.Next() {
		var o PollOption
		if err = rows.Scan(&o.UserID, &o.Label); err != nil {
			rows.Close()
			return err
		}
		options = append(options, o)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for i, o := range options {
		if _, err = tx.Exec(ctx, "INSERT INTO poll_options(id,poll_id,label,user_id,position) VALUES($1,$2,$3,$4,$5)", ID(), id, o.Label, o.UserID, i); err != nil {
			return err
		}
	}
	return nil
}
