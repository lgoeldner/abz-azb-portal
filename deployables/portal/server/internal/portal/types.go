package portal

import "time"

type User struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Role        string    `json:"role" enum:"student,manager,admin"`
	Status      string    `json:"status" enum:"commissioned,active,disabled,deleted" description:"Lifecycle state: commissioned (provisioned, no access yet), active, disabled (login shows the appeal screen only), deleted (tombstone, never listed)."`
	CategoryIDs []string  `json:"category_ids"`
	CreatedAt   time.Time `json:"created_at"`
}

// Active reports the "admitted" state: only status active may use the portal API.
func (u User) Active() bool { return u.Status == "active" }

type Analytics struct {
	TrackingStartedAt time.Time         `json:"tracking_started_at" description:"Start of ongoing sign-in tracking. Older sign-ins may be available from surviving Better Auth sessions."`
	People            []AnalyticsPerson `json:"people"`
	Daily             []AnalyticsDay    `json:"daily" description:"Oldest day first, including days with no sign-ins."`
}

type AnalyticsPerson struct {
	UserID        string     `json:"user_id" format:"uuid"`
	Name          string     `json:"name"`
	Status        string     `json:"status" enum:"commissioned,active,disabled"`
	CreatedAt     time.Time  `json:"created_at"`
	FirstSignInAt *time.Time `json:"first_sign_in_at" description:"Earliest known successful sign-in, or null."`
	LastSignInAt  *time.Time `json:"last_sign_in_at" description:"Latest known successful sign-in, or null."`
	SignInCount   int        `json:"sign_in_count" minimum:"0" description:"Successful sign-ins in the selected window."`
}

type AnalyticsDay struct {
	Date    string `json:"date" format:"date"`
	SignIns int    `json:"sign_ins" minimum:"0"`
	People  int    `json:"people" minimum:"0" description:"Distinct people signing in this day."`
}

type AnalyticsSignIns struct {
	Timestamps []time.Time `json:"timestamps" description:"Successful sign-ins, latest first."`
	HasMore    bool        `json:"has_more"`
}

type AnalyticsParticipation struct {
	Polls []AnalyticsPoll `json:"polls" description:"Published polls, including hidden polls."`
	Votes []AnalyticsVote `json:"votes" description:"One entry per person and poll with a current ballot."`
}

type AnalyticsPoll struct {
	ID     string `json:"id" format:"uuid"`
	Name   string `json:"name"`
	Status string `json:"status" enum:"open,expired,closed"`
	Hidden bool   `json:"hidden"`
}

type AnalyticsVote struct {
	UserID      string    `json:"user_id" format:"uuid"`
	PollID      string    `json:"poll_id" format:"uuid"`
	LastVotedAt time.Time `json:"last_voted_at" description:"Latest timestamp across the person's current ballot entries for this poll."`
}

type Category struct {
	NeedsModeration       bool                 `json:"needs_moderation,omitempty" description:"Only set for editors on contribution collections listed in the moderation centre."`
	MySuggestionDecisions int                  `json:"my_suggestion_decisions,omitempty" minimum:"1" description:"Only on Steckbrief collections with suggestions awaiting this viewer's personal decision, including after closing."`
	ID                    string               `json:"id"`
	Name                  string               `json:"name"`
	Description           string               `json:"description"`
	Kind                  string               `json:"kind" enum:"idea,quote,memory,photo,steckbrief,person,proposal,words"`
	Template              string               `json:"template" required:"false" enum:",standard" description:"Steckbrief collections only: which hardcoded Steckbrief form this collection uses, fixed after creation. Empty for every other kind."`
	Repeatable            bool                 `json:"repeatable" description:"Allow multiple contributions or independent ballot entries per person, independently of kind. False ballots retain one changeable current selection."`
	Ongoing               bool                 `json:"ongoing" description:"True when there is no scheduled deadline."`
	ClosesAt              *time.Time           `json:"closes_at" description:"Automatic deadline, or null. Open polls become expired at this instant."`
	Status                string               `json:"status" enum:"draft,open,expired,closed" description:"Effective status. Draft polls are only visible in Redaktion. The deadline makes open polls expired and open contribution collections effectively closed."`
	Hidden                bool                 `json:"hidden" description:"Published poll is hidden from the Jahrgang and voting is suspended independently of status."`
	AllowSelfVote         bool                 `json:"allow_self_vote"`
	AllPeople             bool                 `json:"all_people" description:"Person polls only: every commissioned, active or disabled user, refreshed when opening and fixed thereafter. Existing polls retain explicit candidates."`
	MaxChoices            int                  `json:"max_choices" minimum:"1" maximum:"500" description:"Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1."`
	AllowPhrases          bool                 `json:"allow_phrases" description:"Word portraits only: accept each ballot entry as a word or a phrase of up to 64 Unicode codepoints. Defaults to false."`
	Duo                   bool                 `json:"duo" description:"Person polls only: each vote is an unordered pair of exactly two different people (max_choices is 2) and results count pairs. Defaults to false."`
	ExactChoices          bool                 `json:"exact_choices" description:"Non-pair person polls only: each ballot must contain exactly max_choices distinct eligible candidates. Otherwise max_choices is an upper limit."`
	Options               []PollOption         `json:"options" description:"Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries."`
	MyWords               []string             `json:"my_words" required:"false" description:"Only the viewer’s current original normalized words or phrases, empty for other kinds or before voting. Originals are unchanged by editorial moderation."`
	MyOptionID            *string              `json:"my_option_id" description:"First current selection in canonical ID order (legacy compatibility), or null."`
	MyOptionIDs           []string             `json:"my_option_ids" description:"Viewer’s complete current selection; empty for contribution categories or before voting."`
	Version               int                  `json:"version"`
	CreatedAt             time.Time            `json:"created_at"`
	OpenedAt              *time.Time           `json:"opened_at" description:"First publication, null before publication."`
	BallotCount           *int                 `json:"ballot_count" description:"Number of distinct current voters. Editors only; null for students and contribution categories."`
	Participation         *VotingParticipation `json:"participation" description:"Current voting participation among active users, regardless of role. Both counts use the same population and database snapshot. Editors only; null for students and contribution categories. Preserved ballots from people no longer eligible are excluded here but remain in ballot_count."`
}

// The directory is safe for the whole year group. Only the two viewer-specific
// lists carry text. Editorial reading is a separate, per-person request.
type SuggestionDirectory struct {
	People    []SuggestionPerson `json:"people"`
	Mine      []Suggestion       `json:"mine" description:"Only suggestions written by the current viewer."`
	Decisions []Suggestion       `json:"decisions" description:"Only suggestions referred to this viewer for a personal decision."`
}

type SuggestionPerson struct {
	ID           string   `json:"id" format:"uuid"`
	Name         string   `json:"name"`
	LK           string   `json:"lk" description:"Optional shared Leistungskurs from the personal Steckbrief."`
	Contributors []string `json:"contributors" description:"Names of contributors, once per person, without answers or moderation results."`
	Pending      *int     `json:"pending,omitempty" minimum:"0" description:"Pending suggestions for independent review. Editors only, excluding their own profile and suggestions they wrote."`
}

type Suggestion struct {
	Question   string    `json:"question" enum:"spitzname,drei_worte,erkennungszeichen,talent,spruch,pausenort,gruppenarbeit,superlativ,erinnerung,dank,in_zehn_jahren,vermissen,wunsch"`
	ID         string    `json:"id" format:"uuid"`
	TargetID   string    `json:"target_id" format:"uuid"`
	TargetName string    `json:"target_name"`
	AuthorID   string    `json:"author_id" format:"uuid"`
	AuthorName string    `json:"author_name"`
	Body       string    `json:"body" minLength:"1" maxLength:"1000"`
	Status     string    `json:"status" enum:"pending,accepted,rejected,referred,approved,declined"`
	Version    int       `json:"version" minimum:"1"`
	CreatedAt  time.Time `json:"created_at"`
}

type VotingParticipation struct {
	Voted    int `json:"voted" minimum:"0" description:"Currently eligible people with a current ballot in this collection."`
	Eligible int `json:"eligible" minimum:"0" description:"All currently active users."`
}
type Attachment struct {
	ID         string `json:"id"`
	Filename   string `json:"filename"`
	Caption    string `json:"caption" maxLength:"2000"`
	MimeType   string `json:"mime_type"`
	SizeBytes  int64  `json:"size_bytes"`
	URL        string `json:"url"`
	PreviewURL string `json:"preview_url"`
}
type Submission struct {
	ID          string       `json:"id"`
	CategoryID  string       `json:"category_id"`
	AuthorID    string       `json:"author_id"`
	AuthorName  string       `json:"author_name"`
	Title       string       `json:"title"`
	Body        string       `json:"body"`
	Context     string       `json:"context"`
	Tag         string       `json:"tag" required:"false" maxLength:"60" description:"Optional Stichwort of a photo batch (photo collections only; empty otherwise or when none was given). Visible only to those who may read the submission."`
	Status      string       `json:"status" enum:"pending,accepted,rejected,withdrawn"`
	Version     int          `json:"version"`
	CreatedAt   time.Time    `json:"created_at"`
	UpdatedAt   time.Time    `json:"updated_at"`
	Attachments []Attachment `json:"attachments"`
}
type Revision struct {
	Attachments []Attachment `json:"attachments"`
	ID          string       `json:"id"`
	Version     int          `json:"version"`
	ActorName   string       `json:"actor_name"`
	Title       string       `json:"title"`
	Body        string       `json:"body"`
	Context     string       `json:"context"`
	Tag         string       `json:"tag" required:"false" maxLength:"60" description:"The Stichwort at this revision; empty for revisions before Stichwörter existed."`
	Status      string       `json:"status" enum:"pending,accepted,rejected,withdrawn"`
	CreatedAt   time.Time    `json:"created_at"`
}
type Correction struct {
	ID           string    `json:"id"`
	SubmissionID string    `json:"submission_id"`
	AuthorName   string    `json:"author_name"`
	Body         string    `json:"body"`
	CreatedAt    time.Time `json:"created_at"`
	Resolved     bool      `json:"resolved"`
}
type PollOption struct {
	ID     string  `json:"id"`
	Label  string  `json:"label"`
	UserID *string `json:"user_id,omitempty" required:"false" nullable:"false"`
}
type PollResult struct {
	OptionID string `json:"option_id"`
	Label    string `json:"label"`
	Count    int    `json:"count"`
}
type WordEntry struct {
	_        struct{} `description:"Editorial anonymous original-entry tally and reversible moderation; contains no voter identity. Equal effective labels merge, counting each current voter once in results."`
	OptionID string   `json:"option_id"`
	Word     string   `json:"word" minLength:"1" maxLength:"64" description:"Original normalized word or phrase, depending on the category's allow_phrases setting. NFC lowercase, trimmed, 1–64 Unicode codepoints, and no control characters."`
	Label    string   `json:"label" minLength:"1" maxLength:"64" description:"Effective normalized word or phrase, depending on the category's allow_phrases setting. NFC lowercase, trimmed, 1–64 Unicode codepoints, and no control characters."`
	Excluded bool     `json:"excluded"`
	Count    int      `json:"count" minimum:"0"`
	Version  int      `json:"version" minimum:"1"`
}
type BallotAudit struct {
	BallotID    *string   `json:"ballot_id" description:"Groups the complete selection from one ballot change. Null for legacy single-choice history."`
	UserID      string    `json:"user_id"`
	UserName    string    `json:"user_name"`
	OptionID    string    `json:"option_id"`
	OptionLabel string    `json:"option_label"`
	CreatedAt   time.Time `json:"created_at"`
}
type MyBallot struct {
	ID             string    `json:"id" description:"Ballot entry key, grouped across all selected options or words."`
	CategoryID     string    `json:"category_id"`
	CategoryName   string    `json:"category_name"`
	CategoryKind   string    `json:"category_kind" enum:"person,proposal,words"`
	CategoryStatus string    `json:"category_status" enum:"draft,open,expired,closed" description:"Effective poll status."`
	CategoryHidden bool      `json:"category_hidden" description:"Hidden poll entries are displayed without a collection link."`
	CreatedAt      time.Time `json:"created_at" description:"Latest timestamp of this current ballot entry."`
}
type AuditEvent struct {
	ID        string    `json:"id"`
	ActorName string    `json:"actor_name"`
	Action    string    `json:"action"`
	EntityID  string    `json:"entity_id"`
	CreatedAt time.Time `json:"created_at"`
}
