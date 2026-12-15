import type { components } from './generated/api';
import { useState } from 'react';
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
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : '–');
export function AnalyticsAdmin() {
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState('Übersicht');
  const a = useData<Data>(`/admin/analytics?days=${days}`);
  const b = useData<Participation>('/admin/analytics/participation');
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
      {a.isPending || b.isPending ? (
        <Loading />
      ) : a.error || b.error ? (
        <Failure error={(a.error || b.error)!} />
      ) : (
        a.data &&
        b.data && (
          <>
            <p className="analytics-note">
              Anmeldungen werden seit {fmt(a.data.tracking_started_at)} erfasst. Eine fehlende Aufzeichnung belegt keine
              Inaktivität vor diesem Zeitpunkt. Vorbereitete Personen können sich noch nicht anmelden.
            </p>
            {tab === 'Übersicht' ? (
              <Overview data={a.data} participation={b.data} />
            ) : tab === 'Anmeldungen' ? (
              <SignIns people={a.data.people} days={days} trackingStarted={a.data.tracking_started_at} />
            ) : (
              <Polls people={a.data.people} data={b.data} />
            )}
          </>
        )
      )}
    </div>
  );
}
function Overview({ data, participation }: { data: Data; participation: Participation }) {
  const active = data.people.filter((p) => p.status === 'active');
  const seen = active.filter((p) => p.first_sign_in_at);
  const votes = new Set(participation.votes.map((v) => `${v.user_id}:${v.poll_id}`));
  const ranked = participation.polls
    .map((p) => ({ ...p, count: active.filter((x) => votes.has(`${x.user_id}:${p.id}`)).length }))
    .sort((a, b) => b.count - a.count);
  const total = ranked.reduce((n, p) => n + p.count, 0);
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
        <div className="analytics-bars" role="img" aria-label="Tägliche Anmeldungen und verschiedene Personen">
          {data.daily.map((d) => (
            <div key={d.date} title={`${d.date}: ${d.sign_ins} Anmeldungen, ${d.people} Personen`}>
              <span style={{ height: `${(d.sign_ins / max) * 100}%` }} />
              <span style={{ height: `${(d.people / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="analytics-chart-labels">
          <span>{data.daily[0]?.date}</span>
          <span>{data.daily.at(-1)?.date}</span>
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
      <section>
        <h2>Beteiligung an Abstimmungen</h2>
        <p>
          <strong>{pct(total, active.length * ranked.length)}</strong> der möglichen Teilnahmen aktiver Personen ·{' '}
          {total} von {active.length * ranked.length}
        </p>
        {ranked.length ? (
          <ol>
            {ranked.map((p) => (
              <li className="analytics-rank" key={p.id}>
                <span>
                  {p.name} · {labels[p.status]}
                  {p.hidden ? ' · Ausgeblendet' : ''}
                </span>
                <strong>
                  {p.count}/{active.length} · {pct(p.count, active.length)}
                </strong>
              </li>
            ))}
          </ol>
        ) : (
          <p>Noch keine veröffentlichten Abstimmungen.</p>
        )}
      </section>
    </>
  );
}
function SignIns({ people, days, trackingStarted }: { people: Person[]; days: number; trackingStarted: string }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('name');
  const [expanded, setExpanded] = useState('');
  const shown = people
    .filter(
      (p) =>
        p.name.toLocaleLowerCase('de').includes(search.toLocaleLowerCase('de')) &&
        (!filter || (filter === 'without' ? p.status === 'active' && !p.first_sign_in_at : p.status === filter)),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'de')
        : sort === 'count'
          ? b.sign_in_count - a.sign_in_count
          : sort === 'status'
            ? a.status.localeCompare(b.status)
            : sort === 'first'
              ? (a.first_sign_in_at || '').localeCompare(b.first_sign_in_at || '')
              : (b.last_sign_in_at || '').localeCompare(a.last_sign_in_at || ''),
    );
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
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Name</option>
            <option value="status">Status</option>
            <option value="first">Erste Anmeldung</option>
            <option value="latest">Letzte Anmeldung</option>
            <option value="count">Anzahl</option>
          </select>
        </label>
      </div>
      <div className="analytics-scroll">
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th>Status</th>
              <th>Erste erfasste Anmeldung</th>
              <th>Letzte erfasste Anmeldung</th>
              <th>Im Zeitraum</th>
              <th>Verlauf</th>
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
                      {{ voted: 'Abgestimmt', outstanding: 'Ausstehend', unavailable: 'Nicht verfügbar' }[state(p, x)]}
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
                    {{ voted: 'Abgestimmt', outstanding: 'Ausstehend', unavailable: 'Nicht verfügbar' }[state(p, x)]}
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
