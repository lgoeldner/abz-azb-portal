package portal

// Request and response bodies of the JSON API. The OpenAPI document is generated from these types and from the
// route table in apiRoutes (see openapi.go); change them here and run `node scripts/check-contract.mjs --write`.

import (
	"encoding/json"
	"time"

	"github.com/swaggest/jsonschema-go"
)

type CategoryInput struct {
	Name           string           `json:"name" maxLength:"100"`
	Description    string           `json:"description" maxLength:"500"`
	Kind           string           `json:"kind" enum:"idea,quote,memory,photo,steckbrief,person,proposal,words"`
	Template       string           `json:"template" required:"false" enum:",standard" description:"Steckbrief collections only; defaults to standard on creation and is fixed afterwards. Other kinds require it empty or omitted."`
	ShortName      string           `json:"short_name" required:"false" maxLength:"60" description:"Memory and idea collections only: short pill label (empty: the name). Omitted on edit preserves it; other kinds require it empty."`
	Prompt         string           `json:"prompt" required:"false" maxLength:"300" description:"Memory and idea collections only: placeholder of the text field. Omitted on edit preserves it; other kinds require it empty."`
	PhotoTags      []string         `json:"photo_tags" required:"false" description:"Photo collections only: up to 50 distinct Stichwörter (1–60 characters each) offered when uploading. Omitted on edit preserves the list; other kinds require it empty."`
	Ongoing        bool             `json:"ongoing" required:"false" description:"No scheduled closing when true (default); false requires a future closes_at. Stored independently of content kind and repeatability."`
	ClosesAt       *time.Time       `json:"closes_at" required:"false" description:"Automatic closing instant for bounded collections; null when ongoing. Open collections are effectively closed at this instant."`
	Repeatable     bool             `json:"repeatable" required:"false" description:"Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit."`
	AllowSelfVote  bool             `json:"allow_self_vote" required:"false"`
	Options        []CategoryOption `json:"options" required:"false" description:"Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ words."`
	AllPeople      bool             `json:"all_people" required:"false" description:"Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false."`
	MaxChoices     int              `json:"max_choices" required:"false" minimum:"1" maximum:"500" description:"Maximum selections for person/proposal polls or words per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1."`
	EmailReminders bool             `json:"email_reminders" required:"false" description:"Reminder emails before the deadline to people who have not taken part. Only kept for bounded collections (false when ongoing). Defaults false on creation; omitted on edit preserves it. Together with version (and optionally closes_at) a sparse request changes it on a published bounded poll."`
}

type SubmissionInput struct {
	IdempotencyKey string `json:"idempotency_key"`
	CategoryID     string `json:"category_id"`
	Title          string `json:"title" description:"Quotes: who said it (required). Memories and ideas: optional. Photos: optional (defaults to the file name for uploads)."`
	Body           string `json:"body"`
	Context        string `json:"context"`
	Tag            string `json:"tag" required:"false" maxLength:"60" description:"Photo collections: the batch's Stichwort, required (one of the collection's photo_tags or the uploader's own). Other kinds require it empty."`
}

type SubmissionEdit struct {
	Version    int    `json:"version"`
	CategoryID string `json:"category_id"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	Context    string `json:"context"`
	Tag        string `json:"tag" required:"false" maxLength:"60" description:"Photo contributions: the Stichwort; empty or omitted keeps the stored one, so a set Stichwort is never removed. Other kinds require it empty."`
}

type UserEdit struct {
	Name        string   `json:"name"`
	Role        string   `json:"role" enum:"student,manager,admin"`
	Status      string   `json:"status" enum:"commissioned,active,disabled" description:"Target lifecycle state. Allowed changes: commissioned to active (sends the invite), active to disabled, disabled to active; anything else is 409 invalid_transition."`
	CategoryIDs []string `json:"category_ids"`
}

type CategoryEdit struct {
	Name           string           `json:"name" required:"false" maxLength:"100"`
	Description    string           `json:"description" required:"false" maxLength:"500"`
	Kind           string           `json:"kind" required:"false" enum:"idea,quote,memory,photo,steckbrief,person,proposal,words"`
	Template       string           `json:"template" required:"false" enum:",standard" description:"Fixed after creation: omitted preserves the stored value, a different value is rejected."`
	ShortName      string           `json:"short_name" required:"false" maxLength:"60" description:"Memory and idea collections only: short pill label (empty: the name). Omitted on edit preserves it; other kinds require it empty."`
	Prompt         string           `json:"prompt" required:"false" maxLength:"300" description:"Memory and idea collections only: placeholder of the text field. Omitted on edit preserves it; other kinds require it empty."`
	PhotoTags      []string         `json:"photo_tags" required:"false" description:"Photo collections only: up to 50 distinct Stichwörter (1–60 characters each) offered when uploading. Omitted on edit preserves the list; other kinds require it empty."`
	Ongoing        bool             `json:"ongoing" required:"false" description:"No scheduled closing when true (default); false requires a future closes_at. Stored independently of content kind and repeatability."`
	ClosesAt       *time.Time       `json:"closes_at" required:"false" description:"Future closing instant. For existing bounded polls, a sparse request containing only version and closes_at changes the deadline in any lifecycle state without changing definitions, votes, history or stored status. Omitted deadlines are preserved exactly; contribution deadlines remain fixed. Extending an expired stored-open poll makes it open again; manually closed or hidden polls stay closed or hidden."`
	Repeatable     bool             `json:"repeatable" required:"false" description:"Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit."`
	AllowSelfVote  bool             `json:"allow_self_vote" required:"false"`
	Options        []CategoryOption `json:"options" required:"false" description:"Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ words."`
	Version        int              `json:"version"`
	AllPeople      bool             `json:"all_people" required:"false" description:"Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false."`
	MaxChoices     int              `json:"max_choices" required:"false" minimum:"1" maximum:"500" description:"Maximum selections for person/proposal polls or words per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1."`
	EmailReminders bool             `json:"email_reminders" required:"false" description:"Reminder emails before the deadline to people who have not taken part. Only kept for bounded collections (false when ongoing). Defaults false on creation; omitted on edit preserves it. Together with version (and optionally closes_at) a sparse request changes it on a published bounded poll."`
}

type WordModerationInput struct {
	Version  int    `json:"version" minimum:"1"`
	Label    string `json:"label" minLength:"1" maxLength:"64" description:"One Unicode NFC lowercase word without whitespace or control characters; normalized on input."`
	Excluded bool   `json:"excluded"`
}

type AreaInput struct {
	Name string `json:"name" minLength:"1" maxLength:"100"`
}

type AreaEdit struct {
	Name    string `json:"name" minLength:"1" maxLength:"100"`
	Version int    `json:"version"`
}

type TicketInput struct {
	Title       string   `json:"title" minLength:"1" maxLength:"200"`
	Body        string   `json:"body" maxLength:"50000" description:"Optional description (Markdown)."`
	AreaID      string   `json:"area_id" format:"uuid"`
	AssigneeIDs []string `json:"assignee_ids" minItems:"1" maxItems:"20" items.format:"uuid" description:"Who works on it: admitted managers/admins, the writer included if they like."`
	Review      *bool    `json:"review" required:"false" description:"The writer checks hand-ins (default true); forced false when the writer is the only assignee."`
	DueDate     *string  `json:"due_date" required:"false" format:"date" description:"Optional due day (YYYY-MM-DD)."`
}

type TicketEdit struct {
	Title       string   `json:"title" minLength:"1" maxLength:"200"`
	Body        string   `json:"body" maxLength:"50000"`
	AreaID      string   `json:"area_id" format:"uuid"`
	AssigneeIDs []string `json:"assignee_ids" minItems:"1" maxItems:"20" items.format:"uuid"`
	Review      bool     `json:"review" description:"Forced false when the writer is the only assignee."`
	DueDate     *string  `json:"due_date" format:"date" description:"Due day (YYYY-MM-DD) or null for none."`
	Version     int      `json:"version"`
}

type TicketHandIn struct {
	Version int        `json:"version"`
	Note    string     `json:"note" required:"false" maxLength:"10000" description:"Optional note for whoever checks it."`
	Doc     *TicketDoc `json:"doc" required:"false" description:"Optional text handed in with it (frozen with the step)."`
}

type TicketChanges struct {
	Version int    `json:"version"`
	Text    string `json:"text" minLength:"1" maxLength:"10000" description:"What should change (required)."`
}

type CommentInput struct {
	Body string `json:"body"`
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
	// ContactEmail is the appeal address shown to disabled users: info@ in production (ENV_LABEL prod), test@ everywhere else.
	ContactEmail string `json:"contact_email"`
}

// UserDeletionPreview counts what the web delete of a user removes; it carries no names.
type UserDeletionPreview struct {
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
	Version int    `json:"version"`
	Status  string `json:"status" enum:"draft,open,closed"`
}

// BallotInput documents the vote body; the handler decodes the same keys into raw messages to reject mixed shapes.
type BallotInput struct {
	BallotID  string   `json:"ballot_id" required:"false" format:"uuid" description:"Client-generated key required for repeatable ballots; replay with the same selection returns success without an extra entry, changed selection conflicts."`
	OptionID  string   `json:"option_id" required:"false"`
	OptionIDs []string `json:"option_ids" required:"false" minItems:"1" maxItems:"500" uniqueItems:"true"`
	Words     []string `json:"words" required:"false" minItems:"1" maxItems:"500" uniqueItems:"true" items.minLength:"1" items.maxLength:"64" items.description:"One Unicode NFC lowercase word without whitespace or control characters; normalized on input."`
}

// PrepareJSONSchema requires exactly one of the three selection shapes.
func (BallotInput) PrepareJSONSchema(s *jsonschema.Schema) error {
	return oneOf(s, `[{"required":["option_id"],"not":{"anyOf":[{"required":["option_ids"]},{"required":["words"]}]}},{"required":["option_ids"],"not":{"anyOf":[{"required":["option_id"]},{"required":["words"]}]}},{"required":["words"],"not":{"anyOf":[{"required":["option_id"]},{"required":["option_ids"]}]}}]`)
}

// PrepareJSONSchema accepts either a full edit or a sparse deadline change.
func (CategoryEdit) PrepareJSONSchema(s *jsonschema.Schema) error {
	return oneOf(s, `[{"required":["name","description","kind"]},{"required":["closes_at"],"maxProperties":2}]`)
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
	Tag            string `json:"tag" required:"false" maxLength:"60" description:"Photo collections: the batch's Stichwort, required for a new batch (one of the collection's photo_tags or the uploader's own). Further images of the batch go to POST /submissions/{id}/attachments."`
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

type EmailMessagesQuery struct {
	Kind   string    `query:"kind" enum:"login,reminder"`
	Status string    `query:"status"`
	Cursor string    `query:"cursor"`
	UserID string    `query:"user_id" format:"uuid"`
	From   time.Time `query:"from"`
	To     time.Time `query:"to"`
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
