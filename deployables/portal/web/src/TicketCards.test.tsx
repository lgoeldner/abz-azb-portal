import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Area, Me, Ticket, TicketEvent } from './api';
import { cardAction, nextUp, summarizeTickets, ticketAttention, TicketCarousel } from './TicketCards';

const base = { status: 'active' as const, category_ids: [], created_at: '2026-09-01T00:00:00Z' };
const viewer: Me['user'] = { ...base, id: 'viewer', name: 'Mona Manager', role: 'manager' };
const rita = { id: 'rita', name: 'Rita Review' };
const otto = { id: 'otto', name: 'Otto Other' };
const me = { id: viewer.id, name: viewer.name };

const areas: Area[] = [
  { id: 'a1', name: 'Redaktion', position: 1, version: 1, reviewers: [rita] },
  { id: 'a2', name: 'Layout', position: 2, version: 1, reviewers: [me] },
];

const event = (over: Partial<TicketEvent> = {}): TicketEvent => ({
  id: 'e1',
  kind: 'comment',
  actor: rita,
  body: 'Bitte die Fotos prüfen',
  detail: '',
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over,
});

function ticket(over: Partial<Ticket> = {}): Ticket {
  return {
    id: 't1',
    number: 1,
    comment_count: 0,
    last_event: null,
    type: 'aufgabe',
    title: 'Angebote besorgen',
    body: '',
    area_id: 'a1',
    area_name: 'Redaktion',
    assignees: [me],
    created_by: rita,
    size: 'M',
    goal: '5 Angebote',
    est_pages: null,
    status: 'in_progress',
    round: 1,
    version: 7,
    approved: false,
    reviews: [],
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-02T10:00:00Z',
    status_changed_at: '2026-10-02T10:00:00Z',
    ...over,
  };
}

describe('card rules', () => {
  it('derives who acts next from status, assignees and Bereich reviewers', () => {
    const area = areas[0];
    expect(nextUp(ticket({ status: 'todo', assignees: [] }), area, viewer.id)).toMatch(
      /alle aus der Redaktion können übernehmen/,
    );
    expect(nextUp(ticket({ assignees: [me, otto] }), area, viewer.id)).toBe('Du und Otto Other');
    expect(nextUp(ticket({ status: 'review' }), area, viewer.id)).toBe('Review durch Rita Review');
    expect(nextUp(ticket({ status: 'done' }), area, viewer.id)).toBe('Abnahme durch Rita Review');
    expect(nextUp(ticket({ status: 'done', approved: true }), area, viewer.id)).toBe('Nichts mehr offen');
    // The reviewer who works on the ticket cannot review it.
    expect(nextUp(ticket({ status: 'review', assignees: [rita] }), area, viewer.id)).toMatch(/alle anderen/);
  });

  it('offers exactly the action the viewer may take', () => {
    expect(cardAction(ticket({ status: 'todo', assignees: [] }), viewer.id, areas[0])).toMatchObject({
      kind: 'claim',
      label: 'Übernehmen',
    });
    expect(cardAction(ticket({ status: 'todo', assignees: [otto] }), viewer.id, areas[0])).toMatchObject({
      kind: 'claim',
      label: 'Mitmachen',
    });
    expect(cardAction(ticket({ status: 'todo' }), viewer.id, areas[0])).toMatchObject({
      kind: 'status',
      to: 'in_progress',
    });
    expect(cardAction(ticket(), viewer.id, areas[0])).toMatchObject({ kind: 'status', to: 'review' });
    expect(cardAction(ticket({ status: 'review', assignees: [otto] }), viewer.id, areas[0]).kind).toBe('vote');
    expect(cardAction(ticket({ status: 'done', assignees: [otto] }), viewer.id, areas[0]).kind).toBe('vote');
    // Own work in review: assignees cannot vote unless self approval applies (reviewer, sole assignee, XS/S aufgabe).
    expect(cardAction(ticket({ status: 'review' }), viewer.id, areas[0]).kind).toBe('open');
    expect(cardAction(ticket({ status: 'review', area_id: 'a2', size: 'S' }), viewer.id, areas[1]).kind).toBe('vote');
    expect(cardAction(ticket({ status: 'review', area_id: 'a2', size: 'L' }), viewer.id, areas[1]).kind).toBe('open');
    // Voted and finished tickets only link to the page.
    const voted = ticket({
      status: 'review',
      assignees: [otto],
      reviews: [
        { user: me, verdict: 'approve', binding: true, self_confirmed: false, updated_at: '2026-10-03T00:00:00Z' },
      ],
    });
    expect(cardAction(voted, viewer.id, areas[0]).kind).toBe('open');
    expect(cardAction(ticket({ status: 'done', approved: true, assignees: [otto] }), viewer.id, areas[0]).kind).toBe(
      'open',
    );
  });

  it("puts tickets where it is the viewer's turn before the rest", () => {
    const own = ticket({ id: 'own-review', status: 'review', updated_at: '2026-10-09T00:00:00Z' });
    const work = ticket({ id: 'work', status: 'in_progress', updated_at: '2026-10-01T00:00:00Z' });
    const vote = ticket({
      id: 'vote',
      status: 'review',
      area_id: 'a2',
      assignees: [otto],
      updated_at: '2026-10-05T00:00:00Z',
    });
    const finished = ticket({ id: 'finished', status: 'done', approved: true });
    const foreign = ticket({ id: 'foreign', assignees: [otto] });
    const { slides } = summarizeTickets([own, work, vote, finished, foreign], areas, viewer.id);
    expect(slides.map((t) => t.id)).toEqual(['work', 'vote', 'own-review']);
  });
});

describe('editorial attention', () => {
  const vote = (user: typeof me, verdict: 'approve' | 'changes', binding = true) => ({
    user,
    verdict,
    binding,
    self_confirmed: false,
    updated_at: '2026-10-03T00:00:00Z',
  });

  it('only surfaces current, unresolved reviews in the viewer’s areas', () => {
    const pending = ticket({ id: 'pending', area_id: 'a2', status: 'done', assignees: [otto] });
    const tickets = [
      pending,
      ticket({ id: 'approved', area_id: 'a2', status: 'review', assignees: [otto], approved: true }),
      ticket({ id: 'voted', area_id: 'a2', status: 'review', assignees: [otto], reviews: [vote(me, 'approve')] }),
      ticket({ id: 'advisory-only', area_id: 'a1', status: 'review', assignees: [otto] }),
      ticket({ id: 'ordinary-work', status: 'todo' }),
      ticket({ id: 'own-review', area_id: 'a2', status: 'review', size: 'S' }),
    ];
    expect(ticketAttention(tickets, areas, viewer.id, Date.parse('2026-10-04T10:00:00Z'))).toEqual([
      { area: areas[1], items: [{ ticket: pending, reason: 'review' }] },
    ]);
  });

  it('hands binding change requests back to assignees until the round changes', () => {
    const changes = ticket({ status: 'review', reviews: [vote(rita, 'changes')] });
    const open = ticket({ ...changes, status: 'in_progress', round: 2, reviews: [] });
    const advisory = ticket({ status: 'review', reviews: [vote(rita, 'changes', false)] });
    const resolved = ticket({ ...changes, approved: true });

    const now = Date.parse('2026-10-04T10:00:00Z');
    expect(ticketAttention([open, advisory, resolved, changes], areas, viewer.id, now)).toEqual([
      { area: areas[0], items: [{ ticket: changes, reason: 'changes' }] },
    ]);
    expect(ticketAttention([changes], areas, rita.id, now)).toEqual([]);
    expect(ticketAttention([open, advisory, resolved], areas, viewer.id, now)).toEqual([]);
  });

  it('reminds only assignees about open work after seven days without an update', () => {
    const now = Date.parse('2026-10-09T10:00:00Z');
    const stale = ticket();
    const almostStale = ticket({ id: 'almost', status: 'todo', updated_at: '2026-10-02T10:00:00.001Z' });
    const recent = ticket({ id: 'recent', updated_at: '2026-10-09T10:00:00Z' });
    const foreign = ticket({ id: 'foreign', assignees: [otto] });
    const waiting = ticket({ id: 'waiting', status: 'review' });
    const finished = ticket({ id: 'finished', status: 'done', approved: true });
    expect(ticketAttention([stale, almostStale, recent, foreign, waiting, finished], areas, viewer.id, now)).toEqual([
      { area: areas[0], items: [{ ticket: stale, reason: 'update' }] },
    ]);
    expect(ticketAttention([{ ...stale, updated_at: recent.updated_at }], areas, viewer.id, now)).toEqual([]);
  });
});

function installApi(tickets: Ticket[], options: { statusError?: number } = {}) {
  const writes: { path: string; body: unknown }[] = [];
  const reads: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
      if ((init?.method ?? 'GET') !== 'GET') {
        writes.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (options.statusError)
          return Response.json({ error: { code: 'stale', message: 'stale' } }, { status: options.statusError });
        return Response.json(tickets[0]);
      }
      reads.push(path);
      return Response.json(path === '/areas' ? areas : tickets);
    }),
  );
  return { writes, reads };
}

function renderCarousel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TicketCarousel
          user={{ user: viewer, consent_required: false, contact_email: 'a@b.de', csrf_token: 'csrf' } as Me}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ticket carousel cards', () => {
  beforeEach(() => {
    window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    Element.prototype.scrollBy ??= () => {};
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows title, Bereich, the latest event, who acts next and one action', async () => {
    installApi([ticket({ last_event: event() })]);
    renderCarousel();
    const card = await screen.findByRole('article', { name: '#1 Angebote besorgen' });
    expect(within(card).getByRole('link', { name: 'Angebote besorgen' })).toHaveAttribute('href', '/tickets/t1');
    expect(within(card).getByText('Redaktion')).toBeInTheDocument();
    expect(within(card).getByText('Du bist dran')).toBeInTheDocument();
    const latest = within(card).getByText('Zuletzt').closest('div')!;
    expect(latest).toHaveTextContent('Rita Review hat kommentiert');
    expect(latest).toHaveTextContent('vor 5 Min.');
    expect(within(card).getByText('Bitte die Fotos prüfen')).toBeInTheDocument();
    expect(within(card).getByText('Du')).toBeInTheDocument();
    expect(within(card).getAllByRole('button')).toHaveLength(1);
    expect(within(card).getByRole('button', { name: 'Zur Review geben' })).toBeInTheDocument();
  });

  it('falls back to the creation without an event', async () => {
    installApi([ticket({ last_event: null })]);
    renderCarousel();
    const card = await screen.findByRole('article');
    expect(within(card).getByText('Zuletzt').closest('div')).toHaveTextContent('Rita Review hat die Aufgabe angelegt');
  });

  it('moves the status with the current version and refreshes the list', async () => {
    const api = installApi([ticket({ status: 'todo' })]);
    renderCarousel();
    await userEvent.click(await screen.findByRole('button', { name: 'Starten' }));
    await waitFor(() => expect(api.writes).toHaveLength(1));
    expect(api.writes[0]).toEqual({ path: '/tickets/t1/status', body: { version: 7, status: 'in_progress' } });
    await waitFor(() => expect(api.reads.filter((p) => p === '/tickets').length).toBeGreaterThan(1));
  });

  it('shows the refusal of a stale move and reloads', async () => {
    const api = installApi([ticket({ status: 'todo' })], { statusError: 409 });
    renderCarousel();
    await userEvent.click(await screen.findByRole('button', { name: 'Starten' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('inzwischen geändert');
    await waitFor(() => expect(api.reads.filter((p) => p === '/tickets').length).toBeGreaterThan(1));
  });

  it('links a pending vote to the review panel instead of voting on the card', async () => {
    const api = installApi([ticket({ status: 'review', assignees: [otto], area_id: 'a2', area_name: 'Layout' })]);
    renderCarousel();
    const card = await screen.findByRole('article');
    expect(within(card).getByText('Du bist dran')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Abstimmen' })).toHaveAttribute('href', '/tickets/t1#review-heading');
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    expect(api.writes).toHaveLength(0);
  });

  it('shows an empty note when nothing is open', async () => {
    installApi([]);
    renderCarousel();
    const section = within(screen.getByRole('region', { name: 'Meine Aufgaben' }));
    expect(await section.findByText('Für dich sind gerade keine Aufgaben offen.')).toBeInTheDocument();
    expect(section.getByRole('link', { name: 'Neue Aufgabe' })).toHaveAttribute('href', '/tickets/neu');
    expect(section.getByRole('link', { name: 'Alle Aufgaben' })).toHaveAttribute('href', '/tickets');
  });
});
