import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Area, Me, Ticket } from './api';
import { AreaTag, Failure, Loading, StatusPill, btn, heading, useData } from './ui';
import './TicketCards.css';

/** A ticket is finished when it is done and approved by a binding review of the current round. */
export const isFinishedTicket = (ticket: Ticket) => ticket.status === 'done' && ticket.approved;

const byUpdatedAsc = (a: Ticket, b: Ticket) => Date.parse(a.updated_at) - Date.parse(b.updated_at);
const byUpdatedDesc = (a: Ticket, b: Ticket) => Date.parse(b.updated_at) - Date.parse(a.updated_at);
/** Work first, then what only waits for an approval. */
const taskRank = (ticket: Ticket) => ['review', 'in_progress', 'todo', 'done'].indexOf(ticket.status);

export type MyTasksData = {
  /** The viewer is a listed reviewer of at least one area. Otherwise the waiting list is hidden. */
  canReview: boolean;
  /** Unfinished tickets assigned to the viewer: review, in progress, todo, then done awaiting approval. */
  mine: Ticket[];
  /** Tickets in the viewer's review areas without a vote of the viewer, oldest change first. Never their own tickets. */
  waiting: Ticket[];
};

export function summarizeTickets(tickets: Ticket[], areas: Area[], viewerId: string): MyTasksData {
  const reviewAreaIds = new Set(
    areas.filter((area) => area.reviewers.some((reviewer) => reviewer.id === viewerId)).map((area) => area.id),
  );
  // A vote only binds in an area the viewer is a listed reviewer of, admins included.
  const canReview = reviewAreaIds.size > 0;
  const mine = tickets
    .filter((ticket) => ticket.assignees.some((a) => a.id === viewerId) && !isFinishedTicket(ticket))
    .sort((a, b) => taskRank(a) - taskRank(b) || byUpdatedDesc(a, b));
  const waiting = canReview
    ? tickets
        .filter(
          (ticket) =>
            (ticket.status === 'review' || (ticket.status === 'done' && !ticket.approved)) &&
            !ticket.assignees.some((a) => a.id === viewerId) &&
            reviewAreaIds.has(ticket.area_id) &&
            !ticket.reviews.some((review) => review.user.id === viewerId),
        )
        .sort(byUpdatedAsc)
    : [];
  return { canReview, mine, waiting };
}

function TicketSlides({ queue, positions }: { queue: MyTasksData; positions: Map<string, number> }) {
  const slides = [...queue.mine, ...queue.waiting];
  const track = useRef<HTMLUListElement>(null);
  const trackId = useId();
  const [current, setCurrent] = useState(0);
  const active = Math.min(current, slides.length - 1);

  function centerPosition(element: HTMLUListElement, index: number) {
    const slide = element.children[index];
    const slideBounds = slide.getBoundingClientRect();
    const trackBounds = element.getBoundingClientRect();
    return slideBounds.left - trackBounds.left + (slideBounds.width - trackBounds.width) / 2;
  }

  function move(index: number) {
    const element = track.current;
    if (!element || index < 0 || index >= slides.length) return;
    element.scrollBy({
      left: centerPosition(element, index),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  function onScroll(element: HTMLUListElement) {
    if (slides.length < 2) return;
    const first = centerPosition(element, 0);
    const step = centerPosition(element, 1) - first;
    if (step > 0) setCurrent(Math.max(0, Math.min(slides.length - 1, Math.round(-first / step))));
  }

  if (!slides.length) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <svg
          className="size-12 shrink-0"
          viewBox="38 13 106 105"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M56 58H104L102 88C101 99 92 104 80 104C68 104 59 99 58 88ZM103 66C114 63 119 70 117 77C115 84 108 86 102 83M42 110C62 115 100 115 122 109M70 76q3.5 3.5 7 0m8 0q3.5 3.5 7 0M76.5 86q4.5 4.5 9 0M72 50c-5-6 4-10-1-17M86 48c-5-6 3-8 0-13" />
          <path stroke="var(--color-accent)" d="M112 34h9l-9 10h9M128 18h7l-7 8h7" />
        </svg>
        <p>Für dich sind gerade keine Tickets offen.</p>
      </div>
    );
  }

  return (
    <>
      <ul
        aria-label="Offene Tickets für dich"
        className="ticket-carousel__track"
        id={trackId}
        ref={track}
        onScroll={(event) => onScroll(event.currentTarget)}
      >
        {slides.map((ticket, index) => (
          <li key={ticket.id} className="ticket-carousel__slide">
            <Link
              to={`/tickets/${ticket.id}`}
              className="ticket-carousel__link flex h-full min-w-0 flex-col gap-2 rounded-ui border border-line bg-white p-4 transition-colors hover:border-accent"
              onFocus={() => move(index)}
            >
              <span className="line-clamp-2 break-words font-display text-base font-bold leading-snug">
                {ticket.title}
              </span>
              {ticket.goal && <span className="line-clamp-2 break-words text-sm text-muted">{ticket.goal}</span>}
              <span className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                <AreaTag name={ticket.area_name} position={positions.get(ticket.area_id) ?? 1} />
                <StatusPill status={ticket.status} />
              </span>
              {index >= queue.mine.length && (
                <span className="text-xs font-semibold text-muted">Wartet auf deine Freigabe</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            className={btn.icon}
            aria-label="Vorheriges Ticket"
            aria-controls={trackId}
            disabled={active <= 0}
            onClick={() => move(active - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <span className="text-xs tabular-nums text-muted" role="status">
            <span className="sr-only">{`Ticket ${active + 1} von ${slides.length}`}</span>
            <span aria-hidden="true">
              {active + 1} / {slides.length}
            </span>
          </span>
          <button
            type="button"
            className={btn.icon}
            aria-label="Nächstes Ticket"
            aria-controls={trackId}
            disabled={active >= slides.length - 1}
            onClick={() => move(active + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      )}
    </>
  );
}

export function TicketCarousel({ user }: { user: Me }) {
  const viewer = user.user;
  const tickets = useData<Ticket[]>('/tickets');
  const areas = useData<Area[]>('/areas');
  const error = tickets.error ?? areas.error;
  const queue = tickets.data && areas.data ? summarizeTickets(tickets.data, areas.data, viewer.id) : null;
  const positions = new Map((areas.data ?? []).map((area) => [area.id, area.position]));
  return (
    <section aria-labelledby="home-tickets" className="ticket-carousel mb-6 min-w-0">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="home-tickets" className={heading}>
            Tickets
          </h2>
          <Link to="/tickets/neu" className={btn.icon} aria-label="Neues Ticket" title="Neues Ticket">
            <svg
              className="size-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5.75v12.5M5.75 12h12.5" />
            </svg>
          </Link>
        </div>
        <Link to="/tickets" className={`${btn.text} min-h-11`}>
          Alle Tickets <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </div>
      <div>
        {error ? (
          <Failure
            error={error}
            retry={() => {
              tickets.refetch();
              areas.refetch();
            }}
          />
        ) : !queue ? (
          <Loading />
        ) : (
          <TicketSlides queue={queue} positions={positions} />
        )}
      </div>
    </section>
  );
}
