import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, ApiError, json } from './api';
import type { Area, Me, Ticket, TicketEvent } from './api';
import {
  ago,
  AreaTag,
  Avatar,
  btn,
  Failure,
  heading,
  Loading,
  StatusPill,
  statusTone,
  useData,
  type TicketStatus,
} from './ui';
import './TicketCards.css';

/** A ticket is finished when it is done and approved by a binding review of the current round. */
export const isFinishedTicket = (ticket: Ticket) => ticket.status === 'done' && ticket.approved;

const byUpdatedAsc = (a: Ticket, b: Ticket) => Date.parse(a.updated_at) - Date.parse(b.updated_at);
const byUpdatedDesc = (a: Ticket, b: Ticket) => Date.parse(b.updated_at) - Date.parse(a.updated_at);
/** Work first, then what only waits for an approval. */
const taskRank = (ticket: Ticket) => ['review', 'in_progress', 'todo', 'done'].indexOf(ticket.status);

// ---------------------------------------------------------------- Rules (same as the server)

export const assignedTo = (ticket: Ticket, userId: string) => ticket.assignees.some((a) => a.id === userId);
export const isAreaReviewer = (area: Area | undefined, userId: string) =>
  !!area?.reviewers.some((r) => r.id === userId);
export const hasVoted = (ticket: Ticket, userId: string) => ticket.reviews.some((r) => r.user.id === userId);
/** Votes count in review and while done waits for an approval. */
export const isReviewing = (ticket: Ticket) =>
  ticket.status === 'review' || (ticket.status === 'done' && !ticket.approved);
const isOpen = (ticket: Ticket) => ticket.status === 'todo' || ticket.status === 'in_progress';
/** Self approval: the sole assignee is a default reviewer of the Bereich, XS/S aufgabe. */
export const canSelfApprove = (userId: string, ticket: Ticket, area?: Area) =>
  ticket.assignees.length === 1 &&
  assignedTo(ticket, userId) &&
  isAreaReviewer(area, userId) &&
  (ticket.size === 'XS' || ticket.size === 'S') &&
  ticket.type === 'aufgabe';
/** The viewer may cast a vote now (binding or advisory). Assignees only under the self approval rule. */
export const canVote = (ticket: Ticket, userId: string, area?: Area) =>
  isReviewing(ticket) && (!assignedTo(ticket, userId) || canSelfApprove(userId, ticket, area));
/** It is the viewer's turn: they work on it, or their binding review is missing. */
export function isViewerTurn(ticket: Ticket, userId: string, area?: Area) {
  if (isOpen(ticket)) return assignedTo(ticket, userId);
  if (!isReviewing(ticket) || hasVoted(ticket, userId)) return false;
  return assignedTo(ticket, userId) ? canSelfApprove(userId, ticket, area) : isAreaReviewer(area, userId);
}

const staleAfter = 7 * 24 * 60 * 60 * 1000;

export function needsTicketUpdate(ticket: Ticket, viewerId: string, now = Date.now()) {
  return isOpen(ticket) && assignedTo(ticket, viewerId) && Date.parse(ticket.updated_at) <= now - staleAfter;
}

export function TicketUpdateBadge() {
  return <span className="rounded-full bg-wait-tint px-2.5 py-0.5 text-xs font-bold text-wait">Update fehlt</span>;
}

export type TicketAttention = { ticket: Ticket; reason: 'review' | 'changes' | 'update' };

export function ticketAttention(tickets: Ticket[], areas: Area[], viewerId: string, now = Date.now()) {
  const byArea = new Map<string, TicketAttention[]>();
  const areaById = new Map(areas.map((area) => [area.id, area]));
  for (const ticket of tickets) {
    const area = areaById.get(ticket.area_id);
    if (!area) continue;
    let reason: TicketAttention['reason'];
    if (needsTicketUpdate(ticket, viewerId, now)) {
      reason = 'update';
    } else {
      if (!isReviewing(ticket) || ticket.approved) continue;
      const needsChanges =
        ticket.assignees.length > 0 &&
        ticket.reviews.some(
          (review) => review.binding && review.verdict === 'changes' && !assignedTo(ticket, review.user.id),
        );
      const mine = assignedTo(ticket, viewerId);
      if (needsChanges ? !mine : mine || !isViewerTurn(ticket, viewerId, area)) continue;
      reason = needsChanges ? 'changes' : 'review';
    }
    const item: TicketAttention = { ticket, reason };
    const items = byArea.get(area.id);
    if (items) items.push(item);
    else byArea.set(area.id, [item]);
  }
  return areas.flatMap((area) => {
    const items = byArea.get(area.id);
    return items ? [{ area, items }] : [];
  });
}

export type MyTasksData = {
  /** The viewer is a listed reviewer of at least one area. Otherwise the waiting list is hidden. */
  canReview: boolean;
  /** Unfinished tickets assigned to the viewer: review, in progress, todo, then done awaiting approval. */
  mine: Ticket[];
  /** Tickets in the viewer's review areas without a vote of the viewer, oldest change first. Never their own tickets. */
  waiting: Ticket[];
  /** The carousel: tickets where it is the viewer's turn first, then the rest of mine. */
  slides: Ticket[];
};

export function summarizeTickets(tickets: Ticket[], areas: Area[], viewerId: string): MyTasksData {
  const reviewAreaIds = new Set(
    areas.filter((area) => area.reviewers.some((reviewer) => reviewer.id === viewerId)).map((area) => area.id),
  );
  // A vote only binds in an area the viewer is a listed reviewer of, admins included.
  const canReview = reviewAreaIds.size > 0;
  const mine = tickets
    .filter((ticket) => assignedTo(ticket, viewerId) && !isFinishedTicket(ticket))
    .sort((a, b) => taskRank(a) - taskRank(b) || byUpdatedDesc(a, b));
  const waiting = canReview
    ? tickets
        .filter(
          (ticket) =>
            isReviewing(ticket) &&
            !assignedTo(ticket, viewerId) &&
            reviewAreaIds.has(ticket.area_id) &&
            !hasVoted(ticket, viewerId),
        )
        .sort(byUpdatedAsc)
    : [];
  const areaById = new Map(areas.map((area) => [area.id, area]));
  const turn = (ticket: Ticket) => (isViewerTurn(ticket, viewerId, areaById.get(ticket.area_id)) ? 0 : 1);
  const slides = [...mine, ...waiting].sort((a, b) => turn(a) - turn(b));
  return { canReview, mine, waiting, slides };
}

// ---------------------------------------------------------------- Latest event and who acts next

const who = (user: { id: string; name: string }, viewerId: string) => (user.id === viewerId ? 'Du' : user.name);

/** "Mona, Rita und 2 weitere", the viewer as "Du". */
export function nameList(users: { id: string; name: string }[], viewerId: string) {
  const names = users.map((u) => who(u, viewerId));
  if (names.length <= 3)
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names.join('');
  return `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere`;
}

const isStatus = (value: string | undefined): value is TicketStatus => !!value && value in statusTone;

/** What the actor did, from the server-defined event kind and detail. */
export function eventVerb(event: TicketEvent): string {
  if (event.kind === 'comment') return 'hat kommentiert';
  if (event.kind === 'status') {
    const to = event.detail.split('->')[1];
    return isStatus(to) ? `hat den Status auf „${statusTone[to].label}“ gesetzt` : 'hat den Status geändert';
  }
  if (event.kind === 'assign') return 'hat die Zuständigkeit geändert';
  if (event.kind === 'review') {
    const verdict = event.detail.split(':')[0];
    return verdict === 'approve' ? 'hat freigegeben' : verdict === 'changes' ? 'wünscht Änderungen' : 'hat abgestimmt';
  }
  return 'hat die Aufgabe bearbeitet';
}

/** Who has to do something next, derived from the ticket rules. */
export function nextUp(ticket: Ticket, area: Area | undefined, viewerId: string): string {
  if (ticket.status === 'done' && ticket.approved) return 'Nichts mehr offen';
  if (isOpen(ticket)) {
    return ticket.assignees.length
      ? nameList(ticket.assignees, viewerId)
      : 'Niemand zuständig, alle aus der Redaktion können übernehmen';
  }
  const reviewers = (area?.reviewers ?? []).filter((r) => !assignedTo(ticket, r.id));
  if (ticket.status === 'done') {
    return reviewers.length
      ? `Abnahme durch ${nameList(reviewers, viewerId)}`
      : 'Abnahme durch eine weitere Person aus der Redaktion';
  }
  const pending = reviewers.filter((r) => !hasVoted(ticket, r.id));
  return pending.length ? `Review durch ${nameList(pending, viewerId)}` : 'Review durch alle anderen aus der Redaktion';
}

/** "Du hast kommentiert" style line with the time, or the creation when nothing happened yet. */
export function TicketPulse({
  ticket,
  area,
  viewerId,
  className = '',
}: {
  ticket: Ticket;
  area?: Area;
  viewerId: string;
  className?: string;
}) {
  const event = ticket.last_event ?? null;
  const actor = event ? event.actor : ticket.created_by;
  const at = event ? event.created_at : ticket.created_at;
  const quote = event?.kind === 'comment' ? event.body.trim() : '';
  return (
    <dl className={`ticket-pulse grid gap-3 text-sm ${className}`}>
      <div className="min-w-0">
        <dt className="text-xs font-bold text-muted">Zuletzt</dt>
        <dd className="mt-1 flex min-w-0 items-start gap-2">
          <Avatar user={actor} />
          <span className="min-w-0 break-words">
            <strong className="font-semibold">{who(actor, viewerId)}</strong>{' '}
            {event ? eventVerb(event) : 'hat die Aufgabe angelegt'}
            <span className="text-muted">
              {' · '}
              <time dateTime={at}>{ago(at)}</time>
            </span>
            {quote && <span className="mt-0.5 line-clamp-2 block break-words text-muted">{quote}</span>}
          </span>
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-bold text-muted">Als Nächstes</dt>
        <dd className="mt-1 break-words font-semibold">{nextUp(ticket, area, viewerId)}</dd>
      </div>
    </dl>
  );
}

// ---------------------------------------------------------------- The one primary action

export type CardAction =
  | { kind: 'claim'; label: string }
  | { kind: 'status'; label: string; to: TicketStatus }
  | { kind: 'vote'; label: string }
  | { kind: 'open'; label: string };

/** The one thing the viewer can do right on the card; permissions as on the ticket page. */
export function cardAction(ticket: Ticket, viewerId: string, area?: Area): CardAction {
  const mine = assignedTo(ticket, viewerId);
  if (isOpen(ticket) && !mine) return { kind: 'claim', label: ticket.assignees.length ? 'Mitmachen' : 'Übernehmen' };
  if (mine && ticket.status === 'todo') return { kind: 'status', label: 'Starten', to: 'in_progress' };
  if (mine && ticket.status === 'in_progress') return { kind: 'status', label: 'Zur Review geben', to: 'review' };
  if (canVote(ticket, viewerId, area) && !hasVoted(ticket, viewerId)) return { kind: 'vote', label: 'Abstimmen' };
  return { kind: 'open', label: 'Öffnen' };
}

function actionError(e: unknown) {
  if (e instanceof ApiError && e.status === 409) return 'Die Aufgabe wurde inzwischen geändert. Bitte erneut prüfen.';
  if (e instanceof ApiError && e.status === 403) return 'Dafür fehlt dir die Berechtigung.';
  return e instanceof Error ? e.message : 'Das hat nicht geklappt.';
}

export function TicketCard({
  ticket,
  area,
  position,
  viewerId,
  place,
}: {
  ticket: Ticket;
  area?: Area;
  position: number;
  viewerId: string;
  /** "2 / 5" in the carousel. */
  place?: string;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const action = cardAction(ticket, viewerId, area);
  const turn = isViewerTurn(ticket, viewerId, area);

  async function run() {
    if (action.kind === 'claim' || action.kind === 'status') {
      setBusy(true);
      setError('');
      try {
        await api(
          `/tickets/${ticket.id}/${action.kind === 'claim' ? 'claim' : 'status'}`,
          action.kind === 'claim' ? json('POST') : json('POST', { version: ticket.version, status: action.to }),
        );
      } catch (e) {
        setError(actionError(e));
      } finally {
        // Also after a failure: a stale version must not stay on the card.
        await client.invalidateQueries();
        setBusy(false);
      }
    }
  }

  const actionClass = `${btn.redaktion} ticket-card__action relative z-10 min-h-12 w-full text-center`;
  return (
    <article
      aria-label={`#${ticket.number} ${ticket.title}`}
      className="ticket-card relative flex h-full min-w-0 flex-col border border-line bg-white"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <AreaTag name={ticket.area_name} position={position} />
        <StatusPill status={ticket.status} />
        {needsTicketUpdate(ticket, viewerId) && <TicketUpdateBadge />}
        {turn && (
          <span className="rounded-full bg-redaktion px-2.5 py-0.5 text-[13px] font-bold text-white">Du bist dran</span>
        )}
        {place && (
          <span className="ml-auto text-xs tabular-nums text-muted" aria-hidden="true">
            {place}
          </span>
        )}
      </div>
      <h3 className="mt-3 min-w-0">
        <Link
          to={`/tickets/${ticket.id}`}
          className="font-display line-clamp-3 break-words text-2xl font-bold leading-tight after:absolute after:inset-0 after:content-['']"
        >
          {ticket.title}
        </Link>
      </h3>
      {ticket.goal && (
        <p className="mt-2 line-clamp-3 break-words text-[15px] leading-snug text-muted">{ticket.goal}</p>
      )}
      <TicketPulse ticket={ticket} area={area} viewerId={viewerId} className="mt-4" />
      <div className="mt-auto pt-4">
        {error && (
          <p role="alert" className="ticket-card__inset mb-2 !bg-bad-tint text-sm text-bad">
            {error}
          </p>
        )}
        {action.kind === 'claim' || action.kind === 'status' ? (
          <button type="button" className={actionClass} disabled={busy} onClick={() => void run()}>
            {action.label}
          </button>
        ) : (
          <Link
            to={action.kind === 'vote' ? `/tickets/${ticket.id}#review-heading` : `/tickets/${ticket.id}`}
            className={
              action.kind === 'vote'
                ? actionClass
                : `${btn.secondary} ticket-card__action relative z-10 min-h-12 w-full`
            }
          >
            {action.label}
            {action.kind === 'open' && <ArrowRight aria-hidden="true" className="size-4 shrink-0" />}
          </Link>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- Carousel

function Slides({ queue, areas, viewerId }: { queue: MyTasksData; areas: Area[]; viewerId: string }) {
  const slides = queue.slides;
  const areaById = new Map(areas.map((area) => [area.id, area]));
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
        <p>Für dich sind gerade keine Aufgaben offen.</p>
      </div>
    );
  }

  return (
    <>
      <ul
        aria-label="Offene Aufgaben für dich"
        className="ticket-carousel__track"
        id={trackId}
        ref={track}
        onScroll={(event) => onScroll(event.currentTarget)}
        onFocus={(event) => {
          const index = [...event.currentTarget.children].findIndex((slide) => slide.contains(event.target));
          if (index >= 0 && index !== active) move(index);
        }}
      >
        {slides.map((ticket, index) => {
          const area = areaById.get(ticket.area_id);
          return (
            <li key={ticket.id} className="ticket-carousel__slide">
              <TicketCard
                ticket={ticket}
                area={area}
                position={area?.position ?? 1}
                viewerId={viewerId}
                place={slides.length > 1 ? `${index + 1} / ${slides.length}` : undefined}
              />
            </li>
          );
        })}
      </ul>
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            className={btn.icon}
            aria-label="Vorherige Aufgabe"
            aria-controls={trackId}
            disabled={active <= 0}
            onClick={() => move(active - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <span className="text-xs tabular-nums text-muted" role="status">
            <span className="sr-only">{`Aufgabe ${active + 1} von ${slides.length}`}</span>
            <span aria-hidden="true">
              {active + 1} / {slides.length}
            </span>
          </span>
          <button
            type="button"
            className={btn.icon}
            aria-label="Nächste Aufgabe"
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
  return (
    <section aria-labelledby="home-tickets" className="ticket-carousel mb-8 min-w-0">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="home-tickets" className={heading}>
            Meine Aufgaben
          </h2>
          <Link
            to="/tickets/neu"
            className={`${btn.icon} border border-muted/50 hover:border-muted`}
            aria-label="Neue Aufgabe"
            title="Neue Aufgabe"
          >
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
          Alle Aufgaben <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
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
        ) : !queue || !areas.data ? (
          <Loading />
        ) : (
          <Slides queue={queue} areas={areas.data} viewerId={viewer.id} />
        )}
      </div>
    </section>
  );
}
