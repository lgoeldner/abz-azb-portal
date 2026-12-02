/* Redaktion: polls (design-drafts/polls.js, redaktion.js). The section lists every published poll (finished
   first, x/y participation; a tap opens the results), the drafts page holds drafts and hidden polls, a poll's
   page shows the results (bars or a word cloud) and what can be done to it. The editor is in PollEditor.tsx. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, canEdit, json, type BallotAudit, type Category, type PollResult, type WordEntry } from '../../api';
import { useSession } from '../session';
import { ActionRows, type Action } from '../chrome/ActionRows';
import { Pill } from '../chrome/controls';
import { Pushed } from '../chrome/frame';
import { Sheet, shake, useModal, useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { PeoplePicker } from '../chrome/PeoplePicker';
import { SectionTitle } from '../chrome/SectionTitle';
import { isOpen, useCategories } from '../data';
import { Icon, S } from '../lib/icons';
import { EmptyNote } from '../lib/ink';
import { RI } from '../home/RedaktionPane';
import { openPollEditor } from './PollEditor';
import {
  KINDS,
  drafts,
  expired,
  fmtDate,
  hhmm,
  isoDate,
  isPoll,
  leader,
  managersLabel,
  managersOf,
  published,
  rows,
  setManagers,
  useAllResults,
  useRefreshPolls,
  useResults,
  useTeam,
  useWords,
  when,
  type PollKind,
} from './pollModel';

export const PI = {
  person: () => (
    <S size={22} strokeWidth={1.8}>
      <circle cx="12" cy="8" r="3.75" />
      <path d="M5 19.5c.9-3.4 3.6-5.25 7-5.25s6.1 1.85 7 5.25" />
    </S>
  ),
  proposal: () => (
    <S size={22} strokeWidth={1.8}>
      <path d="M9.5 7h10M9.5 12h10M9.5 17h10" />
      <circle cx="5" cy="7" r=".9" fill="currentColor" />
      <circle cx="5" cy="12" r=".9" fill="currentColor" />
      <circle cx="5" cy="17" r=".9" fill="currentColor" />
    </S>
  ),
  words: () => (
    <S size={22} strokeWidth={1.8}>
      <path d="M4.5 18.5 9 5.5l4.5 13M6.2 13.8h5.6" />
      <path d="M15.5 18.5V11M15.5 14.5c0-2 1.3-3.5 3-3.5" />
    </S>
  ),
  hide: () => (
    <S size={20} strokeWidth={1.8}>
      <path d="M3.5 12s3-6 8.5-6c1.6 0 3 .5 4.2 1.2M20.5 12s-3 6-8.5 6c-1.6 0-3-.5-4.2-1.2" />
      <path d="M4.5 4.5l15 15" />
    </S>
  ),
  pencil: () => (
    <S size={20} strokeWidth={1.8}>
      <path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z" />
    </S>
  ),
  eye: () => (
    <S size={20} strokeWidth={1.8}>
      <path d="M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6z" />
      <circle cx="12" cy="12" r="2.6" />
    </S>
  ),
};
const KindIcon = ({ kind }: { kind: PollKind }) => {
  const C = PI[kind];
  return (
    <span className="picon">
      <C />
    </span>
  );
};

function PollRow({ c, results, to }: { c: Category & { kind: PollKind }; results?: PollResult[]; to: string }) {
  const p = c.participation;
  const lead = leader(c, results);
  return (
    <Link className="irow prow" to={to}>
      <KindIcon kind={c.kind} />
      <span className="p-main">
        <span className="p-title">{c.name}</span>
        <span className="p-sub">
          {when(c)}
          {lead && ` · ${lead}`}
        </span>
      </span>
      {p && (
        <span className="p-num" aria-label={`${p.voted} von ${p.eligible} haben abgestimmt`}>
          {p.voted}/{p.eligible}
        </span>
      )}
      <Icon.chevRight />
    </Link>
  );
}

export function PollsSection() {
  const ov = useOverlays();
  const cats = useCategories();
  const list = published(cats.data ?? []);
  const results = useAllResults(list);
  const nDrafts = drafts(cats.data ?? []).length;
  return (
    <section className="sec">
      <div className="sec-head">
        <SectionTitle>Umfragen</SectionTitle>
        <button className="icon-btn" type="button" aria-label="Neue Umfrage" onClick={() => openPollEditor(ov, null)}>
          <Icon.plus />
        </button>
      </div>
      {list.length > 0 && (
        <div className="ig">
          {list.map((c, i) => (
            <PollRow
              key={c.id}
              c={c as Category & { kind: PollKind }}
              results={results[i]?.data}
              to={`/umfragen/${c.id}`}
            />
          ))}
        </div>
      )}
      <div className="ig after-list">
        <Link className="irow vrow" to="/entwuerfe">
          <span className="picon">
            <RI.draft />
          </span>
          <span className="v-label">Entwürfe</span>
          <span className="nav-val">{nDrafts}</span>
          <Icon.chevRight />
        </Link>
      </div>
    </section>
  );
}

// Drafts open in the editor; hidden polls (opened before) on their results page
export function DraftsPage() {
  const ov = useOverlays();
  const cats = useCategories();
  const list = drafts(cats.data ?? []) as (Category & { kind: PollKind })[];
  return (
    <PageFrame title="Entwürfe">
      <section className="sec">
        {cats.isPending ? null : list.length ? (
          <>
            <div className="ig">
              {list.map((c) => {
                const inner = (
                  <>
                    <KindIcon kind={c.kind} />
                    <span className="p-main">
                      <span className="p-title">{c.name}</span>
                      <span className="p-sub">
                        {KINDS[c.kind].label} · {when(c)}
                      </span>
                    </span>
                    <Icon.chevRight />
                  </>
                );
                return c.opened_at ? (
                  <Link key={c.id} className="irow prow" to={`/entwuerfe/${c.id}`}>
                    {inner}
                  </Link>
                ) : (
                  <button key={c.id} type="button" className="irow prow" onClick={() => openPollEditor(ov, c)}>
                    {inner}
                  </button>
                );
              })}
            </div>
            <p className="sec-foot">Entwürfe und verborgene Umfragen sieht nur die Redaktion.</p>
          </>
        ) : (
          <EmptyNote kind="pencil">Keine Entwürfe.</EmptyNote>
        )}
      </section>
    </PageFrame>
  );
}

// Bars like a messenger poll: label, count, a bar for the share of voters. The leader is blue.
function Bars({ list, voters }: { list: { label: string; n: number }[]; voters: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const top = Math.max(0, ...list.map((x) => x.n));
  useEffect(() => {
    const raf = requestAnimationFrame(() =>
      ref.current?.querySelectorAll('.bar-fill').forEach((b) => b.classList.add('grown')),
    );
    return () => cancelAnimationFrame(raf);
  }, [list.length]);
  return (
    <div className="grp bars" ref={ref}>
      {list.map((x) => (
        <div key={x.label} className={`bar-row${x.n && x.n === top ? ' lead' : ''}`}>
          <div className="bar-top">
            <span className="bar-label">{x.label}</span>
            <span className="bar-n">{x.n}</span>
          </div>
          <div className="bar-track">
            <i
              className="bar-fill"
              style={{ ['--w' as string]: `${Math.round((x.n / Math.max(voters, 1)) * 1000) / 10}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// Word cloud: the biggest word in the middle, the rest outward on a spiral without overlapping
function Cloud({ list }: { list: { label: string; n: number }[] }) {
  const host = useRef<HTMLDivElement>(null);
  const key = list.map((x) => `${x.label}:${x.n}`).join('|');
  useLayoutEffect(() => {
    const h = host.current;
    if (!h) return;
    h.textContent = '';
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'cloud-empty';
      p.textContent = 'Noch keine Wörter';
      h.append(p);
      return;
    }
    const max = list[0].n;
    const min = list[list.length - 1].n;
    const W = h.clientWidth;
    const H = h.clientHeight;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hit = (a: (typeof placed)[0]) =>
      placed.some((b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);
    list.forEach((x, i) => {
      const t = max === min ? 1 : (x.n - min) / (max - min);
      const el = document.createElement('span');
      el.className = `cloud-w${i === 0 ? ' top' : t > 0.45 ? ' mid' : ''}`;
      el.textContent = x.label;
      el.style.fontSize = `${Math.round(15 + t * t * 31 + (i === 0 ? 4 : 0))}px`;
      el.title = `${x.label}: ${x.n}`;
      h.append(el);
      const w = el.offsetWidth + 10;
      const ht = el.offsetHeight + 2;
      for (let s = 0; s < 2400; s++) {
        const a = s * 0.21;
        const r = 2.2 * a;
        const box = { x: W / 2 + r * Math.cos(a) * 1.6 - w / 2, y: H / 2 + r * Math.sin(a) - ht / 2, w, h: ht };
        if (box.x < 0 || box.y < 0 || box.x + w > W || box.y + ht > H || hit(box)) continue;
        placed.push(box);
        el.style.left = `${box.x + 5}px`;
        el.style.top = `${box.y + 1}px`;
        return;
      }
      el.remove(); // no room left: the list below still has it
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div className="grp cloud-box">
      <div className="cloud" ref={host} />
    </div>
  );
}

function RenameWord({ w, onSave }: { w: WordEntry; onSave: (label: string) => Promise<void> }) {
  const { close } = useModal();
  const [v, setV] = useState(w.label);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => inp.current?.focus(), 320);
    return () => clearTimeout(t);
  }, []);
  return (
    <Sheet
      title="Wort umbenennen"
      cta="Sichern"
      ready={!!v.trim() && !/\s/.test(v.trim())}
      onOk={async (root) => {
        const x = v.trim().toLowerCase();
        if (!x || /\s/.test(x)) {
          shake(root);
          return;
        }
        await onSave(x);
        close();
      }}
    >
      <div className="grp">
        <div className="row f-field">
          <input
            className="f-in"
            type="text"
            aria-label="Wort"
            autoComplete="off"
            spellCheck={false}
            value={v}
            ref={inp}
            onChange={(e) => setV(e.target.value)}
          />
        </div>
      </div>
      <p className="f-note">Eingegeben wurde „{w.word}“. Heißt es dann wie ein anderes Wort, zählen beide zusammen.</p>
    </Sheet>
  );
}

function WordRows({ c, editable }: { c: Category; editable: boolean }) {
  const ov = useOverlays();
  const words = useWords(c);
  const refresh = useRefreshPolls();
  const moderate = async (w: WordEntry, change: { label?: string; excluded?: boolean }) => {
    try {
      await api(
        `/categories/${c.id}/words/${w.option_id}`,
        json('PATCH', { version: w.version, label: change.label ?? w.label, excluded: change.excluded ?? w.excluded }),
      );
    } catch (e) {
      ov.toast((e as Error).message);
    }
    refresh();
  };
  return (
    <>
      <div className="grp">
        {(words.data ?? []).map((w) => (
          <button
            key={w.option_id}
            type="button"
            className={`row w-row${w.excluded ? ' off' : ''}`}
            disabled={!editable}
            onClick={(e) =>
              ov.popMenu(e.currentTarget, [
                {
                  label: 'Umbenennen …',
                  icon: <PI.pencil />,
                  fn: () => ov.show(<RenameWord w={w} onSave={(label) => moderate(w, { label })} />),
                },
                w.excluded
                  ? { label: 'Wieder zeigen', icon: <PI.eye />, fn: () => moderate(w, { excluded: false }) }
                  : {
                      label: 'Ausblenden',
                      icon: <PI.hide />,
                      fn: async () => {
                        await moderate(w, { excluded: true });
                        ov.toast(`„${w.word}“ ausgeblendet`, 'Rückgängig', () =>
                          moderate({ ...w, version: w.version + 1, excluded: true }, { excluded: false }),
                        );
                      },
                    },
              ])
            }
          >
            <span className="w-word">
              {w.word}
              {w.label !== w.word && <span className="w-as">→ {w.label}</span>}
            </span>
            <span className="w-n">{w.excluded ? 'Ausgeblendet' : w.count}</span>
          </button>
        ))}
      </div>
      <p className="f-note">
        Umbenennen fasst gleiche Wörter zusammen, Ausblenden nimmt ein Wort aus der Wolke. Was jemand eingegeben hat,
        bleibt unverändert.
      </p>
    </>
  );
}

// Enddatum: date and time. A poll that ended by its date runs again if the new date is in the future.
function EndDate({ c, onSaved }: { c: Category; onSaved: (d: Date) => void }) {
  const { close } = useModal();
  const ov = useOverlays();
  const [date, setDate] = useState(() => {
    const end = c.closes_at ? new Date(c.closes_at) : new Date();
    return isoDate(end.getTime() > Date.now() ? end : new Date());
  });
  const [time, setTime] = useState(() => hhmm(c.closes_at ? new Date(c.closes_at) : new Date()));
  const manual = c.status === 'closed' && !expired(c);
  return (
    <Sheet
      title="Enddatum ändern"
      cta="Sichern"
      onOk={async (root) => {
        const d = new Date(`${date}T${time}`);
        if (!(d.getTime() > Date.now())) {
          shake(root);
          return;
        }
        try {
          await api(`/categories/${c.id}`, json('PATCH', { version: c.version, closes_at: d.toISOString() }));
          close();
          onSaved(d);
        } catch (e) {
          ov.toast((e as Error).message);
        }
      }}
    >
      <div className="grp">
        <div className="row f-row">
          <span className="f-k">Datum</span>
          <Pill type="date" value={date} onChange={setDate} label="Datum" min={isoDate(new Date())} />
        </div>
        <div className="row f-row">
          <span className="f-k">Uhrzeit</span>
          <Pill type="time" value={time} onChange={setTime} label="Uhrzeit" />
        </div>
      </div>
      <p className="f-note">
        {manual
          ? 'Die Umfrage wurde von Hand beendet und bleibt beendet.'
          : 'Liegt das neue Datum in der Zukunft, läuft eine abgelaufene Umfrage wieder.'}{' '}
        Antworten und Ergebnisse bleiben erhalten.
      </p>
    </Sheet>
  );
}

export function usePoll() {
  const { id } = useParams();
  const cats = useCategories();
  const c = cats.data?.find((x) => x.id === id);
  return { c: c && isPoll(c) ? c : undefined, pending: cats.isPending };
}

// A poll's page: the results, then what can be done to it. A hidden poll also offers "Wieder zeigen".
export function PollPage() {
  const { c, pending } = usePoll();
  if (!c)
    return (
      <Pushed title="">
        <p className="sec-foot">{pending ? 'Lädt …' : 'Diese Umfrage gibt es nicht mehr.'}</p>
      </Pushed>
    );
  return <PollResults c={c} />;
}

function PollResults({ c }: { c: Category & { kind: PollKind } }) {
  const { user } = useSession();
  const ov = useOverlays();
  const navigate = useNavigate();
  const refresh = useRefreshPolls();
  const results = useResults(c);
  const admin = user.role === 'admin';
  const team = useTeam(admin);
  const editable = canEdit(user, c.id);
  const p = c.participation;
  const list = rows(c, results.data);
  const hidden = c.status === 'draft';
  const sub = `${p ? `${p.voted} von ${p.eligible} haben abgestimmt · ` : ''}${when(c)}`;
  const multi =
    c.max_choices > 1 ? ` · bis zu ${c.max_choices} ${c.kind === 'words' ? 'Wörter' : 'Antworten'} pro Person` : '';
  const status = async (to: 'open' | 'closed' | 'draft') => {
    await api(`/categories/${c.id}/status`, json('POST', { status: to, version: c.version }));
    refresh(c.id);
  };
  const run = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const managers = managersOf(team.data, c.id);
  const groups: Action[][] = [
    hidden && !expired(c) && editable
      ? [
          {
            label: 'Wieder zeigen',
            fn: run(async () => {
              await status('open');
              ov.toast(`„${c.name}“ ist wieder sichtbar`);
            }),
          },
        ]
      : [],
    // what can be done to it (CSV for every editor, the rest with edit rights), like the drafts: one group
    [
      ...(editable
        ? [
            ...(c.closes_at
              ? [
                  {
                    label: 'Enddatum ändern',
                    detail: `${fmtDate(new Date(c.closes_at))}, ${hhmm(new Date(c.closes_at))}`,
                    nav: true,
                    fn: () =>
                      ov.show(
                        <EndDate
                          c={c}
                          onSaved={(d) => {
                            refresh(c.id);
                            ov.toast(`Endet jetzt am ${fmtDate(d)}, ${hhmm(d)} Uhr`);
                          }}
                        />,
                      ),
                  },
                ]
              : []),
            ...(isOpen(c) && !hidden
              ? [
                  {
                    label: 'Jetzt beenden',
                    fn: run(async () => {
                      if (
                        !(await ov.confirm({
                          title: 'Umfrage jetzt beenden?',
                          text: 'Danach kann niemand mehr abstimmen. Die Ergebnisse bleiben.',
                          ok: 'Beenden',
                        }))
                      )
                        return;
                      await status('closed');
                      ov.toast(`„${c.name}“ ist beendet`);
                    }),
                  },
                ]
              : []),
            ...(!hidden
              ? [
                  {
                    label: 'Verbergen',
                    fn: run(async () => {
                      if (
                        !(await ov.confirm({
                          title: 'Umfrage verbergen?',
                          text: 'Schüler sehen sie nicht mehr. Stimmen und Ergebnisse bleiben erhalten; unter Entwürfe kannst du sie wieder zeigen.',
                          ok: 'Verbergen',
                        }))
                      )
                        return;
                      await status('draft');
                      navigate(-1);
                      ov.toast(`„${c.name}“ ist verborgen`);
                    }),
                  },
                ]
              : []),
          ]
        : []),
      ...(c.kind === 'words' && c.opened_at
        ? [
            {
              label: 'Wörter als CSV laden',
              fn: () => {
                const a = document.createElement('a');
                a.href = `/api/v1/categories/${c.id}/words/export`;
                a.download = 'woerter.csv';
                a.click();
              },
            },
          ]
        : []),
    ],
    admin
      ? [
          {
            label: 'Verwaltet von',
            detail: team.data ? managersLabel(managers) : '',
            nav: true,
            fn: () =>
              team.data &&
              ov.show(
                <PeoplePicker
                  title="Verwaltet von"
                  note="Admins können jede Umfrage bearbeiten. Hier kommen weitere aus der Redaktion dazu."
                  people={team.data.filter((u) => u.role === 'manager')}
                  selected={managers.map((u) => u.id)}
                  cta="Sichern"
                  onDone={async (set) => {
                    try {
                      await setManagers(team.data!, c.id, set);
                    } catch (e) {
                      ov.toast((e as Error).message);
                    }
                    refresh(c.id);
                  }}
                />,
                { tall: true },
              ),
          },
          ...(!c.repeatable ? [{ label: 'Abstimmungsverlauf', nav: true, fn: () => navigate('verlauf') }] : []),
        ]
      : [],
    admin && !c.repeatable
      ? [
          {
            label: 'Umfrage löschen',
            destructive: true,
            fn: run(async () => {
              if (
                !(await ov.confirm({
                  title: 'Umfrage löschen?',
                  text: 'Alle Stimmen und der Abstimmungsverlauf werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.',
                  ok: 'Löschen',
                  destructive: true,
                }))
              )
                return;
              await api(`/categories/${c.id}`, json('DELETE', { version: c.version }));
              navigate(-1);
              refresh(c.id);
              ov.toast(`„${c.name}“ ist gelöscht`);
            }),
          },
        ]
      : [],
  ];
  return (
    <>
      <Pushed title={c.name} sub={sub}>
        <div className="pstack">
          {c.kind === 'words' ? (
            <>
              <Cloud list={list} />
              <h4 className="sub-head">Alle Wörter</h4>
              <WordRows c={c} editable={editable} />
            </>
          ) : (
            <Bars list={list} voters={p?.voted ?? 0} />
          )}
          <p className="f-note">
            {KINDS[c.kind].label}
            {multi}. Die Ergebnisse sieht nur die Redaktion.
            {hidden && expired(c)
              ? ' Die Umfrage ist abgelaufen: Verschiebe das Enddatum, um sie wieder zu zeigen.'
              : ''}
          </p>
          <ActionRows groups={groups} />
        </div>
      </Pushed>
      <Outlet />
    </>
  );
}

// Named ballot history. Admins only; nobody else ever sees who voted for what.
export function AuditPage() {
  const { c } = usePoll();
  const audit = useQuery({
    queryKey: ['/categories', c?.id ?? '', 'audit'],
    queryFn: () => api<BallotAudit[]>(`/categories/${c!.id}/audit`),
    enabled: !!c,
  });
  // One entry per vote (same person, same moment); the newest per person is the current choice
  const { current, history } = useMemo(() => {
    const byKey = new Map<string, { name: string; at: string; picks: string[] }>();
    for (const a of audit.data ?? []) {
      const k = `${a.user_id}|${a.created_at}`;
      const e = byKey.get(k) ?? { name: a.user_name, at: a.created_at, picks: [] };
      e.picks.push(a.option_label);
      byKey.set(k, e);
    }
    const history = [...byKey.entries()]
      .map(([k, v]) => ({ user: k.split('|')[0], ...v }))
      .sort((a, b) => b.at.localeCompare(a.at));
    const seen = new Set<string>();
    const current = history
      .filter((h) => !seen.has(h.user) && seen.add(h.user))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { current, history };
  }, [audit.data]);
  const stamp = (iso: string) =>
    new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Pushed title={'Abstimmungs\u00adverlauf'} sub={c?.name}>
      <div className="pstack">
        {audit.isPending ? null : current.length ? (
          <>
            <div className="grp">
              {current.map((v) => (
                <div key={v.user} className="row f-row audit-row">
                  <span className="f-k">{v.name}</span>
                  <span className="f-v">{v.picks.join(', ') || '–'}</span>
                </div>
              ))}
            </div>
            {history.length > current.length && (
              <>
                <h4 className="sub-head">Alle Änderungen</h4>
                <div className="grp">
                  {history.map((v) => (
                    <div key={`${v.user}${v.at}`} className="row f-row audit-row">
                      <span className="f-k">
                        {v.name} · {stamp(v.at)}
                      </span>
                      <span className="f-v">{v.picks.join(', ')}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <EmptyNote kind="pencil">Noch keine Stimmen.</EmptyNote>
        )}
        <p className="f-note">
          Nur Admins sehen, wer was gewählt hat. Jede Änderung einer Stimme steht hier mit Zeitpunkt.
        </p>
      </div>
    </Pushed>
  );
}
