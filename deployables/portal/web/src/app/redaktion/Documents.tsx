/* Dokumente (design-drafts/dokumente.js): shared notes of the Redaktion (meeting = Protokoll, note = Notiz;
   Markdown). Everyone in the Redaktion reads and edits all of them; the writer or an admin deletes one. "Neu" =
   changed by someone else since you last looked. A document's page is its editor: title and text are edited in
   place and saved a moment after you stop typing (with the version; 409: someone else saved in between). */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, json, type Document } from '../../api';
import { useSession } from '../session';
import { ActionRows } from '../chrome/ActionRows';
import { Seg } from '../chrome/controls';
import { Pushed } from '../chrome/frame';
import { useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { SectionTitle } from '../chrome/SectionTitle';
import { FormatBar } from '../chrome/TextEditor';
import { EmptyNote } from '../lib/ink';
import { Icon } from '../lib/icons';
import { htmlToMd, mdToHtml } from '../lib/markdown';
import { rel } from '../tickets/model';

const KIND = { meeting: 'Protokoll', note: 'Notiz' } as const;
export const useDocuments = () => useQuery({ queryKey: ['/documents'], queryFn: () => api<Document[]>('/documents') });

function DocRow({ d, me }: { d: Document; me: string }) {
  return (
    <Link className="irow prow doc-row" to={`/dokumente/${d.id}`}>
      <span className={`unread${d.unread ? ' on' : ''}`} aria-label={d.unread ? 'Neu' : ''} />
      <span className="p-main">
        <span className="p-title">{d.title}</span>
        <span className="p-sub">
          {KIND[d.kind]} · {d.updated_by.id === me ? 'du' : d.updated_by.name.split(' ')[0]}, {rel(d.updated_at)}
        </span>
      </span>
      <Icon.chevRight />
    </Link>
  );
}

// The newest few on the Redaktion page, with a way to all of them
export function DocumentsSection() {
  const { user } = useSession();
  const docs = useDocuments();
  const navigate = useNavigate();
  const list = docs.data ?? [];
  const n = list.filter((d) => d.unread).length;
  return (
    <section className="sec">
      <div className="sec-head">
        <SectionTitle>Dokumente</SectionTitle>
        <button
          className="icon-btn"
          type="button"
          aria-label="Neues Dokument"
          onClick={() => navigate('/dokumente/neu')}
        >
          <Icon.plus />
        </button>
      </div>
      {list.length > 0 && (
        <div className="ig">
          {list.slice(0, 3).map((d) => (
            <DocRow key={d.id} d={d} me={user.id} />
          ))}
        </div>
      )}
      <div className="ig after-list">
        <Link className="irow vrow" to="/dokumente">
          <span className="v-label">Alle Dokumente</span>
          <span className={`nav-val${n ? ' badge-val' : ''}`}>{n ? `${n} neu` : list.length}</span>
          <Icon.chevRight />
        </Link>
      </div>
    </section>
  );
}

export function DocumentsPage() {
  const { user } = useSession();
  const docs = useDocuments();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'meeting' | 'note'>('all');
  const query = q.trim().toLowerCase();
  const list = (docs.data ?? []).filter(
    (d) => (kind === 'all' || d.kind === kind) && (!query || `${d.title} ${d.body}`.toLowerCase().includes(query)),
  );
  return (
    <PageFrame title="Dokumente">
      <label className="f-search page-search">
        <Icon.search />
        <input
          type="search"
          placeholder="Titel oder Text"
          aria-label="Dokumente durchsuchen"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <Seg
        className="f-seg page-seg after-list"
        label="Dokumentart"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'meeting', label: 'Protokolle' },
          { value: 'note', label: 'Notizen' },
        ]}
      />
      <section className="sec">
        <div className="sec-head">
          <SectionTitle>{{ all: 'Alle', meeting: 'Protokolle', note: 'Notizen' }[kind]}</SectionTitle>
          <button
            className="icon-btn"
            type="button"
            aria-label="Neues Dokument"
            onClick={() => navigate('/dokumente/neu')}
          >
            <Icon.plus />
          </button>
        </div>
        {docs.isPending ? null : list.length ? (
          <div className="ig">
            {list.map((d) => (
              <DocRow key={d.id} d={d} me={user.id} />
            ))}
          </div>
        ) : (
          <EmptyNote kind={q ? 'search' : 'pencil'}>{q ? 'Nichts gefunden.' : 'Noch keine Dokumente.'}</EmptyNote>
        )}
      </section>
    </PageFrame>
  );
}

// A document as a page, and the page is the editor. Opening it marks it read. "neu": created with the first thing you type.
export function DocumentPage() {
  const { id } = useParams();
  const isNew = id === 'neu';
  const doc = useQuery({
    queryKey: ['/documents', id],
    queryFn: () => api<Document>(`/documents/${id}`),
    enabled: !isNew,
  });
  if (!isNew && !doc.data)
    return (
      <Pushed title="">
        <p className="sec-foot">{doc.error ? doc.error.message : 'Lädt …'}</p>
      </Pushed>
    );
  return <DocumentEditor key={id} initial={isNew ? null : doc.data!} />;
}

function DocumentEditor({ initial }: { initial: Document | null }) {
  const { user } = useSession();
  const ov = useOverlays();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [cur, setCur] = useState<Document | null>(initial);
  const [kind, setKind] = useState<Document['kind']>(initial?.kind ?? 'meeting');
  const [title, setTitle] = useState(initial?.title ?? '');
  const ed = useRef<HTMLDivElement>(null);
  const big = useRef<HTMLHeadingElement>(null);
  const saveT = useRef<number | undefined>(undefined);
  const curRef = useRef(cur);
  useEffect(() => {
    curRef.current = cur;
  });
  useEffect(() => {
    if (ed.current) ed.current.innerHTML = mdToHtml(initial?.body ?? '');
    client.invalidateQueries({ queryKey: ['/documents'], exact: true }); // it is read now
    if (!initial) setTimeout(() => big.current?.focus(), 360);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async (k = kind) => {
    const body = htmlToMd(ed.current?.innerHTML ?? '');
    const t = (big.current?.textContent ?? '').trim();
    const c = curRef.current;
    if (!c && !t && !body) return; // nothing written yet: no document
    try {
      const saved = c
        ? await api<Document>(
            `/documents/${c.id}`,
            json('PATCH', { title: t || 'Ohne Titel', kind: k, body, version: c.version }),
          )
        : await api<Document>('/documents', json('POST', { title: t || 'Ohne Titel', kind: k, body }));
      setCur(saved);
      if (!c) navigate(`/dokumente/${saved.id}`, { replace: true });
      client.invalidateQueries({ queryKey: ['/documents'], exact: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && c) {
        const remote = await api<Document>(`/documents/${c.id}`);
        const who = remote.updated_by.name.split(' ')[0];
        const mine = await ov.confirm({
          title: 'Inzwischen geändert',
          text: `${who} hat „${c.title}“ geändert, während du geschrieben hast.`,
          ok: 'Meine Fassung sichern',
          cancel: `${who}s Fassung laden`,
        });
        setCur(remote);
        curRef.current = remote;
        if (mine) await save(k);
        else {
          if (ed.current) ed.current.innerHTML = mdToHtml(remote.body);
          if (big.current) big.current.textContent = remote.title;
          setTitle(remote.title);
          setKind(remote.kind);
        }
      } else ov.toast((e as Error).message);
    }
  };
  const later = () => {
    window.clearTimeout(saveT.current);
    saveT.current = window.setTimeout(() => save(), 700);
  };
  const canDelete = !!cur && (cur.created_by.id === user.id || user.role === 'admin');
  const sub = `${KIND[kind]}${cur ? ` · zuletzt von ${cur.updated_by.id === user.id ? 'dir' : cur.updated_by.name.split(' ')[0]}, ${rel(cur.updated_at)}` : ''}`;
  return (
    <Pushed
      title={title}
      sub={sub}
      titleRef={big}
      editableTitle={{
        onInput: (t) => (setTitle(t), later()),
        onEnter: () => ed.current?.focus(),
        restore: () => cur?.title ?? '',
      }}
    >
      <div className="pstack">
        <div className="grp read-doc doc-ed">
          <FormatBar target={ed} />
          <div
            className="tk-doc doc-body"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Text"
            data-ph="Schreib los …"
            ref={ed}
            onInput={later}
          />
        </div>
        <p className="f-note">
          Alle aus der Redaktion können es lesen und bearbeiten. Änderungen werden sofort gesichert.
        </p>
        <ActionRows
          groups={[
            [
              {
                label: 'Art',
                detail: KIND[kind],
                menu: true,
                fn: (e) =>
                  ov.popMenu(
                    e.currentTarget,
                    (Object.keys(KIND) as Document['kind'][]).map((k) => ({
                      label: KIND[k],
                      checked: kind === k,
                      fn: () => {
                        setKind(k);
                        if (curRef.current) {
                          window.clearTimeout(saveT.current);
                          saveT.current = window.setTimeout(() => save(k), 200);
                        }
                      },
                    })),
                  ),
              },
            ],
            canDelete
              ? [
                  {
                    label: 'Dokument löschen',
                    destructive: true,
                    fn: async () => {
                      if (
                        !cur ||
                        !(await ov.confirm({
                          title: 'Dokument löschen?',
                          text: `„${cur.title}“ ist danach für alle weg.`,
                          ok: 'Löschen',
                          destructive: true,
                        }))
                      )
                        return;
                      window.clearTimeout(saveT.current);
                      try {
                        await api(
                          `/documents/${cur.id}`,
                          json('DELETE', { version: curRef.current?.version ?? cur.version }),
                        );
                        client.invalidateQueries({ queryKey: ['/documents'], exact: true });
                        navigate(-1);
                        ov.toast('Dokument gelöscht');
                      } catch (e) {
                        ov.toast((e as Error).message);
                      }
                    },
                  },
                ]
              : [],
          ]}
        />
      </div>
    </Pushed>
  );
}
