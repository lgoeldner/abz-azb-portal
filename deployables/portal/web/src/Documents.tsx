import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Plus, StickyNote, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, json } from './api';
import type { Document } from './api';
import { ago, btn, Failure, field, KindIcon, label, Loading, PageHead, useData, useSession } from './ui';
import { ActionRows } from './ActionRows';
import { ConfirmDialog } from './overlays';

// The editor (Milkdown) is large: it is only fetched when a document is opened for reading or writing.
const MarkdownEditor = lazy(() => import('./Editor'));
const EditorFallback = () => (
  <div className="min-h-24 rounded-ui bg-soft px-4 py-3 text-sm text-muted" role="status">
    Editor wird geladen …
  </div>
);
type Kind = Document['kind'];
const KINDS: Kind[] = ['meeting', 'note'];
const kindName: Record<Kind, string> = { meeting: 'Protokoll', note: 'Notiz' };
const kindIcon: Record<Kind, LucideIcon> = { meeting: CalendarDays, note: StickyNote };

export const isNewProtocol = (doc: Document) => doc.kind === 'meeting' && doc.unseen;

/** Plain text for the tile preview: markdown syntax removed, whitespace collapsed. */
const excerpt = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .trim()
    .replace(/\s*\n\s*/g, ' · ')
    .replace(/[*_~`#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const tile = 'flex min-h-40 min-w-0 flex-col rounded-ui p-4 transition-colors';

function DocTile({ doc }: { doc: Document }) {
  return (
    <Link to={`/dokumente/${doc.id}`} className={`${tile} bg-soft hover:bg-pop/30 active:bg-pop/30`}>
      <span className="flex items-center gap-2 text-muted">
        <KindIcon icon={kindIcon[doc.kind]} className="size-5" />
        <span className="sr-only">{kindName[doc.kind]}</span>
        {doc.unread && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-bold text-accent-dark">
            <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
            {isNewProtocol(doc) ? 'Neu' : 'Geändert'}
          </span>
        )}
      </span>
      <span className="font-display mt-3 break-words text-base font-bold leading-snug">{doc.title}</span>
      <span className="mt-1.5 line-clamp-3 break-words text-sm text-muted">{excerpt(doc.body)}</span>
      <span className="mt-auto pt-3 text-[13px] text-muted">
        {doc.updated_by.name} · {ago(doc.updated_at)}
      </span>
    </Link>
  );
}

/** Unread documents first; the server already sorts newest change first and sort is stable. */
function Tiles({ docs, limit }: { docs: Document[]; limit?: number }) {
  const sorted = docs.toSorted((a, b) => Number(b.unread) - Number(a.unread));
  const unread = sorted.filter((doc) => doc.unread).length;
  const shown = limit === undefined ? sorted : sorted.slice(0, limit);
  return (
    <div>
      {unread > 0 && (
        <p className="mb-3 text-sm font-semibold text-accent-dark">{unread} seit deinem letzten Besuch geändert</p>
      )}
      <div data-wide className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          to="/dokumente/neu"
          className={`${tile} items-center justify-center gap-2 bg-pill text-[15px] font-bold text-muted hover:bg-pop hover:text-ink`}
        >
          <Plus aria-hidden="true" className="size-6" />
          Neues Dokument
        </Link>
        {shown.map((doc) => (
          <DocTile key={doc.id} doc={doc} />
        ))}
      </div>
      {limit !== undefined && (
        <Link to="/dokumente" className={`${btn.text} mt-4 min-h-11`}>
          Alle Dokumente
        </Link>
      )}
    </div>
  );
}

/** Home page tiles, with an optional limit and a link to all documents. */
export function DocumentTiles({ limit }: { limit?: number }) {
  const docs = useData<Document[]>('/documents');
  return (
    <section aria-labelledby="home-documents">
      <h2 id="home-documents" className="mb-3 text-xl font-extrabold tracking-tight">
        Dokumente
      </h2>
      {docs.error ? (
        <Failure error={docs.error} retry={() => docs.refetch()} />
      ) : !docs.data ? (
        <Loading />
      ) : (
        <Tiles docs={docs.data} limit={limit} />
      )}
    </section>
  );
}

export function DocumentsPage() {
  const docs = useData<Document[]>('/documents');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind | ''>('');
  const needle = query.trim().toLowerCase();
  const filtered = (docs.data ?? []).filter(
    (doc) => (!kind || doc.kind === kind) && (!needle || (doc.title + ' ' + doc.body).toLowerCase().includes(needle)),
  );
  const chips: { value: Kind | ''; name: string }[] = [
    { value: '', name: 'Alle' },
    { value: 'meeting', name: 'Protokolle' },
    { value: 'note', name: 'Notizen' },
  ];
  return (
    <>
      <PageHead title="Dokumente">
        Protokolle und Notizen der Redaktion. Alle mit Zugang können sie lesen und bearbeiten.
      </PageHead>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label htmlFor="doc-search" className="sr-only">
            Dokumente durchsuchen
          </label>
          <input
            id="doc-search"
            type="search"
            className={`${field} mt-0`}
            placeholder="Suchen …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button
              key={chip.value}
              type="button"
              aria-pressed={kind === chip.value}
              onClick={() => setKind(chip.value)}
              className={`min-h-11 rounded-full px-4 text-sm font-bold ${kind === chip.value ? 'bg-ink text-white' : 'bg-pill text-ink'}`}
            >
              {chip.name}
            </button>
          ))}
        </div>
      </div>
      {docs.error ? (
        <Failure error={docs.error} retry={() => docs.refetch()} />
      ) : !docs.data ? (
        <Loading />
      ) : (
        <>
          <Tiles docs={filtered} />
          {filtered.length === 0 && docs.data.length > 0 && (
            <p className="mt-4 text-sm text-muted">Kein Dokument passt zu deiner Suche.</p>
          )}
        </>
      )}
    </>
  );
}

function KindPicker({ value, onChange }: { value: Kind; onChange: (kind: Kind) => void }) {
  return (
    <div role="group" aria-label="Art" className="mt-1.5 inline-flex rounded-full bg-pill p-1">
      {KINDS.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold ${value === k ? 'bg-white shadow-sm' : 'text-muted'}`}
        >
          <KindIcon icon={kindIcon[k]} />
          {kindName[k]}
        </button>
      ))}
    </div>
  );
}

const meetingTitle = () => {
  const now = new Date();
  return `Treffen ${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.`;
};
const errorText = (e: unknown) =>
  e instanceof ApiError && e.status === 403 ? 'Dafür fehlt dir die Berechtigung.' : (e as Error).message;

/** A short pause after the last change, then the document is saved by itself (existing documents only). */
const AUTOSAVE_MS = 1500;

function BackToList() {
  return (
    <div className="mb-4">
      <Link to="/dokumente" className={`${btn.text} min-h-11`}>
        <ArrowLeft aria-hidden="true" className="size-4" /> Dokumente
      </Link>
    </div>
  );
}

/**
 * A document's page is its editor: kind, title and text are edited in place, there is no read mode in between.
 * Every save carries the version it started from. If someone else saved meanwhile (409), nothing is overwritten
 * until the user chooses: load their version, or save theirs underneath mine.
 */
function DocumentEditor({ initial }: { initial: Document | null }) {
  const me = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  // The last version known from the server; every save starts from it.
  const [cur, setCur] = useState<Document | null>(initial);
  const [kind, setKind] = useState<Kind>(initial?.kind ?? 'meeting');
  // Until the user types a title, a new Protokoll gets the date prefill and a new Notiz stays empty.
  const [typed, setTyped] = useState<string | null>(initial?.title ?? null);
  const [body, setBody] = useState(initial?.body ?? '');
  // The Milkdown editor is uncontrolled: loading another version means a new key and a new start value.
  const [editorKey, setEditorKey] = useState(0);
  const [editorValue, setEditorValue] = useState(initial?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<Document | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Only edits the user made count: the editor may normalise the markdown when it loads, which is no change.
  const touched = useRef(false);
  const title = typed ?? (!initial && kind === 'meeting' ? meetingTitle() : '');
  const name = title.trim();
  const dirty = cur ? name !== cur.title || kind !== cur.kind || body !== cur.body : name !== '' || body !== '';
  const canSave = Boolean(name) && dirty && !busy && !conflict;
  const mayDelete = !!cur && (cur.created_by.id === me.user.id || me.user.role === 'admin');
  const invalidate = () => client.invalidateQueries({ queryKey: ['/documents'], exact: true });

  async function save(version = cur?.version) {
    setBusy(true);
    setError('');
    try {
      if (!cur) {
        const created = await api<Document>('/documents', json('POST', { title: name, kind, body }));
        await invalidate();
        toast.success('Dokument gespeichert.');
        navigate(`/dokumente/${created.id}`, { replace: true });
        return;
      }
      const saved = await api<Document>(`/documents/${cur.id}`, json('PATCH', { title: name, kind, body, version }));
      setCur(saved);
      setConflict(null);
      touched.current = false;
      void invalidate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && cur) {
        // Fetch their version to say whose it is and to be able to load it or save mine on top of it.
        try {
          setConflict(await api<Document>(`/documents/${cur.id}`));
        } catch (fetchErr) {
          setError(errorText(fetchErr));
        }
      } else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  // Autosave: once the user stops typing. Never while a conflict is open or a save is running.
  useEffect(() => {
    if (!cur || !dirty || !name || busy || conflict || error) return;
    const timer = window.setTimeout(() => void saveRef.current(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [cur, dirty, name, busy, conflict, error, typed, kind, body]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function loadTheirs() {
    if (!conflict) return;
    setCur(conflict);
    setKind(conflict.kind);
    setTyped(conflict.title);
    setBody(conflict.body);
    setEditorValue(conflict.body);
    setEditorKey((k) => k + 1);
    touched.current = false;
    setConflict(null);
    setError('');
  }
  async function remove() {
    if (!cur) return;
    setBusy(true);
    setError('');
    try {
      await api(`/documents/${cur.id}`, json('DELETE', { version: cur.version }));
      await client.invalidateQueries({ queryKey: ['/documents'] });
      toast.success('Dokument gelöscht.');
      navigate('/dokumente');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const status = busy ? 'Wird gesichert …' : !cur ? '' : dirty ? 'Noch nicht gesichert' : 'Gesichert';
  const problem = error && (
    <p role="alert" className="rounded-ui bg-bad-tint px-4 py-3 text-sm text-bad">
      {error}
    </p>
  );
  return (
    <article>
      <BackToList />
      <PageHead title={cur ? 'Dokument' : 'Neues Dokument'}>
        {cur && (
          <>
            Zuletzt geändert von {cur.updated_by.name} · {ago(cur.updated_at)}
          </>
        )}
      </PageHead>
      <div className="flex flex-col gap-5">
        <div>
          <p className={label}>Art</p>
          <KindPicker value={kind} onChange={setKind} />
        </div>
        <div>
          <label htmlFor="doc-title" className={label}>
            Titel
          </label>
          <input
            id="doc-title"
            className={`${field} font-display text-xl font-bold`}
            value={title}
            maxLength={200}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <div
          onKeyDownCapture={() => (touched.current = true)}
          onPasteCapture={() => (touched.current = true)}
          onCutCapture={() => (touched.current = true)}
          onPointerDownCapture={() => (touched.current = true)}
        >
          <p className={label}>Inhalt</p>
          <div className="mt-1.5 rounded-ui border border-line bg-white px-4 py-3">
            <Suspense fallback={<EditorFallback />}>
              <MarkdownEditor
                key={editorKey}
                value={editorValue}
                label="Inhalt"
                onChange={(markdown) => touched.current && setBody(markdown)}
              />
            </Suspense>
          </div>
          <p role="status" className="mt-2 min-h-5 text-sm text-muted">
            {status}
          </p>
        </div>
        {conflict && (
          <div role="alert" className="rounded-ui bg-bad-tint px-4 py-3 text-sm text-bad">
            <p>
              {conflict.updated_by.name} hat das Dokument inzwischen geändert. Lade die aktuelle Fassung oder sichere
              deine darüber.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" className={`${btn.text} min-h-11 text-bad`} onClick={loadTheirs}>
                Neu laden
              </button>
              <button
                type="button"
                className={`${btn.text} min-h-11 text-bad`}
                disabled={busy || !name}
                onClick={() => void save(conflict.version)}
              >
                Meine Fassung sichern
              </button>
            </div>
          </div>
        )}
        {problem}
      </div>
      <p className="mt-6 text-sm text-muted">
        Alle mit Zugang können es lesen und bearbeiten.
        {cur && ' Änderungen werden nach einer kurzen Pause automatisch gesichert.'}
      </p>
      <ActionRows
        groups={[
          [{ label: 'Speichern', onClick: () => void save(), disabled: !canSave }],
          mayDelete ? [{ label: 'Dokument löschen', destructive: true, onClick: () => setDeleting(true) }] : [],
        ]}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => !open && setDeleting(false)}
        title="Dokument löschen?"
        confirmLabel="Endgültig löschen"
        destructive
        busy={busy}
        error={deleting ? problem : undefined}
        onConfirm={() => void remove()}
      >
        „{cur?.title}“ wird für alle gelöscht. Das lässt sich nicht rückgängig machen.
      </ConfirmDialog>
    </article>
  );
}

export const NewDocument = () => <DocumentEditor initial={null} />;

export function DocumentPage() {
  const { id = '' } = useParams();
  const client = useQueryClient();
  // Loaded once per visit and never refetched behind the editor's back: it must not replace what is being typed.
  const doc = useQuery({
    queryKey: ['document', id],
    queryFn: () => api<Document>(`/documents/${id}`),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // Opening a document records the view on the server, so the tiles must forget their unread marker.
  useEffect(() => {
    if (doc.dataUpdatedAt) void client.invalidateQueries({ queryKey: ['/documents'] });
  }, [client, doc.dataUpdatedAt]);
  if (doc.error) return <Failure error={doc.error} retry={() => doc.refetch()} />;
  if (!doc.data) return <Loading />;
  return <DocumentEditor key={doc.data.id} initial={doc.data} />;
}
