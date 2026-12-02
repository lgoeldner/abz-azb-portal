/* Polls as the Redaktion sees them (design-drafts/polls.js): kinds, the line under a poll, results as rows,
   managers, and the queries and calls behind them. */
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, json, type Category, type PollResult, type User, type WordEntry } from '../../api';
import { isOpen, when as dayWhen } from '../data';

export type PollKind = 'person' | 'proposal' | 'words';
export const KINDS: Record<PollKind, { label: string; short: string }> = {
  person: { label: 'Personenwahl', short: 'Personen' },
  proposal: { label: 'Vorschlagswahl', short: 'Vorschläge' },
  words: { label: 'Wortwolke', short: 'Wörter' },
};
export const isPoll = (c: Category): c is Category & { kind: PollKind } => c.kind in KINDS;

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtDate = (d: Date) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const atLocal = (date: string, time: string) => new Date(`${date}T${time || '18:00'}`);
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const daysUntil = (d: Date) => Math.round((dayStart(d) - dayStart(new Date())) / 864e5);
export const expired = (c: Category) => !!c.closes_at && new Date(c.closes_at).getTime() <= Date.now();

// The line under a poll: when it ends or ended (drafts: hidden or when it was made)
export function when(c: Category) {
  if (c.status === 'draft') return c.opened_at ? 'Verborgen, Ergebnisse bleiben' : `angelegt ${dayWhen(c.created_at)}`;
  if (!c.closes_at) return isOpen(c) ? 'Läuft, bis ihr sie beendet' : 'Beendet';
  const end = new Date(c.closes_at);
  if (!isOpen(c)) return expired(c) ? `Beendet am ${fmtDate(end)}` : 'Beendet';
  const d = daysUntil(end);
  return d <= 0 ? 'Endet heute' : d === 1 ? 'Endet morgen' : `Noch ${d} Tage`;
}

export type Row = { label: string; n: number };
// Rows in the order they are shown: proposals as written, people and words by votes
export function rows(c: Category, results: PollResult[] | undefined): Row[] {
  const r = (results ?? []).map((x) => ({ label: x.label, n: x.count }));
  if (c.kind === 'proposal') return r;
  return r.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'de'));
}
export function leader(c: Category, results: PollResult[] | undefined) {
  if (!results) return '';
  const top = rows(c, results)
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)[0];
  if (!top) return 'Noch keine Stimmen';
  return `${isOpen(c) ? 'Vorne' : 'Gewonnen'}: ${c.kind === 'words' ? `„${top.label}“` : top.label}`;
}

// Published polls: finished ones first (by end), then running ones; open-ended ones last
export const published = (cs: Category[]) =>
  cs
    .filter((c) => isPoll(c) && c.status !== 'draft')
    .sort(
      (a, b) =>
        Number(!a.closes_at) - Number(!b.closes_at) ||
        new Date(a.closes_at ?? 0).getTime() - new Date(b.closes_at ?? 0).getTime(),
    );
export const drafts = (cs: Category[]) => cs.filter((c) => isPoll(c) && c.status === 'draft');

const resultsKey = (id: string) => ['/categories', id, 'results'];
export const useResults = (c: Category | undefined) =>
  useQuery({
    queryKey: resultsKey(c?.id ?? ''),
    queryFn: () => api<PollResult[]>(`/categories/${c!.id}/results`),
    enabled: !!c && !!c.opened_at,
  });
export const useAllResults = (cs: Category[]) =>
  useQueries({
    queries: cs.map((c) => ({
      queryKey: resultsKey(c.id),
      queryFn: () => api<PollResult[]>(`/categories/${c.id}/results`),
      enabled: !!c.opened_at,
    })),
  });
export const useWords = (c: Category | undefined) =>
  useQuery({
    queryKey: ['/categories', c?.id ?? '', 'words'],
    queryFn: () => api<WordEntry[]>(`/categories/${c!.id}/words`),
    enabled: !!c && c.kind === 'words' && !!c.opened_at,
  });

// Editors with a grant on the poll (admins can edit every poll anyway). Admins only see this.
export const useTeam = (admin: boolean) =>
  useQuery({ queryKey: ['/admin/users'], queryFn: () => api<User[]>('/admin/users'), enabled: admin });
export const managersOf = (team: User[] | undefined, id: string) =>
  (team ?? []).filter((u) => u.role === 'manager' && u.category_ids.includes(id));
export const managersLabel = (list: { name: string }[]) =>
  list.length ? (list.length === 1 ? list[0].name : `${list.length} Personen`) : 'Nur Admins';
// Give or take the grant on one poll so that exactly `want` (manager ids) hold it
export async function setManagers(team: User[], id: string, want: Set<string>) {
  const changes = team
    .filter((u) => u.role === 'manager' && u.category_ids.includes(id) !== want.has(u.id))
    .map((u) =>
      api(
        `/admin/users/${u.id}`,
        json('PATCH', {
          name: u.name,
          role: u.role,
          admitted: u.admitted,
          cohort_member: u.cohort_member,
          category_ids: want.has(u.id) ? [...u.category_ids, id] : u.category_ids.filter((x) => x !== id),
        }),
      ),
    );
  await Promise.all(changes);
}

// After any change to a poll: the lists, its results and the team's grants
export function useRefreshPolls() {
  const client = useQueryClient();
  return (id?: string) => {
    client.invalidateQueries({ queryKey: ['/categories'] });
    client.invalidateQueries({ queryKey: ['/me/ballots'] });
    if (id) client.invalidateQueries({ queryKey: ['/admin/users'] });
  };
}
