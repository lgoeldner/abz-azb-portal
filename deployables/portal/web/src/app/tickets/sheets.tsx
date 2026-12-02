/* The ticket's sheets (design-drafts/tickets.js openChanges, openForm, openEditor, openSheet, openReader). */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, json, type Area, type Ticket, type UserRef } from '../../api';
import { Pill, Switch } from '../chrome/controls';
import { Sheet, useModal, useOverlays } from '../chrome/overlays';
import { TextEditorSheet } from '../chrome/TextEditor';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';
import { mdToText } from '../lib/markdown';
import { canTakeBack, draftOf, first, names, others, plural, setDraft, type Doc } from './model';
import { MetaParts, Timeline, type DocHandlers } from './TicketCard';

// Copy a text as plain text (headings and list items on their own lines)
export function useCopyDoc() {
  const ov = useOverlays();
  return (doc: Doc) => {
    const text = mdToText(doc.title, doc.body);
    const done = () => ov.toast('Text kopiert');
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, done);
    else done();
  };
}

// ✕ on a check: say what should change (required)
export function ChangesSheet({ t, me, onDone }: { t: Ticket; me: string; onDone: (text: string) => void }) {
  const { close } = useModal();
  const [text, setText] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const who = names(others(t, me), me);
  useEffect(() => {
    const tm = setTimeout(() => ta.current?.focus(), 320);
    return () => clearTimeout(tm);
  }, []);
  return (
    <Sheet
      title={`Was soll ${who} ändern?`}
      cta={`An ${who} zurück`}
      ready={!!text.trim()}
      cls="tk"
      onOk={() => {
        if (!text.trim()) {
          ta.current?.focus();
          return;
        }
        close();
        onDone(text.trim());
      }}
    >
      <div className="grp">
        <div className="row f-field">
          <textarea
            className="f-in"
            rows={5}
            placeholder="Zum Beispiel: Bildunterschrift Rom fehlt noch."
            aria-label={`Was soll ${who} ändern?`}
            ref={ta}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>
      <p className="f-note">
        {who} {plural(others(t, me), 'sieht', 'sehen')} das als neuen Schritt auf der Karte und{' '}
        {plural(others(t, me), 'gibt', 'geben')} danach wieder bei dir ab.
      </p>
    </Sheet>
  );
}

// Your text for a ticket (the shared text editor). Markdown underneath.
export function openDocEditor(ov: ReturnType<typeof useOverlays>, t: Ticket) {
  const dr = draftOf(t);
  const had = !!dr.doc;
  ov.show(
    <TextEditorSheet
      sheetTitle={had ? 'Text bearbeiten' : 'Text schreiben'}
      cta={had ? 'Sichern' : 'Anhängen'}
      title={had ? dr.doc!.title : t.title}
      body={had ? dr.doc!.body : ''}
      onSave={({ title, body }) => setDraft(t.id, { ...draftOf(t), doc: { title: title || t.title, body } })}
    />,
    { tall: true },
  );
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
const Av = ({ u, me }: { u: UserRef; me: string }) => (
  <span className={`av${u.id === me ? ' me' : ''}`}>{u.id === me ? 'Du' : initials(u.name)}</span>
);

/* Neues Ticket / bearbeiten: what is to be done, details, for whom, Bereich, due date, and whether you check
   the result (a ticket only for yourself has no check). */
export function TicketForm({
  t,
  me,
  onDone,
}: {
  t?: Ticket;
  me: string;
  onDone: (saved: Ticket, isNew: boolean) => void;
}) {
  const ov = useOverlays();
  const { close } = useModal();
  const people = useQuery({ queryKey: ['/tickets/people'], queryFn: () => api<UserRef[]>('/tickets/people') });
  const areas = useQuery({ queryKey: ['/areas'], queryFn: () => api<Area[]>('/areas') });
  const [title, setTitle] = useState(t?.title ?? '');
  const [body, setBody] = useState(t?.body ?? '');
  const [to, setTo] = useState<Set<string>>(new Set(t ? t.assignees.map((a) => a.id) : []));
  const [areaPick, setArea] = useState(t?.area_id ?? '');
  const [dueOn, setDueOn] = useState(!!t?.due_date);
  const [dueDate, setDueDate] = useState(
    () => t?.due_date ?? new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
  );
  const [review, setReview] = useState(t ? t.review || t.assignees.length > 1 || t.assignees[0]?.id !== me : true);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const sc = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  useScrollFade(sc, {}, [pick, people.data]);
  // the first Bereich until one is picked
  const area = areaPick || areas.data?.[0]?.id || '';
  useEffect(() => {
    if (t) return;
    const tm = setTimeout(() => titleRef.current?.focus(), 320);
    return () => clearTimeout(tm);
  }, [t]);
  // Ich first, then everyone else by name
  const order = [...(people.data ?? [])].sort((a, b) =>
    a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name, 'de'),
  );
  const chosen = order.filter((p) => to.has(p.id));
  const selfOnly = chosen.length > 0 && chosen.every((p) => p.id === me);
  const ready = !!title.trim() && chosen.length > 0 && !!area;
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    const payload = {
      title: title.trim(),
      body: body.trim(),
      area_id: area,
      assignee_ids: chosen.map((p) => p.id),
      review: review && !selfOnly,
      due_date: dueOn ? dueDate : null,
    };
    try {
      const saved = t
        ? await api<Ticket>(`/tickets/${t.id}`, json('PATCH', { ...payload, version: t.version }))
        : await api<Ticket>('/tickets', json('POST', payload));
      close();
      onDone(saved, !t);
    } catch (e) {
      ov.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={t ? 'Ticket bearbeiten' : 'Neues Ticket'}
      cta={t ? 'Sichern' : selfOnly ? 'Anlegen' : 'Senden'}
      ready={ready && !busy}
      cls="tk"
      onOk={save}
    >
      <div className="scroll-fade sheet-scroll" ref={sc}>
        <div className="grp">
          <div className="row f-field">
            <textarea
              className="f-in f-in-title"
              rows={2}
              placeholder="Was ist zu tun?"
              aria-label="Was ist zu tun?"
              value={title}
              ref={titleRef}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="row f-field">
            <textarea
              className="f-in"
              rows={3}
              placeholder="Details (optional)"
              aria-label="Details"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </div>
        <div className="grp">
          <button type="button" className="row f-row" aria-expanded={pick} onClick={() => setPick(!pick)}>
            <span className="f-k">Für</span>
            <span className={`f-v${chosen.length ? '' : ' none'}`}>
              {chosen.length ? names(chosen, me).replace(/^Du\b/, 'Ich') : 'Auswählen'}
            </span>
            <Icon.chevs />
          </button>
          <div className="f-pick" hidden={!pick}>
            {order.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`row f-person${to.has(p.id) ? ' sel' : ''}`}
                onClick={() => {
                  const n = new Set(to);
                  if (n.has(p.id)) n.delete(p.id);
                  else n.add(p.id);
                  setTo(n);
                }}
              >
                <Av u={p} me={me} />
                <span className="f-person-n">{p.id === me ? 'Ich' : p.name}</span>
                <span className="f-check">
                  <Icon.checkSmall />
                </span>
              </button>
            ))}
          </div>
          <label className="row f-row">
            <span className="f-k">Bereich</span>
            <span className="f-select-wrap">
              <select className="f-select" value={area} onChange={(e) => setArea(e.target.value)}>
                {(areas.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <Icon.chevs />
            </span>
          </label>
          <div className="row f-row">
            <span className="f-k">Fällig</span>
            <Pill type="date" value={dueDate} onChange={setDueDate} label="Fällig am" hidden={!dueOn} />
            <Switch checked={dueOn} onChange={setDueOn} label="Fälligkeit" />
          </div>
        </div>
        <div className="grp">
          <div className="row f-row">
            <span className="f-k">Ich prüfe das Ergebnis</span>
            <Switch
              checked={review && !selfOnly}
              onChange={setReview}
              label="Ich prüfe das Ergebnis"
              disabled={selfOnly}
            />
          </div>
        </div>
        <p className="f-note">
          {selfOnly
            ? 'Für dich selbst gibt es keine Prüfung.'
            : review
              ? 'Wenn es abgegeben ist, prüfst du es: ✓ passt oder ✕ ändern lassen.'
              : 'Ohne Prüfung ist das Ticket fertig, sobald es erledigt ist.'}
        </p>
      </div>
    </Sheet>
  );
}

/* A ticket from the bar's Erledigt list: its card as a bottom sheet (the line under the title, the whole
   timeline scrolling inside); Zurückholen at its foot while you still can. */
export function TicketSheet({
  t,
  me,
  docs,
  onTakeBack,
}: {
  t: Ticket;
  me: string;
  docs: DocHandlers;
  onTakeBack: (t: Ticket) => void;
}) {
  const { close } = useModal();
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, [t.version]);
  const back = canTakeBack(t, me);
  return (
    <Sheet
      title={t.title}
      cta={back ? 'Zurückholen' : undefined}
      cls="tk-sheet"
      onOk={() => {
        close();
        onTakeBack(t);
      }}
    >
      <p className="q-meta tk-sheet-meta">
        <MetaParts t={t} me={me} />
      </p>
      <div className="grp tl-box">
        <div className="scroll-fade tl-scroll" ref={sc}>
          <Timeline t={t} me={me} docs={docs} />
        </div>
      </div>
    </Sheet>
  );
}

export const firstOf = first;
