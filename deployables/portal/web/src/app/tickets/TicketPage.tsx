/* The ticket page: its card made big (design-drafts/tickets.js openDetail). The card's line under the title, then
   one white card: the whole timeline (scrolling inside, newest at the bottom) and, when it is your turn, the
   card's footer. Editing the ticket is a sheet. Acting here does what the card's buttons do: the page closes. */
import { useLayoutEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pushed } from '../chrome/frame';
import { useScrollFade } from '../lib/edges';
import { useTicketFlow, useTickets } from './flow';
import { MetaParts, TI, Timeline, TicketFoot } from './TicketCard';

export function TicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const tickets = useTickets();
  const flow = useTicketFlow();
  const t = tickets.data?.find((x) => x.id === id);
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, [t?.version]);
  useLayoutEffect(() => {
    const el = sc.current;
    if (el) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
  }, [t?.version]);
  if (!t)
    return (
      <Pushed title={tickets.isPending ? '' : 'Ticket nicht gefunden'}>
        <p className="sec-foot">{tickets.isPending ? 'Lädt …' : 'Dieses Ticket gibt es nicht (mehr).'}</p>
      </Pushed>
    );
  const editable = t.created_by.id === flow.me && t.stage !== 'done';
  const mine = !!flow.turn(t);
  return (
    <>
      <Pushed title={t.title} fill subMeta sub={<MetaParts t={t} me={flow.me} />}>
        <div className="pstack fill">
          <div className="card page-card">
            <div className="card-content q tk tk-page">
              {editable && (
                <div className="corner-strip">
                  <button
                    type="button"
                    className="icon-btn corner-btn"
                    aria-label="Ticket bearbeiten"
                    onClick={() => flow.openForm(t)}
                  >
                    <TI.pencil />
                  </button>
                </div>
              )}
              <div className="q-body">
                <div className="grp tl-box tk-tl">
                  <div className="scroll-fade tl-scroll" ref={sc}>
                    <Timeline t={t} me={flow.me} docs={flow.docs} />
                  </div>
                </div>
              </div>
              {mine && (
                <TicketFoot
                  t={t}
                  me={flow.me}
                  onWrite={() => flow.write(t)}
                  onAct={(kind, el) => {
                    if (kind === 'no') {
                      flow.act(t, 'no');
                      return;
                    }
                    navigate(-1);
                    setTimeout(() => flow.act(t, kind, el), 320);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </Pushed>
      {flow.readerPage}
    </>
  );
}
