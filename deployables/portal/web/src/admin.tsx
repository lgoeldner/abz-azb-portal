import { Check, GraduationCap, MoreHorizontal, PenLine, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  api,
  ApiError,
  date,
  json,
  patchUser,
  type AuditEvent,
  type SystemStatus,
  type User,
  type UserDeletionPreview,
} from './api';
import {
  Empty,
  Failure,
  Loading,
  PageHead,
  btn,
  field,
  heading,
  panel,
  roleName,
  useAction,
  useData,
  useSession,
} from './ui';

type Role = User['role'];
const roles: Role[] = ['student', 'manager', 'admin'];
const roleIcon: Record<Role, LucideIcon> = {
  student: GraduationCap,
  manager: PenLine,
  admin: ShieldCheck,
};
const chip = 'inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium';
const menuItem = 'flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-sm hover:bg-pill';
// PATCH replaces every field, so build it from the current server record instead of the possibly stale list.
const updateUser = async (u: User, change: Parameters<typeof patchUser>[1]) => {
  const now = (await api<User[]>('/admin/users')).find((x) => x.id === u.id);
  if (!now) throw new ApiError(404, 'not_found', 'Diese Person gibt es nicht mehr.');
  return patchUser(now, change);
};

// ---------- Personen ----------
const filters: [string, string, (u: User) => boolean][] = [
  ['all', 'Alle', () => true],
  ['student', 'Jahrgang', (u) => u.role === 'student'],
  ['manager', 'Redaktion', (u) => u.role === 'manager'],
  ['admin', 'Administration', (u) => u.role === 'admin'],
  ['commissioned', 'Vorbereitet', (u) => u.status === 'commissioned'],
  ['disabled', 'Gesperrt', (u) => u.status === 'disabled'],
];

export function People() {
  const users = useData<User[]>('/admin/users');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const active = filters.find((f) => f[0] === filter)![2];
  const shown = (users.data ?? []).filter((u) => active(u) && u.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <PageHead title="Personen">Zugänge freigeben, Rollen verteilen und Gäste in den Jahrgang aufnehmen.</PageHead>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className={heading}>Unser Jahrgang & Team</h2>
        <label className="block w-full sm:w-72">
          <span className="sr-only">Person suchen</span>
          <input
            type="search"
            className={field}
            placeholder="Person suchen …"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Personen filtern">
        {filters.map(([id, text, test]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-transform active:scale-95 ${
              filter === id ? 'bg-ink text-pop' : 'bg-pill text-ink hover:bg-pop/40'
            }`}
            onClick={() => setFilter(id)}
          >
            {text}
            <span className="tabular-nums opacity-70">{(users.data ?? []).filter(test).length}</span>
          </button>
        ))}
      </div>
      {users.isPending ? (
        <Loading />
      ) : users.error ? (
        <Failure error={users.error} retry={() => users.refetch()} />
      ) : shown.length ? (
        <ul className="divide-y divide-line rounded-ui border-2 border-line bg-white">
          {shown.map((u) => (
            <PersonRow key={u.id} u={u} />
          ))}
        </ul>
      ) : (
        <Empty>Keine Personen gefunden.</Empty>
      )}
    </>
  );
}

type Confirming =
  | { kind: 'role'; role: Role }
  | { kind: 'enable' }
  | { kind: 'block' }
  | { kind: 'unblock' }
  | { kind: 'delete' }
  | null;
function PersonRow({ u }: { u: User }) {
  const action = useAction();
  const [confirm, setConfirm] = useState<Confirming>(null);
  const RoleIcon = roleIcon[u.role];
  const self = useSession().user.id === u.id;
  const close = () => setConfirm(null);
  return (
    <li className="min-w-0 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="min-w-0 break-words text-[15px] font-semibold">{u.name}</strong>
          <span role="img" aria-label={roleName(u.role)} title={roleName(u.role)} className="text-muted">
            <RoleIcon aria-hidden="true" className="size-[18px]" />
          </span>
          {u.status === 'commissioned' && <span className={`${chip} bg-wait-tint text-wait`}>Vorbereitet</span>}
          {u.status === 'disabled' && <span className={`${chip} bg-bad-tint text-bad`}>Gesperrt</span>}
        </div>
        <RowMenu
          u={u}
          onRole={(role) => setConfirm({ kind: 'role', role })}
          onEnable={u.status === 'commissioned' ? () => setConfirm({ kind: 'enable' }) : undefined}
          onBlock={u.status === 'active' && !self ? () => setConfirm({ kind: 'block' }) : undefined}
          onUnblock={u.status === 'disabled' ? () => setConfirm({ kind: 'unblock' }) : undefined}
          onDelete={
            u.status === 'commissioned' || u.status === 'disabled' ? () => setConfirm({ kind: 'delete' }) : undefined
          }
          deleteHint={u.status === 'active' && !self}
        />
      </div>
      {!confirm && action.feedback && <div className="mt-2">{action.feedback}</div>}
      {confirm?.kind === 'role' && (
        <Confirm
          title={`${u.name} wird zu ${roleName(confirm.role)}?`}
          busy={action.busy}
          onCancel={close}
          onConfirm={() =>
            action.run(async () => {
              await updateUser(u, { role: confirm.role });
              close();
            }, 'Rolle geändert.')
          }
          error={action.feedback}
        >
          Die Rolle ändert sich sofort. Die Administration kann Rollen jederzeit wieder ändern.
        </Confirm>
      )}
      {confirm?.kind === 'enable' && (
        <Confirm
          title={`${u.name} freischalten?`}
          confirmLabel="Freischalten"
          busy={action.busy}
          onCancel={close}
          onConfirm={() =>
            action.run(async () => {
              await updateUser(u, { status: 'active' });
              close();
            }, 'Zugang freigeschaltet.')
          }
          error={action.feedback}
        >
          Die Person bekommt eine Einladung per E-Mail und kann sich danach anmelden.
        </Confirm>
      )}
      {confirm?.kind === 'block' && (
        <Confirm
          danger
          title={`Zugang von ${u.name} sperren?`}
          confirmLabel="Sperren"
          busy={action.busy}
          onCancel={close}
          onConfirm={() =>
            action.run(async () => {
              await updateUser(u, { status: 'disabled' });
              close();
            }, 'Zugang gesperrt.')
          }
          error={action.feedback}
        >
          Die Person wird sofort abgemeldet und sieht danach nur noch den Hinweis, wie sie sich an die Administration
          wenden kann. Beiträge und Stimmen bleiben erhalten.
        </Confirm>
      )}
      {confirm?.kind === 'unblock' && (
        <Confirm
          title={`Zugang von ${u.name} wieder freigeben?`}
          confirmLabel="Wieder freigeben"
          busy={action.busy}
          onCancel={close}
          onConfirm={() =>
            action.run(async () => {
              await updateUser(u, { status: 'active' });
              close();
            }, 'Zugang wieder freigegeben.')
          }
          error={action.feedback}
        >
          Die Person kann das Portal sofort wieder nutzen. Es wird keine E-Mail gesendet.
        </Confirm>
      )}
      {confirm?.kind === 'delete' && <DeleteConfirm u={u} action={action} onCancel={close} />}
    </li>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function DeleteConfirm({
  u,
  action,
  onCancel,
}: {
  u: User;
  action: ReturnType<typeof useAction>;
  onCancel: () => void;
}) {
  const preview = useData<UserDeletionPreview>(`/admin/users/${u.id}/deletion`);
  const p = preview.data;
  return (
    <Confirm
      danger
      title={`${u.name} löschen?`}
      confirmLabel="Löschen"
      busy={action.busy || !p}
      onCancel={onCancel}
      onConfirm={() =>
        action.run(async () => {
          await api(`/admin/users/${u.id}`, json('DELETE'));
          onCancel();
        }, 'Person gelöscht.')
      }
      error={action.feedback ?? (preview.error && <Failure error={preview.error} retry={() => preview.refetch()} />)}
    >
      {p
        ? `${count(p.submissions, 'Beitrag', 'Beiträge')}, ${count(p.files, 'Datei', 'Dateien')} und ${count(p.ballots, 'eigene Stimme', 'eigene Stimmen')} werden gelöscht.${p.suggestions ? ` Entfernt werden auch alle Vorschläge von oder über diese Person (${p.suggestions}).` : ''} Stimmen anderer für diese Person bleiben erhalten und erscheinen als „Gelöschte Person“.`
        : 'Zähle, was gelöscht wird …'}
    </Confirm>
  );
}

function RowMenu({
  u,
  onRole,
  onEnable,
  onBlock,
  onUnblock,
  onDelete,
  deleteHint,
}: {
  u: User;
  onRole: (r: Role) => void;
  onEnable?: () => void;
  onBlock?: () => void;
  onUnblock?: () => void;
  onDelete?: () => void;
  deleteHint?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const shut = () => {
    setOpen(false);
    setSub(false);
  };
  // Focus returns to the trigger before a dialog opens, so the dialog hands it back when it closes.
  const pick = (then: () => void) => {
    shut();
    trigger.current?.focus();
    then();
  };
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) shut();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        shut();
        trigger.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...(box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
        if (!items.length) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative flex-none">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Aktionen für ${u.name}`}
        title="Aktionen"
        className="grid size-10 place-items-center rounded-full hover:bg-pill"
        onClick={() => (open ? shut() : setOpen(true))}
      >
        <MoreHorizontal aria-hidden="true" className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Aktionen für ${u.name}`}
          className="absolute right-0 top-full z-20 mt-1 w-56 rounded-ui border-2 border-line bg-white p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={sub}
            className={menuItem}
            onClick={() => setSub(!sub)}
          >
            Rolle ändern<span aria-hidden="true">›</span>
          </button>
          {sub && (
            <div role="menu" aria-label="Rolle ändern" className="mb-1 ml-3 border-l-2 border-pill pl-1">
              {roles.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="menuitemradio"
                  aria-checked={u.role === r}
                  className={menuItem}
                  onClick={() =>
                    pick(() => {
                      if (r !== u.role) onRole(r);
                    })
                  }
                >
                  {roleName(r)}
                  {u.role === r && <Check aria-hidden="true" className="size-4" />}
                </button>
              ))}
            </div>
          )}
          {onEnable && (
            <button type="button" role="menuitem" className={menuItem} onClick={() => pick(onEnable)}>
              Freischalten
            </button>
          )}
          {onBlock && (
            <button type="button" role="menuitem" className={menuItem} onClick={() => pick(onBlock)}>
              Sperren
            </button>
          )}
          {onUnblock && (
            <button type="button" role="menuitem" className={menuItem} onClick={() => pick(onUnblock)}>
              Wieder freigeben
            </button>
          )}
          {onDelete && (
            <button type="button" role="menuitem" className={`${menuItem} text-bad`} onClick={() => pick(onDelete)}>
              Löschen
            </button>
          )}
          {deleteHint && <p className="px-3 py-2 text-xs text-muted">Zum Löschen erst sperren.</p>}
        </div>
      )}
    </div>
  );
}

function Confirm({
  title,
  children,
  confirmLabel = 'Bestätigen',
  danger = false,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy: boolean;
  error?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Closing (not just unmounting) the modal lets the browser restore focus to the element that opened it.
  useLayoutEffect(() => {
    const d = ref.current!;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    return () => {
      if (d.open && typeof d.close === 'function') d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className="m-auto w-[min(92vw,28rem)] rounded-ui bg-white p-6 text-ink backdrop:bg-ink/40"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id={id} className={heading}>
        {title}
      </h2>
      <p className="mt-2 text-sm text-muted">{children}</p>
      {error && <div className="mt-4">{error}</div>}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <button type="button" className={btn.secondary} onClick={onCancel}>
          Abbrechen
        </button>
        <button
          type="button"
          disabled={busy}
          className={
            danger
              ? 'inline-flex items-center justify-center rounded-full bg-bad px-5 py-2.5 text-[15px] font-bold text-white'
              : btn.primary
          }
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

// ---------- Aktivitätsprotokoll ----------
export function ActivityLog() {
  const audit = useData<AuditEvent[]>('/admin/audit');
  const system = useData<SystemStatus>('/admin/status');
  return (
    <>
      <PageHead title="Aktivitätsprotokoll">Was in der Verwaltung passiert ist und wie es dem Betrieb geht.</PageHead>
      {system.data && (
        <div className="mb-8 flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <div className="flex items-center gap-2">
              <span className={`size-2 rounded-full ${system.data.backup_stale ? 'bg-wait' : 'bg-ok'}`} />
              <strong>{system.data.backup_stale ? 'Backup prüfen' : 'Backup aktuell'}</strong>
            </div>
            <small className="mt-1 block text-muted">
              {system.data.backup_last_success
                ? `Letzter Erfolg: ${date(system.data.backup_last_success)}`
                : 'Noch kein erfolgreiches Backup gemeldet'}
            </small>
          </div>
          <div>
            <strong className="tabular-nums">{(system.data.upload_bytes / 1024 / 1024).toFixed(1)} MB</strong>
            <small className="mt-1 block text-muted">Dateispeicher belegt</small>
          </div>
        </div>
      )}
      {system.error && (
        <div className="mb-8">
          <Failure error={system.error} retry={() => system.refetch()} />
        </div>
      )}
      <h2 className={heading}>Letzte Aktivitäten</h2>
      <p className="mb-4 mt-1 text-sm text-muted">
        Die letzten 200 Aktionen. Keine Zugangsdaten oder Stimmzuordnungen.
      </p>
      {audit.isPending ? (
        <Loading />
      ) : audit.error ? (
        <Failure error={audit.error} retry={() => audit.refetch()} />
      ) : (
        <div className={`relative ${panel} overflow-x-auto`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[13px] text-muted">
                <th className="py-2 pr-4 font-normal">Wer</th>
                <th className="py-2 pr-4 font-normal">Aktion</th>
                <th className="py-2 pr-4 font-normal">Datensatz</th>
                <th className="py-2 text-right font-normal">Zeitpunkt</th>
              </tr>
            </thead>
            <tbody>
              {audit.data?.map((a) => (
                <tr className="border-t border-line" key={a.id}>
                  <td className="py-3 pr-4 align-top">{a.actor_name}</td>
                  <td className="py-3 pr-4 align-top">{actionName(a.action)}</td>
                  <td className="py-3 pr-4 align-top">
                    <code className="text-[13px]" title={a.entity_id}>
                      {a.entity_id.slice(0, 8)}…
                    </code>
                  </td>
                  <td className="py-3 text-right align-top tabular-nums">{date(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!audit.data?.length && <p className="mt-3 text-sm text-muted">Keine Aktivitäten vorhanden.</p>}
        </div>
      )}
    </>
  );
}
function actionName(action: string) {
  const names: Record<string, string> = {
    'submission.created': 'Beitrag eingereicht',
    'submission.updated': 'Beitrag geändert',
    'submission.status': 'Beitragsstatus geändert',
    'suggestion.created': 'Steckbrief-Vorschlag eingereicht',
    'suggestion.accepted': 'Steckbrief-Vorschlag angenommen',
    'suggestion.rejected': 'Steckbrief-Vorschlag abgelehnt',
    'suggestion.pending': 'Steckbrief-Vorschlag erneut zur Prüfung geöffnet',
    'suggestion.referred': 'Steckbrief-Vorschlag zur Freigabe gezeigt',
    'suggestion.approved': 'Steckbrief-Vorschlag persönlich freigegeben',
    'suggestion.declined': 'Steckbrief-Vorschlag persönlich abgelehnt',
    'attachment.created': 'Datei hinzugefügt',
    'attachment.deleted': 'Datei entfernt',
    'poll.created': 'Abstimmung erstellt',
    'poll.updated': 'Abstimmung geändert',
    'poll.status': 'Abstimmungsstatus geändert',
    'user.updated': 'Zugang geändert',
    'user.deleted': 'Person gelöscht',
    'category.moderation': 'Moderationsmarkierung geändert',
    'category.created': 'Abstimmung erstellt',
    'category.updated': 'Abstimmung geändert',
    'correction.created': 'Korrektur angefragt',
    'correction.resolved': 'Korrektur erledigt',
    'ticket.created': 'Aufgabe erstellt',
    'ticket.updated': 'Aufgabe geändert',
    'ticket.status': 'Aufgabenstatus geändert',
    'ticket.claimed': 'Aufgabe übernommen',
    'ticket.commented': 'Kommentar zur Aufgabe',
    'ticket.reviewed': 'Aufgabe abgenommen',
    'area.created': 'Bereich erstellt',
    'area.updated': 'Bereich geändert',
    'document.created': 'Dokument angelegt',
    'document.updated': 'Dokument bearbeitet',
    'document.deleted': 'Dokument gelöscht',
  };
  return names[action] ?? action.replaceAll('_', ' ').replaceAll('.', ' ');
}
