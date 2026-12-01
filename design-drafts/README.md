# Design drafts (not functional)

Static HTML/CSS/JS drafts of every screen of the portal, in the iOS look of the redesign. They are the
reference for porting the UI to `deployables/portal/web` (React) and the backend: the port should only
turn these into components and connect them to the API, without new screens or copy.

- **Not part of the app.** Nothing here is imported by `deployables/portal/web` or the server.
- **On a phone:** https://luca-bovelli.github.io/abz-ui-drafts/ (the overview; everything opens in
  Magazin, the other styles are listed under Stile). GitHub Pages of a separate repo
  (luca-bovelli/abz-ui-drafts), not connected to this one: after a change, copy this folder to its root
  (without this README), add `.nojekyll`, commit and push. `/magazin/` there only forwards to the root.
- **Not functional.** No backend, no auth, no API calls. People, polls, contributions and tickets are
  placeholders in `data.js`; changes live in memory until the page is reloaded (pushed pages keep them,
  since they open in the same document).
- **Fields and wording follow the real app.** Labels, statuses, limits and rules come from
  `docs/implementation-contract.md` and `web/src`; where the drafts differ (tickets), it is written below.

## Contents

| File | What it is |
| --- | --- |
| `index.html` | Entry page: the app (Redaktion account and student account), the screens before the portal, styles |
| `app.html`, `app.js` | Home. Schüler: polls as a stack, Sammeln tiles, the Steckbrief row. Redaktion: tickets as a carousel, Dokumente, Umfragen, Beiträge, Verwaltung. `?modus=redaktion`, `?konto=schueler` |
| `sammeln.html` | Schüler, one kind (`?art=photo\|quote\|memory\|idea`): the form on a card (photos with a tag, quote with its source, memory/idea via pills), your own below |
| `steckbrief.html` | Schüler: your Steckbrief (the `standard` template: two photo slots and three parts) |
| `beitraege.html`, `sammlung.html` | Redaktion: the Sammlungen of a kind; one Sammlung with every contribution (search, photo album) and its actions |
| `entwuerfe.html` | Redaktion: poll drafts and hidden polls |
| `dokumente.html` | Redaktion: all documents (Protokolle, Notizen); a document's page is its editor |
| `personen.html`, `protokoll.html`, `email.html`, `bereiche.html` | Verwaltung (admins): accounts, activity and backup, mail budget and log, ticket areas |
| `einstellungen.html` | Account: who you are, passkeys, reminder mail, consent, legal pages, sign out |
| `anmelden.html`, `bestaetigen.html`, `einwilligung.html`, `freigabe.html` | Before the portal: sign in (link or passkey), confirm the link, consent, waiting for approval |
| `data.js` | All placeholder data (people and roles, polls, Sammlungen, contributions, Steckbriefe, accounts, audit, mail, areas, documents) |
| `chrome.js` | Shared UI: top bar, bottom bar and its list, toasts, sheets and alerts (`UI.sheet`, `UI.confirm`), pushed pages (`UI.push`), popover menu, text editor and its format bar (`FORMAT_BAR`, `wireFormat`), scroll edges, date pills, draggable controls |
| `page.js` | The shell of every page besides home (back button, large title; no bottom bar) |
| `polls.js` | Polls: list rows, results page (bars, word cloud with renaming and hiding), actions, the Sammlung editor (polls and contribution Sammlungen) |
| `beitraege.js` | Contributions: tiles, your own (add, edit, withdraw, correction request, history), the Redaktion reader with annotations, Sammlung pages, the Steckbrief |
| `tickets.js` | Tickets: timeline cards, the ticket page, hand-in bar, text editor and reader, sheets |
| `dokumente.js`, `verwaltung.js`, `redaktion.js` | Documents; the admin pages; the Redaktion sections below the deck |
| `cards.js`, `stack.js`, `carousel.js` | Poll cards and the two decks |
| `ios.css`, `redaktion.css`, `auth.css`, `themes.css`, `themes.js` | Styles; style variants via `?v=` on the index page |
| `variant.js`, `magazin.css`, `magazin-varianten.css` | The style on every page. Magazin · Pult is the default; `?v=magazin` (without Pult), `?v=bulletin`, `?v=cover`, `?v=spalte` (variations) and `?v=basis` (without Magazin) pick another for the rest of the tab, and the overview forgets the choice. Only tokens and type change (see below) |

Open `index.html` directly in a browser.

## Rules the screens follow

- **Page or sheet.** Something you open to look at is a page that slides in from the right, with a back
  button and the large title (results, a ticket, a contribution, a person, a mail). Something you do is a
  sheet with its action at the bottom (creating something, Korrekturwunsch, Enddatum, pickers). Questions
  before something final are centred alerts.
- **No edit mode where none is needed.** What already has a page is edited on that page: a document
  (title and text in place, saved a moment after typing; a 409 from someone else's save asks whose
  version wins), a Sammlung's settings (saved as they change), your own contribution while it is
  Eingereicht (the form is the page; "Änderung sichern" lights up once something changed, because each
  save is a version the Redaktion sees). Only the ticket keeps a pencil and a sheet: a change is an
  event in its timeline.
- **Phones vs. wider screens.** Below 744px sheets are bottom sheets without ✕: the pill closes on tap
  and pulls the sheet down. From 744px they are centred cards with ✕.
- **Top bar.** Team accounts: below 1040px a tab bar (Schüler / Redaktion); from 1040px the logo at the
  left edge, the switch (grey off, black on, the mode written next to it) at the right edge and the
  heading of the section you scrolled past in the middle. Students: the logo.
- **Actions** of a page sit at its end as grouped rows, never behind ⋯: blue for actions, a value and ›
  for rows that open something, red and on its own for deleting.
- **Headers** of sheets are ✕ and the title, nothing else. A page may have one line under its title, the
  same as the card it came from (a ticket page shows the ticket card's line).
- **Surfaces.** Everything that floats is white: deck cards, sheets, alerts, the bar's list, menus,
  the sign-in card. The bar, its menus and the toast are each a plain fixed element straight on the page
  (never inside another fixed element or under a filter, which makes iOS move them with the scroll and
  snap them back) and each casts its own box shadow, so it is there during the opening animation. Groups on a white sheet are light grey; on the grey page they are white. Cards have
  no box inside: options and the timeline sit on the card with hairlines, a text tile on it is light grey.
- **The ticket page** is its card made big: the card's line under the title, then one white card with
  the timeline (filling the screen, scrolling inside) and, when it is your turn, the card's footer
  (✕ Ändern / ✓ Passt or the hand-in bar).
- **Scroll edges** are one component (`edgeLayer` + `P.scrollFade` in chrome.js): a progressive blur
  plus a tint of the surface behind, the same at the page header, the bar's list and every scroll area
  in a card or sheet (a bottom edge is the same layer flipped). In a card or a sheet (modal) the scroll
  area reaches `--under` under the title and the footer, by one CSS rule for both (deck cards 52px / 58px
  wide, the ticket page and sheets 36px / 40px);
  the edge always spans that part and grows past it by up to 48px with the distance scrolled, so the
  content fades long and starts fading well behind the header and footer.
- **The page header's edge only when something sits bare on it over the content column**: the logo
  (student accounts where it is over the column: phone, iPad portrait), the small title once the large
  one has scrolled away, the section you are in (Redaktion, wide), or the tab pill (team accounts below
  1040px; its track is see-through). The back button has its own background, and on wide screens the logo
  and the switch sit beside the column, so content never passes under them. A home-screen app keeps a thin edge behind the status bar.
- **Radii.** A card is `--card-r`; groups, lists, tiles and photos inside it (and lists on a page) are
  `--inner-r` (= card radius − padding); anything inset in a group by m is `--inner-r − m`; buttons,
  fields, pills and segmented controls are capsules.
- **Next to a heading or in a box's corner** an action is a round icon button (+ for new, a pencil
  for edit, copy), never blue text. It is the same glass circle as the back chevron (44px, dark
  glyph), also inside a white box. In a box it gets the top strip to itself, the same distance from the
  top and the side (the box's radius minus 22px, so it is concentric with the corner); the content
  starts below it. Text buttons stay only inside list rows (Freigeben, Entfernen).
- **Buttons.** Primary (blue) and secondary (grey) capsules; side by side they share the width
  (✕ Ändern / ✓ Passt). Every tap target is at least 44px, also where the visible circle is smaller.
- **Controls you can drag.** The tab bar thumb, every segmented control and every switch knob follow
  the finger and snap on release; a tap works as well.
- **Scrolling and zoom.** The page scrolls inside body, never the window: on iOS the whole page (bars
  included) can no longer be dragged down past the top or pulled to refresh, while the content keeps its
  own bounce at both ends (pushed pages and lists likewise). No pinch or double-tap zoom on touch screens,
  and no zoom when the keyboard opens (viewport maximum-scale=1, and fields there are never under 16px);
  the browser's text size setting still works and reflows the layout like a narrower screen.
- **Sammeln** (Schüler). One page per kind; on each the form is a white card with its button at the
  card's foot, like every other card, and what you handed in follows under "Von dir".
  - Fotos: one photo Sammlung. A dashed drop field that stays put (drag photos onto it or anywhere onto
    the card, or tap it to pick them). While nothing is chosen it reaches down to the tags; once photos
    are chosen they line up in a strip of fixed height under it. Then a tag: one of the Redaktion's
    (`D.PHOTO_TAGS`) as pills, or your own word in the plain field under them (typing in it unpicks the
    pill, picking a pill empties it). The card never changes height. Under "Von dir" each photo is
    labelled with its tag.
  - Zitate: one quote Sammlung, two fields, "Zitat" and "Name oder Quelle"; teacher or classmate follows
    from the source.
  - Erinnerungen, Ideen: their own pages. Pills above the one text field pick which kind (the open
    Sammlungen of that kind, e.g. Schönste Erinnerung / Peinlichster Moment, Abizeitung / Abistreich);
    the placeholder is that kind's prompt, and what you wrote stays when you switch. Under "Von dir"
    every entry is labelled with its kind, whichever pill is picked.
  - Picks are pills: outlined, the chosen one filled in ink.
  - The text fields have a fixed height (taller for memories and ideas) and scroll inside, so the form
    stays the main thing on screen and "Von dir" just below it.
  - Students see only Eingereicht or Zurückgenommen (they took it back themselves), as the line under an
    entry, never a pill. What the Redaktion decides (angenommen / abgelehnt) is the Redaktion's.
  - Your own entry, while you can still change it, is the same form on its page. On the home page each
    tile shows how many are yours and a dashed "+ Hochladen" / "+ Schreiben" slot.
- **Steckbrief**: its picks are the same pills; the two photo slots (Heute, Damals) are drop fields like
  every upload (drag a photo onto one, or tap to pick).
- **Redaktion, Beiträge**: Zitate and Fotos open their one Sammlung directly (no list of one). Photos are
  grouped by tag, and the Sammlung keeps the tag list students pick from (Stichwörter: add, remove).
  Erinnerungen and Ideen list their kinds (Sammlungen); a new one becomes a pill for students, with its
  description as the placeholder. "Zurückgenommen" on both sides; the Redaktion still moderates
  (angenommen / abgelehnt), students never see it.
- **Bottom sheets** on phones are edge to edge and reach the bottom of the screen, rounded at the top
  only, like on iOS. A ticket in the bar's Erledigt list opens as one (its timeline, Zurückholen at the
  foot while you still can), like a handed-in poll does for students.
- **The bottom bar belongs to the home page.** Every other page (`Page.mount`, `dock: false`) has none,
  and pages pushed over the home page (a ticket, poll results) hide it while they are open. Every page
  scrolls by at least a pixel, so iOS's bounce answers even when everything fits.
- **No slivers.** "Von dir" under a Sammeln form shows at least the design's spacing (`--inset`, 24px)
  of its first entry at the bottom of the screen or none of it: if less would show, the section moves down until it starts just below the
  edge (checked again when the size changes and when the fonts are in).
- **Swiping the decks** (ticket carousel, poll stack). The first few pixels of a drag decide its
  direction, and it stays locked until the finger lifts. Sideways browses (carousel) or skips (stack),
  and nothing scrolls along. Down on the card (anywhere, not just the header) pulls it to hand it in,
  unless a list in the card can still scroll up, which then scrolls first. Up is left to the browser: a
  list in the card scrolls, or the page. Only a list that really overflows keeps a vertical swipe to itself.
- **Hand-drawn doodles** (`DOODLES` in chrome.js): ink, not lines. Every stroke is a filled vector shape
  that swells and tapers like a pen and wanders a little off its path (no filters, so crisp at any size;
  strokes of one colour never darken where they overlap; a doodle that should look lighter gets its
  opacity as a whole). One pen for all of them (2.6px on screen): a doodle is drawn at the size it is
  shown, never stretched, so a bigger arrow is not drawn with a fatter pen. Text colour with one red
  detail, drawn on stroke by stroke when they appear.
  Beside the poll stack a hand-drawn arrow on each side (leaving the card rising a little, arcing over
  and dropping steeply outwards; the two drawn slightly differently) says the cards can be swiped
  away; hidden with one card left and while swiping. When everything is done the deck shows a doodle as
  the reward instead of a tick: a paper plane flying off (all polls handed in), a mug having a nap
  (no tickets). The last card done adds a little ink confetti around it.
- **More ink, small and quiet.**
  - Empty lists show a doodle above their line: a magnifying glass with a red question mark (nothing
    found), an empty frame hanging crooked with a cobweb (no collection, photos or contributions yet), a
    pencil having a nap (no documents, no drafts).
  - A pick on a poll is a hand-drawn cross in its circle, as on a paper ballot (not a filled tick), a
    bit bigger than the circle, like one made by hand on a form.
  - Handing something in (Abgeben on a poll card, ↑ on a ticket) lets a small ink paper plane take off from
    the button and fade away.
  - Magazin: section headings get a short red pen line under the words, drawn on as they come into view.
  - The logo: a clock at twenty past eight with the twenty minutes late filled in the accent (AbiZeitBetrug
    comes from Arbeitszeitbetrug: the grade that is always late). Ink and the accent only, so it follows the
    side (red for students, blue for the Redaktion).
  - Easter eggs: the logo wobbles when tapped (with a few pen sparkles) and spins after five quick taps;
    the sleeping mug wakes up for a moment when tapped.
- **Picking people** in a person poll: the picked ones move to the top of the list as ordinary rows and
  scroll with it (nothing sticks above it).
- **Motion.** Press feedback ~150ms, state changes ~220ms, opening ~300ms, a page push 340ms, a card
  flying into the bar 380ms.

## Ticket model the Redaktion drafts assume

Implemented in the backend (migration 022, `docs/implementation-contract.md`, Tickets); the screens
are drawn for it.

- **Who:** any Redaktion member writes a ticket for one or more members (`from`, `to`). The writer
  checks the result (`review`, on by default; off means "Erledigt" finishes it). A ticket only for
  yourself has no check. No area reviewers, no binding/advisory votes.
- **Fields:** title, optional description, Bereich (a label), optional due date, `review`.
  Dropped: size, page estimate, type (an article is simply a ticket that someone hands a text in for).
  The ticket number stays internal; the screens never show it.
- **History (`events`, oldest first):** `created` (with the description), `submitted` (optional note
  and optional text), `approved`, `changes` (required text), `finished` (no review; also optional note
  and text), `reopened` (a Passt taken back). The current stage follows from the last event:
  work → check → done, and `changes` sends it back to work on the same ticket.
- **No comments.** The two moments that need words have their own field: the note on a hand-in and
  the required text on ✕ Ändern. Anything in between is a conversation, not part of the ticket.
- **Texts, not files:** a hand-in can carry a text (title + Markdown body, edited in a small editor:
  bold, italic, heading, list, quote; the portal already has a Markdown editor in `web/src/Editor.tsx`).
  What is handed in is a frozen copy; a revision after `changes` starts from a copy of the last text.
  No file uploads: the backend has none for tickets, and production uploads are off.
- **API:** `POST /tickets/{id}/submit` (note, text), `/approve`, `/changes` (text), `/takeback`; the
  ticket carries its `steps` and the derived `stage` (work, check, done).

**The card is its timeline** (`tickets.js`), built like a poll card: header, one grey inset box with
the timeline, the action along the whole bottom edge. Past steps are quiet grey dots on a
solid line; your open step is the loudest line in the box (blue "you are here" ring, what to do, what
happens next). To check something the footer is **✕ Ändern** (secondary) / **✓ Passt** (primary), equally wide;
✕ asks what should change. A Passt you gave can be taken back from the Erledigt list (Zurückholen,
"Wieder geöffnet" in the timeline), so approving is never final. Your own task ends in a message bar: **+** writes a text, the field takes a
note, **↑** hands both in. A handed-in text is its own white tile (tap anywhere to read it); the note
follows as ordinary step text. A handed-in text tile has a copy button; its reader page shows it as a
document with "Kopieren". Long text stops after two lines with "mehr" (blue, it is a tap target). One accent: blue for your turn and your action; green and red
only as the small outcome badges. Every ticket where it is your turn is in the one carousel;
the rest (someone else's turn, finished) is in the bar's Erledigt list, whose rows open the same
ticket page.

## Magazin (editorial variant; with Pult, the default)

Same screens and components; `magazin.css` only sets tokens and type, so the real app can adopt it by
moving its token block into `:root`. The state below is a checkpoint: git tag `magazin-stand-1`
(`magazin.css` is not changed by the variations).

- **Type.** Two fonts and no extra styles: Metropolis (open licence, Fontsource on jsDelivr; the real app
  can bundle `@fontsource/metropolis`) for headings, buttons and controls, Merriweather for everything you
  read, including the grey meta lines and dates. No caps, no wide tracking.
- **Colour.** Ink on paper: warm paper page `#EEECE7`, white cards, ink `#111` as the action colour
  (primary buttons, selection, bars, done), one red `#E0241B` for accents (the pen line under headings,
  unread dots, the logo) and destructive actions.
- **Shape.** Radii by depth, never by kind, so everything at the same depth has the same corners: 18px on
  the page or floating over it (cards, sheets, alerts, the list panel, menus, the bar, lists, groups,
  tiles, photos, page fields and segmented controls, the document box, back and + buttons as rounded
  squares); 12px inside one of those (buttons and text tiles in a card, groups, fields and segmented
  controls in a sheet, the pencil, a page control's thumb); 8px inside a 12px box (thumbs in a sheet's
  segmented control, the send button, stepper buttons, date pills). Circles only for markers that are
  not buttons (ticks, avatars, dots, timeline points); toggles stay capsules. Padding and spacing do not
  change with the radii: `--inset` and `--card-geo` keep them.
- **Square buttons are quiet.** The + beside a section head and the pencil or copy button in a box's corner
  are a grey tile (the opaque grey on white), no glass, no shadow. Only the controls in the top bar (back,
  the mode switch) float in white glass, since the page scrolls under them.
- **Editorial details.** Section heads are not numbered; a heading on two lines is balanced, and its pen line runs
  under the last line, as wide as the heading; the parts of
  a meta line are split by a slash in the meta line's grey (a red deadline sits between them); the count on a card reads like a page number; a quote is a pull
  quote; documents are set like an article.
- **Grey buttons and fields** (secondary, disabled, ✕, chips, the search field on a card, the note field
  and the comment field of a ticket, text tiles on a card, tab bars and the search fields on a page, the
  tab pill at the top) are opaque in both variants: the grey fill over the colour they sit on (white in a
  card or sheet, the page colour on the page), so nothing scrolling under them shows through.
- **A text you are about to hand in** sits on the card above the note field, as the same tile as the texts
  in the timeline (× where those have the copy button), not nested in the field.

## Magazin variations

Each one is `magazin.css` plus a section of `magazin-varianten.css` (`html.t-magazin.t-<name>`): same two
fonts, no caps, radii by depth. Each pushes the references further in one direction, to pick from or mix.

- **Bulletin** (`?v=bulletin`, the Red Bulletin spreads). Red is the brand: filled buttons, picks, the
  leading result bar, progress and the current step are red; text actions stay ink, so red text still means
  destructive. Heavy italic headlines set tight, the first part of a card's meta line (Bereich, rule) as a
  red kicker, tile icons in black.
- **Cover** (`?v=cover`, the 032c cover). Stark black on white: white page, very big upright headlines,
  flat boxes framed by a hairline instead of shadows, the bottom bar and the selected tab in solid black,
  numbers and icons in black.
- **Pult** (`?v=pult`, the default). The two sides look slightly different: students see the magazine (the warm paper),
  the Redaktion the editorial desk (a cooler, whiter page, `#E9ECF0`, and the editor's blue pencil
  `#2453D4` as the accent instead of the brand's red, the logo and notices like "2 neu" included; red stays
  for the kinds' own colours (the Zitate tile), destructive actions, deadlines running out, warnings and a
  request for changes). Nothing else changes; on the home
  page the page colour follows the Schüler / Redaktion switch. Every page marks its side on `html`
  (`mode-schueler` / `mode-redaktion`: `Page.mount`, and the switch on the home page).
- **Spalte** (`?v=spalte`, the Merriweather sample). Grey newsprint page, flat white cards, documents and
  step notes justified and hyphenated, the line under a page title as a bold sans subhead, lists and action
  groups on the page without boxes, between hairlines.
