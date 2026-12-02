/* What happens when you act on a ticket (design-drafts/app.js act/finish/undo/takeBack/written): the card drops
   into the bar, the toast says what happens next and, where it can be taken back, offers Rückgängig. */
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Ticket } from '../../api';
import { useSession } from '../session';
import { Pushed } from '../chrome/frame';
import { useOverlays } from '../chrome/overlays';
import { flyPlane } from '../lib/ink';
import { mdToHtml, words, wordsLabel } from '../lib/markdown';
import { TI, type Act, type DocHandlers } from './TicketCard';
import { ChangesSheet, TicketForm, TicketSheet, openDocEditor, useCopyDoc } from './sheets';
import { canTakeBack, draftOf, first, names, others, plural, setDraft, ticketApi, turn, type Doc } from './model';

export const useTickets = (enabled = true) =>
  useQuery({ queryKey: ['/tickets'], queryFn: () => api<Ticket[]>('/tickets'), enabled });

export function useTicketFlow({
  leave,
  insert,
}: { leave?: (id: string) => boolean; insert?: (id: string) => void } = {}) {
  const { user } = useSession();
  const me = user.id;
  const ov = useOverlays();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['/tickets'] });
  const copy = useCopyDoc();
  const [reader, setReader] = useState<{ doc: Doc; by: string } | null>(null);
  const docs: DocHandlers = { open: (doc, by) => setReader({ doc, by }), copy };

  // Done with it: the card drops into the bar; the server answers; on failure it comes back
  async function run(
    t: Ticket,
    call: () => Promise<Ticket>,
    text: (saved: Ticket) => string,
    undoable: (saved: Ticket) => boolean,
  ) {
    const left = leave?.(t.id) ?? false;
    try {
      const saved = await call();
      await refresh();
      ov.toast(text(saved), undoable(saved) ? 'Rückgängig' : undefined, async () => {
        const last = saved.steps[saved.steps.length - 1];
        try {
          await ticketApi.takeBack(saved);
          // a hand-in taken back is your draft again
          if (last.kind === 'submitted') setDraft(t.id, { note: last.note, doc: last.doc ?? null });
          await refresh();
        } catch (e) {
          ov.toast((e as Error).message);
        }
      });
      return saved;
    } catch (e) {
      if (left) insert?.(t.id);
      ov.toast((e as Error).message);
      await refresh();
      return null;
    }
  }

  function act(t: Ticket, kind: Act, el?: HTMLElement | null) {
    if (kind === 'yes')
      return run(
        t,
        () => ticketApi.approve(t),
        () => `„${t.title}“ ist fertig`,
        () => true,
      );
    if (kind === 'no')
      return ov.show(
        <ChangesSheet
          t={t}
          me={me}
          onDone={(text) =>
            run(
              t,
              () => ticketApi.changes(t, text),
              () => `${names(others(t, me), me)} ${plural(others(t, me), 'ändert', 'ändern')} es jetzt`,
              () => false,
            )
          }
        />,
      );
    // ↑ Hand in your draft (note and/or text, both optional)
    if (el) flyPlane(el);
    const dr = draftOf(t);
    const note = dr.note.trim();
    const doc = dr.doc;
    setDraft(t.id, null);
    return run(
      t,
      () => ticketApi.submit(t, note, doc),
      (s) =>
        s.steps[s.steps.length - 1].kind === 'finished'
          ? `„${t.title}“ ist erledigt`
          : `${first(t.created_by, me)} prüft es jetzt`,
      (s) => canTakeBack(s, me),
    ).then((s) => {
      if (!s) setDraft(t.id, { note, doc });
      return s;
    });
  }

  async function takeBack(t: Ticket) {
    const last = t.steps[t.steps.length - 1];
    try {
      await ticketApi.takeBack(t);
      if (last.kind === 'submitted') setDraft(t.id, { note: last.note, doc: last.doc ?? null });
      await refresh();
    } catch (e) {
      ov.toast((e as Error).message);
    }
  }

  // A ticket was written or edited
  function written(saved: Ticket, isNew: boolean) {
    refresh();
    if (!isNew) {
      ov.toast('Änderungen gesichert');
      return;
    }
    const to = saved.assignees.filter((a) => a.id !== me);
    ov.toast(to.length ? `An ${names(to, me)} gesendet` : 'Ticket angelegt');
  }

  const openForm = (t?: Ticket) => ov.show(<TicketForm t={t} me={me} onDone={written} />, { tall: true });
  const openSheet = (t: Ticket) =>
    ov.show(<TicketSheet t={t} me={me} docs={docs} onTakeBack={takeBack} />, { tall: true });
  const write = (t: Ticket) => openDocEditor(ov, t);
  const readerPage: ReactNode = reader && (
    <DocReader doc={reader.doc} by={reader.by} onBack={() => setReader(null)} copy={copy} />
  );
  return { me, act, takeBack, openForm, openSheet, write, docs, readerPage, turn: (t: Ticket) => turn(t, me) };
}

// A text that was handed in, as its own page: read only, a copy frozen at hand-in; "Kopieren" by the title
function DocReader({ doc, by, onBack, copy }: { doc: Doc; by: string; onBack: () => void; copy: (d: Doc) => void }) {
  return (
    <Pushed
      title={doc.title}
      onBack={onBack}
      subMeta
      sub={
        <>
          {by && (
            <>
              <span>{by}</span>
              <span className="q-sep">·</span>
            </>
          )}
          <span>{wordsLabel(words(doc.body))}</span>
        </>
      }
    >
      <div className="pstack">
        <article className="grp read-doc">
          <div className="corner-strip">
            <button type="button" className="icon-btn corner-btn" aria-label="Text kopieren" onClick={() => copy(doc)}>
              <TI.copy />
            </button>
          </div>
          {/* mdToHtml escapes every text and only emits its few tags */}
          <div className="tk-doc" dangerouslySetInnerHTML={{ __html: mdToHtml(doc.body) }} />
        </article>
      </div>
    </Pushed>
  );
}
