import type { components } from './generated/api';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleMinus, Clock } from 'lucide-react';
import { api } from './api';
import { Link } from 'react-router-dom';
import { Failure, Loading, PageHead, useData } from './ui';
import './AnalyticsAdmin.css';
type Person = components['schemas']['AnalyticsPerson'];
type Poll = components['schemas']['AnalyticsPoll'];
type Data = components['schemas']['Analytics'];
type Participation = components['schemas']['AnalyticsParticipation'];
type History = components['schemas']['AnalyticsSignIns'];
const labels: Record<string, string> = {
  active: 'Aktiv',
  commissioned: 'Vorbereitet',
  disabled: 'Deaktiviert',
  open: 'Offen',
  expired: 'Abgelaufen',
  closed: 'Beendet',
};
const fmt = (v: string | null) =>
  v ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' }) : '–';
export function AnalyticsAdmin() {
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState('Übersicht');
  const path = `/admin/analytics?days=${days}`;
  const a = useQuery({ queryKey: [path], queryFn: () => api<Data>(path), placeholderData: keepPreviousData });
  const b = useData<Participation>('/admin/analytics/participation', tab === 'Abstimmungen');
  return (
    <div data-wide className="analytics">
      <PageHead title="Statistiken">Anmeldungen und Beteiligung im Jahrgang.</PageHead>
      <div className="analytics-toolbar">
        <nav aria-label="Statistikbereiche">
          {['Übersicht', 'Anmeldungen', 'Abstimmungen'].map((t) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        {tab !== 'Abstimmungen' && (
          <label>
            Zeitraum{' '}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={7}>7 Tage</option>
              <option value={30}>30 Tage</option>
              <option value={90}>90 Tage</option>
            </select>
          </label>
        )}
      </div>
      {a.isPending || (tab === 'Abstimmungen' && b.isPending) ? (
        <Loading />
      ) : a.error || (tab === 'Abstimmungen' && b.error) ? (
        <Failure error={(a.error || b.error)!} />
      ) : (
        a.data && (
          <>
            {a.isPlaceholderData && <p role="status">Zeitraum wird geladen …</p>}
            {tab === 'Übersicht' ? (
              <Overview data={a.data} days={days} />
            ) : tab === 'Anmeldungen' ? (
              <SignIns people={a.data.people} days={days} trackingStarted={a.data.tracking_started_at} />
            ) : (
              b.data && <Polls people={a.data.people} data={b.data} />
            )}
          </>
        )
      )}
    </div>
  );
}
function Overview({ data, days }: { data: Data; days: number }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const firstDay = data.daily[0]?.date;
  const lastDay = data.daily.at(-1)?.date;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (chart) chart.scrollLeft = chart.scrollWidth;
  }, [days, firstDay, lastDay]);
  const ticks = data.daily.map((day, index) => ({ day, index })).filter(({ index }) => index % 7 === 0);
  if (data.daily.length > 1 && ticks.at(-1)!.index !== data.daily.length - 1) {
    if (data.daily.length - 1 - ticks.at(-1)!.index < 4) ticks.pop();
    ticks.push({ day: data.daily[data.daily.length - 1], index: data.daily.length - 1 });
  }
  const active = data.people.filter((p) => p.status === 'active');
  const seen = active.filter((p) => p.first_sign_in_at);
  const max = Math.max(1, ...data.daily.map((d) => Math.max(d.sign_ins, d.people)));
  return (
    <>
      <div className="analytics-cards">
        {[
          ['Aktive Personen', active.length],
          ['Aktive mit erfasster Anmeldung', seen.length],
          ['Aktive ohne erfasste Anmeldung', active.length - seen.length],
          ['Vorbereitet', data.people.filter((p) => p.status === 'commissioned').length],
        ].map(([l, n]) => (
          <div key={l}>
            <strong>{n}</strong>
            <span>{l}</span>
          </div>
        ))}
      </div>
      <section>
        <h2>Anmeldungen pro Tag</h2>
        <p>Anmeldungen und verschiedene Personen im ausgewählten Zeitraum.</p>
        <div
          ref={chartRef}
          className="analytics-chart-scroll"
          role="region"
          aria-label="Anmeldungen pro Tag – horizontal scrollbar"
          tabIndex={0}
        >
          <div className="analytics-chart-inner" style={{ '--chart-days': data.daily.length } as CSSProperties}>
            <div className="analytics-bars" role="img" aria-label="Tägliche Anmeldungen und verschiedene Personen">
              {data.daily.map((d) => (
                <div key={d.date} title={`${d.date}: ${d.sign_ins} Anmeldungen, ${d.people} Personen`}>
                  <span style={{ height: `${(d.sign_ins / max) * 100}%` }} />
                  <span style={{ height: `${(d.people / max) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="analytics-chart-labels" aria-hidden="true">
              <span>{firstDay}</span>
              <span>{lastDay}</span>
            </div>
            <div className="analytics-chart-ticks" aria-hidden="true">
              {ticks.map(({ day, index }) => (
                <span
                  key={day.date}
                  style={{ left: `${data.daily.length > 1 ? (index / (data.daily.length - 1)) * 100 : 0}%` }}
                  className={index === 0 ? 'first' : index === data.daily.length - 1 ? 'last' : ''}
                >
                  {day.date.slice(8, 10)}.{day.date.slice(5, 7)}.
                </span>
              ))}
            </div>
          </div>
        </div>
        <p>
          <span style={{ color: '#355fcb' }}>■</span> Anmeldungen &nbsp; <span style={{ color: '#8da8e8' }}>■</span>{' '}
          Personen · Höchstwert: {max}
        </p>
        <details>
          <summary>Tageswerte anzeigen</summary>
          <div className="analytics-scroll">
            <table>
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Anmeldungen</th>
                  <th>Personen</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{d.date}</th>
                    <td>{d.sign_ins}</td>
                    <td>{d.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </>
  );
}
type DateFilter = { from: string; until: string; presence: string };
const emptyDate = (): DateFilter => ({ from: '', until: '', presence: '' });
const berlinFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
function matchesDate(value: string | null, filter: DateFilter) {
  if (!value) return filter.presence !== 'present' && !filter.from && !filter.until;
  if (filter.presence === 'missing') return false;
  if (!filter.from && !filter.until) return true;
  const parts = berlinFormatter.formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return (!filter.from || date >= filter.from) && (!filter.until || date <= filter.until);
}
function ColumnFilter({
  title,
  active,
  reset,
  children,
  sort,
  sortKey,
  direction,
  onSort,
}: {
  title: string;
  active: boolean;
  reset: () => void;
  children: ReactNode;
  sort?: string;
  sortKey?: string;
  direction?: string;
  onSort?: (key: string, direction: 'asc' | 'desc') => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className={`analytics-column-trigger${active ? ' is-active' : ''}`}
        aria-label={`${title} filtern`}
        aria-description={active ? 'Filter aktiv' : undefined}
      >
        {title}
        <span aria-hidden="true"> {active ? '●' : '⌄'}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          positionMethod="fixed"
          sideOffset={6}
          collisionPadding={12}
          className="analytics-filter-positioner"
        >
          <Popover.Popup data-workspace="redaktion" className="analytics-column-popup">
            <div className="analytics-column-heading">
              <Popover.Title>{title} filtern</Popover.Title>
              <Popover.Close aria-label="Schließen">×</Popover.Close>
            </div>
            {children}
            {sortKey && onSort && (
              <div className="analytics-column-sort" aria-label="Sortierung">
                <button
                  type="button"
                  aria-pressed={sort === sortKey && direction === 'asc'}
                  onClick={() => onSort(sortKey, 'asc')}
                >
                  Aufsteigend
                </button>
                <button
                  type="button"
                  aria-pressed={sort === sortKey && direction === 'desc'}
                  onClick={() => onSort(sortKey, 'desc')}
                >
                  Absteigend
                </button>
              </div>
            )}
            <button type="button" className="analytics-column-clear" onClick={reset} disabled={!active}>
              Filter zurücksetzen
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
function DateFields({ value, onChange }: { value: DateFilter; onChange: (value: DateFilter) => void }) {
  return (
    <>
      <label>
        Von
        <input
          type="date"
          disabled={value.presence === 'missing'}
          value={value.from}
          onChange={(e) => onChange({ ...value, from: e.target.value })}
        />
      </label>
      <label>
        Bis
        <input
          type="date"
          disabled={value.presence === 'missing'}
          value={value.until}
          onChange={(e) => onChange({ ...value, until: e.target.value })}
        />
      </label>
      <label>
        Erfasste Anmeldung
        <select
          value={value.presence}
          onChange={(e) =>
            onChange(
              e.target.value === 'missing'
                ? { from: '', until: '', presence: 'missing' }
                : { ...value, presence: e.target.value },
            )
          }
        >
          <option value="">Alle</option>
          <option value="present">Mit Datum</option>
          <option value="missing">Ohne erfasste Anmeldung</option>
        </select>
      </label>
    </>
  );
}
function SignIns({ people, days, trackingStarted }: { people: Person[]; days: number; trackingStarted: string }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('name');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [first, setFirst] = useState<DateFilter>(emptyDate);
  const [latest, setLatest] = useState<DateFilter>(emptyDate);
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [expanded, setExpanded] = useState('');
  const dateActive = (v: DateFilter) => Boolean(v.from || v.until || v.presence);
  const anyFilter = Boolean(
    search || filter || dateActive(first) || dateActive(latest) || minimum !== '' || maximum !== '' || historyFilter,
  );
  const clearAll = () => {
    setSearch('');
    setFilter('');
    setFirst(emptyDate());
    setLatest(emptyDate());
    setMinimum('');
    setMaximum('');
    setHistoryFilter('');
  };
  const changeSort = (key: string, order: 'asc' | 'desc') => {
    setSort(key);
    setDirection(order);
  };
  const sortProps = { sort, direction, onSort: changeSort };
  const shown = people
    .filter(
      (p) =>
        p.name.toLocaleLowerCase('de').includes(search.toLocaleLowerCase('de')) &&
        (!filter || (filter === 'without' ? p.status === 'active' && !p.first_sign_in_at : p.status === filter)) &&
        matchesDate(p.first_sign_in_at, first) &&
        matchesDate(p.last_sign_in_at, latest) &&
        (minimum === '' || p.sign_in_count >= Number(minimum)) &&
        (maximum === '' || p.sign_in_count <= Number(maximum)) &&
        (!historyFilter || (historyFilter === 'with' ? p.sign_in_count > 0 : p.sign_in_count === 0)),
    )
    .sort((a, b) => {
      let order: number;
      if (sort === 'name') order = a.name.localeCompare(b.name, 'de');
      else if (sort === 'status') order = a.status.localeCompare(b.status, 'de');
      else if (sort === 'count') order = a.sign_in_count - b.sign_in_count;
      else if (sort === 'first') order = (a.first_sign_in_at || '').localeCompare(b.first_sign_in_at || '');
      else order = (a.last_sign_in_at || '').localeCompare(b.last_sign_in_at || '');
      return (direction === 'asc' ? order : -order) || a.name.localeCompare(b.name, 'de');
    });
  return (
    <section>
      <h2>Anmeldungen</h2>
      <div className="analytics-filters">
        <label>
          Person suchen
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          Status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Alle</option>
            <option value="active">Aktiv</option>
            <option value="without">Ohne erfasste Anmeldung</option>
            <option value="commissioned">Vorbereitet</option>
            <option value="disabled">Deaktiviert</option>
          </select>
        </label>
        <label>
          Sortieren nach
          <select
            value={sort}
            onChange={(e) => changeSort(e.target.value, ['count', 'latest'].includes(e.target.value) ? 'desc' : 'asc')}
          >
            <option value="name">Name</option>
            <option value="status">Status</option>
            <option value="first">Erste Anmeldung</option>
            <option value="latest">Letzte Anmeldung</option>
            <option value="count">Anzahl</option>
          </select>
        </label>
        <button className="analytics-clear-all" onClick={clearAll} disabled={!anyFilter}>
          Alle Filter zurücksetzen
        </button>
      </div>
      <div className="analytics-scroll">
        <table>
          <thead>
            <tr>
              <th aria-sort={sort === 'name' ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <ColumnFilter
                  title="Person"
                  active={!!search}
                  reset={() => setSearch('')}
                  sortKey="name"
                  {...sortProps}
                >
                  <label>
                    Person suchen
                    <input value={search} onChange={(e) => setSearch(e.target.value)} />
                  </label>
                </ColumnFilter>
              </th>
              <th aria-sort={sort === 'status' ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <ColumnFilter
                  title="Status"
                  active={!!filter}
                  reset={() => setFilter('')}
                  sortKey="status"
                  {...sortProps}
                >
                  <label>
                    Status
                    <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                      <option value="">Alle</option>
                      <option value="active">Aktiv</option>
                      <option value="without">Ohne erfasste Anmeldung</option>
                      <option value="commissioned">Vorbereitet</option>
                      <option value="disabled">Deaktiviert</option>
                    </select>
                  </label>
                </ColumnFilter>
              </th>
              <th aria-sort={sort === 'first' ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <ColumnFilter
                  title="Erste erfasste Anmeldung"
                  active={dateActive(first)}
                  reset={() => setFirst(emptyDate())}
                  sortKey="first"
                  {...sortProps}
                >
                  <DateFields value={first} onChange={setFirst} />
                </ColumnFilter>
              </th>
              <th aria-sort={sort === 'latest' ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <ColumnFilter
                  title="Letzte erfasste Anmeldung"
                  active={dateActive(latest)}
                  reset={() => setLatest(emptyDate())}
                  sortKey="latest"
                  {...sortProps}
                >
                  <DateFields value={latest} onChange={setLatest} />
                </ColumnFilter>
              </th>
              <th aria-sort={sort === 'count' ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <ColumnFilter
                  title="Im Zeitraum"
                  active={minimum !== '' || maximum !== ''}
                  reset={() => {
                    setMinimum('');
                    setMaximum('');
                  }}
                  sortKey="count"
                  {...sortProps}
                >
                  <label>
                    Mindestens
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={minimum}
                      onChange={(e) => setMinimum(e.target.value)}
                    />
                  </label>
                  <label>
                    Höchstens
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={maximum}
                      onChange={(e) => setMaximum(e.target.value)}
                    />
                  </label>
                </ColumnFilter>
              </th>
              <th>
                <ColumnFilter title="Verlauf" active={!!historyFilter} reset={() => setHistoryFilter('')}>
                  <label>
                    Anmeldungen im Zeitraum
                    <select value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)}>
                      <option value="">Alle</option>
                      <option value="with">Mit Anmeldungen</option>
                      <option value="without">Ohne Anmeldungen</option>
                    </select>
                  </label>
                </ColumnFilter>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <PersonRows
                key={`${p.user_id}-${days}`}
                p={p}
                trackingStarted={trackingStarted}
                days={days}
                expanded={expanded === p.user_id}
                toggle={() => setExpanded(expanded === p.user_id ? '' : p.user_id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p>Keine passenden Personen.</p>}
    </section>
  );
}
function PersonRows({
  p,
  days,
  expanded,
  toggle,
  trackingStarted,
}: {
  p: Person;
  days: number;
  expanded: boolean;
  toggle: () => void;
  trackingStarted: string;
}) {
  const [page, setPage] = useState(1);
  const h = useData<History>(
    `/admin/analytics/sign-ins?user_id=${encodeURIComponent(p.user_id)}&days=${days}&page=${page}`,
    expanded,
  );
  return (
    <>
      <tr>
        <th scope="row">{p.name}</th>
        <td>{labels[p.status] || p.status}</td>
        <td>
          {fmt(p.first_sign_in_at)}
          {!p.first_sign_in_at && p.created_at < trackingStarted && (
            <small> Vor Erfassung angelegt; frühere Anmeldung unbekannt</small>
          )}
        </td>
        <td>{fmt(p.last_sign_in_at)}</td>
        <td>{p.sign_in_count}</td>
        <td>
          <button
            aria-expanded={expanded}
            onClick={() => {
              setPage(1);
              toggle();
            }}
          >
            {expanded ? 'Schließen' : 'Verlauf'}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={6}>
            {h.isPending ? (
              <Loading />
            ) : h.error ? (
              <Failure error={h.error} />
            ) : (
              <>
                {h.data?.timestamps.length ? (
                  <ul>
                    {h.data.timestamps.map((t, i) => (
                      <li key={`${t}-${i}`}>{fmt(t)}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Keine erfassten Anmeldungen in diesem Zeitraum.</p>
                )}
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Zurück
                </button>{' '}
                Seite {page}{' '}
                <button disabled={!h.data?.has_more} onClick={() => setPage(page + 1)}>
                  Weiter
                </button>
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
function VoteState({ state }: { state: 'voted' | 'outstanding' | 'unavailable' }) {
  const Icon = state === 'voted' ? CircleCheck : state === 'outstanding' ? Clock : CircleMinus;
  return (
    <span className={`analytics-vote-state analytics-vote-state--${state}`}>
      <Icon aria-hidden="true" size={16} />
      {{ voted: 'Abgestimmt', outstanding: 'Ausstehend', unavailable: 'Nicht verfügbar' }[state]}
    </span>
  );
}
function Polls({ people, data }: { people: Person[]; data: Participation }) {
  const [person, setPerson] = useState('');
  const [poll, setPoll] = useState('');
  const [part, setParticipation] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState('');
  const [mobilePerson, setMobilePerson] = useState('');
  const votes = new Map(data.votes.map((v) => [`${v.user_id}:${v.poll_id}`, v]));
  const active = people.filter((p) => p.status === 'active');
  const polls = data.polls.filter(
    (p) =>
      p.name.toLocaleLowerCase('de').includes(poll.toLocaleLowerCase('de')) &&
      (!status || (status === 'hidden' ? p.hidden : p.status === status)),
  );
  const state = (p: Person, x: Poll) =>
    votes.has(`${p.user_id}:${x.id}`)
      ? 'voted'
      : p.status !== 'active' || x.hidden || x.status !== 'open'
        ? 'unavailable'
        : 'outstanding';
  const shown = people.filter(
    (p) =>
      p.name.toLocaleLowerCase('de').includes(person.toLocaleLowerCase('de')) &&
      (!part || polls.some((x) => state(p, x) === part)),
  );
  const chosen = data.polls.find((p) => p.id === selected);
  return (
    <section>
      <h2>Abstimmungen</h2>
      <p>
        Die Quote verwendet aktive Personen als Grundlage. Stimmen nicht aktiver Personen bleiben sichtbar, zählen aber
        nicht zur Quote.
      </p>
      <div className="analytics-filters">
        <label>
          Person suchen
          <input value={person} onChange={(e) => setPerson(e.target.value)} />
        </label>
        <label>
          Abstimmung suchen
          <input value={poll} onChange={(e) => setPoll(e.target.value)} />
        </label>
        <label>
          Teilnahme
          <select value={part} onChange={(e) => setParticipation(e.target.value)}>
            <option value="">Alle</option>
            <option value="voted">Abgestimmt</option>
            <option value="outstanding">Ausstehend</option>
            <option value="unavailable">Nicht verfügbar</option>
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Alle</option>
            <option value="open">Offen</option>
            <option value="expired">Abgelaufen</option>
            <option value="closed">Beendet</option>
            <option value="hidden">Ausgeblendet</option>
          </select>
        </label>
      </div>
      {chosen && (
        <div className="analytics-detail">
          <button onClick={() => setSelected('')}>Schließen</button>
          <h3>{chosen.name}</h3>
          <p>
            {labels[chosen.status]}
            {chosen.hidden ? ' · Ausgeblendet' : ''}
          </p>
          <Link to={`/redaktion/sammlungen/${chosen.id}#stimmprotokoll`}>Zum namentlichen Stimmprotokoll →</Link>
          <h4>Abgestimmt</h4>
          <ul>
            {people
              .filter((p) => votes.has(`${p.user_id}:${chosen.id}`))
              .map((p) => (
                <li key={p.user_id}>
                  {p.name}
                  {p.status !== 'active' && ` · ${labels[p.status]}`} · zuletzt{' '}
                  {fmt(votes.get(`${p.user_id}:${chosen.id}`)!.last_voted_at)}
                </li>
              ))}
          </ul>
          <h4>
            {chosen.hidden || chosen.status !== 'open' ? 'Ohne Stimme (Abstimmung nicht verfügbar)' : 'Ausstehend'}
          </h4>
          <p>
            {active
              .filter((p) => !votes.has(`${p.user_id}:${chosen.id}`))
              .map((p) => p.name)
              .join(', ') || 'Niemand'}
          </p>
        </div>
      )}
      <div className="analytics-mobile-person">
        <label>
          Person auswählen
          <select value={mobilePerson} onChange={(e) => setMobilePerson(e.target.value)}>
            <option value="">Person wählen</option>
            {shown.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {shown
          .filter((p) => p.user_id === mobilePerson)
          .map((p) => (
            <div key={p.user_id}>
              <p>
                {labels[p.status]} ·{' '}
                {p.status === 'active'
                  ? `${polls.filter((x) => state(p, x) === 'voted').length}/${polls.length} Teilnahmen`
                  : 'Keine aktive Teilnahme'}
              </p>
              <ul>
                {polls.map((x) => (
                  <li key={x.id}>
                    <button onClick={() => setSelected(x.id)}>{x.name}</button>
                    <span>
                      <VoteState state={state(p, x)} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
      <div className="analytics-scroll analytics-desktop-matrix">
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th>Teilnahmen</th>
              {polls.map((p) => (
                <th key={p.id}>
                  <button onClick={() => setSelected(p.id)}>{p.name}</button>
                  <small>
                    {labels[p.status]}
                    {p.hidden ? ' · Ausgeblendet' : ''}
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.user_id}>
                <th scope="row">
                  {p.name}
                  <small>{labels[p.status]}</small>
                </th>
                <td>
                  {p.status === 'active'
                    ? `${polls.filter((x) => state(p, x) === 'voted').length}/${polls.length}`
                    : '–'}
                </td>
                {polls.map((x) => (
                  <td key={x.id}>
                    <VoteState state={state(p, x)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Aktive Teilnahmen</th>
              <td>–</td>
              {polls.map((x) => (
                <td key={x.id}>
                  {active.filter((p) => state(p, x) === 'voted').length}/{active.length}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {!polls.length && <p>Keine passenden veröffentlichten Abstimmungen.</p>}
      {!shown.length && <p>Keine passenden Personen.</p>}
    </section>
  );
}
