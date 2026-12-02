// Data the v2 screens share: the API through React Query (useData from ui.tsx), plus the drafts' helpers.
import { useQuery } from '@tanstack/react-query';
import { api, type Category, type Submission } from '../api';
import { isBallot } from './session';

export const useCategories = () =>
  useQuery({ queryKey: ['/categories'], queryFn: () => api<Category[]>('/categories') });
// Students get their own; editors every contribution
export const useSubmissions = (enabled = true) =>
  useQuery({ queryKey: ['/submissions'], queryFn: () => api<Submission[]>('/submissions'), enabled });

export type ContribKind = 'photo' | 'quote' | 'memory' | 'idea';
export const CONTRIB_KINDS: ContribKind[] = ['photo', 'quote', 'memory', 'idea'];
export const KIND_INFO: Record<ContribKind, { label: string; one: string; color: string }> = {
  photo: { label: 'Fotos', one: 'Foto', color: 'var(--blue)' },
  quote: { label: 'Zitate', one: 'Zitat', color: 'var(--orange)' },
  memory: { label: 'Erinnerungen', one: 'Erinnerung', color: 'var(--purple)' },
  idea: { label: 'Ideen', one: 'Idee', color: 'var(--green)' },
};

// Effectively open: stored open and not past its deadline
export const isOpen = (c: Category) =>
  c.status === 'open' && (c.ongoing || !c.closes_at || new Date(c.closes_at).getTime() > Date.now());
export const ballots = (cs: Category[]) => cs.filter((c) => isBallot(c.kind));
export const ofKind = (cs: Category[], k: Category['kind']) => cs.filter((c) => c.kind === k);
export const mineIn = (subs: Submission[], catId: string, me: string) =>
  subs.filter((s) => s.category_id === catId && s.author_id === me);
// A one-off Sammlung takes one contribution per person (withdrawn ones count, as on the server)
export const canAdd = (c: Category, subs: Submission[], me: string) =>
  isOpen(c) && (c.repeatable || mineIn(subs, c.id, me).length === 0);
// How many of yours per kind (photos count images), without withdrawn ones
export function countMine(cs: Category[], subs: Submission[], me: string, k: ContribKind) {
  const ids = new Set(ofKind(cs, k).map((c) => c.id));
  return subs
    .filter((s) => s.author_id === me && ids.has(s.category_id) && s.status !== 'withdrawn')
    .reduce((n, s) => n + (k === 'photo' ? s.attachments.length : 1), 0);
}
export function countAll(cs: Category[], subs: Submission[], k: ContribKind) {
  const ids = new Set(ofKind(cs, k).map((c) => c.id));
  return subs
    .filter((s) => ids.has(s.category_id) && s.status !== 'withdrawn')
    .reduce((n, s) => n + (k === 'photo' ? s.attachments.length : 1), 0);
}

// "12. Nov." style dates, "Heute", "Gestern"
export function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(today) - day(d)) / 86400000);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Gestern';
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

// A Sammlung's deadline line (drafts: deadline)
export function deadline(c: Category) {
  if (c.status === 'draft') return 'Entwurf';
  if (!isOpen(c)) return c.closes_at ? `Beendet am ${when(c.closes_at)}` : 'Beendet';
  if (c.ongoing || !c.closes_at) return 'Ohne Enddatum';
  const end = new Date(c.closes_at);
  const t = new Date();
  const d = Math.round(
    (new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() -
      new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) /
      86400000,
  );
  return d <= 0 ? 'Endet heute' : d === 1 ? 'Endet morgen' : `Noch ${d} Tage`;
}

export const uuid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
        const r = (Math.random() * 16) | 0;
        return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
