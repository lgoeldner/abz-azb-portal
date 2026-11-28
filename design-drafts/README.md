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
| `tickets.js`, `redaktion.js`, `redaktion.css` | Redaktion mode: ticket timeline cards, ticket detail, "Abgeben", "Ändern lassen" and "Neues Ticket" sheets, poll list, contributions, admin rows |
| `entwuerfe.html` | Poll drafts page, pushed from the Redaktion mode |
| `ios.css`, `chrome.js`, `cards.js` | Shared look, floating bars/menus and placeholder poll cards |
| `themes.css`, `themes.js` | Style variants: Basis, Jahrbuch, Abiball, Knast (only via `?v=` links on the index page) |

Open `index.html` directly in a browser.

## Ticket model the Redaktion drafts assume

Simpler than the current backend (`docs/implementation-contract.md`, Tickets). Nothing here is
implemented; it is the model the screens are drawn for.

- **Who:** any Redaktion member writes a ticket for one or more members (`from`, `to`). The writer
  checks the result (`review`, on by default; off means "Erledigt" finishes it). A ticket only for
  yourself has no check. No area reviewers, no binding/advisory votes.
- **Fields:** title, optional description, Bereich (a label), optional due date, `review`.
  Dropped: size, page estimate, type.
- **History (`events`, oldest first):** `created` (with the description), `submitted` (optional note
  and file), `approved`, `changes` (required text), `finished` (no review), `comment`. The current
  stage follows from the last non-comment event: work → check → done, and `changes` sends it back
  to work on the same ticket.
- **New in the backend would be:** a file or link on a hand-in, the required text on `changes`, and
  the writer as the one who checks.

**The card is its timeline** (`tickets.js`), built like a poll card: header, one grey inset box with
the timeline, the action as full-width capsules at the bottom. Past steps are quiet grey dots on a
solid line; your open step is the loudest line in the box (blue "you are here" ring, what to do, what
happens next). The footer is **✓ Erledigt** (blue) to hand in, or **✕** (grey) / **✓** (blue) to check
something; ✕ asks what should change. One accent: blue for your turn and your action; green and red
only as the small outcome badges. Every ticket where it is your turn is in the one carousel;
the rest (someone else's turn, finished) is in the bar's Erledigt list, whose rows open the same
timeline with comments.
