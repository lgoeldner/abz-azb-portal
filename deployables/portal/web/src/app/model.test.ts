// The rules the screens derive from server data: whose turn a ticket is and what can be taken back, when a
// Sammlung takes another contribution, how contributions are counted, and the Steckbrief's stored format.
import { describe, expect, it } from 'vitest';
import type { Category, Submission, Ticket, TicketStep, UserRef } from '../api';
import { canEdit } from '../api';
import { parseAnswers, serializeAnswers, filled } from './beitraege/model';
import { canAdd, countMine, isOpen } from './data';
import { leader, rows } from './redaktion/pollModel';
import { canTakeBack, deckOrder, turn } from './tickets/model';

const ana: UserRef = { id: 'ana', name: 'Ana Admin' };
const ben: UserRef = { id: 'ben', name: 'Ben Redaktion' };
const step = (kind: TicketStep['kind'], actor: UserRef): TicketStep =>
  ({ kind, actor, created_at: '2026-11-30T10:00:00Z' }) as TicketStep;
const ticket = (stage: Ticket['stage'], steps: TicketStep[], updated = '2026-11-30T10:00:00Z'): Ticket =>
  ({
    id: `${stage}-${steps.length}-${updated}`,
    stage,
    created_by: ana,
    assignees: [ben],
    steps,
    updated_at: updated,
  }) as Ticket;

describe('tickets', () => {
  it('is the assignees’ turn while in work and the creator’s while in check, nobody else’s', () => {
    const work = ticket('work', [step('created', ana)]);
    const check = ticket('check', [step('created', ana), step('submitted', ben)]);
    expect(turn(work, 'ben')).toBe('do');
    expect(turn(work, 'ana')).toBeNull();
    expect(turn(check, 'ana')).toBe('review');
    expect(turn(check, 'ben')).toBeNull();
    expect(turn(check, 'someone')).toBeNull();
  });

  it('lets you take back your own hand-in until it is checked, and your own "Passt" at any time', () => {
    const handedIn = ticket('check', [step('created', ana), step('submitted', ben)]);
    expect(canTakeBack(handedIn, 'ben')).toBe(true);
    expect(canTakeBack(handedIn, 'ana')).toBe(false);
    const approved = ticket('done', [step('created', ana), step('submitted', ben), step('approved', ana)]);
    expect(canTakeBack(approved, 'ana')).toBe(true);
    expect(canTakeBack(approved, 'ben')).toBe(false);
    const changes = ticket('work', [step('created', ana), step('submitted', ben), step('changes', ana)]);
    expect(canTakeBack(changes, 'ben')).toBe(false);
  });

  it('orders the deck: your checks, then what came back, then new tasks; never others’ turns', () => {
    const mine = {
      ...ticket('work', [step('created', ben)], '2026-11-30T12:00:00Z'),
      created_by: ben,
      assignees: [ana],
    };
    const back = { ...ticket('work', [step('created', ben), step('changes', ben)]), created_by: ben, assignees: [ana] };
    const review = ticket('check', [step('created', ana), step('submitted', ben)], '2026-11-01T00:00:00Z');
    const notMine = ticket('work', [step('created', ana)]);
    expect(deckOrder([mine, notMine, back, review] as Ticket[], 'ana').map((t) => t.id)).toEqual([
      review.id,
      back.id,
      mine.id,
    ]);
  });
});

const cat = (over: Partial<Category>): Category =>
  ({ id: 'c', kind: 'quote', status: 'open', repeatable: true, ongoing: true, closes_at: null, ...over }) as Category;
const sub = (over: Partial<Submission>): Submission =>
  ({
    id: Math.random().toString(),
    category_id: 'c',
    author_id: 'mia',
    status: 'pending',
    attachments: [],
    ...over,
  }) as Submission;

describe('contributions', () => {
  it('a bounded Sammlung is closed after its end even while stored open', () => {
    expect(isOpen(cat({ ongoing: false, closes_at: '2000-01-01T00:00:00Z' }))).toBe(false);
    expect(isOpen(cat({ ongoing: false, closes_at: '2999-01-01T00:00:00Z' }))).toBe(true);
    expect(isOpen(cat({ status: 'closed' }))).toBe(false);
  });

  it('a one-off Sammlung takes one contribution per person, withdrawn ones included (as on the server)', () => {
    const once = cat({ repeatable: false });
    expect(canAdd(once, [], 'mia')).toBe(true);
    expect(canAdd(once, [sub({ status: 'withdrawn' })], 'mia')).toBe(false);
    expect(canAdd(once, [sub({ author_id: 'leon' })], 'mia')).toBe(true);
    expect(canAdd(cat({}), [sub({}), sub({})], 'mia')).toBe(true);
  });

  it('counts photos by image and leaves withdrawn contributions out', () => {
    const photos = cat({ id: 'p', kind: 'photo' });
    const two = sub({ category_id: 'p', attachments: [{}, {}] as Submission['attachments'] });
    const gone = sub({ category_id: 'p', status: 'withdrawn', attachments: [{}] as Submission['attachments'] });
    expect(countMine([photos], [two, gone], 'mia', 'photo')).toBe(2);
  });

  it('only admins and the managers of a Sammlung may edit it', () => {
    const base = { id: 'u', name: 'U', admitted: true, cohort_member: true, created_at: '', email: '' };
    expect(canEdit({ ...base, role: 'admin', category_ids: [] }, 'c')).toBe(true);
    expect(canEdit({ ...base, role: 'manager', category_ids: ['c'] }, 'c')).toBe(true);
    expect(canEdit({ ...base, role: 'manager', category_ids: ['x'] }, 'c')).toBe(false);
    expect(canEdit({ ...base, role: 'student', category_ids: ['c'] }, 'c')).toBe(false);
  });
});

describe('Steckbrief answers', () => {
  it('serialize to stable JSON without empty answers, so an unchanged sheet is not saved again', () => {
    const a = serializeAnswers({ spitzname: ' Mo ', name: 'Mia', song: '  ' });
    expect(a).toBe('{"name":"Mia","spitzname":"Mo"}');
    expect(serializeAnswers(parseAnswers(a))).toBe(a);
    expect(filled(parseAnswers(a))).toBe(2);
  });

  it('read anything else as empty instead of failing', () => {
    for (const body of ['', 'kein json', '[1,2]', 'null', '{"name":3}']) expect(parseAnswers(body)).toEqual({});
  });
});

describe('poll results', () => {
  const r = [
    { option_id: 'a', label: 'Bert', count: 1 },
    { option_id: 'b', label: 'Anna', count: 3 },
  ];
  it('keeps proposals in their order and sorts people by votes', () => {
    expect(rows(cat({ kind: 'proposal' }), r as never).map((x) => x.label)).toEqual(['Bert', 'Anna']);
    expect(rows(cat({ kind: 'person' }), r as never).map((x) => x.label)).toEqual(['Anna', 'Bert']);
  });
  it('names the leader while open and the winner after the end', () => {
    expect(leader(cat({ kind: 'person' }), r as never)).toBe('Vorne: Anna');
    expect(leader(cat({ kind: 'person', status: 'closed' }), r as never)).toBe('Gewonnen: Anna');
    expect(leader(cat({ kind: 'person' }), [])).toBe('Noch keine Stimmen');
  });
});
