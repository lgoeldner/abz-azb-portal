package portal

// Request and response bodies of the JSON API. The OpenAPI document is generated from these types and from the
// route table in apiRoutes (see openapi.go); change them here and run `node scripts/check-contract.mjs --write`.

import (
	"bytes"
	"encoding/json"
	"time"

	"github.com/swaggest/jsonschema-go"
)

type CategoryInput struct {
	Publish       bool             `json:"publish" required:"false" description:"Publish a ballot poll immediately in the same transaction. Omitted or false shares it as a Redaktion draft."`
	Name          string           `json:"name" maxLength:"100"`
	Description   string           `json:"description" maxLength:"500"`
	Kind          string           `json:"kind" enum:"idea,quote,memory,photo,steckbrief,person,proposal,words"`
	Template      string           `json:"template" required:"false" enum:",standard" description:"Steckbrief collections only; defaults to standard on creation and is fixed afterwards. Other kinds require it empty or omitted."`
	Ongoing       bool             `json:"ongoing" required:"false" description:"True when there is no deadline. Omission defaults to true for contribution collections and follows closes_at for polls."`
	ClosesAt      *time.Time       `json:"closes_at" required:"false" description:"Future deadline, or null for a poll with no scheduled closing."`
	Repeatable    bool             `json:"repeatable" required:"false" description:"Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit."`
	AllowSelfVote bool             `json:"allow_self_vote" required:"false"`
	Options       []CategoryOption `json:"options" required:"false" description:"Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries."`
	AllPeople     bool             `json:"all_people" required:"false" description:"Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false."`
	MaxChoices    int              `json:"max_choices" required:"false" minimum:"1" maximum:"500" description:"Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1."`
	AllowPhrases  bool             `json:"allow_phrases" required:"false" description:"Word portraits only; allow entries with spaces and punctuation up to 64 Unicode codepoints. Defaults false on creation and preserves the mode when omitted on edit."`
	Duo           bool             `json:"duo" required:"false" description:"Person polls only: each vote is an unordered pair of exactly two different people and max_choices is fixed at 2. Defaults false on creation and preserves the mode when omitted on edit."`
	ExactChoices  bool             `json:"exact_choices" required:"false" description:"Non-pair person polls only: require exactly max_choices distinct eligible candidates per ballot. Omission defaults to false on creation."`
}

type ModerationInput struct {
	Version         int   `json:"version" minimum:"1"`
	NeedsModeration *bool `json:"needs_moderation" nullable:"false"`
}

type SuggestionInput struct {
	IdempotencyKey string             `json:"idempotency_key" format:"uuid"`
	TargetID       string             `json:"target_id" format:"uuid"`
	Answers        []SuggestionAnswer `json:"answers" minItems:"1" maxItems:"13" description:"One nonempty answer per question. All answers are submitted atomically and reviewed separately."`
}

type SuggestionAnswer struct {
	Question string `json:"question" enum:"spitzname,drei_worte,erkennungszeichen,talent,spruch,pausenort,gruppenarbeit,superlativ,erinnerung,dank,in_zehn_jahren,vermissen,wunsch"`
	Body     string `json:"body" minLength:"1" maxLength:"1000"`
}

type SuggestionReviewQuery struct {
	TargetID string `query:"target_id" format:"uuid" required:"true"`
}

type SuggestionDecision struct {
	Version int    `json:"version" minimum:"1"`
	Status  string `json:"status" enum:"pending,accepted,rejected,referred,approved,declined" description:"Editors decide pending entries or reopen direct decisions. Only the subject may approve or decline a referral, which is final."`
}

type SubmissionInput struct {
	IdempotencyKey string `json:"idempotency_key"`
	CategoryID     string `json:"category_id"`
	Title          string `json:"title"`
	Body           string `json:"body"`
	Context        string `json:"context"`
	Tag            string `json:"tag" required:"false" maxLength:"60" description:"Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters."`
}

type SubmissionEdit struct {
	Version    int    `json:"version"`
	CategoryID string `json:"category_id"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	Context    string `json:"context"`
	Tag        string `json:"tag" required:"false" maxLength:"60" description:"Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters. Omitted keeps the stored one; empty clears it."`
}

type UserEdit struct {
	Name        string   `json:"name"`
	Role        string   `json:"role" enum:"student,manager,admin"`
	Status      string   `json:"status" enum:"commissioned,active,disabled" description:"Target lifecycle state. Allowed changes: commissioned to active (sends the invite), active to disabled, disabled to active; anything else is 409 invalid_transition."`
	CategoryIDs []string `json:"category_ids"`
}

type CategoryEdit struct {
	Name          string           `json:"name" required:"false" maxLength:"100"`
	Description   string           `json:"description" required:"false" maxLength:"500"`
	Kind          string           `json:"kind" required:"false" enum:"idea,quote,memory,photo,steckbrief,person,proposal,words"`
	Template      string           `json:"template" required:"false" enum:",standard" description:"Fixed after creation: omitted preserves the stored value, a different value is rejected."`
	Ongoing       bool             `json:"ongoing" required:"false" description:"True when there is no deadline. Contribution collection deadlines are fixed after creation."`
	ClosesAt      *time.Time       `json:"closes_at" required:"false" description:"Future deadline or null to remove. A sparse poll edit can contain any of name, description and closes_at with version. Omission preserves the stored value. Extending or removing an expired deadline resumes voting while visible; closed polls require explicit reopening."`
	Repeatable    bool             `json:"repeatable" required:"false" description:"Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit."`
	AllowSelfVote bool             `json:"allow_self_vote" required:"false"`
	Options       []CategoryOption `json:"options" required:"false" description:"Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries."`
	Version       int              `json:"version"`
	AllPeople     bool             `json:"all_people" required:"false" description:"Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false."`
	MaxChoices    int              `json:"max_choices" required:"false" minimum:"1" maximum:"500" description:"Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1."`
	AllowPhrases  bool             `json:"allow_phrases" required:"false" description:"Word portraits only; allow entries with spaces and punctuation up to 64 Unicode codepoints. Omission preserves the mode on edit; switching away from words resets it."`
	Duo           bool             `json:"duo" required:"false" description:"Person polls only: each vote is an unordered pair of exactly two different people and max_choices is fixed at 2. Omission preserves the mode on edit; switching away from person resets it."`
	ExactChoices  bool             `json:"exact_choices" required:"false" description:"Non-pair person polls only: require exactly max_choices distinct eligible candidates per ballot. Omission preserves the mode on compatible drafts and resets it when switching to a pair or another kind."`
}

type WordModerationInput struct {
	Version  int    `json:"version" minimum:"1"`
	Label    string `json:"label" minLength:"1" maxLength:"64" description:"One Unicode NFC lowercase word or phrase, depending on allow_phrases; normalized on input, with no control characters."`
	Excluded bool   `json:"excluded"`
}

type AreaInput struct {
	Name        string   `json:"name"`
	ReviewerIDs []string `json:"reviewer_ids" items.format:"uuid"`
}

type AreaEdit struct {
	Name        string   `json:"name"`
	ReviewerIDs []string `json:"reviewer_ids" items.format:"uuid"`
	Version     int      `json:"version"`
}

type TicketInput struct {
	Type        string   `json:"type" enum:"aufgabe,artikel"`
	Title       string   `json:"title"`
	Body        string   `json:"body"`
	AreaID      string   `json:"area_id" format:"uuid"`
	AssigneeIDs []string `json:"assignee_ids" items.format:"uuid"`
	Size        string   `json:"size" enum:"XS,S,M,L,XL"`
	Goal        string   `json:"goal"`
	EstPages    *int     `json:"est_pages"`
}

type TicketEdit struct {
	Title       string   `json:"title"`
	Body        string   `json:"body"`
	AreaID      string   `json:"area_id" format:"uuid"`
	AssigneeIDs []string `json:"assignee_ids" items.format:"uuid"`
	Size        string   `json:"size" enum:"XS,S,M,L,XL"`
	Goal        string   `json:"goal"`
	EstPages    *int     `json:"est_pages"`
	Version     int      `json:"version"`
}

type TicketStatusInput struct {
	Version int    `json:"version"`
	Status  string `json:"status" enum:"todo,in_progress,review,done"`
}

type CommentInput struct {
	Body string `json:"body"`
}

type ReviewInput struct {
	Verdict       string `json:"verdict" enum:"approve,changes"`
	Round         int    `json:"round" description:"The ticket round the voter saw; a different current round returns 409 so stale votes never count in a new round."`
	SelfConfirmed bool   `json:"self_confirmed" required:"false"`
}

type StatusInput struct {
	Version int    `json:"version"`
	Status  string `json:"status" enum:"pending,accepted,rejected,withdrawn"`
}

type Me struct {
	User      User   `json:"user"`
	CSRFToken string `json:"csrf_token"`
	// ConsentRequired is true until the user accepted the current consent version; other API routes return 403 consent_required meanwhile.
	ConsentRequired bool `json:"consent_required"`
	// ProjectManagement mirrors the global PROJECT_MANAGEMENT flag; when false the ticket, Bereich and document routes answer 404.
	ProjectManagement bool `json:"project_management,omitempty"`
	// HideSteckbrief is set when FEATURE_STECKBRIEF=false: Steckbrief collections are not listed and cannot be created.
	HideSteckbrief bool `json:"hide_steckbrief,omitempty"`
	// HideWordCloud is set when FEATURE_WORDCLOUD=false: word-cloud polls are not listed and cannot be created.
	HideWordCloud bool `json:"hide_wordcloud,omitempty"`
	// HideDuo is set when FEATURE_DUO=false: pair polls are not listed and cannot be created.
	HideDuo bool `json:"hide_duo,omitempty"`
	// ContactEmail is the appeal address shown to disabled users: info@ in production (ENV_LABEL prod), test@ everywhere else.
	ContactEmail string `json:"contact_email"`
}

// UserDeletionPreview counts what the web delete of a user removes; it carries no names.
type UserDeletionPreview struct {
	Suggestions int `json:"suggestions" minimum:"0" description:"Steckbrief suggestions written by or about this person."`
	Submissions int `json:"submissions" minimum:"0" description:"The person's own contributions, including their revisions, attachments and corrections."`
	Files       int `json:"files" minimum:"0" description:"Stored upload files removed with those contributions: one original and one preview per attachment."`
	Ballots     int `json:"ballots" minimum:"0" description:"The person's own current ballot rows. Other people's votes for them stay."`
}

type Consent struct {
	Version    string     `json:"version"`
	Draft      bool       `json:"draft"`
	Text       []string   `json:"text"`
	AcceptedAt *time.Time `json:"accepted_at"`
}

type ConsentInput struct {
	Version string `json:"version"`
}

type SystemStatus struct {
	BackupLastSuccess *time.Time `json:"backup_last_success"`
	BackupStale       bool       `json:"backup_stale"`
	UploadBytes       int        `json:"upload_bytes"`
}

type RosterEntry struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type ReminderPreference struct {
	Enabled bool `json:"enabled"`
}

type ReminderPreview struct {
	Eligible int `json:"eligible" minimum:"0"`
}

type EmailMessageEvent struct {
	ID          string    `json:"id" format:"uuid"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"created_at"`
	FailureCode *string   `json:"failure_code"`
}

type EmailMessages struct {
	Items      []EmailMessage `json:"items"`
	NextCursor *string        `json:"next_cursor"`
}

type EmailMessageDetail struct {
	Message EmailMessage        `json:"message"`
	Events  []EmailMessageEvent `json:"events"`
}

type CategoryOption struct {
	Label  string `json:"label"`
	UserID string `json:"user_id" required:"false"`
}

// VersionInput is the body of DELETE routes guarded by optimistic concurrency.
type VersionInput struct {
	Version int `json:"version"`
}

type AttachmentEdit struct {
	Version int    `json:"version" minimum:"1"`
	Caption string `json:"caption" maxLength:"2000"`
}

type CategoryStatusInput struct {
	Version     int        `json:"version"`
	Status      string     `json:"status" required:"false" enum:"draft,open,closed" description:"Open or close a poll. Contribution collections also support the legacy draft transition."`
	Hidden      *bool      `json:"hidden" required:"false" nullable:"false" description:"Hide or show a published poll independently of its lifecycle, without changing its deadline."`
	ClosesAt    *time.Time `json:"closes_at" required:"false" description:"Optional replacement deadline when opening. Null removes it; omission preserves it."`
	hasClosesAt bool
}

func (in *CategoryStatusInput) UnmarshalJSON(data []byte) error {
	type input CategoryStatusInput
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode((*input)(in)); err != nil {
		return err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	if string(fields["hidden"]) == "null" {
		return bad("Ungültige Sichtbarkeit.")
	}
	in.hasClosesAt = fields["closes_at"] != nil
	return nil
}

func (CategoryStatusInput) PrepareJSONSchema(s *jsonschema.Schema) error {
	return oneOf(s, `[{"required":["hidden"],"maxProperties":2},{"required":["status"],"not":{"required":["hidden"]}}]`)
}

// BallotInput documents the vote body; the handler decodes the same keys into raw messages to reject mixed shapes.
type BallotInput struct {
	BallotID  string   `json:"ballot_id" required:"false" format:"uuid" description:"Client-generated key required for repeatable ballots; replay with the same selection returns success without an extra entry, changed selection conflicts."`
	OptionID  string   `json:"option_id" required:"false"`
	OptionIDs []string `json:"option_ids" required:"false" minItems:"1" maxItems:"500" uniqueItems:"true"`
	Words     []string `json:"words" required:"false" minItems:"1" maxItems:"500" uniqueItems:"true" items.minLength:"1" items.maxLength:"64" items.description:"One Unicode NFC lowercase word or phrase, depending on the category's allow_phrases setting; normalized on input, with no control characters."`
}

// PrepareJSONSchema requires exactly one of the three selection shapes.
func (BallotInput) PrepareJSONSchema(s *jsonschema.Schema) error {
	return oneOf(s, `[{"required":["option_id"],"not":{"anyOf":[{"required":["option_ids"]},{"required":["words"]}]}},{"required":["option_ids"],"not":{"anyOf":[{"required":["option_id"]},{"required":["words"]}]}},{"required":["words"],"not":{"anyOf":[{"required":["option_id"]},{"required":["option_ids"]}]}}]`)
}

// PrepareJSONSchema accepts a full definition edit or a sparse poll metadata edit.
func (CategoryEdit) PrepareJSONSchema(s *jsonschema.Schema) error {
	return oneOf(s, `[{"required":["name","description","kind"]},{"anyOf":[{"required":["name"]},{"required":["description"]},{"required":["closes_at"]}],"propertyNames":{"enum":["version","name","description","closes_at"]}}]`)
}

func oneOf(s *jsonschema.Schema, raw string) error {
	var alt struct {
		OneOf []jsonschema.SchemaOrBool `json:"oneOf"`
	}
	if e := json.Unmarshal([]byte(`{"oneOf":`+raw+`}`), &alt); e != nil {
		return e
	}
	s.OneOf = alt.OneOf
	return nil
}

type BallotReceipt struct {
	BallotID  string   `json:"ballot_id" required:"false" format:"uuid" description:"Client-generated key required for repeatable ballots; replay with the same selection returns success without an extra entry, changed selection conflicts."`
	OptionID  string   `json:"option_id"`
	OptionIDs []string `json:"option_ids"`
	Words     []string `json:"words" required:"false"`
}

// SubmissionUpload documents the multipart form of POST /submissions (image collections).
type SubmissionUpload struct {
	CategoryID     string `json:"category_id"`
	IdempotencyKey string `json:"idempotency_key" minLength:"8" maxLength:"200"`
	Title          string `json:"title" required:"false" maxLength:"300" description:"Defaults to filename when omitted"`
	Body           string `json:"body" required:"false" maxLength:"0"`
	Context        string `json:"context" required:"false" maxLength:"10000"`
	File           string `json:"file" format:"binary"`
	Caption        string `json:"caption" required:"false" maxLength:"2000"`
	Tag            string `json:"tag" required:"false" maxLength:"60" description:"Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters."`
}

// AttachmentUpload documents the multipart form of POST /submissions/{id}/attachments.
type AttachmentUpload struct {
	File    string `json:"file" format:"binary"`
	Version int    `json:"version"`
	Caption string `json:"caption" required:"false" maxLength:"2000"`
}

// Error is the body of every failed request.
type Error struct {
	Error ErrorBody `json:"error"`
}

type ErrorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type SubmissionQuery struct {
	CategoryID string `query:"category_id"`
	Status     string `query:"status"`
	Q          string `query:"q"`
}

type CategoryExportQuery struct {
	Status string `query:"status" default:"all"`
}

type AnalyticsQuery struct {
	Days int `query:"days" enum:"7,30,90" default:"30" description:"Berlin calendar days including today."`
}

type AnalyticsSignInsQuery struct {
	UserID string `query:"user_id" format:"uuid" required:"true"`
	Days   int    `query:"days" enum:"7,30,90" default:"30" description:"Berlin calendar days including today."`
	Page   int    `query:"page" minimum:"1" default:"1" description:"One-based page index, 20 timestamps per page."`
}

type EmailMessagesQuery struct {
	Kind   string    `query:"kind" enum:"login,reminder"`
	Status string    `query:"status"`
	Cursor string    `query:"cursor"`
	UserID string    `query:"user_id" format:"uuid"`
	From   time.Time `query:"from"`
	To     time.Time `query:"to"`
}

type TicketQuery struct {
	Area            string `query:"area"`
	Assignee        string `query:"assignee"`
	Type            string `query:"type"`
	Q               string `query:"q"`
	IncludeFinished string `query:"include_finished"`
}

// Document is a shared Redaktion note (meeting minutes or a general note). Every admitted manager and admin reads and edits all documents.
type Document struct {
	ID        string    `json:"id" format:"uuid"`
	Title     string    `json:"title"`
	Kind      string    `json:"kind" enum:"meeting,note"`
	Body      string    `json:"body" description:"Markdown."`
	CreatedBy UserRef   `json:"created_by"`
	UpdatedBy UserRef   `json:"updated_by"`
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Unread    bool      `json:"unread" description:"Someone else changed the document after the caller last opened it (or the caller never opened it)."`
	Unseen    bool      `json:"unseen" description:"The document was written by someone else and the caller has never opened or edited it."`
}
type DocumentInput struct {
	Title string `json:"title"`
	Kind  string `json:"kind" enum:"meeting,note"`
	Body  string `json:"body"`
}
type DocumentEdit struct {
	Title   string `json:"title"`
	Kind    string `json:"kind" enum:"meeting,note"`
	Body    string `json:"body"`
	Version int    `json:"version"`
}
