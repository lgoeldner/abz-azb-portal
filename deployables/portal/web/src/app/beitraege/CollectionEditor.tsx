/* The editor for a Sammlung of contributions (design-drafts/polls.js openEditor, family 'contribution'): a new
   one in a sheet (Sichern keeps a draft, Veröffentlichen opens it), an existing one inline on its page where
   every change is saved as it happens. Name, description, for memories and ideas the pill label and the
   placeholder, the kind (while a draft), an end with reminders, more than one per person, managers. The end
   and the repeatability are fixed once it exists. */
import { useEffect, useRef, useState } from 'react';
import { api, json, type Category } from '../../api';
import { useSession } from '../session';
import { Pill, Switch } from '../chrome/controls';
import { Sheet, shake, useModal, useOverlays } from '../chrome/overlays';
import { PeoplePicker } from '../chrome/PeoplePicker';
import { KIND_INFO, CONTRIB_KINDS, type ContribKind } from '../data';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';
import {
  atLocal,
  fmtDate,
  hhmm,
  isoDate,
  managersLabel,
  managersOf,
  setManagers,
  useRefreshPolls,
  useTeam,
} from '../redaktion/pollModel';

type Ov = ReturnType<typeof useOverlays>;
export const openCollectionEditor = (ov: Ov, kind: ContribKind, onCreated?: (c: Category) => void) =>
  ov.show(<CollectionSheet kind={kind} onCreated={onCreated} />, { tall: true });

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

type Form = {
  name: string;
  desc: string;
  short: string;
  prompt: string;
  kind: string;
  bounded: boolean;
  date: string;
  time: string;
  reminders: boolean;
  repeatable: boolean;
};
const fromCategory = (c: Category): Form => {
  const end = c.closes_at ? new Date(c.closes_at) : new Date();
  return {
    name: c.name,
    desc: c.description,
    short: c.short_name,
    prompt: c.prompt,
    kind: c.kind,
    bounded: !c.ongoing,
    date: isoDate(end),
    time: hhmm(end),
    reminders: c.email_reminders,
    repeatable: c.repeatable,
  };
};

// The fields; `existing`: the Sammlung exists (end and repeatability fixed, kind only while a draft)
function Fields({
  f,
  set,
  existing,
  live,
  managers,
  onManagers,
  nameRef,
}: {
  f: Form;
  set: (p: Partial<Form>) => void;
  existing: Category | null;
  live: boolean;
  managers: string;
  onManagers: (() => void) | null;
  nameRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const ov = useOverlays();
  const labels = f.kind === 'memory' || f.kind === 'idea';
  const sb = f.kind === 'steckbrief';
  const kindFixed = live || sb;
  return (
    <>
      <div className="grp">
        <div className="row f-field">
          <textarea
            className="f-in f-in-title"
            rows={1}
            placeholder="Name der Sammlung"
            aria-label="Name"
            value={f.name}
            ref={(el) => {
              fit(el);
              if (nameRef) nameRef.current = el;
            }}
            onChange={(e) => (set({ name: e.target.value }), fit(e.target))}
          />
        </div>
        <div className="row f-field">
          <textarea
            className="f-in"
            rows={2}
            placeholder="Beschreibung (optional)"
            aria-label="Beschreibung"
            value={f.desc}
            ref={fit}
            onChange={(e) => (set({ desc: e.target.value }), fit(e.target))}
          />
        </div>
        {labels && (
          <>
            <div className="row f-field">
              <input
                className="f-in"
                type="text"
                maxLength={60}
                placeholder="Kurzname für die Auswahl (optional)"
                aria-label="Kurzname"
                value={f.short}
                onChange={(e) => set({ short: e.target.value })}
              />
            </div>
            <div className="row f-field">
              <input
                className="f-in"
                type="text"
                maxLength={300}
                placeholder="Platzhalter im Textfeld (optional)"
                aria-label="Platzhalter"
                value={f.prompt}
                onChange={(e) => set({ prompt: e.target.value })}
              />
            </div>
          </>
        )}
      </div>
      <div className="grp acts">
        <button
          type="button"
          className="row f-row act nav"
          disabled={kindFixed}
          onClick={(e) =>
            ov.popMenu(
              e.currentTarget,
              CONTRIB_KINDS.map((k) => ({
                label: KIND_INFO[k].label,
                checked: f.kind === k,
                fn: () => set({ kind: k }),
              })),
            )
          }
        >
          <span className="f-k">Art</span>
          <span className="f-v">{sb ? 'Steckbrief' : KIND_INFO[f.kind as ContribKind]?.label}</span>
          {kindFixed ? null : <Icon.chevs />}
        </button>
      </div>
      <div className="grp">
        <SwitchRow label="Enddatum" checked={f.bounded} onChange={(v) => set({ bounded: v })} disabled={!!existing} />
        {f.bounded && (
          <div className="row f-row">
            <span className="f-k">Endet am</span>
            {existing ? (
              <span className="f-v">
                {fmtDate(atLocal(f.date, f.time))}, {f.time}
              </span>
            ) : (
              <span className="f-dt">
                <Pill
                  type="date"
                  value={f.date}
                  onChange={(v) => set({ date: v })}
                  label="Datum"
                  min={isoDate(new Date())}
                />
                <Pill type="time" value={f.time} onChange={(v) => set({ time: v })} label="Uhrzeit" />
              </span>
            )}
          </div>
        )}
        <SwitchRow
          label="Erinnerung per E-Mail"
          checked={f.bounded && f.reminders}
          onChange={(v) => set({ reminders: v })}
          disabled={!f.bounded}
        />
      </div>
      <p className="f-note">
        {existing ? 'Das Enddatum einer Sammlung lässt sich nach dem Anlegen nicht mehr ändern. ' : ''}
        {f.bounded
          ? 'Wer noch nichts eingereicht hat, bekommt vor dem Ende eine E-Mail, höchstens eine am Tag.'
          : 'Ohne Enddatum läuft die Sammlung, bis ihr sie schließt. Erinnerungen gibt es dann nicht.'}
      </p>
      {!sb && (
        <>
          <div className="grp">
            <SwitchRow
              label="Mehrere Beiträge pro Person"
              checked={f.repeatable}
              onChange={(v) => set({ repeatable: v })}
              disabled={!!existing}
            />
          </div>
          <p className="f-note">
            {f.repeatable
              ? 'Jede Person kann beliebig viel einreichen.'
              : 'Jede Person reicht genau einen Beitrag ein und kann ihn bis zum Schluss ändern.'}{' '}
            Lässt sich nach dem Anlegen nicht mehr ändern.
          </p>
        </>
      )}
      {onManagers && (
        <div className="grp acts">
          <button type="button" className="row f-row act nav" onClick={onManagers}>
            <span className="f-k">Verwaltet von</span>
            <span className="f-v">{managers}</span>
            <Icon.chevRight />
          </button>
        </div>
      )}
    </>
  );
}

const editPayload = (f: Form) => ({
  name: f.name.trim(),
  description: f.desc.trim(),
  kind: f.kind,
  short_name: f.kind === 'memory' || f.kind === 'idea' ? f.short.trim() : '',
  prompt: f.kind === 'memory' || f.kind === 'idea' ? f.prompt.trim() : '',
  email_reminders: f.bounded && f.reminders,
});

function CollectionSheet({ kind, onCreated }: { kind: ContribKind; onCreated?: (c: Category) => void }) {
  const { user } = useSession();
  const ov = useOverlays();
  const { close } = useModal();
  const refresh = useRefreshPolls();
  const admin = user.role === 'admin';
  const team = useTeam(admin);
  const [now] = useState(() => Date.now());
  const [f, setF] = useState<Form>(() => {
    const end = new Date(now + 14 * 864e5);
    return {
      name: '',
      desc: '',
      short: '',
      prompt: '',
      kind,
      bounded: false,
      date: isoDate(end),
      time: '18:00',
      reminders: false,
      repeatable: true,
    };
  });
  const [mgrs, setMgrs] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const sc = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);
  useScrollFade(sc, {}, [f.bounded, f.kind]);
  useEffect(() => {
    const t = setTimeout(() => nameRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, []);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const valid = !!f.name.trim() && (!f.bounded || atLocal(f.date, f.time).getTime() > now);
  const act = async (open: boolean) => {
    if (busy) return;
    if (open ? !valid : !f.name.trim()) {
      shake(sc.current?.closest('.sheet') ?? null);
      return;
    }
    setBusy(true);
    try {
      let c = await api<Category>(
        '/categories',
        json('POST', {
          ...editPayload(f),
          ongoing: !f.bounded,
          closes_at: f.bounded ? atLocal(f.date, f.time).toISOString() : null,
          repeatable: f.repeatable,
        }),
      );
      if (admin && team.data && mgrs.size) await setManagers(team.data, c.id, mgrs);
      // An open-ended Sammlung opens on creation; bounded ones start as drafts
      if (open && c.status === 'draft')
        c = await api<Category>(`/categories/${c.id}/status`, json('POST', { status: 'open', version: c.version }));
      if (!open && c.status === 'open')
        c = await api<Category>(`/categories/${c.id}/status`, json('POST', { status: 'draft', version: c.version }));
      refresh(c.id);
      close();
      ov.toast(open ? 'Sammlung veröffentlicht' : 'Unter Entwürfe gesichert');
      onCreated?.(c);
    } catch (e) {
      ov.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Neue Sammlung"
      cta="Veröffentlichen"
      ready={valid && !busy}
      cls="tk"
      foot={
        <button type="button" className={`card-cta secondary${f.name.trim() ? '' : ' off'}`} onClick={() => act(false)}>
          Sichern
        </button>
      }
      onOk={() => act(true)}
    >
      <div className="scroll-fade sheet-scroll pe" ref={sc}>
        <Fields
          f={f}
          set={set}
          existing={null}
          live={false}
          nameRef={nameRef}
          managers={managersLabel((team.data ?? []).filter((u) => mgrs.has(u.id)))}
          onManagers={
            admin
              ? () =>
                  team.data &&
                  ov.show(
                    <PeoplePicker
                      title="Verwaltet von"
                      note="Admins können jede Sammlung bearbeiten. Hier kommen weitere aus der Redaktion dazu."
                      people={team.data.filter((u) => u.role === 'manager')}
                      selected={mgrs}
                      cta="Fertig"
                      onDone={setMgrs}
                    />,
                    { tall: true },
                  )
              : null
          }
        />
      </div>
    </Sheet>
  );
}

// On a Sammlung's page: no button, every change is saved as it happens (text after a short pause)
export function CollectionSettings({ c, onSaved }: { c: Category; onSaved?: (c: Category) => void }) {
  const { user } = useSession();
  const ov = useOverlays();
  const refresh = useRefreshPolls();
  const admin = user.role === 'admin';
  const team = useTeam(admin);
  const [f, setF] = useState<Form>(() => fromCategory(c));
  const version = useRef(c.version);
  const t = useRef(0);
  useEffect(() => {
    version.current = c.version;
  }, [c.version]);
  useEffect(() => () => clearTimeout(t.current), []);
  const save = async (next: Form) => {
    if (!next.name.trim()) return;
    try {
      const saved = await api<Category>(
        `/categories/${c.id}`,
        json('PATCH', { ...editPayload(next), version: version.current }),
      );
      version.current = saved.version;
      refresh();
      onSaved?.(saved);
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const set = (p: Partial<Form>) => {
    const next = { ...f, ...p };
    setF(next);
    clearTimeout(t.current);
    const typing = 'name' in p || 'desc' in p || 'short' in p || 'prompt' in p;
    t.current = window.setTimeout(() => save(next), typing ? 600 : 0);
  };
  const managers = managersOf(team.data, c.id);
  return (
    <div
      className="pstack flat pe"
      onBlur={(e) => {
        // the name cannot be left empty: leaving the field brings the saved one back
        if (e.target.getAttribute('aria-label') === 'Name' && !f.name.trim()) {
          setF((x) => ({ ...x, name: c.name }));
          shake(e.target.closest('.grp'));
        }
      }}
    >
      <Fields
        f={f}
        set={set}
        existing={c}
        live={c.status !== 'draft' || !!c.opened_at}
        managers={team.data ? managersLabel(managers) : ''}
        onManagers={
          admin
            ? () =>
                team.data &&
                ov.show(
                  <PeoplePicker
                    title="Verwaltet von"
                    note="Admins können jede Sammlung bearbeiten. Hier kommen weitere aus der Redaktion dazu."
                    people={team.data.filter((u) => u.role === 'manager')}
                    selected={managers.map((u) => u.id)}
                    cta="Sichern"
                    onDone={async (set) => {
                      try {
                        await setManagers(team.data!, c.id, set);
                      } catch (e) {
                        ov.toast((e as Error).message);
                      }
                      refresh(c.id);
                    }}
                  />,
                  { tall: true },
                )
            : null
        }
      />
    </div>
  );
}
