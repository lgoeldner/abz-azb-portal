import type { components } from './generated/api';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronUp, Clock, Minus, Search, X } from 'lucide-react';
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
      <PageHead title="Statistiken" />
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
// A round step that covers the peak in four gridlines.
function axis(peak: number) {
  const raw = Math.max(peak, 4) / 4;
  const step = raw > 5 ? Math.ceil(raw / 5) * 5 : Math.ceil(raw);
  return [4, 3, 2, 1, 0].map((i) => i * step);
}
const shortDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
function Overview({ data, days }: { data: Data; days: number }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const firstDay = data.daily[0]?.date;
  const lastDay = data.daily.at(-1)?.date;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (chart) chart.scrollLeft = chart.scrollWidth;
  }, [days, firstDay, lastDay]);
  const count = data.daily.length;
  const every = count <= 7 ? 1 : count <= 30 ? 7 : 14;
  // Counted back from today, so the newest day is always labelled.
  const ticks = data.daily
    .map((day, index) => ({ day, index }))
    .filter(({ index }) => (count - 1 - index) % every === 0);
  const active = data.people.filter((p) => p.status === 'active');
  const missing = active.filter((p) => !p.first_sign_in_at);
  const seen = active.length - missing.length;
  const prepared = data.people.filter((p) => p.status === 'commissioned').length;
  const total = data.daily.reduce((sum, d) => sum + d.sign_ins, 0);
  const average = count ? Math.round(data.daily.reduce((sum, d) => sum + d.people, 0) / count) : 0;
  const scale = axis(Math.max(0, ...data.daily.map((d) => d.sign_ins)));
  const max = scale[0];
  const day = hovered === null ? undefined : data.daily[hovered];
  return (
    <>
      <div className="analytics-summary">
        <div className="analytics-reach">
          <p>
            <strong>{seen}</strong> von {active.length} aktiven Personen waren schon angemeldet
          </p>
          <span className="analytics-meter" aria-hidden="true">
            <span style={{ width: `${active.length ? (seen / active.length) * 100 : 0}%` }} />
          </span>
        </div>
        <dl>
          {[
            ['Aktive Personen', active.length],
            [`Anmeldungen in ${days} Tagen`, total],
            ['Personen pro Tag im Schnitt', average],
            ['Vorbereitet', prepared],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <section>
        <div className="analytics-heading">
          <h2>Anmeldungen pro Tag</h2>
          <p className="analytics-legend">
            <span className="analytics-key analytics-key--sign-ins">Anmeldungen</span>
            <span className="analytics-key analytics-key--people">Personen</span>
          </p>
        </div>
        <p className="analytics-readout">
          {day
            ? `${shortDate(day.date)}: ${day.sign_ins} Anmeldungen von ${day.people} Personen`
            : 'Einen Tag antippen oder überfahren zeigt die Werte.'}
        </p>
        <div className="analytics-chart">
          <div className="analytics-axis" aria-hidden="true">
            {scale.map((v) => (
              <span key={v} style={{ top: `${100 - (v / max) * 100}%` }}>
                {v}
              </span>
            ))}
          </div>
          <div
            ref={chartRef}
            className="analytics-chart-scroll"
            role="region"
            aria-label="Anmeldungen pro Tag – horizontal scrollbar"
            tabIndex={0}
          >
            <div className="analytics-chart-inner" style={{ '--chart-days': count } as CSSProperties}>
              <div className="analytics-bars" role="img" aria-label="Tägliche Anmeldungen und verschiedene Personen">
                {data.daily.map((d, i) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.sign_ins} Anmeldungen, ${d.people} Personen`}
                    onPointerEnter={() => setHovered(i)}
                    onPointerLeave={() => setHovered(null)}
                  >
                    <span style={{ height: `${(d.sign_ins / max) * 100}%` }} />
                    <span style={{ height: `${(d.people / max) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="analytics-chart-ticks" aria-hidden="true">
                {ticks.map(({ day: d, index }) => (
                  <span
                    key={d.date}
                    // The outer labels sit flush so they never widen the scroll area.
                    style={{ left: `${index === count - 1 ? 100 : index === 0 ? 0 : ((index + 0.5) / count) * 100}%` }}
                    className={index === count - 1 ? 'last' : index === 0 ? 'first' : ''}
                  >
                    {shortDate(d.date)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        <details>
          <summary>Tageswerte als Tabelle</summary>
          <div className="analytics-scroll">
            <table className="analytics-numbers">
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
                    <th scope="row">{shortDate(d.date)}</th>
                    <td>{d.sign_ins}</td>
                    <td>{d.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section>
        <div className="analytics-heading">
          <h2>Noch nie angemeldet</h2>
          <p>
            {missing.length} von {active.length} aktiven Personen
          </p>
        </div>
        {missing.length ? (
          <ul className="analytics-names">
            {missing.map((p) => (
              <li key={p.user_id}>{p.name}</li>
            ))}
          </ul>
        ) : (
          <p>Alle aktiven Personen waren schon angemeldet.</p>
        )}
      </section>
    </>
  );
}
const day = (v: string) => new Date(v).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium' });
const has = (name: string, search: string) =>
  name.toLocaleLowerCase('de').includes(search.trim().toLocaleLowerCase('de'));
function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="analytics-search">
      <Search aria-hidden="true" size={16} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Chips({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [value: string, label: string, count: number][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="analytics-chips" role="group" aria-label={label}>
      {options.map(([v, text, count]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {text} <span>{count}</span>
        </button>
      ))}
    </div>
  );
}
const groups: [string, string, (p: Person) => boolean][] = [
  ['', 'Alle', () => true],
  ['never', 'Nie angemeldet', (p) => p.status === 'active' && !p.first_sign_in_at],
  ['quiet', 'Nicht im Zeitraum', (p) => p.status === 'active' && !p.sign_in_count],
  ['commissioned', 'Vorbereitet', (p) => p.status === 'commissioned'],
  ['disabled', 'Deaktiviert', (p) => p.status === 'disabled'],
];
const columns = [
  ['name', 'Person'],
  ['status', 'Status'],
  ['first', 'Erste erfasste Anmeldung'],
  ['latest', 'Letzte erfasste Anmeldung'],
  ['count', 'Im Zeitraum'],
] as const;
type SortKey = (typeof columns)[number][0];
function compare(key: SortKey, a: Person, b: Person) {
  if (key === 'name') return a.name.localeCompare(b.name, 'de');
  if (key === 'status') return a.status.localeCompare(b.status, 'de');
  if (key === 'count') return a.sign_in_count - b.sign_in_count;
  const field = key === 'first' ? 'first_sign_in_at' : 'last_sign_in_at';
  return (a[field] || '').localeCompare(b[field] || '');
}
function SignIns({ people, days, trackingStarted }: { people: Person[]; days: number; trackingStarted: string }) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState<SortKey>('name');
  const [ascending, setAscending] = useState(true);
  const [expanded, setExpanded] = useState('');
  const matching = people.filter((p) => has(p.name, search));
  const member = groups.find(([key]) => key === group)![2];
  const shown = matching
    .filter(member)
    .sort((a, b) => (ascending ? 1 : -1) * compare(sort, a, b) || a.name.localeCompare(b.name, 'de'));
  const sortBy = (key: SortKey) => {
    // Numbers and recency are most useful largest first.
    setAscending(sort === key ? !ascending : key !== 'count' && key !== 'latest');
    setSort(key);
  };
  return (
    <section>
      <h2 className="sr-only">Anmeldungen</h2>
      <div className="analytics-filters">
        <SearchField label="Person suchen" value={search} onChange={setSearch} />
        <Chips
          label="Personen filtern"
          value={group}
          onChange={setGroup}
          options={groups.map(([key, text, test]) => [key, text, matching.filter(test).length])}
        />
      </div>
      <div className="analytics-scroll analytics-people-scroll">
        <table className="analytics-people">
          <thead>
            <tr>
              {columns.map(([key, title]) => (
                <th key={key} aria-sort={sort === key ? (ascending ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="analytics-sort" onClick={() => sortBy(key)}>
                    {title}
                    {sort === key &&
                      (ascending ? (
                        <ChevronUp aria-hidden="true" size={14} />
                      ) : (
                        <ChevronDown aria-hidden="true" size={14} />
                      ))}
                  </button>
                </th>
              ))}
              <th>
                <span className="sr-only">Verlauf</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <PersonRows
                key={`${p.user_id}-${days}`}
                p={p}
                days={days}
                expanded={expanded === p.user_id}
                toggle={() => setExpanded(expanded === p.user_id ? '' : p.user_id)}
              />
            ))}
          </tbody>
        </table>
        {!shown.length && <p>Keine passenden Personen.</p>}
        {shown.some((p) => !p.first_sign_in_at && p.created_at < trackingStarted) && (
          <p className="analytics-note">
            Erfasst wird seit {day(trackingStarted)}. Bei älteren Konten ist eine frühere Anmeldung unbekannt.
          </p>
        )}
      </div>
    </section>
  );
}
function PersonRows({ p, days, expanded, toggle }: { p: Person; days: number; expanded: boolean; toggle: () => void }) {
  const [page, setPage] = useState(1);
  const h = useData<History>(
    `/admin/analytics/sign-ins?user_id=${encodeURIComponent(p.user_id)}&days=${days}&page=${page}`,
    expanded,
  );
  return (
    <>
      <tr>
        <th scope="row">{p.name}</th>
        <td>
          <span className={`analytics-status analytics-status--${p.status}`}>{labels[p.status] || p.status}</span>
        </td>
        <td>{fmt(p.first_sign_in_at)}</td>
        <td>{fmt(p.last_sign_in_at)}</td>
        <td>{p.sign_in_count}</td>
        <td>
          <button
            className="analytics-history"
            aria-expanded={expanded}
            onClick={() => {
              setPage(1);
              toggle();
            }}
          >
            {expanded ? 'Schließen' : 'Verlauf'}
            {expanded ? <ChevronUp aria-hidden="true" size={14} /> : <ChevronDown aria-hidden="true" size={14} />}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="analytics-history-row">
          <td colSpan={6}>
            {h.isPending ? (
              <Loading />
            ) : h.error ? (
              <Failure error={h.error} />
            ) : (
              <>
                {h.data?.timestamps.length ? (
                  <ul className="analytics-names">
                    {h.data.timestamps.map((t, i) => (
                      <li key={`${t}-${i}`}>{fmt(t)}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Keine erfassten Anmeldungen in diesem Zeitraum.</p>
                )}
                {(page > 1 || h.data?.has_more) && (
                  <p className="analytics-pager">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                      Zurück
                    </button>
                    <span>Seite {page}</span>
                    <button disabled={!h.data?.has_more} onClick={() => setPage(page + 1)}>
                      Weiter
                    </button>
                  </p>
                )}
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
const voteStates = {
  voted: ['Abgestimmt', Check],
  outstanding: ['Ausstehend', Clock],
  unavailable: ['Nicht verfügbar', Minus],
} as const;
function VoteState({ state, compact }: { state: keyof typeof voteStates; compact?: boolean }) {
  const [label, Icon] = voteStates[state];
  return (
    <span className={`analytics-vote-state analytics-vote-state--${state}`} title={compact ? label : undefined}>
      <Icon aria-hidden="true" size={16} />
      <span className={compact ? 'sr-only' : undefined}>{label}</span>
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
  const inStatus = (x: Poll, value: string) => !value || (value === 'hidden' ? x.hidden : x.status === value);
  const named = data.polls.filter((x) => has(x.name, poll));
  const polls = named.filter((x) => inStatus(x, status));
  const state = (p: Person, x: Poll) =>
    votes.has(`${p.user_id}:${x.id}`)
      ? 'voted'
      : p.status !== 'active' || x.hidden || x.status !== 'open'
        ? 'unavailable'
        : 'outstanding';
  const found = people.filter((p) => has(p.name, person));
  const inPart = (p: Person, value: string) => !value || polls.some((x) => state(p, x) === value);
  const shown = found.filter((p) => inPart(p, part));
  const chosen = data.polls.find((p) => p.id === selected);
  const pollState = (x: Poll) => `${labels[x.status]}${x.hidden ? ' · Ausgeblendet' : ''}`;
  const voters = (x: Poll) => active.filter((p) => votes.has(`${p.user_id}:${x.id}`)).length;
  return (
    <>
      <section>
        <div className="analytics-heading">
          <h2>Beteiligung je Abstimmung</h2>
          <p>Anteil von {active.length} aktiven Personen</p>
        </div>
        <div className="analytics-filters">
          <SearchField label="Abstimmung suchen" value={poll} onChange={setPoll} />
          <Chips
            label="Abstimmungen filtern"
            value={status}
            onChange={setStatus}
            options={(
              [
                ['', 'Alle'],
                ['open', 'Offen'],
                ['expired', 'Abgelaufen'],
                ['closed', 'Beendet'],
                ['hidden', 'Ausgeblendet'],
              ] as const
            )
              .map(([v, text]): [string, string, number] => [v, text, named.filter((x) => inStatus(x, v)).length])
              .filter(([v, , count]) => !v || count || status === v)}
          />
        </div>
        <ul className="analytics-polls">
          {polls.map((x) => (
            <li key={x.id}>
              <button onClick={() => setSelected(x.id)}>
                <span>
                  {x.name}
                  <small>{pollState(x)}</small>
                </span>
                <span className="analytics-meter" aria-hidden="true">
                  <span style={{ width: `${active.length ? (voters(x) / active.length) * 100 : 0}%` }} />
                </span>
                <span className="analytics-ratio">
                  {voters(x)}/{active.length}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!polls.length && <p>Keine passenden veröffentlichten Abstimmungen.</p>}
      </section>
      <section>
        <div className="analytics-heading">
          <h2>Wer hat abgestimmt?</h2>
          <p className="analytics-legend">
            {(Object.keys(voteStates) as (keyof typeof voteStates)[]).map((key) => (
              <VoteState key={key} state={key} />
            ))}
          </p>
        </div>
        <div className="analytics-filters analytics-desktop-matrix">
          <SearchField label="Person suchen" value={person} onChange={setPerson} />
          <Chips
            label="Teilnahme filtern"
            value={part}
            onChange={setParticipation}
            options={(
              [
                ['', 'Alle'],
                ['outstanding', 'Stimme fehlt'],
                ['voted', 'Hat abgestimmt'],
              ] as const
            ).map(([v, text]) => [v, text, found.filter((p) => inPart(p, v)).length])}
          />
        </div>
        <div className="analytics-mobile-person">
          <label>
            Person auswählen
            <select value={mobilePerson} onChange={(e) => setMobilePerson(e.target.value)}>
              <option value="">Person wählen</option>
              {people.map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {people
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
                      <VoteState state={state(p, x)} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
        <div className="analytics-scroll analytics-desktop-matrix">
          <table className="analytics-matrix">
            <thead>
              <tr>
                <th>Person</th>
                <th>Gesamt</th>
                {polls.map((p) => (
                  <th key={p.id}>
                    <button title={p.name} onClick={() => setSelected(p.id)}>
                      {p.name}
                    </button>
                  </th>
                ))}
                <td />
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.user_id}>
                  <th scope="row">
                    {p.name}
                    {p.status !== 'active' && <small>{labels[p.status]}</small>}
                  </th>
                  <td>
                    {p.status === 'active'
                      ? `${polls.filter((x) => state(p, x) === 'voted').length}/${polls.length}`
                      : '–'}
                  </td>
                  {polls.map((x) => (
                    <td key={x.id}>
                      <VoteState compact state={state(p, x)} />
                    </td>
                  ))}
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Aktive Teilnahmen</th>
                <td>–</td>
                {polls.map((x) => (
                  <td key={x.id}>
                    {voters(x)}/{active.length}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {!shown.length && <p>Keine passenden Personen.</p>}
      </section>
      <Dialog.Root open={!!chosen} onOpenChange={(open) => !open && setSelected('')}>
        <Dialog.Portal>
          <Dialog.Backdrop className="analytics-backdrop" />
          {chosen && (
            <Dialog.Popup data-workspace="redaktion" className="analytics analytics-detail">
              <div className="analytics-column-heading">
                <Dialog.Title>{chosen.name}</Dialog.Title>
                <Dialog.Close aria-label="Schließen">
                  <X aria-hidden="true" size={20} />
                </Dialog.Close>
              </div>
              <p>{pollState(chosen)}</p>
              <Link to={`/redaktion/sammlungen/${chosen.id}#stimmprotokoll`}>Zum namentlichen Stimmprotokoll →</Link>
              <h3>
                {chosen.hidden || chosen.status !== 'open' ? 'Ohne Stimme (Abstimmung nicht verfügbar)' : 'Ausstehend'}
              </h3>
              <ul className="analytics-names">
                {active
                  .filter((p) => !votes.has(`${p.user_id}:${chosen.id}`))
                  .map((p) => (
                    <li key={p.user_id}>{p.name}</li>
                  ))}
              </ul>
              {voters(chosen) === active.length && <p>Niemand</p>}
              <h3>Abgestimmt</h3>
              <ul className="analytics-voted">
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
            </Dialog.Popup>
          )}
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
