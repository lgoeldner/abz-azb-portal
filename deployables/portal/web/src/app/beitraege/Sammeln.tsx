/* Schüler: one page per kind (design-drafts/sammeln.html, beitraege.js renderMine): the form on a card with its
   button at the card's foot, and what you handed in under "Von dir". Memories and ideas pick which kind
   (the open Sammlungen of that kind) above the text field. Your own contribution as a page: while it is
   Eingereicht and the Sammlung open, the page is the form; afterwards you can ask for a correction. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useNavigate, useParams } from 'react-router-dom';
import { api, json, type Category, type Correction, type Submission } from '../../api';
import { useSession } from '../session';
import { ActionRows, type Action } from '../chrome/ActionRows';
import { Pushed } from '../chrome/frame';
import { Sheet, shake, useModal, useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { KIND_INFO, canAdd, deadline, isOpen, useCategories, useSubmissions, type ContribKind } from '../data';
import {
  filled,
  parseAnswers,
  totalFields,
  Album,
  Photo,
  SubRow,
  forStudent,
  isContribKind,
  label,
  stamp,
  useCorrections,
  useRefreshSubs,
  useRevisions,
  useSubmission,
  STATUS,
} from './model';
import { Composer, Pick, type ComposerCtl } from './Composer';
import { SteckbriefView } from './Steckbrief';

// "Von dir" shows a real part of its first entry at the bottom of the screen, or none of it: when less than
// the design's spacing (--inset) of it would show, the section moves down until it starts below the edge.
function useFitPeek(host: React.RefObject<HTMLDivElement | null>, deps: unknown[]) {
  useLayoutEffect(() => {
    const fit = () => {
      const PEEK = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--inset')) || 24;
      const mine = host.current?.querySelector<HTMLElement>('.mine');
      if (!mine) return;
      mine.style.marginTop = '';
      const first = mine.querySelector('.album-item, .irow');
      if (!first) return;
      const sc = document.body; // the page scrolls in body (ios.css)
      const peek = sc.clientHeight - (first.getBoundingClientRect().top + sc.scrollTop);
      if (peek > 0 && peek < PEEK) mine.style.marginTop = `${parseFloat(getComputedStyle(mine).marginTop) + peek}px`;
    };
    fit();
    let t = 0;
    const onResize = () => {
      clearTimeout(t);
      t = window.setTimeout(fit, 120);
    };
    window.addEventListener('resize', onResize);
    document.fonts?.ready.then(fit);
    return () => {
      window.removeEventListener('resize', onResize);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function SammelnPage() {
  const { kind } = useParams();
  if (!kind || !isContribKind(kind)) return <Navigate to="/" replace />;
  return <Sammeln key={kind} k={kind} />;
}

function Sammeln({ k }: { k: ContribKind }) {
  const { user } = useSession();
  const cats = useCategories();
  const subs = useSubmissions();
  const all = cats.data ?? [];
  const list = subs.data ?? [];
  const ofKind = all.filter((c) => c.kind === k && c.status !== 'draft');
  const openOnes = ofKind.filter((c) => canAdd(c, list, user.id));
  const open = k === 'memory' || k === 'idea' ? openOnes : openOnes.slice(0, 1);
  const [sel, setSel] = useState('');
  const [carry, setCarry] = useState('');
  const text = useRef('');
  const c = open.find((x) => x.id === sel) ?? open[0];
  const ctl = useRef<ComposerCtl>(null);
  const [ready, setReady] = useState(false);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const refresh = useRefreshSubs();
  const ids = new Set(all.filter((x) => x.kind === k).map((x) => x.id));
  const own = list
    .filter((s) => s.author_id === user.id && ids.has(s.category_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const host = useRef<HTMLDivElement>(null);
  useFitPeek(host, [own.length, c?.id, subs.isPending]);
  const ph = k === 'photo';
  const catOf = (id: string) => all.find((x) => x.id === id)!;
  const drag = ph
    ? {
        onDragEnter: (e: React.DragEvent) => {
          e.preventDefault();
          depth.current++;
          setOver(true);
        },
        onDragLeave: () => {
          if (--depth.current <= 0) {
            depth.current = 0;
            setOver(false);
          }
        },
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          depth.current = 0;
          setOver(false);
          const files = [...e.dataTransfer.files].filter((f) => /^image\//.test(f.type));
          if (files.length) ctl.current?.addFiles(files);
        },
      }
    : {};
  return (
    <PageFrame title={KIND_INFO[k].label} mode="schueler" back="/">
      <div ref={host}>
        {cats.isPending ? null : c ? (
          <section className={`card compose${over ? ' over' : ''}`} {...drag}>
            {open.length > 1 && (
              <Pick
                label="Welche Art?"
                items={open.map((x) => ({ id: x.id, text: label(x) }))}
                value={c.id}
                onPick={(id) => {
                  if (id === c.id) return;
                  setCarry(text.current); // what you wrote stays when you pick another kind
                  setSel(id);
                }}
              />
            )}
            <Composer key={c.id} c={c} carry={carry} onState={setReady} onText={(t) => (text.current = t)} ctl={ctl} />
            <footer className="compose-foot">
              {c.closes_at && !c.ongoing ? <span className="compose-due">{deadline(c)}</span> : null}
              <button
                type="button"
                className={`card-cta${ready ? '' : ' off'}`}
                onClick={async () => {
                  const done = await ctl.current?.submit();
                  if (done) {
                    text.current = '';
                    setCarry('');
                    refresh();
                  }
                }}
              >
                {ph ? 'Hochladen' : 'Einreichen'}
              </button>
            </footer>
          </section>
        ) : (
          <p className="sec-foot">Gerade sammelt die Redaktion keine {KIND_INFO[k].label}.</p>
        )}
        {own.length > 0 && (
          <section className="sec mine">
            <h2 className="sub-head">Von dir</h2>
            {ph ? (
              <Album
                items={own.flatMap((s) =>
                  s.attachments.map((a) => ({ a, s, caption: s.status === 'withdrawn' ? 'Zurückgenommen' : s.tag })),
                )}
                to={(s) => `/sammeln/${k}/${s.id}`}
              />
            ) : (
              <div className="ig">
                {own.map((s) => (
                  <SubRow key={s.id} s={s} c={catOf(s.category_id)} to={`/sammeln/${k}/${s.id}`} mine />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </PageFrame>
  );
}

// What was handed in, read only. Photos open bigger on a tap.
export function Content({ s, c }: { s: Submission; c: Category }) {
  const [zoom, setZoom] = useState('');
  if (c.kind === 'steckbrief') return <SteckbriefView s={s} />;
  return (
    <>
      {s.attachments.length > 0 && (
        <div className="read-photos">
          {s.attachments.map((a) => (
            <figure
              key={a.id}
              className={`read-ph${zoom === a.id ? ' zoom' : ''}`}
              onClick={() => setZoom(zoom === a.id ? '' : a.id)}
            >
              <Photo src={a.preview_url} id={a.id} alt={a.caption} />
              {a.caption ? <figcaption>{a.caption}</figcaption> : null}
            </figure>
          ))}
        </div>
      )}
      {c.kind === 'quote' ? (
        <div className="grp read">
          <blockquote className="read-quote">„{s.body}“</blockquote>
          <p className="read-by">{s.title}</p>
        </div>
      ) : c.kind !== 'photo' && s.body ? (
        <div className="grp read">
          {s.title ? <p className="read-k">{s.title}</p> : null}
          <p className="read-body">{s.body}</p>
        </div>
      ) : null}
      {s.context ? (
        <div className="grp read">
          <p className="read-k">Kontext und Hinweise</p>
          <p className="read-body">{s.context}</p>
        </div>
      ) : null}
    </>
  );
}

// Notes on a contribution: the Redaktion's annotations and the author's correction requests
export function Notes({
  s,
  list,
  editor,
  onResolve,
}: {
  s: Submission;
  list: Correction[];
  editor: boolean;
  onResolve?: (n: Correction) => void;
}) {
  const { user } = useSession();
  if (!list.length) return null;
  const first = (n: string) => n.split(' ')[0];
  return (
    <>
      <h4 className="sub-head">{editor ? 'Anmerkungen' : 'Anmerkungen und Korrekturwünsche'}</h4>
      <div className="grp">
        {list.map((n) => {
          const fromAuthor = n.author_name === s.author_name;
          const mine = n.author_name === user.name;
          return (
            <div key={n.id} className={`row note${n.resolved ? ' done' : ''}`}>
              <span className="note-main">
                <span className="note-who">
                  {fromAuthor
                    ? `Korrekturwunsch von ${mine ? 'dir' : first(n.author_name)}`
                    : mine
                      ? 'Du'
                      : first(n.author_name)}{' '}
                  · {stamp(n.created_at)}
                  {n.resolved ? ' · erledigt' : ''}
                </span>
                <span className="note-text">{n.body}</span>
              </span>
              {editor && !n.resolved && onResolve && (
                <button type="button" className="row-btn" onClick={() => onResolve(n)}>
                  Erledigt
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function RequestFix({ s, onSent }: { s: Submission; onSent: () => void }) {
  const { close } = useModal();
  const ov = useOverlays();
  const [v, setV] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = setTimeout(() => ta.current?.focus(), 320);
    return () => clearTimeout(t);
  }, []);
  return (
    <Sheet
      title="Korrekturwunsch"
      cta="Senden"
      ready={!!v.trim()}
      onOk={async (root) => {
        if (!v.trim()) {
          shake(root);
          return;
        }
        try {
          await api(`/submissions/${s.id}/corrections`, json('POST', { body: v.trim() }));
          close();
          onSent();
          ov.toast('Korrekturwunsch gesendet');
        } catch (e) {
          ov.toast((e as Error).message);
        }
      }}
    >
      <div className="grp">
        <div className="row f-field">
          <textarea
            className="f-in"
            rows={4}
            placeholder="Was soll geändert werden?"
            aria-label="Was soll geändert werden?"
            ref={ta}
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
        </div>
      </div>
      <p className="f-note">
        Dein Beitrag bleibt, wie er ist. Die Redaktion sieht den Wunsch und ändert ihn bei Bedarf.
      </p>
    </Sheet>
  );
}

const ownTitle = (s: Submission, k: string) =>
  k === 'quote'
    ? 'Dein Zitat'
    : k === 'photo'
      ? s.tag || 'Deine Fotos'
      : s.title || (k === 'memory' ? 'Deine Erinnerung' : 'Deine Idee');

// Your own contribution as a page: what you handed in, its state, notes, and what you can still do
export function OwnPage() {
  const { id } = useParams();
  const cats = useCategories();
  const sub = useSubmission(id);
  const c = cats.data?.find((x) => x.id === sub.data?.category_id);
  if (!sub.data || !c)
    return (
      <Pushed title="">
        <p className="sec-foot">{sub.error ? sub.error.message : 'Lädt …'}</p>
      </Pushed>
    );
  return <Own key={`${sub.data.id}:${sub.data.version}`} s={sub.data} c={c} />;
}

function Own({ s, c }: { s: Submission; c: Category }) {
  const ov = useOverlays();
  const navigate = useNavigate();
  const refresh = useRefreshSubs();
  const notes = useCorrections(s.id);
  const revs = useRevisions(s.id);
  const ctl = useRef<ComposerCtl>(null);
  const [ready, setReady] = useState(false);
  const editable = s.status === 'pending' && isOpen(c) && c.kind !== 'steckbrief';
  const versions = revs.data?.length ?? 0;
  const acts: Action[] = [
    ...(editable
      ? [
          {
            label: 'Änderung sichern',
            disabled: !ready,
            fn: async () => {
              if (await ctl.current?.submit()) refresh();
            },
          },
        ]
      : []),
    ...(!editable && s.status !== 'withdrawn'
      ? [{ label: 'Korrekturwunsch senden', fn: () => ov.show(<RequestFix s={s} onSent={() => notes.refetch()} />) }]
      : []),
    ...(versions > 1
      ? [{ label: 'Verlauf', detail: `${versions} Fassungen`, nav: true, fn: () => navigate('verlauf') }]
      : []),
  ];
  const del: Action[] = editable
    ? [
        {
          label: 'Zurücknehmen',
          destructive: true,
          fn: async () => {
            if (
              !(await ov.confirm({
                title: 'Beitrag zurücknehmen?',
                text: 'Die Redaktion verwendet ihn dann nicht. Das lässt sich nicht selbst rückgängig machen.',
                ok: 'Zurücknehmen',
                destructive: true,
              }))
            )
              return;
            try {
              await api(`/submissions/${s.id}/status`, json('POST', { status: 'withdrawn', version: s.version }));
              refresh();
              ov.toast('Zurückgezogen');
            } catch (e) {
              ov.toast((e as Error).message);
            }
          },
        },
      ]
    : [];
  return (
    <>
      <Pushed title={ownTitle(s, c.kind)} sub={c.name}>
        <div className="pstack">
          {editable ? <Composer c={c} s={s} onState={setReady} ctl={ctl} /> : <Content s={s} c={c} />}
          <div className="grp">
            <div className="row f-row">
              <span className="f-k">Status</span>
              <span className="f-v">
                {forStudent(s)} · {stamp(s.updated_at)}
              </span>
            </div>
          </div>
          <Notes s={s} list={notes.data ?? []} editor={false} />
          <ActionRows groups={[acts, del]} />
        </div>
      </Pushed>
      <Outlet />
    </>
  );
}

// Every version, newest first; the current one on top
export function VersionsPage() {
  const { id, subId } = useParams();
  const revs = useRevisions(subId ?? id);
  const list = [...(revs.data ?? [])].sort((a, b) => b.version - a.version);
  return (
    <Pushed title="Verlauf" sub={list.length ? `${list.length} Fassungen` : ''}>
      <div className="pstack">
        {list.map((v, i) => (
          <div key={v.id}>
            <h4 className="sub-head">
              {i === 0 ? 'Aktuell' : `Fassung ${v.version}`} · {stamp(v.created_at)} · {v.actor_name}
            </h4>
            <div className="grp read">
              {v.title ? <p className="read-k">{v.title}</p> : null}
              {v.tag ? <p className="read-k">{v.tag}</p> : null}
              {v.body ? (
                <p className="read-body">
                  {v.body.startsWith('{') ? `${filled(parseAnswers(v.body))} von ${totalFields} ausgefüllt` : v.body}
                </p>
              ) : null}
              {v.attachments.length ? (
                <p className="read-body muted">
                  {v.attachments.length === 1 ? '1 Foto' : `${v.attachments.length} Fotos`}
                </p>
              ) : null}
              {v.context ? <p className="read-body muted">{v.context}</p> : null}
              <p className="read-body muted">{STATUS[v.status]}</p>
            </div>
          </div>
        ))}
      </div>
    </Pushed>
  );
}
