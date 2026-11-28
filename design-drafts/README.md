# Design drafts (not functional)

Static HTML/CSS/JS sketches for the student poll cards. They exist only to try out
mechanics and visual directions before anything is built in the real portal.

- **Not part of the app.** Nothing here is imported by `deployables/portal/web` or the server.
- **Not functional.** No backend, no auth, no API calls. Polls, names and answers are
  hard-coded placeholders; nothing is saved (a reload resets everything).
- **Throwaway.** If a draft is kept, the relevant ideas get re-implemented in the portal
  code; these files are not meant to be maintained or reused as-is.

## Contents

| File | What it is |
| --- | --- |
| `index.html` | Entry page linking the drafts and visual styles |
| `app.html` | The app: Schüler mode with polls as a stack (swipe either way to skip, pull down to submit), Redaktion mode with tickets as a carousel |
| `carousel.js`, `stack.js` | The two card decks (carousel, swipe-away stack) as shared components |
| `app.js` | Home screen with the Schüler / Redaktion mode switch, used by app.html |
| `tickets.js`, `redaktion.js`, `redaktion.css` | Redaktion mode: ticket cards, ticket detail, "Neues Ticket" and "Zurückgeben" sheets, poll list, contributions, admin rows |
| `entwuerfe.html` | Poll drafts page, pushed from the Redaktion mode |
| `ios.css`, `chrome.js`, `cards.js` | Shared look, floating bars/menus and placeholder poll cards |
| `themes.css`, `themes.js` | Style variants: Basis, Jahrbuch, Abiball, Knast (only via `?v=` links on the index page) |

Open `index.html` directly in a browser.

## Ticket model the Redaktion drafts assume

Simpler than the current backend (`docs/implementation-contract.md`, Tickets). Nothing here is
implemented; it is the model the screens are drawn for.

- **Who:** any Redaktion member writes a ticket for one or more members (`from`, `to`). The writer
  checks the result (`review`, on by default; off means handing in finishes it). Writing a ticket
  only for yourself has no review. No area reviewers, no binding/advisory votes.
- **States:** `in_arbeit` → `pruefung` (handed in) → `fertig`. From `pruefung` the writer either
  approves (`fertig`) or gives it back with a required note (`in_arbeit`, next round).
  Whoever handed it in can take it back until it is checked.
- **Fields:** title (what to do), optional description (shown as the writer's first message),
  Bereich (a label), optional due date, `review`. Hand-ins can carry a note and an attachment or
  link. Dropped: size, page estimate, type.
- **Conversation:** one log per ticket: comments, hand-ins (with note), give-backs (with note),
  approvals, edits.

From the viewer's side this gives exactly three kinds of cards in the deck, each with its own label,
message and buttons: **Aufgabe** (someone gave you work → Fertig), **Zurück von …** (it came back
with a note → Fertig), **Zu prüfen** (someone finished your ticket → Zurückgeben / Freigeben).
Everything else (with someone else, finished) is in the bar's Erledigt list, where rows open the
ticket and hand-ins can be taken back.
