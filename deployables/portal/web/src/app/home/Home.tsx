/* The home screen (design-drafts/app.js) with its two equally weighted modes, Schüler and Redaktion, switched
   at the top. Both mirror each other: a deck of cards that need you, and a bar capsule that collects what you
   have handled (Abgegeben / Erledigt). ?modus=redaktion opens the Redaktion mode. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, json, type Category, type Submission } from '../../api';
import { useSession } from '../session';
import { Dock, TopChrome, useModeClass, type Mode, type PanelGroup } from '../chrome/frame';
import { shake, useOverlays } from '../chrome/overlays';
import { SectionTitle } from '../chrome/SectionTitle';
import { ballots, isOpen, uuid, useCategories, useSubmissions } from '../data';
import { confetti, Doodle, DOODLES, flyPlane } from '../lib/ink';
import { EASE_OUT } from '../lib/motion';
import {
  PollCard,
  answerKey,
  emptyAnswer,
  hasVoted,
  isValidAnswer,
  savedAnswer,
  summary,
  toggle,
  type Answer,
} from '../student/PollCard';
import { PollDeck, type DeckHandle } from '../student/PollDeck';
import { SteckbriefRow, Tiles } from '../student/Tiles';
import { useRedaktionHome } from './RedaktionPane';

// Narrower column on phones so the ticket carousel's neighbours can peek in; both modes share it.
function useHomeColumn() {
  useLayoutEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--col', 'min(640px, calc(100vw - 60px))');
    return () => {
      r.removeProperty('--col');
    };
  }, []);
}

export async function vote(c: Category, a: Answer) {
  const body =
    c.kind === 'words' ? { words: a.words.map((w) => w.trim().toLowerCase()).filter(Boolean) } : { option_ids: a.ids };
  await api(`/categories/${c.id}/ballot`, json('PUT', c.repeatable ? { ...body, ballot_id: uuid() } : body));
}

export function Home() {
  const { user } = useSession();
  const team = user.role !== 'student';
  const [params, setParams] = useSearchParams();
  // A ticket or a poll pushed over the home screen belongs to the Redaktion, with or without ?modus
  const overRedaktion = /^\/(tickets|umfragen)\//.test(useLocation().pathname);
  const mode: Mode = team && (overRedaktion || params.get('modus') === 'redaktion') ? 'redaktion' : 'schueler';
  useModeClass(mode);
  useHomeColumn();
  const panes = useRef<Record<Mode, HTMLDivElement | null>>({ schueler: null, redaktion: null });
  const setMode = (m: Mode) => {
    const p = new URLSearchParams(params);
    if (m === 'redaktion') p.set('modus', 'redaktion');
    else p.delete('modus');
    setParams(p, { replace: true });
    window.scrollTo(0, 0);
    document.body.scrollTop = 0;
    requestAnimationFrame(() =>
      panes.current[m]?.animate?.(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, easing: EASE_OUT },
      ),
    );
  };
  const student = useStudentHome(mode === 'schueler');
  const redaktion = useRedaktionHome(team && mode === 'redaktion');
  const bar = mode === 'schueler' ? student.bar : redaktion.bar;
  return (
    <>
      <TopChrome brand modes={team ? { mode, onMode: setMode } : null} />
      <main>
        <div
          className="mode-pane"
          id="modeS"
          hidden={mode !== 'schueler'}
          ref={(el) => {
            panes.current.schueler = el;
          }}
        >
          {student.pane}
        </div>
        {team && (
          <div
            className="mode-pane"
            id="modeR"
            hidden={mode !== 'redaktion'}
            ref={(el) => {
              panes.current.redaktion = el;
            }}
          >
            {redaktion.pane}
          </div>
        )}
      </main>
      <Dock {...bar} steckbriefOpen={student.steckbriefOpen} />
      <Outlet />
    </>
  );
}

function useStudentHome(active: boolean) {
  const { user } = useSession();
  const ov = useOverlays();
  const client = useQueryClient();
  const cats = useCategories();
  const subs = useSubmissions();
  const all = useMemo(() => cats.data ?? [], [cats.data]);
  const polls = useMemo(() => ballots(all).filter((c) => c.status !== 'draft'), [all]);
  // Handed in this session but not yet confirmed by a refetch: not in the deck any more
  const [sent, setSent] = useState<Set<string>>(new Set());
  const open = polls.filter((c) => isOpen(c) && (c.repeatable || !hasVoted(c)) && !sent.has(c.id));
  const done = polls.filter((c) => isOpen(c) && !c.repeatable && (hasVoted(c) || sent.has(c.id)));
  const closed = polls.filter((c) => !isOpen(c) && hasVoted(c));
  const order = useMemo(() => polls.map((c) => c.id), [polls]);
  const byId = useMemo(() => new Map(polls.map((c) => [c.id, c])), [polls]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const answer = (c: Category) => answers[c.id] ?? emptyAnswer(c);
  const setAnswer = (id: string, a: Answer) => setAnswers((m) => ({ ...m, [id]: a }));
  const deck = useRef<DeckHandle>(null);
  const [catchKey, setCatchKey] = useState(0);
  // The ring counts change when the card lands
  const [shownRing, setShownRing] = useState<{ open: number; done: number } | null>(null);
  const ring = { open: open.length, done: done.length };
  const deckHost = useRef<HTMLDivElement | null>(null);

  const canCommit = useCallback(
    (id: string) => {
      const c = byId.get(id);
      return !!c && isValidAnswer(c, answers[id] ?? emptyAnswer(c));
    },
    [byId, answers],
  );

  const onCommit = async (id: string) => {
    const c = byId.get(id);
    if (!c) return;
    setShownRing({ open: ring.open, done: ring.done });
    setSent((s) => new Set(s).add(id));
    // Easter egg: the last one done gets a little confetti around the reward doodle
    setTimeout(() => {
      const dd = document.querySelector<HTMLElement>('#deckS .empty .empty-doodle');
      if (dd && !dd.dataset.party) {
        dd.dataset.party = '1';
        confetti(dd);
      }
    }, 120);
    try {
      await vote(c, answers[id] ?? emptyAnswer(c));
      await client.invalidateQueries({ queryKey: ['/categories'] });
      setSent((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    } catch (e) {
      setSent((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      ov.toast((e as Error).message || 'Abgeben hat nicht geklappt.');
      deck.current?.insert(id, 0);
    }
  };

  const openEditor = (id: string) => {
    const c = byId.get(id);
    if (!c) return;
    ov.show(<EditPoll cat={c} />);
  };

  const groups: PanelGroup[] = [
    {
      label: 'Noch änderbar',
      rows: done.map((c) => ({
        id: c.id,
        icon: 'check',
        title: c.name,
        detail: summary(c) || '–',
        action: { label: 'Ändern', fn: openEditor },
      })),
    },
    {
      label: 'Beendet',
      rows: closed.map((c) => ({ id: c.id, icon: 'lock', title: c.name, detail: summary(c) || '–' })),
    },
  ];

  // Keys: 1–9 pick, ←/→ skip, ↓/Enter hand in
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (ov.anyOpen() || e.key === 'Escape') return;
      const t = e.target as Element;
      if (t.closest('input, textarea')) return;
      const id = deck.current?.topId();
      const c = id ? byId.get(id) : null;
      if (!id || !c) return;
      if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (c.kind !== 'proposal') return;
        const o = c.options[Number(e.key) - 1];
        if (!o) return;
        e.preventDefault();
        const next = toggle(c, answers[id] ?? emptyAnswer(c), o.id);
        if (next) setAnswer(id, next);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        deck.current?.throwTop(e.key === 'ArrowLeft' ? -1 : 1);
      } else if (e.key === 'ArrowDown' || (e.key === 'Enter' && (!t.closest('button, a') || t.closest('.q .row')))) {
        e.preventDefault();
        if (!deck.current?.commit(id)) shake(deck.current?.cardEl(id)?.querySelector('.card') ?? null);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  const sb = all.find((c) => c.kind === 'steckbrief' && c.status !== 'draft');
  const subsList: Submission[] = subs.data ?? [];
  const steckbriefOpen = sb ? !subsList.some((s) => s.category_id === sb.id && s.author_id === user.id) : null;

  const pane: ReactNode = cats.isPending ? (
    <div className="page">
      <p className="sec-foot">Lädt …</p>
    </div>
  ) : (
    <>
      <div ref={deckHost} style={{ display: 'contents' }}>
        <PollDeck
          hostId="deckS"
          handle={deck}
          ids={open.map((c) => c.id)}
          order={order}
          countLabel={(i, n) => `Frage ${i} von ${n}`}
          canCommit={canCommit}
          onRefuse={(_id, el) => shake(el.querySelector('.card'))}
          onCommit={(id) => onCommit(id)}
          onCaught={() => {
            setShownRing(null);
            setCatchKey((k) => k + 1);
          }}
          empty={
            <>
              <div className="empty-doodle">
                <Doodle spec={DOODLES.plane()} />
              </div>
              <div className="empty-title">Alles abgegeben</div>
              <div className="empty-sub">Du kannst Antworten ändern, solange die Umfrage läuft.</div>
            </>
          }
          render={(id) => {
            const c = byId.get(id);
            if (!c) return null;
            return (
              <PollCard
                cat={c}
                value={answer(c)}
                onChange={(a) => setAnswer(id, a)}
                onCta={(btn) => {
                  if (canCommit(id)) flyPlane(btn);
                  if (!deck.current?.commit(id)) shake(btn.closest('.card'));
                }}
              />
            );
          }}
        />
      </div>
      <div className="page">
        <section className="section" id="sammeln">
          <SectionTitle>Sammeln</SectionTitle>
          <div data-tiles>
            <Tiles mode="schueler" cats={all} subs={subsList} me={user.id} />
          </div>
          <SteckbriefRow mode="schueler" cats={all} subs={subsList} me={user.id} />
        </section>
      </div>
    </>
  );
  return {
    pane,
    steckbriefOpen,
    bar: {
      capTitle: 'Abgegeben',
      panelTitle: 'Abgegeben',
      panelEmpty: 'Noch nichts abgegeben.',
      ring: shownRing ?? ring,
      catchKey,
      groups,
    },
  };
}

/* "Ändern": the submitted poll opens as a card of its own above everything (a submitted answer can be changed,
   but not un-submitted). */
function EditPoll({ cat }: { cat: Category }) {
  const ov = useOverlays();
  const client = useQueryClient();
  const initial = useMemo(() => savedAnswer(cat), [cat]);
  const [value, setValue] = useState<Answer>(initial);
  const key0 = useMemo(() => answerKey(cat, initial), [cat, initial]);
  const [busy, setBusy] = useState(false);
  const close = () => ov.close();
  return (
    <PollCard
      cat={cat}
      value={value}
      onChange={setValue}
      edit
      initial={key0}
      onClose={close}
      onCta={async (btn) => {
        if (!isValidAnswer(cat, value)) {
          shake(btn.closest('.card'));
          return;
        }
        if (answerKey(cat, value) === key0) {
          close();
          return;
        }
        if (busy) return;
        setBusy(true);
        try {
          await vote(cat, value);
          await client.invalidateQueries({ queryKey: ['/categories'] });
          close();
          requestAnimationFrame(() => {
            const row = document.querySelector(`#panelBody .lrow[data-id="${cat.id}"]`);
            if (row) {
              row.classList.remove('saved');
              void (row as HTMLElement).offsetWidth;
              row.classList.add('saved');
            }
          });
        } catch (e) {
          ov.toast((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
