/* Contributions (design-drafts/beitraege.js): kinds, states, rows, photos and the album, the Steckbrief
   template, and the queries behind them. */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Attachment, type Category, type Correction, type Revision, type Submission } from '../../api';
import { KIND_INFO, type ContribKind } from '../data';
import { Icon } from '../lib/icons';

export const STATUS: Record<Submission['status'], string> = {
  pending: 'Eingereicht',
  accepted: 'Angenommen',
  rejected: 'Abgelehnt',
  withdrawn: 'Zurückgenommen',
};
// Students see only Eingereicht or Zurückgenommen: what the Redaktion decides stays the Redaktion's
export const forStudent = (s: Submission) => (s.status === 'withdrawn' ? 'Zurückgenommen' : 'Eingereicht');
export const isContribKind = (k: string): k is ContribKind => k in KIND_INFO;
export const label = (c: Category) => c.short_name || c.name;

// "12. Nov." / "Heute, 14:05"
export function stamp(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return same
    ? `Heute, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

/* A photo at its own ratio (learned when the image loads); a soft placeholder until then. The hue comes from
   the id, so neighbours never look alike. */
const hue = (id: string) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
export function Photo({
  src,
  id,
  alt = '',
  ratio = 1.33,
  className = '',
}: {
  src?: string;
  id: string;
  alt?: string;
  ratio?: number;
  className?: string;
}) {
  const [r, setR] = useState(ratio);
  return (
    <span className={`ph ${className}`} style={{ ['--r' as string]: r, ['--h' as string]: hue(id) }}>
      {src && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={(e) => {
            const im = e.currentTarget;
            if (im.naturalWidth && im.naturalHeight) setR(im.naturalWidth / im.naturalHeight);
          }}
        />
      )}
    </span>
  );
}

// Loose album: natural ratios in two columns (three on wide screens)
export type AlbumItem = { a: Attachment; s: Submission; caption?: string };
export function Album({ items, to }: { items: AlbumItem[]; to: (s: Submission) => string }) {
  return (
    <div className="album">
      {items.map(({ a, s, caption }) => (
        <Link key={a.id} className="album-item" to={to(s)}>
          <Photo src={a.preview_url} id={a.id} alt={caption ?? a.caption} />
          {caption ? <span className="album-cap">{caption}</span> : null}
        </Link>
      ))}
    </div>
  );
}

const StatusChip = ({ s }: { s: Submission }) =>
  s.status === 'pending' ? null : <span className={`chip ${s.status}`}>{STATUS[s.status]}</span>;

// One row of a text contribution: the text itself first; quotes are set as quotes
export function SubRow({
  s,
  c,
  to,
  mine = false,
  extra,
}: {
  s: Submission;
  c: Category;
  to: string;
  mine?: boolean;
  extra?: ReactNode;
}) {
  const k = c.kind;
  const main = k === 'quote' ? `„${s.body}“` : k === 'steckbrief' ? s.author_name : s.title || s.body;
  const sub = mine
    ? s.status === 'withdrawn'
      ? 'Zurückgenommen'
      : k === 'quote'
        ? s.title
        : label(c)
    : [k === 'steckbrief' ? '' : s.author_name, k === 'quote' ? s.title : k !== 'steckbrief' && s.title ? s.body : '']
        .filter(Boolean)
        .join(' · ');
  return (
    <Link className={`irow brow${s.status === 'withdrawn' ? ' muted' : ''}`} to={to}>
      <span className="p-main">
        <span className="b-text">{main}</span>
        <span className="p-sub">
          {sub ? `${sub} · ` : ''}
          {extra ?? stamp(s.created_at)}
        </span>
      </span>
      {!mine && <StatusChip s={s} />}
      <Icon.chevRight />
    </Link>
  );
}

export const useSubmission = (id: string | undefined) =>
  useQuery({ queryKey: ['/submissions', id], queryFn: () => api<Submission>(`/submissions/${id}`), enabled: !!id });
export const useRevisions = (id: string | undefined) =>
  useQuery({
    queryKey: ['/submissions', id, 'revisions'],
    queryFn: () => api<Revision[]>(`/submissions/${id}/revisions`),
    enabled: !!id,
  });
export const useCorrections = (id: string | undefined) =>
  useQuery({
    queryKey: ['/submissions', id, 'corrections'],
    queryFn: () => api<Correction[]>(`/submissions/${id}/corrections`),
    enabled: !!id,
  });
// After a change to contributions: the lists, the one changed, the counts on the home screen
export function useRefreshSubs() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ['/submissions'] });
    client.invalidateQueries({ queryKey: ['/categories'] });
  };
}

/* ─────────── Steckbrief: the "standard" template. Questions live here, answers are a key → text object in
   the body; two photo slots (foto, kinderfoto) are attachments whose caption names the slot. ─────────── */
export type SbField = { k: string; label: string; ph?: string; max?: number; long?: boolean; pick?: string[] };
export const TEMPLATE: { title: string; fields: SbField[] }[] = [
  {
    title: 'Das bin ich',
    fields: [
      { k: 'name', label: 'Name', ph: 'Wie du in der Zeitung stehen willst' },
      { k: 'spitzname', label: 'Spitzname', ph: 'So nennt mich jeder' },
      { k: 'geburtstag', label: 'Geburtstag', ph: 'TT.MM.', max: 20 },
      { k: 'fehltage', label: 'Fehltage (geschätzt)', ph: 'Ehrlich bleiben', max: 40 },
      { k: 'verspaetungen', label: 'Davon verschlafen', ph: 'Ungefähr …', max: 40 },
    ],
  },
  {
    title: 'Lieblingsdinge',
    fields: [
      { k: 'lieblingsfach', label: 'Lieblingsfach', ph: 'Pause zählt nicht' },
      { k: 'hassfach', label: 'Hassfach', ph: 'Nie wieder' },
      { k: 'lieblingsessen', label: 'Lieblingsessen', ph: 'Am liebsten jeden Tag' },
      { k: 'pausensnack', label: 'Pausensnack', ph: 'Bäcker oder Brotdose?' },
      { k: 'lieblingsort', label: 'Lieblingsort in der Schule', ph: 'Wo man mich findet' },
      { k: 'song', label: 'Soundtrack meiner Schulzeit', ph: 'Song und Interpret' },
      { k: 'typ_morgen', label: 'Morgens bin ich', pick: ['hellwach', 'körperlich anwesend', 'noch im Bett'] },
      { k: 'typ_reihe', label: 'Mein Platz', pick: ['erste Reihe', 'goldene Mitte', 'letzte Reihe'] },
      { k: 'typ_hausaufgaben', label: 'Hausaufgaben', pick: ['gemacht', 'im Bus gemacht', 'welche Hausaufgaben?'] },
    ],
  },
  {
    title: 'Und sonst so?',
    fields: [
      { k: 'in_zehn_jahren', label: 'In zehn Jahren bin ich …', ph: 'Träum ruhig groß', long: true },
      { k: 'ohne', label: 'Ohne … hätte ich das Abi nie geschafft', ph: 'Person, Getränk, App …', long: true },
      { k: 'ausrede', label: 'Meine beste Ausrede', ph: 'Der Bus war es natürlich nie', long: true },
      { k: 'vermissen', label: 'Das werde ich vermissen', long: true },
      { k: 'nicht_vermissen', label: 'Das garantiert nicht', long: true },
      { k: 'letzte_worte', label: 'Letzte Worte an den Jahrgang', long: true, max: 400 },
      { k: 'unterschrift', label: 'Unterschrift', ph: 'Hier unterschreiben', max: 60 },
    ],
  },
];
export const SLOTS = [
  { k: 'foto', label: 'Heute' },
  { k: 'kinderfoto', label: 'Damals' },
];
export type Answers = Record<string, string>;
export const totalFields = TEMPLATE.flatMap((s) => s.fields).length;
export const filled = (a: Answers) => TEMPLATE.flatMap((s) => s.fields).filter((x) => (a[x.k] || '').trim()).length;
export function parseAnswers(body?: string): Answers {
  try {
    const v: unknown = JSON.parse(body || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch {
    return {};
  }
}
// Stable key order and no empty answers, so an unchanged sheet serializes identically
export const serializeAnswers = (a: Answers) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(a)
        .map(([k, v]) => [k, v.trim()] as const)
        .filter(([, v]) => v)
        .sort(([x], [y]) => x.localeCompare(y)),
    ),
  );
