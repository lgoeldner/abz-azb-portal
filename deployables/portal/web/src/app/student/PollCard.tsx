/* A poll card (design-drafts/cards.js): proposal (single/multi), person pick, words. Same markup as the drafts.
   The answer lives with the deck (value/onChange), so the stack knows whether a card can be committed. */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Category } from '../../api';
import { Icon } from '../lib/icons';
import { Doodle, DOODLES, EmptyNote } from '../lib/ink';
import { useScrollFade } from '../lib/edges';
import { gesture } from '../lib/motion';

export type Answer = { ids: string[]; words: string[] };
export const emptyAnswer = (c: Category): Answer => ({
  ids: [],
  words: c.kind === 'words' ? Array(c.max_choices).fill('') : [],
});
// What the viewer gave last time (for "Ändern")
export const savedAnswer = (c: Category): Answer => {
  const ids = c.my_option_ids?.length ? c.my_option_ids : c.my_option_id ? [c.my_option_id] : [];
  if (c.kind !== 'words') return { ids: [...ids], words: [] };
  const w = Array(c.max_choices).fill('');
  (c.my_words ?? []).forEach((x, i) => i < w.length && (w[i] = x));
  return { ids: [], words: w };
};
export const isValidAnswer = (c: Category, a: Answer) =>
  c.kind === 'words' ? a.words.some((w) => w.trim()) : a.ids.length > 0;
export const answerKey = (c: Category, a: Answer) =>
  c.kind === 'words' ? JSON.stringify(a.words.map((w) => w.trim())) : JSON.stringify([...a.ids].sort());
export const hasVoted = (c: Category) => !!(c.my_option_ids?.length || c.my_option_id || c.my_words?.length);
export function summary(c: Category, a: Answer = savedAnswer(c)) {
  if (c.kind === 'words') return a.words.filter((w) => w.trim()).join(' · ');
  return a.ids
    .map((id) => c.options.find((o) => o.id === id)?.label ?? '')
    .filter(Boolean)
    .join(', ');
}

const ORD = ['Erstes', 'Zweites', 'Drittes', 'Viertes', 'Fünftes'];
const initials = (n: string) =>
  n
    .split(/\s+/)
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

export function daysLeft(c: Category): number | null {
  if (c.ongoing || !c.closes_at) return null;
  const ms = new Date(c.closes_at).getTime() - Date.now();
  if (ms < 0) return -1;
  const end = new Date(c.closes_at);
  const today = new Date();
  const d = Math.round(
    (new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86400000,
  );
  return Math.max(0, d);
}
export function dueText(c: Category) {
  const d = daysLeft(c);
  if (c.status === 'closed' || d === -1) return 'Beendet';
  if (d === null) return 'Läuft';
  if (d === 0) return 'Endet heute';
  if (d === 1) return 'Endet morgen';
  return `Noch ${d} Tage`;
}
function ruleText(c: Category, a: Answer) {
  const max = c.max_choices;
  if (c.kind === 'words') {
    const n = a.words.filter((w) => w.trim()).length;
    return n ? `${n} von ${max} Wörtern` : `Bis zu ${max} Wörter`;
  }
  if (max > 1 && a.ids.length) return `${a.ids.length} von ${max} gewählt`;
  if (c.kind === 'person') return max === 1 ? 'Eine Person' : `Bis zu ${max} Personen`;
  return max === 1 ? 'Eine Antwort' : `Bis zu ${max} Antworten`;
}

// Returns null when the tap would exceed max_choices
export function toggle(c: Category, a: Answer, v: string): Answer | null {
  const ids = [...a.ids];
  const k = ids.indexOf(v);
  if (k >= 0) ids.splice(k, 1);
  else if (c.max_choices === 1) ids.splice(0, ids.length, v);
  else if (ids.length < c.max_choices) ids.push(v);
  else return null;
  return { ...a, ids };
}

function nope(el: Element | null) {
  if (!el) return;
  el.classList.remove('nope');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('nope');
}

// A pick is a hand-drawn cross in its circle, as on a paper ballot
function Tick({ on }: { on: boolean }) {
  // every tick gets its own hand (a different wobble per circle)
  const id = useId();
  const salt = [...id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return (
    <span className={`tick${on ? ' x' : ''}`}>
      <Icon.checkSmall />
      {on && <Doodle spec={DOODLES.cross(salt)} />}
    </span>
  );
}

export function PollCard({
  cat,
  value,
  onChange,
  edit,
  initial,
  onClose,
  onCta,
}: {
  cat: Category;
  value: Answer;
  onChange: (a: Answer) => void;
  edit?: boolean;
  initial?: string; // answerKey when the edit opened: unchanged → "Sichern" is off
  onClose?: () => void;
  onCta: (button: HTMLButtonElement) => void;
}) {
  const unchanged = initial != null && answerKey(cat, value) === initial;
  const valid = isValidAnswer(cat, value);
  const d = daysLeft(cat);
  const soon = d !== null && d >= 0 && d <= 3;
  return (
    <div className={`card-content q q-${cat.kind}`} data-id={cat.id}>
      <header className="q-head">
        {edit ? (
          <button type="button" className="q-close no-drag" aria-label="Abbrechen" onClick={onClose}>
            <Icon.xmark />
          </button>
        ) : (
          <span className="q-count" />
        )}
        <h3 className="q-title">{cat.name}</h3>
        <p className="q-meta">
          <span className="q-rule">{ruleText(cat, value)}</span>
          <span className="q-sep">·</span>
          <span className={`q-due${soon ? ' soon' : ''}`}>{dueText(cat)}</span>
        </p>
      </header>
      <div className="q-body">
        {cat.kind === 'proposal' && <Proposal cat={cat} value={value} onChange={onChange} />}
        {cat.kind === 'person' && <People cat={cat} value={value} onChange={onChange} />}
        {cat.kind === 'words' && <Words cat={cat} value={value} onChange={onChange} />}
      </div>
      <footer className="q-foot">
        <button
          type="button"
          className={`card-cta${!valid || unchanged ? ' off' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onCta(e.currentTarget);
          }}
        >
          {edit ? 'Sichern' : 'Abgeben'}
        </button>
      </footer>
    </div>
  );
}

type Part = { cat: Category; value: Answer; onChange: (a: Answer) => void };

function Proposal({ cat, value, onChange }: Part) {
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, []);
  const full = cat.max_choices > 1 && value.ids.length >= cat.max_choices;
  return (
    <div className="opts grp">
      <div className="scroll-fade" ref={sc}>
        {cat.options.map((o, i) => {
          const on = value.ids.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              className={`row opt${on ? ' on' : ''}${!on && full ? ' dim' : ''}`}
              data-i={i}
              aria-pressed={on}
              onClick={(e) => {
                if (gesture.moved) return;
                const next = toggle(cat, value, o.id);
                if (next) onChange(next);
                else nope(e.currentTarget);
              }}
            >
              <Tick on={on} />
              <span className="opt-label">{o.label}</span>
              <kbd className="opt-key">{i + 1}</kbd>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* Picked people move to the top of the list, as ordinary rows that scroll with it; a row grows in where it
   appears, so nothing ever jumps. */
const ROW_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const ROW_MS = 320;
const SHUT = { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 };
function expand(el: HTMLElement) {
  const h = el.getBoundingClientRect().height;
  el.style.overflow = 'hidden';
  if (!el.animate) return;
  el.animate([SHUT, { height: h + 'px', minHeight: '0px', opacity: 1 }], {
    duration: ROW_MS,
    easing: ROW_EASE,
  }).onfinish = () => {
    el.style.overflow = '';
  };
}

function People({ cat, value, onChange }: Part) {
  const [q, setQ] = useState('');
  const sc = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, []);
  const full = cat.max_choices > 1 && value.ids.length >= cat.max_choices;
  const query = q.trim().toLocaleLowerCase('de');
  const picked = value.ids.map((id) => cat.options.find((o) => o.id === id)).filter(Boolean) as Category['options'];
  const visible = cat.options.filter(
    (o) => !value.ids.includes(o.id) && (!query || o.label.toLocaleLowerCase('de').includes(query)),
  );
  const none = cat.options.filter((o) => !query || o.label.toLocaleLowerCase('de').includes(query)).length === 0;
  // Rows that just appeared (picked, or unpicked back into the list) grow in
  const prev = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    const now = new Set([...value.ids.map((id) => `p:${id}`), ...visible.map((o) => `a:${o.id}`)]);
    if (prev.current && listRef.current) {
      listRef.current.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => {
        if (!prev.current!.has(el.dataset.key!)) expand(el);
      });
    }
    prev.current = now;
  });
  const pick = (id: string, el: HTMLElement) => {
    if (gesture.moved) return;
    const next = toggle(cat, value, id);
    if (next) onChange(next);
    else nope(el);
  };
  const row = (o: Category['options'][number], on: boolean, first: boolean, key: string) => (
    <button
      key={key}
      data-key={key}
      type="button"
      className={`row pp${on ? ' on' : ''}${!on && full ? ' dim' : ''}${first ? ' first-vis' : ''}`}
      data-name={o.label}
      aria-pressed={on}
      onClick={(e) => pick(o.id, e.currentTarget)}
    >
      <span className="av">{initials(o.label)}</span>
      <span className="pp-name">{o.label}</span>
      <Tick on={on} />
    </button>
  );
  return (
    <div className="ppl">
      <label className="search">
        <Icon.search />
        <input
          type="search"
          placeholder="Suchen"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-label="Personen suchen"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (sc.current) sc.current.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur();
            if (e.key === 'Enter') {
              e.preventDefault();
              if (visible[0]) pick(visible[0].id, e.currentTarget);
            }
          }}
        />
      </label>
      <div className={`ppl-list grp${none ? ' none' : ''}`} ref={listRef}>
        <div className="scroll-fade" ref={sc}>
          <div className={`ppl-picked${picked.length ? ' has' : ''}`} aria-label="Ausgewählt">
            {picked.map((o) => row(o, true, false, `p:${o.id}`))}
          </div>
          <div className="ppl-all">{visible.map((o, i) => row(o, false, i === 0, `a:${o.id}`))}</div>
          <div className="ppl-empty">{none && <EmptyNote kind="search">Niemand gefunden</EmptyNote>}</div>
        </div>
      </div>
    </div>
  );
}

function Words({ cat, value, onChange }: Part) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const max = cat.max_choices;
  const set = (i: number, raw: string) => {
    const words = [...value.words];
    // One word per field: a space or comma moves on to the next field.
    const parts = raw.split(/[\s,;]+/);
    if (parts.length > 1) {
      words[i] = parts[0];
      const rest = parts.slice(1).join('');
      const next = refs.current[i + 1];
      if (next) {
        if (rest && !words[i + 1]) words[i + 1] = rest;
        next.focus();
      }
    } else words[i] = raw;
    onChange({ ...value, words });
  };
  return (
    <div className="words grp">
      {Array.from({ length: max }, (_, i) => (
        <label className={`row w-row${value.words[i]?.trim() ? ' filled' : ''}`} key={i}>
          <span className="w-num" data-n={i + 1}>
            <span>{i + 1}</span>
          </span>
          <input
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="w-in"
            data-i={i}
            placeholder={`${ORD[i] || `${i + 1}.`} Wort`}
            maxLength={32}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint={i < max - 1 ? 'next' : 'done'}
            value={value.words[i] ?? ''}
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (refs.current[i + 1]) refs.current[i + 1]!.focus();
                else e.currentTarget.blur();
              } else if (e.key === 'Backspace' && !e.currentTarget.value && refs.current[i - 1]) {
                e.preventDefault();
                refs.current[i - 1]!.focus();
              } else if (e.key === 'Escape') e.currentTarget.blur();
            }}
          />
        </label>
      ))}
    </div>
  );
}
