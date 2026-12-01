/* Tickets: a ticket is its timeline (design-drafts/tickets.js; backend: migration 022). This module holds what
   the screens derive from a ticket: whose turn it is, how it reads from your side, the order of the deck, what
   you can take back, and the draft of a hand-in (note and text) until it is sent. */
import { useSyncExternalStore } from 'react';
import { api, json, type Ticket, type TicketStep, type UserRef } from '../../api';

export type Turn = 'do' | 'review' | null;
export type Doc = { title: string; body: string };

export const lastStep = (t: Ticket): TicketStep => t.steps[t.steps.length - 1];
export const assigneeIds = (t: Ticket) => t.assignees.map((a) => a.id);
// What you have to do now, if anything
export function turn(t: Ticket, me: string): Turn {
  if (t.stage === 'work' && assigneeIds(t).includes(me)) return 'do';
  if (t.stage === 'check' && t.created_by.id === me) return 'review';
  return null;
}
export const first = (u: UserRef, me: string) => (u.id === me ? 'Du' : u.name.split(' ')[0]);
export function names(us: UserRef[], me: string) {
  const n = us.map((u) => first(u, me));
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`;
}
export const plural = (us: unknown[], one: string, many: string) => (us.length > 1 ? many : one);
export const others = (t: Ticket, me: string) => t.assignees.filter((a) => a.id !== me);

// The open step, said from your side when it is someone else's turn
export function waitingText(t: Ticket, me: string) {
  if (t.stage === 'check') return `${first(t.created_by, me)} prüft`;
  const ks = others(t, me).length ? others(t, me) : t.assignees;
  return lastStep(t).kind === 'changes'
    ? `${names(ks, me)} ${plural(ks, 'ändert', 'ändern')} es`
    : `${names(ks, me)} ${plural(ks, 'arbeitet', 'arbeiten')} daran`;
}
export function createdTitle(t: Ticket, me: string) {
  if (t.created_by.id === me)
    return t.assignees.length === 1 && t.assignees[0].id === me
      ? 'Notiz für dich'
      : `Aufgabe an ${names(t.assignees, me)}`;
  return `Aufgabe von ${first(t.created_by, me)}`;
}
// Deck: what others wait for first (your checks), then what came back, then your tasks; newest first within
export function deckOrder(ts: Ticket[], me: string) {
  const rank = (t: Ticket) => (turn(t, me) === 'review' ? 0 : lastStep(t).kind === 'changes' ? 1 : 2);
  return ts
    .filter((t) => turn(t, me))
    .sort((a, b) => rank(a) - rank(b) || +new Date(b.updated_at) - +new Date(a.updated_at));
}
// Zurückholen: what you handed in, as long as nobody has checked it; and a "Passt" you gave, at any time
export function canTakeBack(t: Ticket, me: string) {
  const l = lastStep(t);
  return (
    (l.kind === 'submitted' && l.actor.id === me && t.created_by.id !== me) ||
    (l.kind === 'approved' && l.actor.id === me)
  );
}

// "vor 20 Min.", "heute", "gestern", "21. Nov."
export function rel(iso: string) {
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  if (ms < 60_000) return 'gerade eben';
  if (ms < 3_600_000) return `vor ${Math.floor(ms / 60_000)} Min.`;
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86_400_000);
  if (diff === 0) return 'heute';
  if (diff === 1) return 'gestern';
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}
// "bis Freitag" (this week), "bis 12. Dez."; soon: two days or less
export function due(t: Ticket): { label: string; soon: boolean } | null {
  if (!t.due_date) return null;
  const [y, m, dd] = t.due_date.split('-').map(Number);
  const d = new Date(y, m - 1, dd);
  const now = new Date();
  const days = Math.round(
    (d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000,
  );
  const label =
    days < 0
      ? `seit ${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })} fällig`
      : days === 0
        ? 'bis heute'
        : days === 1
          ? 'bis morgen'
          : days < 7
            ? `bis ${d.toLocaleDateString('de-DE', { weekday: 'long' })}`
            : `bis ${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`;
  return { label, soon: days <= 2 };
}

/* The draft of a hand-in: a note and a text, kept per ticket until it is sent (also across re-renders and
   pages). A revision after "Änderungen" starts from a copy of the last text handed in. */
type Draft = { note: string; doc: Doc | null };
const drafts = new Map<string, Draft>();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};
export function draftOf(t: Ticket): Draft {
  let d = drafts.get(t.id);
  if (!d) {
    const back = lastStep(t).kind === 'changes';
    const prev = back ? [...t.steps].reverse().find((s) => s.kind === 'submitted' && s.doc) : null;
    d = { note: '', doc: prev?.doc ? { ...prev.doc } : null };
    drafts.set(t.id, d);
  }
  return d;
}
export function setDraft(id: string, d: Draft | null) {
  if (d) drafts.set(id, d);
  else drafts.delete(id);
  emit();
}
export function useDrafts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

// The API
export const ticketApi = {
  submit: (t: Ticket, note: string, doc: Doc | null) =>
    api<Ticket>(`/tickets/${t.id}/submit`, json('POST', { version: t.version, note, ...(doc ? { doc } : {}) })),
  approve: (t: Ticket) => api<Ticket>(`/tickets/${t.id}/approve`, json('POST', { version: t.version })),
  changes: (t: Ticket, text: string) =>
    api<Ticket>(`/tickets/${t.id}/changes`, json('POST', { version: t.version, text })),
  takeBack: (t: Ticket) => api<Ticket>(`/tickets/${t.id}/takeback`, json('POST', { version: t.version })),
};
