/* The poll editor (design-drafts/polls.js openEditor, family 'ballot'): new polls and drafts. The question, a
   description, the kind (people, proposals, words) with its settings, an optional end with reminders, whether
   people vote more than once, and (admins) who manages it. Sichern keeps a draft, Veröffentlichen opens it. */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, json, type Category } from '../../api';
import { useSession } from '../session';
import { ActionRows } from '../chrome/ActionRows';
import { Pill, Seg, Switch } from '../chrome/controls';
import { Sheet, shake, useModal, useOverlays } from '../chrome/overlays';
import { PeoplePicker } from '../chrome/PeoplePicker';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';
import {
  KINDS,
  atLocal,
  isoDate,
  managersLabel,
  managersOf,
  setManagers,
  useRefreshPolls,
  useTeam,
  type PollKind,
} from './pollModel';

type Ov = ReturnType<typeof useOverlays>;
export const openPollEditor = (ov: Ov, c: Category | null) => ov.show(<PollEditor c={c} />, { tall: true });

const Minus = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="var(--red)" />
    <path d="M7.5 12h9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);
const PlusFill = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="var(--blue)" />
    <path d="M12 7.5v9M7.5 12h9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="row f-row">
      <span className="f-k">{label}</span>
      <span className="f-stepper">
        <button type="button" aria-label="Weniger" disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <span className="f-step-n">{value}</span>
        <button type="button" aria-label="Mehr" disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </span>
    </div>
  );
}

// Text fields grow with their text
const fit = (el: HTMLTextAreaElement | null) => {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};

function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`row f-row${disabled ? ' locked' : ''}`}>
      <span className="f-k">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}

function PollEditor({ c }: { c: Category | null }) {
  const { user } = useSession();
  const ov = useOverlays();
  const { close } = useModal();
  const refresh = useRefreshPolls();
  const admin = user.role === 'admin';
  const team = useTeam(admin);
  const roster = useQuery({ queryKey: ['/roster'], queryFn: () => api<{ id: string; name: string }[]>('/roster') });
  const isNew = !c;
  // now: when the sheet opened (dates are checked against it)
  const [now] = useState(() => Date.now());
  const start = c?.closes_at ? new Date(c.closes_at) : new Date(now + 14 * 864e5);
  const [name, setName] = useState(c?.name ?? '');
  const [desc, setDesc] = useState(c?.description ?? '');
  const [kind, setKind] = useState<PollKind>((c?.kind as PollKind) ?? 'proposal');
  const [options, setOptions] = useState<string[]>(() => {
    const o = c && c.kind === 'proposal' ? c.options.map((x) => x.label) : [];
    return o.length >= 2 ? o : [...o, '', ''].slice(0, Math.max(2, o.length));
  });
  const [allPeople, setAllPeople] = useState(c ? c.all_people || c.kind !== 'person' : true);
  const [people, setPeople] = useState<Set<string>>(
    () =>
      new Set(c && c.kind === 'person' && !c.all_people ? c.options.map((o) => o.user_id ?? '').filter(Boolean) : []),
  );
  const [selfVote, setSelfVote] = useState(c?.allow_self_vote ?? false);
  const [max, setMax] = useState(c?.max_choices ?? 1);
  const [bounded, setBounded] = useState(c ? !c.ongoing : true);
  const [date, setDate] = useState(isoDate(start));
  const [time, setTime] = useState(
    c?.closes_at
      ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
      : '18:00',
  );
  const [reminders, setReminders] = useState(c?.email_reminders ?? false);
  const [repeatable, setRepeatable] = useState(c?.repeatable ?? false);
  const [managers, setMgrs] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const sc = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);
  const optRefs = useRef<(HTMLInputElement | null)[]>([]);
  const focusOpt = useRef<number | null>(null);
  useScrollFade(sc, {}, [kind, options.length, allPeople, bounded]);
  useEffect(() => {
    if (!isNew) return;
    const t = setTimeout(() => nameRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, [isNew]);
  useEffect(() => {
    if (focusOpt.current == null) return;
    optRefs.current[focusOpt.current]?.focus();
    focusOpt.current = null;
  });
  const mgrs = managers ?? new Set(c ? managersOf(team.data, c.id).map((u) => u.id) : []);

  const filled = options.map((x) => x.trim()).filter(Boolean);
  const endAt = atLocal(date, time);
  const valid =
    !!name.trim() &&
    (kind !== 'proposal' ||
      (filled.length >= 2 && new Set(filled.map((x) => x.toLowerCase())).size === filled.length)) &&
    (kind !== 'person' || allPeople || people.size >= 2) &&
    (!bounded || endAt.getTime() > now);
  const maxFor = kind === 'proposal' ? Math.max(1, filled.length) : kind === 'person' ? 20 : 10;

  const payload = () => {
    const names = new Map((roster.data ?? []).map((p) => [p.id, p.name]));
    return {
      name: name.trim(),
      description: desc.trim(),
      kind,
      options:
        kind === 'proposal'
          ? filled.map((label) => ({ label }))
          : kind === 'person' && !allPeople
            ? [...people].map((id) => ({ label: names.get(id) ?? '', user_id: id }))
            : [],
      all_people: kind === 'person' && allPeople,
      allow_self_vote: kind === 'person' && selfVote,
      max_choices: Math.min(max, maxFor),
      ongoing: !bounded,
      closes_at: bounded ? endAt.toISOString() : null,
      email_reminders: bounded && reminders,
      repeatable,
    };
  };
  const save = async (andOpen: boolean) => {
    const body = payload();
    const saved = c
      ? await api<Category>(
          `/categories/${c.id}`,
          json('PATCH', { ...body, version: c.version, repeatable: undefined, ongoing: undefined }),
        )
      : await api<Category>('/categories', json('POST', body));
    if (admin && managers && team.data) await setManagers(team.data, saved.id, managers);
    if (andOpen) await api(`/categories/${saved.id}/status`, json('POST', { status: 'open', version: saved.version }));
    refresh(saved.id);
  };
  const act = async (andOpen: boolean, root?: HTMLElement | null) => {
    if (busy) return;
    if (andOpen ? !valid : !name.trim()) {
      shake(root ?? sc.current?.closest('.sheet') ?? null);
      if (!name.trim()) nameRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await save(andOpen);
      close();
      ov.toast(andOpen ? 'Umfrage veröffentlicht' : isNew ? 'Unter Entwürfe gesichert' : 'Entwurf gesichert');
    } catch (e) {
      ov.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const deleteDraft = async () => {
    if (
      !c ||
      !(await ov.confirm({
        title: 'Entwurf löschen?',
        text: `„${c.name}“ wird endgültig gelöscht.`,
        ok: 'Löschen',
        destructive: true,
      }))
    )
      return;
    try {
      await api(`/categories/${c.id}`, json('DELETE', { version: c.version }));
      close();
      refresh(c.id);
      ov.toast('Entwurf gelöscht');
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };

  const kindPart = () => {
    if (kind === 'proposal')
      return (
        <>
          <div className="grp f-opts">
            {options.map((o, i) => (
              <div className="row f-opt" key={i}>
                <button
                  type="button"
                  className="f-opt-rm hit"
                  aria-label="Vorschlag entfernen"
                  onClick={() => {
                    const n = options.filter((_, k) => k !== i);
                    while (n.length < 2) n.push('');
                    setOptions(n);
                  }}
                >
                  <Minus />
                </button>
                <input
                  className="f-in"
                  type="text"
                  value={o}
                  placeholder={`Vorschlag ${i + 1}`}
                  aria-label={`Vorschlag ${i + 1}`}
                  ref={(el) => {
                    optRefs.current[i] = el;
                  }}
                  onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (i === options.length - 1) {
                      focusOpt.current = i + 1;
                      setOptions([...options, '']);
                    } else optRefs.current[i + 1]?.focus();
                  }}
                />
              </div>
            ))}
            <button
              type="button"
              className="row f-opt f-add"
              onClick={() => {
                focusOpt.current = options.length;
                setOptions([...options, '']);
              }}
            >
              <PlusFill />
              <span>Vorschlag hinzufügen</span>
            </button>
          </div>
          <div className="grp">
            <Stepper label="Antworten" value={Math.min(max, maxFor)} min={1} max={maxFor} onChange={setMax} />
          </div>
          <p className="f-note">
            {Math.min(max, maxFor) === 1
              ? 'Jede Person wählt einen Vorschlag.'
              : `Jede Person wählt bis zu ${Math.min(max, maxFor)} Vorschläge.`}
          </p>
        </>
      );
    if (kind === 'person')
      return (
        <>
          <div className="grp">
            <SwitchRow label="Ganzer Jahrgang" checked={allPeople} onChange={setAllPeople} />
            {!allPeople && (
              <button
                type="button"
                className="row f-row"
                onClick={() =>
                  ov.show(
                    <PeoplePicker
                      title="Zur Wahl"
                      note="Nur diese Personen stehen zur Wahl."
                      people={roster.data ?? []}
                      selected={people}
                      cta="Fertig"
                      onDone={setPeople}
                    />,
                    { tall: true },
                  )
                }
              >
                <span className="f-k">Zur Wahl</span>
                <span className={`f-v${people.size ? '' : ' none'}`}>
                  {people.size ? `${people.size} Personen` : 'Auswählen'}
                </span>
                <Icon.chevRight />
              </button>
            )}
            <SwitchRow label="Sich selbst wählen" checked={selfVote} onChange={setSelfVote} />
            <Stepper label="Stimmen" value={max} min={1} max={20} onChange={setMax} />
          </div>
          <p className="f-note">
            {allPeople
              ? 'Alle, die beim Veröffentlichen zum Jahrgang gehören, stehen zur Wahl.'
              : 'Nur die ausgewählten Personen stehen zur Wahl.'}{' '}
            {max === 1 ? 'Jede Person hat eine Stimme.' : `Jede Person hat bis zu ${max} Stimmen.`}
          </p>
        </>
      );
    return (
      <>
        <div className="grp">
          <Stepper label="Wörter" value={max} min={1} max={10} onChange={setMax} />
        </div>
        <p className="f-note">
          Jede Person schreibt bis zu {max} einzelne {max === 1 ? 'Wort' : 'Wörter'}. Daraus wird eine Wortwolke.
        </p>
      </>
    );
  };

  return (
    <Sheet
      title={isNew ? 'Neue Umfrage' : 'Entwurf'}
      cta="Veröffentlichen"
      ready={valid && !busy}
      cls="tk"
      foot={
        <button
          type="button"
          className={`card-cta secondary${name.trim() ? '' : ' off'}`}
          onClick={(e) => act(false, e.currentTarget.closest<HTMLElement>('.sheet'))}
        >
          Sichern
        </button>
      }
      onOk={(root) => act(true, root)}
    >
      <div className="scroll-fade sheet-scroll pe" ref={sc}>
        <div className="grp">
          <div className="row f-field">
            <textarea
              className="f-in f-in-title"
              rows={1}
              placeholder="Frage"
              aria-label="Frage"
              value={name}
              ref={(el) => {
                fit(el);
                nameRef.current = el;
              }}
              onChange={(e) => (setName(e.target.value), fit(e.target))}
            />
          </div>
          <div className="row f-field">
            <textarea
              className="f-in"
              rows={2}
              placeholder="Beschreibung (optional)"
              aria-label="Beschreibung"
              value={desc}
              ref={fit}
              onChange={(e) => (setDesc(e.target.value), fit(e.target))}
            />
          </div>
        </div>
        <Seg
          label="Art"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setMax(k === 'words' ? 3 : 1);
          }}
          options={(Object.keys(KINDS) as PollKind[]).map((k) => ({ value: k, label: KINDS[k].short }))}
        />
        {kindPart()}
        <div className="grp">
          <SwitchRow label="Enddatum" checked={bounded} onChange={setBounded} disabled={!isNew} />
          {bounded && (
            <div className="row f-row">
              <span className="f-k">Endet am</span>
              <span className="f-dt">
                <Pill type="date" value={date} onChange={setDate} label="Datum" min={isoDate(new Date())} />
                <Pill type="time" value={time} onChange={setTime} label="Uhrzeit" />
              </span>
            </div>
          )}
          <SwitchRow
            label="Erinnerung per E-Mail"
            checked={bounded && reminders}
            onChange={setReminders}
            disabled={!bounded}
          />
        </div>
        <p className="f-note">
          {bounded
            ? 'Wer noch nicht abgestimmt hat, bekommt vor dem Ende eine E-Mail, höchstens eine am Tag.'
            : 'Ohne Enddatum läuft die Umfrage, bis ihr sie beendet. Erinnerungen gibt es dann nicht.'}
          {!isNew && ' Ob sie ein Enddatum hat, lässt sich nach dem Anlegen nicht mehr ändern.'}
        </p>
        <div className="grp">
          <SwitchRow label="Mehrmals abstimmen" checked={repeatable} onChange={setRepeatable} disabled={!isNew} />
        </div>
        <p className="f-note">
          {repeatable
            ? 'Jede Abgabe zählt einzeln, man kann beliebig oft abstimmen.'
            : 'Jede Person hat eine Stimme und kann sie ändern, solange die Umfrage läuft.'}{' '}
          Lässt sich nach dem Anlegen nicht mehr ändern.
        </p>
        {admin && (
          <div className="grp acts">
            <button
              type="button"
              className="row f-row act nav"
              onClick={() =>
                team.data &&
                ov.show(
                  <PeoplePicker
                    title="Verwaltet von"
                    note="Admins können jede Umfrage bearbeiten. Hier kommen weitere aus der Redaktion dazu."
                    people={team.data.filter((u) => u.role === 'manager')}
                    selected={mgrs}
                    cta="Fertig"
                    onDone={setMgrs}
                  />,
                  { tall: true },
                )
              }
            >
              <span className="f-k">Verwaltet von</span>
              <span className="f-v">{managersLabel((team.data ?? []).filter((u) => mgrs.has(u.id)))}</span>
              <Icon.chevRight />
            </button>
          </div>
        )}
        {!isNew && admin && !c.repeatable && (
          <ActionRows groups={[[{ label: 'Entwurf löschen', destructive: true, fn: deleteDraft }]]} />
        )}
      </div>
    </Sheet>
  );
}
