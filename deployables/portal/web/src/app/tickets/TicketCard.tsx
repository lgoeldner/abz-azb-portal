/* A ticket card (design-drafts/tickets.js render, timelineHTML, footHTML): one card, and its history is the
   interface. Past steps are dots on a solid line; the next step is a ring at the end, and if that step is yours,
   its action sits along the card's whole bottom edge. */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Ticket, TicketStep } from '../../api';
import { useScrollFade } from '../lib/edges';
import { S } from '../lib/icons';
import { words, wordsLabel } from '../lib/markdown';
import {
  createdTitle,
  draftOf,
  due,
  first,
  names,
  plural,
  rel,
  setDraft,
  turn,
  useDrafts,
  waitingText,
  type Doc,
} from './model';

export const TI = {
  yes: () => (
    <S size={20} strokeWidth={2.8}>
      <path d="M5 12.4 9.6 17 19 7.2" />
    </S>
  ),
  no: () => (
    <S size={20} strokeWidth={2.8}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </S>
  ),
  markYes: () => (
    <S size={14} strokeWidth={3.2}>
      <path d="M7 12.3 10.4 15.6 17 8.6" />
    </S>
  ),
  markNo: () => (
    <S size={14} strokeWidth={3.2}>
      <path d="M8 8l8 8M16 8l-8 8" />
    </S>
  ),
  doc: () => (
    <S size={22} strokeWidth={1.7}>
      <path d="M13.6 3.75H7.75a2 2 0 0 0-2 2v12.5a2 2 0 0 0 2 2h8.5a2 2 0 0 0 2-2V8.4z" />
      <path d="M13.5 3.9v3.6a1 1 0 0 0 1 1h3.6" />
    </S>
  ),
  plus2: () => (
    <S size={22} strokeWidth={2.2}>
      <path d="M12 5.75v12.5M5.75 12h12.5" />
    </S>
  ),
  pencil: () => (
    <S size={18} strokeWidth={1.9}>
      <path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z" />
    </S>
  ),
  copy: () => (
    <S size={18} strokeWidth={1.8}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </S>
  ),
  up: () => (
    <S size={18} strokeWidth={2.6}>
      <path d="M12 18.5V6M6.5 11 12 5.5l5.5 5.5" />
    </S>
  ),
  xs: () => (
    <S size={14} strokeWidth={2.4}>
      <path d="M7 7l10 10M17 7 7 17" />
    </S>
  ),
};

// A text someone wrote: its own white tile. In your draft it can be removed (✕), in the history it is copied.
export function DocTile({
  doc,
  onOpen,
  onRemove,
  onCopy,
}: {
  doc: Doc;
  onOpen: () => void;
  onRemove?: () => void;
  onCopy?: () => void;
}) {
  return (
    <div
      className="tl-file no-drag"
      role="button"
      tabIndex={0}
      aria-label={`${doc.title} öffnen`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <TI.doc />
      <span className="tl-file-m">
        <span className="tl-file-t">{doc.title}</span>
        <span className="tl-file-n">Text · {wordsLabel(words(doc.body))}</span>
      </span>
      {onRemove ? (
        <button
          type="button"
          className="tl-file-x hit"
          aria-label="Text entfernen"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <TI.xs />
        </button>
      ) : (
        <button
          type="button"
          className="tl-file-copy hit"
          aria-label="Text kopieren"
          onClick={(e) => {
            e.stopPropagation();
            onCopy?.();
          }}
        >
          <TI.copy />
        </button>
      )}
    </div>
  );
}

// Long text stops after two lines with "mehr" (a tap target)
function Clamp({
  clamp,
  className,
  children,
  onGrow,
}: {
  clamp: boolean;
  className: string;
  children: ReactNode;
  onGrow?: () => void;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const p = ref.current;
    if (!p || !clamp || open) return;
    const check = () => setCut(p.scrollHeight - p.clientHeight >= 2);
    check();
    document.fonts?.ready.then(() => p.isConnected && check());
  }, [clamp, open, children]);
  const on = clamp && !open;
  return (
    <p className={`${className}${on ? ' clamp' : ''}${on && cut ? ' cut' : ''}`} ref={ref}>
      {children}
      {on && cut && (
        <button
          type="button"
          className="tl-more no-drag"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
            requestAnimationFrame(() => onGrow?.());
          }}
        >
          mehr
        </button>
      )}
    </p>
  );
}

export type DocHandlers = { open: (doc: Doc, by: string) => void; copy: (doc: Doc) => void };

function Step({
  t,
  s,
  me,
  clamp,
  docs,
  onGrow,
}: {
  t: Ticket;
  s: TicketStep;
  me: string;
  clamp: boolean;
  docs: DocHandlers;
  onGrow?: () => void;
}) {
  const when = (w: string) => <span className="tl-when">{w}</span>;
  const by = `${first(s.actor, me)} · ${rel(s.created_at)}`;
  const handedIn = (
    <>
      {s.doc && <DocTile doc={s.doc} onOpen={() => docs.open(s.doc!, by)} onCopy={() => docs.copy(s.doc!)} />}
      {s.note && (
        <Clamp clamp={clamp} className="tl-text tl-said" onGrow={onGrow}>
          {s.note}
        </Clamp>
      )}
    </>
  );
  if (s.kind === 'approved' || s.kind === 'finished')
    return (
      <div className="tl-step tl-yes">
        <span className="tl-mark">
          <span className="tl-badge">
            <TI.markYes />
          </span>
        </span>
        <div className="tl-body">
          <div className="tl-head">
            <span className="tl-title">{s.kind === 'approved' ? 'Passt' : 'Erledigt'}</span>
            {when(by)}
          </div>
          {handedIn}
        </div>
      </div>
    );
  if (s.kind === 'changes')
    return (
      <div className="tl-step tl-no">
        <span className="tl-mark">
          <span className="tl-badge">
            <TI.markNo />
          </span>
        </span>
        <div className="tl-body">
          <div className="tl-head">
            <span className="tl-title">Änderungen</span>
            {when(by)}
          </div>
          <Clamp clamp={clamp} className="tl-text" onGrow={onGrow}>
            {s.note}
          </Clamp>
        </div>
      </div>
    );
  const title =
    s.kind === 'created'
      ? createdTitle(t, me)
      : s.kind === 'submitted'
        ? s.actor.id === me
          ? 'Du hast abgegeben'
          : `${first(s.actor, me)} hat abgegeben`
        : 'Wieder geöffnet';
  return (
    <div className="tl-step">
      <span className="tl-mark">
        <span className="tl-dot" />
      </span>
      <div className="tl-body">
        <div className="tl-head">
          <span className="tl-title">{title}</span>
          {when(s.kind === 'reopened' ? by : rel(s.created_at))}
        </div>
        {s.kind === 'created' && t.body && (
          <Clamp clamp={clamp} className="tl-text" onGrow={onGrow}>
            {t.body}
          </Clamp>
        )}
        {s.kind === 'submitted' && handedIn}
      </div>
    </div>
  );
}

// The open step. Yours: a "you are here" ring, what to do, and what happens after. Theirs: quiet.
function Pending({ t, me }: { t: Ticket; me: string }) {
  const mine = turn(t, me);
  if (!mine)
    return (
      <div className="tl-step tl-pending tl-theirs">
        <span className="tl-mark">
          <span className="tl-ring" />
        </span>
        <div className="tl-body">
          <div className="tl-head">
            <span className="tl-title">{waitingText(t, me)}</span>
          </div>
        </div>
      </div>
    );
  const back = t.steps[t.steps.length - 1].kind === 'changes';
  const [title, hint] =
    mine === 'review'
      ? ['Prüfen', `${names(t.assignees, me)} ${plural(t.assignees, 'wartet', 'warten')} auf dich`]
      : !t.review || t.created_by.id === me
        ? ['Erledigen', 'Ohne Prüfung']
        : back
          ? ['Überarbeiten', `${first(t.created_by, me)} prüft danach erneut`]
          : ['Abgeben', `${first(t.created_by, me)} prüft danach`];
  return (
    <div className="tl-step tl-pending tl-mine">
      <span className="tl-mark">
        <span className="tl-here" />
      </span>
      <div className="tl-body">
        <div className="tl-head">
          <span className="tl-title">{title}</span>
        </div>
        <p className="tl-hint">{hint}</p>
      </div>
    </div>
  );
}

export function Timeline({
  t,
  me,
  clamp = false,
  docs,
  onGrow,
}: {
  t: Ticket;
  me: string;
  clamp?: boolean;
  docs: DocHandlers;
  onGrow?: () => void;
}) {
  return (
    <div className="tl">
      {t.steps.map((s) => (
        <Step key={s.id} t={t} s={s} me={me} clamp={clamp} docs={docs} onGrow={onGrow} />
      ))}
      {t.stage !== 'done' && <Pending t={t} me={me} />}
    </div>
  );
}

// The line under the title: Bereich, due date, who else works on it
export function MetaParts({ t, me }: { t: Ticket; me: string }) {
  const d = due(t);
  const mates = t.assignees.some((a) => a.id === me)
    ? t.assignees.filter((a) => a.id !== me && a.id !== t.created_by.id)
    : [];
  const parts: ReactNode[] = [
    <span className="q-area" key="a">
      {t.area_name}
    </span>,
  ];
  if (d)
    parts.push(
      <span className={`q-due${d.soon ? ' soon' : ''}`} key="d">
        {d.label}
      </span>,
    );
  if (mates.length) parts.push(<span key="m">mit {names(mates, me)}</span>);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} style={{ display: 'contents' }}>
          {i > 0 && <span className="q-sep">·</span>}
          {p}
        </span>
      ))}
    </>
  );
}

export type Act = 'yes' | 'no' | 'done';

/* The card's footer, across the whole bottom edge. Checking: ✕ (secondary) and ✓ (primary). Your task: a note
   field like a message bar, + for a text, ↑ hands both in. */
export function TicketFoot({
  t,
  me,
  onAct,
  onWrite,
}: {
  t: Ticket;
  me: string;
  onAct: (a: Act, el: HTMLElement) => void;
  onWrite: () => void;
}) {
  useDrafts();
  const mine = turn(t, me);
  const ta = useRef<HTMLTextAreaElement>(null);
  const grow = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(() => {
    requestAnimationFrame(grow);
  }, []);
  if (mine === 'review')
    return (
      <footer className="q-foot tl-foot pair">
        <button type="button" className="card-cta secondary" onClick={(e) => onAct('no', e.currentTarget)}>
          <TI.no />
          <span>Ändern</span>
        </button>
        <button type="button" className="card-cta" onClick={(e) => onAct('yes', e.currentTarget)}>
          <TI.yes />
          <span>Passt</span>
        </button>
      </footer>
    );
  if (mine !== 'do') return null;
  const dr = draftOf(t);
  const check = t.review && t.created_by.id !== me;
  return (
    <footer className={`q-foot tl-foot tk-bar${dr.doc ? ' has-doc' : ''}`}>
      <div className="tk-bar-doc">
        {dr.doc && <DocTile doc={dr.doc} onOpen={onWrite} onRemove={() => setDraft(t.id, { ...dr, doc: null })} />}
      </div>
      <div className="tk-bar-field no-drag">
        <div className="tk-bar-row">
          <button
            type="button"
            className="tk-plus"
            aria-label="Text schreiben"
            onClick={(e) => {
              e.stopPropagation();
              onWrite();
            }}
          >
            <TI.plus2 />
          </button>
          <textarea
            className="tk-bar-in no-drag"
            rows={1}
            placeholder="Notiz hinzufügen"
            aria-label="Notiz"
            ref={ta}
            defaultValue={dr.note}
            onInput={(e) => {
              dr.note = e.currentTarget.value;
              grow();
            }}
          />
        </div>
      </div>
      <button
        type="button"
        className="tk-send"
        aria-label={check ? `An ${first(t.created_by, me)} geben` : 'Erledigt'}
        onClick={(e) => onAct('done', e.currentTarget)}
      >
        <TI.up />
      </button>
    </footer>
  );
}

// The card in the deck
export function TicketCard({
  t,
  me,
  count,
  onAct,
  onWrite,
  docs,
  onOpen,
}: {
  t: Ticket;
  me: string;
  count: string;
  onAct: (a: Act, el: HTMLElement) => void;
  onWrite: () => void;
  docs: DocHandlers;
  onOpen: () => void;
}) {
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, [t.version]);
  // The open step is what matters: keep the end of the line in view
  useLayoutEffect(() => {
    const el = sc.current;
    if (!el) return;
    const toEnd = () => {
      el.scrollTop = el.scrollHeight;
    };
    toEnd();
    const r = requestAnimationFrame(toEnd);
    const tm = setTimeout(toEnd, 160);
    document.fonts?.ready.then(() => el.isConnected && toEnd());
    return () => {
      cancelAnimationFrame(r);
      clearTimeout(tm);
    };
  }, [t.version]);
  return (
    <div
      className="card-content q tk"
      data-id={t.id}
      onClick={(e) => {
        if (!(e.target as Element).closest('button, a, input, textarea, .no-drag')) onOpen();
      }}
    >
      <header className="q-head">
        <span className="q-count">{count}</span>
        <h3 className="q-title">{t.title}</h3>
        <p className="q-meta">
          <MetaParts t={t} me={me} />
        </p>
      </header>
      <div className="q-body">
        <div className="grp tl-box">
          <div className="scroll-fade tl-scroll" ref={sc}>
            <Timeline t={t} me={me} clamp docs={docs} />
          </div>
        </div>
      </div>
      <TicketFoot t={t} me={me} onAct={onAct} onWrite={onWrite} />
    </div>
  );
}
