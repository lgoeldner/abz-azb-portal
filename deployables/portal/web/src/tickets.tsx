import { PageHead, panel } from './ui';

// Interim: tickets moved to the timeline model (backend migration 022); the board and ticket pages are rebuilt
// from design-drafts/ (tickets.js) in the UI port. Until then the pages only say so. PROJECT_MANAGEMENT is off
// in production.
function Rebuilding() {
  return (
    <>
      <PageHead title="Tickets" />
      <p role="status" className={`${panel} text-sm text-muted`}>
        Tickets werden gerade neu gebaut.
      </p>
    </>
  );
}

export const Board = Rebuilding;
export const NewTicket = Rebuilding;
export const TicketPage = Rebuilding;
