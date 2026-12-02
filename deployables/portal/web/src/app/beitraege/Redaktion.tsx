/* Redaktion: contributions (design-drafts/beitraege.html, sammlung.html, beitraege.js renderKind,
   renderCollection, openReader). One kind: its Sammlungen (quotes and photos have one, so their page is that
   Sammlung). One Sammlung: everything handed in with a search (photos as an album by Stichwort), the
   Stichwörter, its settings, and what can be done to it. The reader: the original read only, the annotations
   with a field to add one, the history. */
import { useState } from 'react';
import { Link, Navigate, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, canEdit, json, type Category, type Submission, type User } from '../../api';
import { useSession } from '../session';
import { ActionRows, type Action } from '../chrome/ActionRows';
import { Pushed } from '../chrome/frame';
import { useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { SectionTitle } from '../chrome/SectionTitle';
import { KIND_INFO, deadline, isOpen, useCategories, useSubmissions, type ContribKind } from '../data';
import { Icon } from '../lib/icons';
import { EmptyNote } from '../lib/ink';
import { useRefreshPolls } from '../redaktion/pollModel';
import { CollectionSettings, openCollectionEditor } from './CollectionEditor';
import {
  Album,
  STATUS,
  SubRow,
  filled,
  isContribKind,
  parseAnswers,
  stamp,
  totalFields,
  useCorrections,
  useRefreshSubs,
  useRevisions,
  useSubmission,
} from './model';
import { Content, Notes } from './Sammeln';

const count = (c: Category, subs: Submission[]) => {
  const n = subs.filter((s) => s.category_id === c.id && s.status !== 'withdrawn');
  return c.kind === 'photo' ? n.reduce((a, s) => a + s.attachments.length, 0) : n.length;
};

export function KindPage() {
  const { kind } = useParams();
  const ov = useOverlays();
  const navigate = useNavigate();
  const cats = useCategories();
  const subs = useSubmissions();
  if (!kind || !isContribKind(kind)) return <Navigate to="/?modus=redaktion" replace />;
  const list = (cats.data ?? []).filter((c) => c.kind === kind);
  // Quotes and photos have one Sammlung each: their page is that Sammlung
  if ((kind === 'quote' || kind === 'photo') && list.length)
    return <CollectionPage id={list[0].id} title={KIND_INFO[kind].label} />;
  const live = list.filter((c) => c.status !== 'draft');
  const drafts = list.filter((c) => c.status === 'draft');
  const row = (c: Category) => (
    <Link key={c.id} className="irow prow" to={`/sammlungen/${c.id}`}>
      <span className="p-main">
        <span className="p-title">{c.name}</span>
        <span className="p-sub">{deadline(c)}</span>
      </span>
      <span className="p-num">{count(c, subs.data ?? [])}</span>
      <Icon.chevRight />
    </Link>
  );
  return (
    <PageFrame title={KIND_INFO[kind].label}>
      <section className="sec">
        <div className="sec-head">
          <SectionTitle>Sammlungen</SectionTitle>
          <button
            className="icon-btn"
            type="button"
            aria-label="Neue Sammlung"
            onClick={() => openCollectionEditor(ov, kind as ContribKind, (c) => navigate(`/sammlungen/${c.id}`))}
          >
            <Icon.plus />
          </button>
        </div>
        {cats.isPending ? null : live.length ? (
          <div className="ig">{live.map(row)}</div>
        ) : (
          <EmptyNote kind="frame">Noch keine Sammlung.</EmptyNote>
        )}
      </section>
      {drafts.length > 0 && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Entwürfe</SectionTitle>
          </div>
          <div className="ig">{drafts.map(row)}</div>
          <p className="sec-foot">Entwürfe sehen Schüler noch nicht.</p>
        </section>
      )}
    </PageFrame>
  );
}

export function CollectionRoute() {
  const { id } = useParams();
  return <CollectionPage id={id!} />;
}

function CollectionPage({ id, title }: { id: string; title?: string }) {
  const cats = useCategories();
  const c = cats.data?.find((x) => x.id === id);
  if (!c)
    return (
      <PageFrame title={title ?? ''}>
        <p className="sec-foot">{cats.isPending ? 'Lädt …' : 'Diese Sammlung gibt es nicht mehr.'}</p>
      </PageFrame>
    );
  return <Collection c={c} title={title} />;
}

const placeholder = (k: string) =>
  k === 'photo'
    ? 'Stichwort, Name …'
    : k === 'steckbrief'
      ? 'Name …'
      : k === 'quote'
        ? 'Zitat, Quelle, Name …'
        : 'Text, Name …';

function Collection({ c, title }: { c: Category; title?: string }) {
  const { user } = useSession();
  const ov = useOverlays();
  const subs = useSubmissions();
  const refreshPolls = useRefreshPolls();
  const admin = user.role === 'admin';
  const users = useQuery({
    queryKey: ['/admin/users'],
    queryFn: () => api<User[]>('/admin/users'),
    enabled: admin && c.kind === 'steckbrief',
  });
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const editable = canEdit(user, c.id);
  const all = (subs.data ?? []).filter((s) => s.category_id === c.id);
  const match = (s: Submission) =>
    !query ||
    `${s.title} ${s.body} ${s.tag} ${s.author_name} ${s.attachments.map((a) => a.caption).join(' ')}`
      .toLowerCase()
      .includes(query);
  const list = all.filter(match);
  const live = list.filter((s) => s.status !== 'withdrawn');
  const gone = list.filter((s) => s.status === 'withdrawn');
  const n = all.filter((s) => s.status !== 'withdrawn');
  const people = new Set(n.map((s) => s.author_id)).size;
  const eligible = (users.data ?? []).filter((u) => u.admitted && u.cohort_member).length;
  const to = (s: Submission) => s.id;
  const hero =
    c.kind === 'steckbrief'
      ? `${deadline(c)} · ${people}${eligible ? ` von ${eligible}` : ''} abgegeben`
      : `${deadline(c)} · ${c.kind === 'photo' ? `${n.reduce((a, s) => a + s.attachments.length, 0)} Fotos` : `${n.length} Beiträge`} von ${people} ${people === 1 ? 'Person' : 'Personen'}`;
  const status = async (next: 'open' | 'closed' | 'draft', toast: string) => {
    try {
      await api(`/categories/${c.id}/status`, json('POST', { status: next, version: c.version }));
      refreshPolls(c.id);
      ov.toast(toast);
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const acts: Action[] = c.repeatable
    ? [
        {
          label: 'Als ZIP laden',
          fn: () => {
            const a = document.createElement('a');
            a.href = `/api/v1/categories/${c.id}/export`;
            a.click();
          },
        },
      ]
    : [];
  const state: Action[] = [];
  if (editable) {
    if (c.status === 'draft') state.push({ label: 'Veröffentlichen', fn: () => status('open', 'Sammlung ist offen') });
    else if (isOpen(c))
      state.push({
        label: 'Schließen',
        fn: async () => {
          if (
            await ov.confirm({
              title: 'Sammlung schließen?',
              text: 'Danach kann niemand mehr etwas einreichen. Alles Eingereichte bleibt.',
              ok: 'Schließen',
            })
          )
            status('closed', 'Sammlung ist geschlossen');
        },
      });
    if (c.status !== 'draft')
      state.push({
        label: 'Verbergen',
        fn: async () => {
          if (
            await ov.confirm({
              title: 'Sammlung verbergen?',
              text: 'Schüler sehen sie nicht mehr. Alle Beiträge bleiben erhalten.',
              ok: 'Verbergen',
            })
          )
            status('draft', 'Sammlung ist verborgen');
        },
      });
  }
  // Photos: grouped by Stichwort in the order of the list, own words after
  const tags = [...new Set([...c.photo_tags, ...live.map((s) => s.tag || 'Ohne Stichwort')])];
  const empty = (
    <EmptyNote kind={query ? 'search' : 'frame'}>
      {query ? 'Nichts gefunden.' : c.kind === 'photo' ? 'Noch keine Fotos.' : 'Noch keine Beiträge.'}
    </EmptyNote>
  );
  const back = c.kind === 'steckbrief' ? '/?modus=redaktion' : title ? '/?modus=redaktion' : `/beitraege/${c.kind}`;
  return (
    <PageFrame title={title ?? c.name} back={back}>
      <p className="hero-sub page-sub">{hero}</p>
      <label className="f-search page-search">
        <Icon.search />
        <input
          type="search"
          placeholder={placeholder(c.kind)}
          aria-label="Suchen"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <section className="sec">
        {subs.isPending ? null : c.kind === 'photo' ? (
          live.length ? (
            tags.map((t) => {
              const items = live
                .filter((s) => (s.tag || 'Ohne Stichwort') === t)
                .flatMap((s) => s.attachments.map((a) => ({ a, s })));
              return items.length ? (
                <div key={t}>
                  <p className="sec-label">
                    {t} · {items.length}
                  </p>
                  <Album items={items} to={to} />
                </div>
              ) : null;
            })
          ) : (
            empty
          )
        ) : live.length ? (
          <div className="ig">
            {live.map((s) => (
              <SubRow
                key={s.id}
                s={s}
                c={c}
                to={s.id}
                extra={
                  c.kind === 'steckbrief' ? `${filled(parseAnswers(s.body))} von ${totalFields} ausgefüllt` : undefined
                }
              />
            ))}
          </div>
        ) : (
          empty
        )}
        {gone.length > 0 && (
          <>
            <p className="sec-label">Zurückgenommen</p>
            <div className="ig">
              {gone.map((s) => (
                <SubRow key={s.id} s={s} c={c} to={s.id} />
              ))}
            </div>
          </>
        )}
      </section>
      {c.kind === 'photo' && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Stichwörter</SectionTitle>
          </div>
          <Tags c={c} editable={editable} />
          <p className="sec-foot">Daraus wählen Schüler beim Hochladen; eigene Wörter gehen immer.</p>
        </section>
      )}
      {editable && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Einstellungen</SectionTitle>
          </div>
          <CollectionSettings key={c.id} c={c} />
        </section>
      )}
      <section className="sec">
        <ActionRows groups={[acts, state]} />
      </section>
    </PageFrame>
  );
}

// The Stichwörter students pick from when uploading, kept by the Redaktion
function Tags({ c, editable }: { c: Category; editable: boolean }) {
  const ov = useOverlays();
  const refresh = useRefreshPolls();
  const [v, setV] = useState('');
  const save = async (tags: string[]) => {
    try {
      await api(
        `/categories/${c.id}`,
        json('PATCH', { version: c.version, name: c.name, description: c.description, kind: c.kind, photo_tags: tags }),
      );
      refresh();
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const add = () => {
    const t = v.trim();
    if (!t || c.photo_tags.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    setV('');
    save([...c.photo_tags, t]);
  };
  return (
    <div className="ig">
      {c.photo_tags.map((t) => (
        <div className="irow" key={t}>
          <span className="v-label">{t}</span>
          {editable && (
            <button type="button" className="row-btn" onClick={() => save(c.photo_tags.filter((x) => x !== t))}>
              Entfernen
            </button>
          )}
        </div>
      ))}
      {editable && (
        <div className="irow">
          <input
            className="f-in"
            type="text"
            placeholder="Neues Stichwort"
            maxLength={60}
            aria-label="Neues Stichwort"
            value={v}
            onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <button type="button" className="row-btn" onClick={add}>
            Hinzufügen
          </button>
        </div>
      )}
    </div>
  );
}

const Up = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 18.5V6M6.5 11 12 5.5l5.5 5.5" />
  </svg>
);

// The reader: the original (read only), the annotations with a field to add one, the history
export function ReaderPage() {
  const { subId } = useParams();
  const cats = useCategories();
  const sub = useSubmission(subId);
  const c = cats.data?.find((x) => x.id === sub.data?.category_id);
  if (!sub.data || !c)
    return (
      <Pushed title="">
        <p className="sec-foot">{sub.error ? sub.error.message : 'Lädt …'}</p>
      </Pushed>
    );
  return <Reader s={sub.data} c={c} />;
}

function Reader({ s, c }: { s: Submission; c: Category }) {
  const ov = useOverlays();
  // Reading is for the whole Redaktion; annotating for admins and whoever manages this Sammlung
  const { user } = useSession();
  const editable = canEdit(user, c.id);
  const navigate = useNavigate();
  const notes = useCorrections(s.id);
  const revs = useRevisions(s.id);
  const refresh = useRefreshSubs();
  const [v, setV] = useState('');
  const post = async () => {
    const t = v.trim();
    if (!t) return;
    try {
      await api(`/submissions/${s.id}/corrections`, json('POST', { body: t }));
      setV('');
      notes.refetch();
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const versions = revs.data?.length ?? 0;
  const title =
    c.kind === 'quote'
      ? 'Zitat'
      : c.kind === 'steckbrief'
        ? s.author_name
        : c.kind === 'photo'
          ? s.tag || s.title
          : s.title || KIND_INFO[c.kind as ContribKind]?.one || '';
  return (
    <>
      <Pushed title={title} sub={c.kind === 'steckbrief' ? '' : `${s.author_name} · ${stamp(s.created_at)}`}>
        <div className="pstack">
          <Content s={s} c={c} />
          <div className="grp">
            <div className="row f-row">
              <span className="f-k">Von</span>
              <span className="f-v">{s.author_name}</span>
            </div>
            <div className="row f-row">
              <span className="f-k">Eingegangen</span>
              <span className="f-v">{stamp(s.created_at)}</span>
            </div>
            {s.tag ? (
              <div className="row f-row">
                <span className="f-k">Stichwort</span>
                <span className="f-v">{s.tag}</span>
              </div>
            ) : null}
            <div className="row f-row">
              <span className="f-k">Status</span>
              <span className="f-v">{STATUS[s.status]}</span>
            </div>
          </div>
          <Notes
            s={s}
            list={notes.data ?? []}
            editor={editable}
            onResolve={async (n) => {
              try {
                await api(`/submissions/${s.id}/corrections/${n.id}/resolve`, { method: 'POST' });
                notes.refetch();
                refresh();
              } catch (e) {
                ov.toast((e as Error).message);
              }
            }}
          />
          {editable && (
            <div className="tk-compose">
              <input
                className="tk-input"
                type="text"
                placeholder="Anmerkung"
                aria-label="Anmerkung schreiben"
                value={v}
                onChange={(e) => setV(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    post();
                  }
                }}
              />
              <button type="button" className="tk-send" aria-label="Senden" disabled={!v.trim()} onClick={post}>
                <Up />
              </button>
            </div>
          )}
          <ActionRows
            groups={[
              versions > 1
                ? [{ label: 'Verlauf', detail: `${versions} Fassungen`, nav: true, fn: () => navigate('verlauf') }]
                : [],
            ]}
          />
        </div>
      </Pushed>
      <Outlet />
    </>
  );
}
