/* Verwaltung, admins only (design-drafts/verwaltung.js): Personen (the user lifecycle: Freischalten, Sperren,
   Wieder freigeben, Löschen with a preview; roles and which Sammlungen a Redaktion member manages), Protokoll (backup, storage, recent activity), E-Mail (today's
   budget, limits, pauses, the delivery log) and Bereiche (the labels tickets are sorted by). */
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '../../generated/api';
import {
  api,
  ApiError,
  json,
  patchUser,
  type Area,
  type AuditEvent,
  type Category,
  type EmailStatus,
  type SystemStatus,
  type User,
  type UserDeletionPreview,
} from '../../api';
import { useSession } from '../session';
import { ActionRows } from '../chrome/ActionRows';
import { Seg, Switch } from '../chrome/controls';
import { Pushed } from '../chrome/frame';
import { Sheet, shake, useModal, useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { SectionTitle } from '../chrome/SectionTitle';
import { useCategories } from '../data';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';

type Message = components['schemas']['EmailMessage'];
type MessageDetail = components['schemas']['EmailMessageDetail'];
type Policy = components['schemas']['EmailPolicy'];

const ROLE: Record<User['role'], string> = { student: 'Jahrgang', manager: 'Redaktion', admin: 'Administration' };
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w)) // "Pat (Gast)": P, not P(
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
const errText = (e: unknown) => (e as Error).message;

/* ─────────── Personen ─────────── */
const useUsers = () => useQuery({ queryKey: ['/admin/users'], queryFn: () => api<User[]>('/admin/users') });
// PATCH replaces every field, so it starts from the current server record, not the possibly stale list
async function updateUser(id: string, change: Parameters<typeof patchUser>[1]) {
  const now = (await api<User[]>('/admin/users')).find((x) => x.id === id);
  if (!now) throw new ApiError(404, 'not_found', 'Diese Person gibt es nicht mehr.');
  return patchUser(now, change);
}
function useRefreshUsers() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ['/admin/users'] });
}
const admins = (all: User[]) => all.filter((a) => a.role === 'admin' && a.status === 'active');
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function PersonRow({ a, me }: { a: User; me: string }) {
  const sub =
    [
      a.role !== 'student' ? ROLE[a.role] : '',
      a.role === 'manager' && a.category_ids.length ? `verwaltet ${a.category_ids.length}` : '',
    ]
      .filter(Boolean)
      .join(' · ') || a.email;
  return (
    <Link className="irow prow" to={`/verwaltung/personen/${a.id}`}>
      <span className="av">{initials(a.name)}</span>
      <span className="p-main">
        <span className="p-title">
          {a.name}
          {a.id === me ? ' (du)' : ''}
        </span>
        <span className="p-sub">{sub}</span>
      </span>
      <Icon.chevRight />
    </Link>
  );
}

export function PeoplePage() {
  const ov = useOverlays();
  const { user } = useSession();
  const users = useUsers();
  const refresh = useRefreshUsers();
  const [q, setQ] = useState('');
  const all = users.data ?? [];
  const v = q.trim().toLowerCase();
  const match = (a: User) => !v || `${a.name} ${a.email}`.toLowerCase().includes(v);
  // The user lifecycle: commissioned (prepared, cannot sign in yet), active, disabled; deleted people are never listed
  const waiting = all.filter((a) => a.status === 'commissioned' && match(a));
  const team = all.filter((a) => a.status === 'active' && a.role !== 'student' && match(a));
  const rest = all.filter((a) => a.status === 'active' && a.role === 'student' && match(a));
  const blocked = all.filter((a) => a.status === 'disabled' && match(a));
  const waitingAll = all.filter((a) => a.status === 'commissioned').length;
  const sub = users.data
    ? `${all.filter((a) => a.status === 'active').length} aktiv · ${
        all.filter((a) => a.status === 'active' && a.role !== 'student').length
      } in der Redaktion${waitingAll ? ` · ${waitingAll} vorbereitet` : ''}`
    : undefined;
  // Freischalten sends the invitation mail and cannot be taken back (only Sperren), so it asks first
  const admit = async (a: User) => {
    const ok = await ov.confirm({
      title: `${a.name} freischalten?`,
      text: 'Die Person bekommt eine Einladung per E-Mail und kann sich danach anmelden.',
      ok: 'Freischalten',
    });
    if (!ok) return;
    try {
      await updateUser(a.id, { status: 'active' });
      await refresh();
      ov.toast(`${a.name} ist freigeschaltet`);
    } catch (e) {
      ov.toast(errText(e));
    }
  };
  return (
    <PageFrame title="Personen" sub={sub}>
      <label className="f-search page-search">
        <Icon.search />
        <input
          type="search"
          placeholder="Name oder E-Mail"
          aria-label="Person suchen"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {users.error ? (
        <section className="sec">
          <p className="sec-foot">{users.error.message}</p>
        </section>
      ) : users.isPending ? null : (
        <>
          {waiting.length > 0 && (
            <section className="sec">
              <div className="sec-head">
                <SectionTitle>Vorbereitet</SectionTitle>
              </div>
              <div className="ig">
                {waiting.map((a) => (
                  <div className="irow prow" key={a.id}>
                    <span className="av">{initials(a.name)}</span>
                    <span className="p-main">
                      <span className="p-title">{a.name}</span>
                      <span className="p-sub">{a.email}</span>
                    </span>
                    <button type="button" className="row-btn" onClick={() => admit(a)}>
                      Freischalten
                    </button>
                  </div>
                ))}
              </div>
              <p className="sec-foot">Erst nach dem Freischalten bekommen sie die Einladung und kommen ins Portal.</p>
            </section>
          )}
          {team.length > 0 && (
            <section className="sec">
              <div className="sec-head">
                <SectionTitle>Redaktion</SectionTitle>
              </div>
              <div className="ig">
                {team.map((a) => (
                  <PersonRow key={a.id} a={a} me={user.id} />
                ))}
              </div>
            </section>
          )}
          {rest.length > 0 && (
            <section className="sec">
              <div className="sec-head">
                <SectionTitle>Jahrgang</SectionTitle>
              </div>
              <div className="ig">
                {rest.map((a) => (
                  <PersonRow key={a.id} a={a} me={user.id} />
                ))}
              </div>
            </section>
          )}
          {blocked.length > 0 && (
            <section className="sec">
              <div className="sec-head">
                <SectionTitle>Gesperrt</SectionTitle>
              </div>
              <div className="ig">
                {blocked.map((a) => (
                  <PersonRow key={a.id} a={a} me={user.id} />
                ))}
              </div>
              <p className="sec-foot">Gesperrte sehen nach der Anmeldung nur, an wen sie sich wenden können.</p>
            </section>
          )}
          {!waiting.length && !team.length && !rest.length && !blocked.length && (
            <section className="sec">
              <p className="sec-foot">Niemand gefunden.</p>
            </section>
          )}
        </>
      )}
      <section className="sec">
        <p className="sec-foot">
          Neue Konten legt die Administration über die Kommandozeile an. Hier schaltest du sie frei und verteilst
          Rollen.
        </p>
      </section>
    </PageFrame>
  );
}

// A person's page: role, access (the user lifecycle), managed Sammlungen, delete
export function PersonPage() {
  const { id } = useParams();
  const ov = useOverlays();
  const navigate = useNavigate();
  const { user } = useSession();
  const users = useUsers();
  const cats = useCategories();
  const refresh = useRefreshUsers();
  const a = users.data?.find((x) => x.id === id);
  if (!a) return <Pushed title="">{null}</Pushed>;
  const self = a.id === user.id;
  const all = users.data ?? [];
  const grantable = (cats.data ?? []).filter((c) => c.status !== 'draft' || !isPollKind(c));
  const grantCount = a.category_ids.filter((g) => (cats.data ?? []).some((c) => c.id === g)).length;
  const change = async (patch: Parameters<typeof patchUser>[1], done?: string) => {
    try {
      await updateUser(a.id, patch);
      await refresh();
      if (done) ov.toast(done);
    } catch (e) {
      ov.toast(errText(e));
    }
  };
  const changeRole = async (role: User['role']) => {
    if (role === a.role) return;
    if (a.role === 'admin' && admins(all).length < 2) {
      ov.toast('Es muss mindestens eine Administration geben');
      return;
    }
    const ok = await ov.confirm({
      title: `${a.name} wird zu ${ROLE[role]}?`,
      text: 'Die Rolle ändert sich sofort. Die Administration kann Rollen jederzeit wieder ändern.',
      ok: 'Ändern',
    });
    if (ok) await change({ role, ...(role !== 'manager' ? { category_ids: [] } : {}) });
  };
  // Freischalten (commissioned → active, sends the invitation), Sperren (active → disabled), Wieder freigeben
  // (disabled → active, no mail). Other changes are refused by the server.
  const toggleAccess = async () => {
    if (a.status === 'commissioned') {
      const ok = await ov.confirm({
        title: `${a.name} freischalten?`,
        text: 'Die Person bekommt eine Einladung per E-Mail und kann sich danach anmelden.',
        ok: 'Freischalten',
      });
      if (ok) await change({ status: 'active' }, 'Zugang freigeschaltet');
      return;
    }
    if (a.status === 'active') {
      if (a.role === 'admin' && admins(all).length < 2) {
        ov.toast('Die letzte Administration kann nicht gesperrt werden');
        return;
      }
      const ok = await ov.confirm({
        title: `Zugang von ${a.name} sperren?`,
        text: 'Die Person wird sofort abgemeldet und sieht danach nur noch, wie sie sich an die Administration wenden kann. Beiträge und Stimmen bleiben erhalten.',
        ok: 'Sperren',
        destructive: true,
      });
      if (ok) await change({ status: 'disabled' }, 'Zugang gesperrt');
      return;
    }
    const ok = await ov.confirm({
      title: `Zugang von ${a.name} wieder freigeben?`,
      text: 'Die Person kann das Portal sofort wieder nutzen. Es wird keine E-Mail gesendet.',
      ok: 'Wieder freigeben',
    });
    if (ok) await change({ status: 'active' }, 'Zugang wieder freigegeben');
  };
  // Only prepared or blocked people can be deleted: they become "Gelöschte Person #n", their own contributions,
  // files and ballots go, votes for them and team records (tickets, documents) stay.
  const remove = async () => {
    let p: UserDeletionPreview;
    try {
      p = await api<UserDeletionPreview>(`/admin/users/${a.id}/deletion`);
    } catch (e) {
      ov.toast(errText(e));
      return;
    }
    const ok = await ov.confirm({
      title: `${a.name} löschen?`,
      text: `${count(p.submissions, 'Beitrag', 'Beiträge')}, ${count(p.files, 'Datei', 'Dateien')} und ${count(p.ballots, 'eigene Stimme', 'eigene Stimmen')} werden gelöscht. Stimmen anderer für diese Person bleiben erhalten und erscheinen als „Gelöschte Person“. Das kann nicht rückgängig gemacht werden.`,
      ok: 'Löschen',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/admin/users/${a.id}`, json('DELETE'));
      navigate('/verwaltung/personen');
      await refresh();
      ov.toast('Person gelöscht');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'active_user')
        await ov.confirm({
          title: 'Erst sperren, dann löschen',
          text: `${a.name} hat noch Zugang. Sperre den Zugang zuerst; danach kannst du die Person löschen.`,
          ok: 'Verstanden',
          cancel: 'Abbrechen',
        });
      else ov.toast(errText(e));
    }
  };
  return (
    <Pushed title={a.name} sub={a.email || undefined}>
      <div className="pstack">
        <div className="grp acts">
          <button
            type="button"
            className="row f-row act nav"
            disabled={self}
            onClick={(e) =>
              ov.popMenu(
                e.currentTarget,
                (Object.keys(ROLE) as User['role'][]).map((k) => ({
                  label: ROLE[k],
                  checked: a.role === k,
                  fn: () => void changeRole(k),
                })),
              )
            }
          >
            <span className="f-k">Rolle</span>
            <span className="f-v">{ROLE[a.role]}</span>
            {!self && <Icon.chevs />}
          </button>
          <div className="row f-row">
            <span className="f-k">Zugang</span>
            <Switch
              checked={a.status === 'active'}
              label={a.status === 'commissioned' ? 'Zugang freischalten' : 'Zugang aktiv'}
              disabled={self}
              onChange={() => toggleAccess()}
            />
          </div>
        </div>
        <p className="f-note">
          {a.status === 'commissioned'
            ? 'Vorbereitet: noch keine Einladung, kann sich nicht anmelden.'
            : a.status === 'disabled'
              ? 'Gesperrt: sieht nach der Anmeldung nur, an wen sie sich wenden kann. Beiträge und Stimmen bleiben.'
              : 'Aktiv: kann abstimmen, steht in Personenwahlen zur Wahl und zählt bei der Beteiligung.'}
          {self
            ? ' Deine eigene Rolle und deinen Zugang kann nur eine andere Person aus der Administration ändern.'
            : ''}
        </p>
        {a.role === 'manager' && (
          <>
            <div className="grp acts">
              <button
                type="button"
                className="row f-row act nav"
                onClick={() =>
                  ov.show(
                    <GrantsSheet
                      all={grantable}
                      selected={a.category_ids}
                      onDone={(ids) => change({ category_ids: ids })}
                    />,
                    { tall: true },
                  )
                }
              >
                <span className="f-k">Verwaltet</span>
                <span className="f-v">
                  {grantCount ? `${grantCount} ${grantCount === 1 ? 'Sammlung' : 'Sammlungen'}` : 'Keine'}
                </span>
                <Icon.chevRight />
              </button>
            </div>
            <p className="f-note">
              Wer eine Sammlung verwaltet, kann sie bearbeiten und Anmerkungen schreiben. Lesen kann die Redaktion
              alles.
            </p>
          </>
        )}
        {!self && a.status !== 'active' && (
          <ActionRows groups={[[{ label: 'Person löschen', destructive: true, fn: () => void remove() }]]} />
        )}
        {!self && a.status === 'active' && <p className="f-note">Löschen geht erst, wenn der Zugang gesperrt ist.</p>}
      </div>
    </Pushed>
  );
}
const isPollKind = (c: Category) => ['person', 'proposal', 'words'].includes(c.kind);

// Which Sammlungen (polls included) a Redaktion member may edit
function GrantsSheet({
  all,
  selected,
  onDone,
}: {
  all: Category[];
  selected: string[];
  onDone: (ids: string[]) => Promise<void>;
}) {
  const { close } = useModal();
  const [sel, setSel] = useState(() => new Set(selected));
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, [all.length]);
  const sorted = useMemo(() => [...all].sort((x, y) => x.name.localeCompare(y.name, 'de')), [all]);
  return (
    <Sheet
      title="Verwaltet"
      cta="Fertig"
      onOk={async () => {
        // keep grants on things this list does not show (draft polls), drop the rest that were unticked
        const shown = new Set(all.map((c) => c.id));
        await onDone([
          ...selected.filter((g) => !shown.has(g)),
          ...sorted.filter((c) => sel.has(c.id)).map((c) => c.id),
        ]);
        close();
      }}
    >
      <div className="scroll-fade sheet-scroll" ref={sc}>
        <div className="grp f-pick">
          {sorted.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`row f-person${sel.has(c.id) ? ' sel' : ''}`}
              onClick={() => {
                const n = new Set(sel);
                if (n.has(c.id)) n.delete(c.id);
                else n.add(c.id);
                setSel(n);
              }}
            >
              <span className="f-person-n">{c.name}</span>
              <span className="f-check">
                <Icon.checkSmall />
              </span>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/* ─────────── Protokoll ─────────── */
// The backend's audit actions (submission.status.* and poll.status.* carry the new state)
const ACTION: Record<string, string> = {
  'submission.created': 'Beitrag eingereicht',
  'submission.edited': 'Beitrag ge�ndert',
  'submission.seeded': 'Beitrag angelegt',
  'submission.status.accepted': 'Beitrag angenommen',
  'submission.status.rejected': 'Beitrag abgelehnt',
  'submission.status.pending': 'Beitrag wieder offen',
  'submission.status.withdrawn': 'Beitrag zur�ckgenommen',
  'attachment.added': 'Foto hinzugef�gt',
  'attachment.removed': 'Foto entfernt',
  'attachment.caption.edited': 'Bildunterschrift ge�ndert',
  'correction.created': 'Korrektur angefragt',
  'correction.resolved': 'Korrektur erledigt',
  'category.saved': 'Sammlung gesichert',
  'category.exported': 'Sammlung exportiert',
  'poll.saved': 'Umfrage gesichert',
  'poll.seeded': 'Umfrage angelegt',
  'poll.deleted': 'Umfrage gel�scht',
  'poll.status.open': 'Ver�ffentlicht',
  'poll.status.closed': 'Beendet',
  'poll.status.draft': 'Verborgen',
  'user.updated': 'Zugang ge�ndert',
  'user.deleted': 'Person gel�scht',
  'ticket.created': 'Ticket erstellt',
  'ticket.updated': 'Ticket ge�ndert',
  'ticket.submitted': 'Ticket abgegeben',
  'ticket.finished': 'Ticket erledigt',
  'ticket.approved': 'Ticket passt',
  'ticket.changes': '�nderungen gew�nscht',
  'ticket.taken_back': 'Abgabe zur�ckgeholt',
  'ticket.reopened': 'Ticket wieder ge�ffnet',
  'area.created': 'Bereich erstellt',
  'area.updated': 'Bereich umbenannt',
  'document.created': 'Dokument angelegt',
  'document.updated': 'Dokument bearbeitet',
  'document.deleted': 'Dokument gel�scht',
};
const actionName = (a: string) => ACTION[a] ?? a.replaceAll('_', ' ').replaceAll('.', ' ');
function dayName(iso: string) {
  const d = new Date(iso);
  const t = new Date();
  const y = new Date(t);
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Heute';
  if (d.toDateString() === y.toDateString()) return 'Gestern';
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fullStamp = (iso: string) => `${dayName(iso).replace(/^[a-zäöü]/, (c) => c.toUpperCase())}, ${hhmm(iso)}`;
function size(bytes: number) {
  const mb = bytes / 1024 / 1024;
  return mb >= 1024
    ? `${(mb / 1024).toFixed(1).replace('.', ',')} GB`
    : `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
}

export function LogPage() {
  const audit = useQuery({ queryKey: ['/admin/audit'], queryFn: () => api<AuditEvent[]>('/admin/audit') });
  const sys = useQuery({ queryKey: ['/admin/status'], queryFn: () => api<SystemStatus>('/admin/status') });
  const days = useMemo(() => {
    const out: { day: string; items: AuditEvent[] }[] = [];
    for (const e of audit.data ?? []) {
      const d = dayName(e.created_at);
      if (out.at(-1)?.day !== d) out.push({ day: d, items: [] });
      out.at(-1)!.items.push(e);
    }
    return out;
  }, [audit.data]);
  const s = sys.data;
  return (
    <PageFrame title="Protokoll">
      {s && (
        <section className="sec">
          <div className="ig">
            <div className="irow vrow">
              <span className={`sdot ${s.backup_stale ? 'warn' : 'ok'}`} />
              <span className="v-label">{s.backup_stale ? 'Sicherung prüfen' : 'Sicherung aktuell'}</span>
              <span className="nav-val">{s.backup_last_success ? fullStamp(s.backup_last_success) : 'noch keine'}</span>
            </div>
            <div className="irow vrow">
              <span className="sdot none" />
              <span className="v-label">Dateispeicher</span>
              <span className="nav-val">{size(s.upload_bytes)} belegt</span>
            </div>
          </div>
          <p className="sec-foot">Datenbank und Dateien werden jede Nacht zusammen gesichert.</p>
        </section>
      )}
      {audit.error && (
        <section className="sec">
          <p className="sec-foot">{audit.error.message}</p>
        </section>
      )}
      {days.map((d) => (
        <section className="sec" key={d.day}>
          <div className="sec-head">
            <SectionTitle>{d.day}</SectionTitle>
          </div>
          <div className="ig">
            {d.items.map((e) => (
              <div className="irow prow log-row" key={e.id}>
                <span className="p-main">
                  <span className="p-title">{actionName(e.action)}</span>
                  <span className="p-sub">{e.actor_name}</span>
                </span>
                <span className="p-num">{hhmm(e.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
      {audit.data && !audit.data.length && (
        <section className="sec">
          <p className="sec-foot">Noch nichts passiert.</p>
        </section>
      )}
      <section className="sec">
        <p className="sec-foot">Die letzten 200 Einträge. Inhalte, Stimmen und Zugangsdaten stehen nie im Protokoll.</p>
      </section>
    </PageFrame>
  );
}

/* ─────────── E-Mail ─────────── */
const KIND: Record<Message['kind'], string> = { login: 'Anmeldung', reminder: 'Erinnerung' };
const MSTATUS: Record<Message['status'], string> = {
  queued: 'Wartend',
  accepted: 'Angenommen',
  delivered: 'Zugestellt',
  deferred: 'Verzögert',
  bounced: 'Abgewiesen',
  failed: 'Fehlgeschlagen',
  suppressed: 'Gesperrt',
  cancelled: 'Abgebrochen',
  unknown: 'Unbekannt',
};
const FILTERS: Message['status'][] = ['queued', 'accepted', 'delivered', 'failed'];
const chipOf = (s: Message['status']) =>
  ['failed', 'bounced', 'suppressed'].includes(s) ? 'rejected' : s === 'delivered' ? 'accepted' : '';
const LIMITS: [keyof Policy & ('daily_limit' | 'reminder_limit' | 'login_reserve'), string][] = [
  ['daily_limit', 'Tageslimit'],
  ['reminder_limit', 'Davon Erinnerungen'],
  ['login_reserve', 'Reserve für Anmeldungen'],
];

function useEmailStatus() {
  return useQuery({ queryKey: ['/admin/email/status'], queryFn: () => api<EmailStatus>('/admin/email/status') });
}

export function EmailPage() {
  const ov = useOverlays();
  const client = useQueryClient();
  const status = useEmailStatus();
  const [kind, setKind] = useState<'all' | Message['kind']>('all');
  const [st, setSt] = useState<'all' | Message['status']>('all');
  const log = useInfiniteQuery({
    queryKey: ['/admin/email/messages', kind, st],
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams();
      if (kind !== 'all') q.set('kind', kind);
      if (st !== 'all') q.set('status', st);
      if (pageParam) q.set('cursor', pageParam);
      return api<{ items: Message[]; next_cursor: string | null }>(`/admin/email/messages?${q}`);
    },
    initialPageParam: '',
    getNextPageParam: (p) => p.next_cursor || undefined,
  });
  const setStatus = (x: EmailStatus) => client.setQueryData(['/admin/email/status'], x);
  const save = async (policy: Policy) => {
    try {
      setStatus(await api<EmailStatus>('/admin/email/settings', json('PATCH', policy)));
      ov.toast('Gesichert');
    } catch (e) {
      ov.toast(errText(e));
      await status.refetch();
    }
  };
  const act = async (path: string) => {
    try {
      const x = await api<Partial<EmailStatus> & { eligible?: number }>(path, json('POST'));
      if (x.eligible !== undefined)
        ov.toast(
          x.eligible === 1
            ? '1 Person bekäme heute eine Erinnerung'
            : `${x.eligible} Personen bekämen heute eine Erinnerung`,
        );
      else {
        ov.toast('Abgeglichen');
        client.invalidateQueries({ queryKey: ['/admin/email/messages'] });
      }
      await status.refetch();
    } catch (e) {
      ov.toast(errText(e));
    }
  };
  const s = status.data;
  const rows = log.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <PageFrame title="E-Mail">
      {status.error && (
        <section className="sec">
          <p className="sec-foot">{status.error.message}</p>
        </section>
      )}
      {s && (
        <>
          <section className="sec">
            <div className="ig">
              <div className="quota">
                <div className="quota-top">
                  <span className="quota-n">{s.usage.used + s.usage.reserved}</span>
                  <span className="quota-of">von {s.policy.daily_limit} heute</span>
                </div>
                <div className="bar-track">
                  <i
                    className="bar-fill grown"
                    style={{
                      ['--w' as string]: `${Math.min(100, Math.round(((s.usage.used + s.usage.reserved) / Math.max(1, s.policy.daily_limit)) * 100))}%`,
                      background: 'var(--blue)',
                    }}
                  />
                </div>
                <div className="quota-legend">
                  <span>{s.usage.login} Anmeldungen</span>
                  <span>{s.usage.reminder} Erinnerungen</span>
                  <span>{s.usage.reserved} reserviert</span>
                </div>
              </div>
              <div className="irow vrow">
                <span className="v-label">Anbieter</span>
                <span className="nav-val">
                  {s.provider.name}, {s.provider.configured ? 'eingerichtet' : 'nicht eingerichtet'}
                </span>
              </div>
              <div className="irow vrow">
                <span className="v-label">Guthaben beim Anbieter</span>
                <span className="nav-val">{s.provider.credits ?? 'unbekannt'}</span>
              </div>
              <div className="irow vrow">
                <span className="v-label">Wartend / fehlgeschlagen</span>
                <span className="nav-val">
                  {s.health.pending} / {s.health.failed}
                </span>
              </div>
            </div>
            <p className="sec-foot">
              Gezählt vom Portal für den{' '}
              {new Date(`${s.usage.day}T00:00:00Z`).toLocaleDateString('de-DE', {
                day: 'numeric',
                month: 'long',
                timeZone: 'UTC',
              })}{' '}
              (UTC). Anmeldelinks haben eine eigene Reserve, damit sich immer jemand anmelden kann.
              {s.provider.error ? ` Anbieter meldet: ${s.provider.error}` : ''}
            </p>
          </section>
          <Limits key={s.policy.version} policy={s.policy} onSave={save} />
          <section className="sec">
            <ActionRows
              groups={[
                [
                  { label: 'Anbieterstatus abgleichen', fn: () => void act('/admin/email/reconcile') },
                  { label: 'Erinnerungen vorschauen', fn: () => void act('/admin/email/reminders/preview') },
                ],
              ]}
            />
          </section>
        </>
      )}
      <section className="sec">
        <div className="sec-head">
          <SectionTitle>Versandprotokoll</SectionTitle>
        </div>
        <Seg
          label="Art"
          className="f-seg page-seg"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'login', label: 'Anmeldung' },
            { value: 'reminder', label: 'Erinnerung' },
          ]}
        />
        <div className="ig after-list">
          <button
            type="button"
            className="irow vrow"
            onClick={(e) =>
              ov.popMenu(e.currentTarget, [
                { label: 'Alle', checked: st === 'all', fn: () => setSt('all') },
                ...FILTERS.map((k) => ({ label: MSTATUS[k], checked: st === k, fn: () => setSt(k) })),
              ])
            }
          >
            <span className="v-label">Status</span>
            <span className="f-v nav-val">{st === 'all' ? 'Alle' : MSTATUS[st]}</span>
            <Icon.chevs />
          </button>
        </div>
        <div className="after-list">
          {log.isPending ? null : rows.length ? (
            <div className="ig">
              {rows.map((m) => (
                <Link className="irow prow" key={m.id} to={`/verwaltung/email/${m.id}`}>
                  <span className="p-main">
                    <span className="p-title">{m.recipient_masked}</span>
                    <span className="p-sub">
                      {KIND[m.kind]} · {fullStamp(m.created_at)}
                    </span>
                  </span>
                  <span className={`chip ${chipOf(m.status)}`}>{MSTATUS[m.status]}</span>
                  <Icon.chevRight />
                </Link>
              ))}
              {log.hasNextPage && (
                <button
                  type="button"
                  className="irow vrow add-row"
                  disabled={log.isFetchingNextPage}
                  onClick={() => log.fetchNextPage()}
                >
                  <span className="v-label">Ältere laden</span>
                </button>
              )}
            </div>
          ) : (
            <p className="sec-foot">Keine E-Mails mit diesem Filter.</p>
          )}
        </div>
        <p className="sec-foot">Empfänger sind gekürzt. Inhalte der E-Mails werden nicht gespeichert.</p>
      </section>
    </PageFrame>
  );
}

// The limits and pause switches; numbers save when the field is left, switches right away
function Limits({ policy, onSave }: { policy: Policy; onSave: (p: Policy) => Promise<void> }) {
  const ov = useOverlays();
  const [vals, setVals] = useState(() => Object.fromEntries(LIMITS.map(([k]) => [k, String(policy[k])])));
  const commit = (k: (typeof LIMITS)[number][0]) => {
    const n = Math.max(0, Math.min(300, Math.round(Number(vals[k]) || 0)));
    setVals((v) => ({ ...v, [k]: String(n) }));
    if (n !== policy[k]) void onSave({ ...policy, [k]: n });
  };
  return (
    <section className="sec">
      <div className="sec-head">
        <SectionTitle>Grenzen</SectionTitle>
      </div>
      <div className="ig">
        {LIMITS.map(([k, l]) => (
          <div className="irow vrow" key={k}>
            <span className="v-label">{l}</span>
            <input
              className="num-in"
              type="number"
              inputMode="numeric"
              min={0}
              max={300}
              aria-label={l}
              value={vals[k]}
              onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))}
              onBlur={() => commit(k)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>
        ))}
        <div className="irow vrow">
          <span className="v-label">Erinnerungen pausieren</span>
          <Switch
            checked={policy.paused}
            label="Erinnerungen pausieren"
            onChange={(v) => void onSave({ ...policy, paused: v })}
          />
        </div>
        <div className="irow vrow">
          <span className="v-label">Alle E-Mails pausieren</span>
          <Switch
            checked={policy.pause_all}
            label="Alle E-Mails pausieren"
            onChange={async (v) => {
              if (
                v &&
                !(await ov.confirm({
                  title: 'Alle E-Mails pausieren?',
                  text: 'Dann kommen auch keine Anmeldelinks mehr an. Wer keinen Passkey hat, kann sich nicht anmelden.',
                  ok: 'Pausieren',
                  destructive: true,
                }))
              )
                return;
              await onSave({ ...policy, pause_all: v });
            }}
          />
        </div>
      </div>
      <p className="sec-foot">
        {policy.pause_all
          ? 'Achtung: Dann kommen auch keine Anmeldelinks mehr an.'
          : 'Die Werte der Einrichtung sind die Obergrenze.'}
      </p>
    </section>
  );
}

export function MessagePage() {
  const { msgId } = useParams();
  const d = useQuery({
    queryKey: ['/admin/email/messages', msgId],
    queryFn: () => api<MessageDetail>(`/admin/email/messages/${msgId}`),
    enabled: !!msgId,
  });
  const m = d.data?.message;
  if (!m) return <Pushed title="">{d.error ? <p className="f-note">{d.error.message}</p> : null}</Pushed>;
  return (
    <Pushed title={m.recipient_masked} sub={`${KIND[m.kind]} · ${fullStamp(m.created_at)}`}>
      <div className="pstack">
        <div className="grp">
          <div className="row f-row">
            <span className="f-k">Status</span>
            <span className="f-v">{MSTATUS[m.status]}</span>
          </div>
          {m.user_name && (
            <div className="row f-row">
              <span className="f-k">Person</span>
              <span className="f-v">{m.user_name}</span>
            </div>
          )}
          {m.failure_code && (
            <div className="row f-row">
              <span className="f-k">Fehler</span>
              <span className="f-v">{m.failure_code}</span>
            </div>
          )}
        </div>
        <h4 className="sub-head">Versandversuche</h4>
        <div className="grp">
          {d.data!.events.length ? (
            d.data!.events.map((ev) => (
              <div className="row f-row" key={ev.id}>
                <span className="f-k">
                  {MSTATUS[ev.status as Message['status']] ?? ev.status}
                  {ev.failure_code ? ` (${ev.failure_code})` : ''}
                </span>
                <span className="f-v">{fullStamp(ev.created_at)}</span>
              </div>
            ))
          ) : (
            <div className="row f-row">
              <span className="f-k">Noch keine Rückmeldung</span>
            </div>
          )}
        </div>
        <p className="f-note">Nur gekürzte Empfänger und Zustellmeldungen, keine Inhalte.</p>
      </div>
    </Pushed>
  );
}

/* ─────────── Bereiche ─────────── */
export function AreasPage() {
  const ov = useOverlays();
  const areas = useQuery({ queryKey: ['/areas'], queryFn: () => api<Area[]>('/areas') });
  const list = areas.data ?? [];
  const edit = (a: Area | null) => ov.show(<AreaSheet area={a} all={list} />);
  return (
    <PageFrame title="Bereiche">
      <section className="sec">
        <div className="sec-head">
          <SectionTitle>Bereiche</SectionTitle>
          <button className="icon-btn" type="button" aria-label="Neuer Bereich" onClick={() => edit(null)}>
            <Icon.plus />
          </button>
        </div>
        {list.length > 0 && (
          <div className="ig">
            {list.map((a) => (
              <button type="button" className="irow vrow" key={a.id} onClick={() => edit(a)}>
                <span className="v-label">{a.name}</span>
                <Icon.chevRight />
              </button>
            ))}
          </div>
        )}
        <p className="sec-foot">Ein Bereich ist eine Beschriftung für Tickets, damit man sieht, wozu sie gehören.</p>
      </section>
    </PageFrame>
  );
}
function AreaSheet({ area, all }: { area: Area | null; all: Area[] }) {
  const ov = useOverlays();
  const { close } = useModal();
  const client = useQueryClient();
  const [name, setName] = useState(area?.name ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title={area ? 'Bereich umbenennen' : 'Neuer Bereich'}
      cta={area ? 'Sichern' : 'Anlegen'}
      onOk={async (root) => {
        const v = name.trim();
        if (busy || !v || all.some((a) => a.id !== area?.id && a.name.toLowerCase() === v.toLowerCase())) {
          shake(root);
          return;
        }
        setBusy(true);
        try {
          if (area) await api(`/admin/areas/${area.id}`, json('PATCH', { name: v, version: area.version }));
          else await api('/admin/areas', json('POST', { name: v }));
          await client.invalidateQueries({ queryKey: ['/areas'] });
          client.invalidateQueries({ queryKey: ['/tickets'] });
          close();
        } catch (e) {
          ov.toast(errText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grp">
        <div className="row f-field">
          <input
            className="f-in"
            type="text"
            maxLength={60}
            placeholder="Name"
            aria-label="Name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) =>
              e.key === 'Enter' &&
              e.currentTarget.closest('.sheet')?.querySelector<HTMLButtonElement>('.card-cta')?.click()
            }
          />
        </div>
      </div>
      {area && <p className="f-note">Tickets in diesem Bereich bekommen den neuen Namen.</p>}
    </Sheet>
  );
}
