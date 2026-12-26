import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight, LogIn } from 'lucide-react';
import type { components } from './generated/api';
import { api, json } from './api';
import { Failure, PageHead, btn, field, useSession } from './ui';
import { Preference as ReminderPreference } from './ReminderSettings';
import './EmailAdmin.css';

type Policy = components['schemas']['EmailPolicy'];
type Status = components['schemas']['EmailStatus'];
type Message = components['schemas']['EmailMessage'];
type MessageDetails = components['schemas']['EmailMessageDetail'];
const labels: Record<string, string> = {
  accepted: 'Angenommen',
  delivered: 'Zugestellt',
  failed: 'Fehlgeschlagen',
  pending: 'Ausstehend',
  queued: 'Warteschlange',
  deferred: 'Verzögert',
  bounced: 'Zurückgewiesen',
  suppressed: 'Unterdrückt',
  cancelled: 'Abgebrochen',
  unknown: 'Unbekannt',
  login: 'Anmeldung',
  reminder: 'Erinnerung / Ticket',
};

const recipient = (message: Message) => message.recipient_email || message.recipient_masked;
const dayLabel = (date: Date) =>
  date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
const desktopDate = (date: Date) =>
  `${date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  })} · ${timeLabel(date)}`;
const timeLabel = (date: Date) => date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function MessageKind({ kind }: { kind: string }) {
  const label = labels[kind] ?? kind;
  const Icon = kind === 'login' ? LogIn : kind === 'reminder' ? Bell : null;
  return Icon ? (
    <span className="email-log__kind" title={label}>
      <Icon size={16} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  ) : (
    <span>{label}</span>
  );
}

export function EmailAdmin() {
  const { user } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [kind, setKind] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const requestId = useRef(0);
  const detailRef = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<MessageDetails | null>(null);
  const [eligible, setEligible] = useState<number | null>(null);
  const [draft, setDraft] = useState<Policy | null>(null);
  const refresh = async () => {
    try {
      const x = await api<Status>('/admin/email/status');
      setStatus(x);
      setDraft(x.policy);
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  };
  const loadMessages = async (reset = true, selectedKind = kind, selectedState = stateFilter) => {
    const request = ++requestId.current;
    const c = reset ? null : next;
    setLoadingMessages(true);
    if (reset) {
      setNext(null);
      setMessages([]);
      setDetail(null);
    }
    const query = new URLSearchParams();
    if (selectedKind) query.set('kind', selectedKind);
    if (selectedState) query.set('status', selectedState);
    if (c) query.set('cursor', c);
    try {
      const x = await api<{ items: Message[]; next_cursor: string | null }>(`/admin/email/messages?${query}`);
      if (request !== requestId.current) return;
      setMessages((previous) => (reset ? x.items : [...previous, ...x.items]));
      setNext(x.next_cursor);
    } catch (e) {
      if (request === requestId.current) setError(e as Error);
    } finally {
      if (request === requestId.current) setLoadingMessages(false);
    }
  };
  useEffect(() => {
    if (user.role !== 'admin') return;
    let active = true;
    void api<Status>('/admin/email/status')
      .then((x) => {
        if (active) {
          setStatus(x);
          setDraft(x.policy);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e);
      });
    const initialRequest = ++requestId.current;
    void api<{ items: Message[]; next_cursor: string | null }>('/admin/email/messages?')
      .then((x) => {
        if (active && initialRequest === requestId.current) {
          setMessages(x.items);
          setNext(x.next_cursor);
        }
      })
      .catch((e: Error) => {
        if (active && initialRequest === requestId.current) setError(e);
      })
      .finally(() => {
        if (active && initialRequest === requestId.current) setLoadingMessages(false);
      });
    return () => {
      active = false;
    };
  }, [user.role]);
  useEffect(() => {
    if (detail) detailRef.current?.showModal();
  }, [detail]);
  if (user.role !== 'admin') return <p role="alert">Diese Seite ist nur für Administratoren.</p>;
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const x = await api<Status>('/admin/email/settings', json('PATCH', draft));
      setStatus(x);
      setDraft(x.policy);
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const act = async (path: string) => {
    setBusy(true);
    try {
      const x = await api<Partial<Status> & { eligible?: number }>(path, json('POST'));
      if (x.eligible !== undefined) setEligible(x.eligible);
      if (x.policy) {
        setStatus(x as Status);
        setDraft(x.policy);
      }
      await refresh();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const openDetails = async (id: string) => {
    try {
      setDetail(await api<MessageDetails>(`/admin/email/messages/${id}`));
    } catch (e) {
      setError(e as Error);
    }
  };
  const days = new Map<string, Message[]>();
  for (const message of messages) {
    const day = dayLabel(new Date(message.created_at));
    const entries = days.get(day) ?? [];
    entries.push(message);
    days.set(day, entries);
  }
  const numeric = (key: 'daily_limit' | 'reminder_limit' | 'login_reserve', label: string) => (
    <label className="block text-sm font-semibold">
      {label}
      <input
        aria-label={label}
        disabled={busy}
        type="number"
        min="0"
        className={`${field} mt-1`}
        value={draft?.[key] ?? ''}
        onChange={(e) => setDraft(draft ? { ...draft, [key]: Number(e.target.value) } : null)}
      />
    </label>
  );
  return (
    <>
      <PageHead title="E-Mail-Verwaltung">Versandkontingent, Anbieterstatus und Zustellprotokoll.</PageHead>
      {error && <Failure error={error} retry={() => void refresh()} />}
      <section className="mb-5 rounded-ui bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Versandstatus</h2>
            <p className="mt-1 text-sm text-muted">
              {status
                ? `${status.provider.name}: ${status.provider.configured ? 'konfiguriert' : 'nicht konfiguriert'} · Portal-Zählung ${status.usage.day} (UTC)`
                : 'Kontingent unbekannt'}
            </p>
          </div>
          <button className={btn.secondary} onClick={() => void refresh()}>
            Status aktualisieren
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            Verbraucht: <b>{status?.usage.used ?? '—'}</b>
          </div>
          <div>
            Reserviert: <b>{status?.usage.reserved ?? '—'}</b>
          </div>
          <div>
            Verfügbar: <b>{status?.usage.remaining ?? '—'}</b>
          </div>
          <div>
            Anmeldungen: <b>{status?.usage.login ?? '—'}</b>
          </div>
          <div>
            Erinnerungen: <b>{status?.usage.reminder ?? '—'}</b>
          </div>
          <div>
            Wartend / fehlgeschlagen: <b>{status ? `${status.health.pending} / ${status.health.failed}` : '—'}</b>
          </div>
        </div>
        {draft && (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {numeric('daily_limit', 'Tageslimit')}
              {numeric('reminder_limit', 'Erinnerungslimit')}
              {numeric('login_reserve', 'Anmeldungsreserve')}
            </div>
            <div className="mt-4 flex flex-wrap gap-4">
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={draft.paused}
                  onChange={(e) => setDraft({ ...draft, paused: e.target.checked })}
                />{' '}
                Erinnerungen pausieren
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={draft.pause_all}
                  onChange={(e) => setDraft({ ...draft, pause_all: e.target.checked })}
                />{' '}
                Alle E-Mails pausieren
              </label>
            </div>
            {draft.pause_all && (
              <p role="alert" className="mt-3 rounded bg-amber-100 p-3 font-semibold">
                Achtung: „Alle E-Mails pausieren“ stoppt auch Anmelde-E-Mails.
              </p>
            )}
            <button className={`${btn.primary} mt-4`} disabled={busy} onClick={() => void save()}>
              Einstellungen speichern
            </button>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btn.secondary} disabled={busy} onClick={() => void act('/admin/email/reconcile')}>
            Anbieterstatus abgleichen
          </button>
          <button className={btn.secondary} disabled={busy} onClick={() => void act('/admin/email/reminders/preview')}>
            Erinnerungen vorschauen
          </button>
          {eligible !== null && <span role="status">{eligible} berechtigte Empfänger</span>}
        </div>
      </section>
      <section className="mb-5 rounded-ui bg-white p-5">
        <h2 className="text-xl font-bold">Eigene E-Mail-Erinnerungen</h2>
        <ReminderPreference />
      </section>
      <section className="email-log rounded-ui bg-white" aria-labelledby="email-log-heading">
        <div className="email-log__header">
          <div>
            <h2 id="email-log-heading">Versandprotokoll</h2>
          </div>
          <div className="email-log__filters">
            <label>
              <span>Nachrichtenart</span>
              <select
                aria-label="Nachrichtenart"
                value={kind}
                onChange={(e) => {
                  const value = e.target.value;
                  setKind(value);
                  void loadMessages(true, value, stateFilter);
                }}
              >
                <option value="">Alle Arten</option>
                <option value="login">Anmeldung</option>
                <option value="reminder">Erinnerung / Ticket</option>
              </select>
            </label>
            <label>
              <span>Versandstatus</span>
              <select
                aria-label="Versandstatus"
                value={stateFilter}
                onChange={(e) => {
                  const value = e.target.value;
                  setStateFilter(value);
                  void loadMessages(true, kind, value);
                }}
              >
                <option value="">Alle Status</option>
                <option value="accepted">Angenommen</option>
                <option value="delivered">Zugestellt</option>
                <option value="failed">Fehlgeschlagen</option>
                <option value="queued">Warteschlange</option>
                <option value="deferred">Verzögert</option>
                <option value="bounced">Zurückgewiesen</option>
                <option value="suppressed">Unterdrückt</option>
                <option value="cancelled">Abgebrochen</option>
                <option value="unknown">Unbekannt</option>
              </select>
            </label>
          </div>
        </div>
        <div className="email-log__table-wrap">
          <table className="email-log__table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Empfänger</th>
                <th>Art</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Aktion</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.id}>
                  <td data-label="Datum" className="email-log__date">
                    <time dateTime={m.created_at} title={new Date(m.created_at).toLocaleString('de-DE')}>
                      {desktopDate(new Date(m.created_at))}
                    </time>
                  </td>
                  <td data-label="Empfänger" className="email-log__recipient">
                    {recipient(m)}
                  </td>
                  <td data-label="Art">
                    <MessageKind kind={m.kind} />
                  </td>
                  <td data-label="Status">
                    <span className={`email-log__status email-log__status--${m.status}`}>
                      <span aria-hidden="true" />
                      {labels[m.status] ?? m.status}
                    </span>
                    {m.failure_code && <span className="email-log__failure">{m.failure_code}</span>}
                  </td>
                  <td className="email-log__action">
                    <button
                      onClick={() => void openDetails(m.id)}
                      aria-label={`Details für ${recipient(m)}`}
                      title="Details"
                    >
                      <ChevronRight size={19} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="email-log__inbox">
            {[...days].map(([day, entries]) => (
              <section key={day} aria-label={day} className="email-log__day">
                <h3>{day}</h3>
                <ul>
                  {entries.map((m) => (
                    <li key={m.id}>
                      <button className="email-log__inbox-row" onClick={() => void openDetails(m.id)}>
                        <span className="sr-only">Details für </span>
                        <span className="email-log__inbox-content">
                          <span className="email-log__inbox-address">{recipient(m)}</span>
                          <span className="email-log__inbox-meta">
                            <time dateTime={m.created_at} title={new Date(m.created_at).toLocaleString('de-DE')}>
                              {timeLabel(new Date(m.created_at))}
                            </time>
                            <MessageKind kind={m.kind} />
                            <span className={`email-log__status email-log__status--${m.status}`}>
                              <span aria-hidden="true" />
                              {labels[m.status] ?? m.status}
                            </span>
                          </span>
                          {m.failure_code && <span className="email-log__failure">{m.failure_code}</span>}
                        </span>
                        <ChevronRight className="email-log__inbox-chevron" size={19} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {loadingMessages && messages.length === 0 && (
            <p className="email-log__empty" role="status">
              Versandvorgänge werden geladen …
            </p>
          )}
          {!loadingMessages && messages.length === 0 && (
            <p className="email-log__empty">Keine Versandvorgänge gefunden.</p>
          )}
        </div>
        {next && (
          <div className="email-log__footer">
            <button className={btn.secondary} disabled={loadingMessages} onClick={() => void loadMessages(false)}>
              Weitere laden
            </button>
          </div>
        )}
        {detail && (
          <dialog
            ref={detailRef}
            onClose={() => setDetail(null)}
            aria-label="Versanddetails"
            className="email-log__detail"
          >
            <div className="email-log__detail-head">
              <div>
                <span className="email-log__eyebrow">Versanddetails</span>
                <h3>Versandversuche</h3>
              </div>
              <button onClick={() => detailRef.current?.close()}>
                Schließen <span aria-hidden="true">×</span>
              </button>
            </div>
            <p className="email-log__detail-summary">
              <strong className="block">{recipient(detail.message)}</strong> {labels[detail.message.kind]} ·{' '}
              {labels[detail.message.status] ?? detail.message.status} · {detail.message.attempts}{' '}
              {detail.message.attempts === 1 ? 'Versuch' : 'Versuche'} ·{' '}
              <time dateTime={detail.message.created_at}>
                {new Date(detail.message.created_at).toLocaleString('de-DE')}
              </time>
            </p>
            {detail.message.failure_code && (
              <p className="email-log__failure">Fehlercode: {detail.message.failure_code}</p>
            )}
            <ul className="email-log__events">
              {detail.events.map((e) => (
                <li key={e.id}>
                  <time dateTime={e.created_at}>{new Date(e.created_at).toLocaleString('de-DE')}</time>
                  <span>
                    {labels[e.status] ?? e.status}
                    {e.failure_code && ` · ${e.failure_code}`}
                  </span>
                </li>
              ))}
            </ul>
          </dialog>
        )}
      </section>
    </>
  );
}
