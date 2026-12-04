/* The Redaktion mode of the home screen (design-drafts/app.js, redaktion.js): the tickets that need you as a
   carousel of timelines, the bar's Erledigt list (someone else's turn, finished), and below the deck the
   Redaktion's sections: documents, polls, contributions, administration. */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, type Category, type EmailStatus, type SystemStatus, type User } from '../../api';
import { projectsEnabled, useSession } from '../session';
import { WakingMug, type DockProps, type PanelGroup } from '../chrome/frame';
import { SectionTitle } from '../chrome/SectionTitle';
import { useCategories, useSubmissions } from '../data';
import { Icon, S } from '../lib/icons';
import { SteckbriefRow, Tiles } from '../student/Tiles';
import { useTicketFlow, useTickets } from '../tickets/flow';
import { canTakeBack, deckOrder, first, lastStep, rel, turn, waitingText } from '../tickets/model';
import { TicketCard } from '../tickets/TicketCard';
import { TicketDeck, type CarouselHandle } from '../tickets/TicketDeck';
import { DocumentsSection } from '../redaktion/Documents';
import { PollsSection } from '../redaktion/Polls';

export const RI = {
  people: () => (
    <S size={22} strokeWidth={1.8}>
      <circle cx="9" cy="8.5" r="3.25" />
      <path d="M3 18.75c.8-3 3.1-4.6 6-4.6s5.2 1.6 6 4.6" />
      <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.4c1.7.5 3 1.9 3.5 4.1" />
    </S>
  ),
  mail: () => (
    <S size={22} strokeWidth={1.8}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
    </S>
  ),
  log: () => (
    <S size={22} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3 1.8" />
    </S>
  ),
  draft: () => (
    <S size={22} strokeWidth={1.8}>
      <path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z" />
    </S>
  ),
  tag: () => (
    <S size={22} strokeWidth={1.8}>
      <path d="M4 12.6V5.5A1.5 1.5 0 0 1 5.5 4h7.1a1.5 1.5 0 0 1 1.06.44l6 6a1.5 1.5 0 0 1 0 2.12l-7.1 7.1a1.5 1.5 0 0 1-2.12 0l-6-6A1.5 1.5 0 0 1 4 12.6z" />
      <circle cx="8.5" cy="8.5" r="1.4" />
    </S>
  ),
};

export function NavRow({ icon, label, value, to }: { icon: ReactNode; label: string; value?: ReactNode; to: string }) {
  return (
    <Link className="irow vrow" to={to}>
      <span className="picon">{icon}</span>
      <span className="v-label">{label}</span>
      {value}
      <Icon.chevRight />
    </Link>
  );
}

export function useRedaktionHome(active: boolean): { pane: ReactNode; bar: Omit<DockProps, 'steckbriefOpen'> } {
  const session = useSession();
  const projects = projectsEnabled(session);
  const tickets = useTickets(active && projects);
  const deck = useRef<CarouselHandle>(null);
  const navigate = useNavigate();
  const flow = useTicketFlow({
    leave: (id) => deck.current?.leave(id, 'drop') ?? false,
    insert: (id) => deck.current?.insert(id, 0),
  });
  const me = flow.me;
  const all = useMemo(() => tickets.data ?? [], [tickets.data]);
  const open = useMemo(() => deckOrder(all, me), [all, me]);
  const byId = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  // Erledigt: tickets you are part of where it is not your turn
  const involved = all.filter((t) => !turn(t, me) && (t.created_by.id === me || t.assignees.some((a) => a.id === me)));
  const waiting = involved.filter((t) => t.stage !== 'done');
  const finished = involved.filter((t) => t.stage === 'done');
  const [catchKey, setCatchKey] = useState(0);
  const back = (id: string) => {
    const t = byId.get(id);
    if (t) flow.takeBack(t);
  };
  const row = (t: (typeof all)[number], icon: 'clock' | 'check', detail: string) => ({
    id: t.id,
    icon,
    title: t.title,
    detail,
    action: canTakeBack(t, me) ? { label: 'Zurückholen', fn: back } : undefined,
    open: (id: string) => {
      const x = byId.get(id);
      if (x) flow.openSheet(x);
    },
  });
  const doneText = (t: (typeof all)[number]) => {
    const l = lastStep(t);
    return `${l.kind === 'approved' ? 'Passt' : 'Erledigt'} · ${first(l.actor, me)}, ${rel(l.created_at)}`;
  };
  const groups: PanelGroup[] = [
    { label: 'Bei anderen', rows: waiting.map((t) => row(t, 'clock', waitingText(t, me))) },
    { label: 'Fertig', rows: finished.map((t) => row(t, 'check', doneText(t))) },
  ];
  const pane = active ? (
    <>
      {projects && (
        <>
          <div className="page deck-head">
            <div className="sec-head">
              <SectionTitle>Tickets</SectionTitle>
              <button className="icon-btn" type="button" aria-label="Neues Ticket" onClick={() => flow.openForm()}>
                <Icon.plus />
              </button>
            </div>
          </div>
          <TicketDeck
            hostId="deckR"
            handle={deck}
            ids={open.map((t) => t.id)}
            label={(id) => byId.get(id)?.title ?? ''}
            onCaught={() => setCatchKey((k) => k + 1)}
            empty={
              <>
                <WakingMug />
                <div className="empty-title">Nichts zu tun</div>
                <div className="empty-sub">
                  Wenn dir jemand ein Ticket schreibt oder etwas für dich fertig ist, steht es hier.
                </div>
              </>
            }
            render={(id, count) => {
              const t = byId.get(id);
              if (!t) return null;
              return (
                <TicketCard
                  t={t}
                  me={me}
                  count={count}
                  docs={flow.docs}
                  onWrite={() => flow.write(t)}
                  onAct={(kind, el) => flow.act(t, kind, el)}
                  onOpen={() => navigate(`/tickets/${t.id}`)}
                />
              );
            }}
          />
        </>
      )}
      <div className="page rd">
        <RedaktionSections />
      </div>
      {flow.readerPage}
    </>
  ) : null;
  return {
    pane,
    bar: {
      capTitle: 'Erledigt',
      panelTitle: 'Erledigt',
      panelEmpty: 'Noch nichts erledigt.',
      ring: { open: open.length, done: involved.length },
      catchKey,
      groups,
    },
  };
}

// Everything below the deck
function RedaktionSections() {
  const session = useSession();
  const { user } = session;
  const admin = user.role === 'admin';
  const cats = useCategories();
  const subs = useSubmissions();
  const users = useQuery({ queryKey: ['/admin/users'], queryFn: () => api<User[]>('/admin/users'), enabled: admin });
  const areas = useQuery({
    queryKey: ['/areas'],
    queryFn: () => api<{ id: string }[]>('/areas'),
    enabled: admin && projectsEnabled(session),
  });
  const status = useQuery({
    queryKey: ['/admin/email/status'],
    queryFn: () => api<EmailStatus>('/admin/email/status'),
    enabled: admin,
  });
  const sys = useQuery({
    queryKey: ['/admin/status'],
    queryFn: () => api<SystemStatus>('/admin/status'),
    enabled: admin,
  });
  const all: Category[] = cats.data ?? [];
  const waitingCount = (users.data ?? []).filter((u) => u.status === 'commissioned').length;
  const eligible = (users.data ?? []).filter((u) => u.status === 'active').length || undefined;
  return (
    <>
      {projectsEnabled(session) && <DocumentsSection />}
      <PollsSection />
      <section className="sec">
        <div className="sec-head">
          <SectionTitle>Beiträge</SectionTitle>
        </div>
        <Tiles mode="redaktion" cats={all} subs={subs.data ?? []} me={user.id} />
        <SteckbriefRow mode="redaktion" cats={all} subs={subs.data ?? []} me={user.id} eligible={eligible} />
      </section>
      {admin && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Verwaltung</SectionTitle>
          </div>
          <div className="ig">
            <NavRow
              icon={<RI.people />}
              label="Personen"
              to="/verwaltung/personen"
              value={waitingCount ? <span className="nav-val badge-val">{waitingCount} vorbereitet</span> : undefined}
            />
            <NavRow
              icon={<RI.mail />}
              label="E-Mail"
              to="/verwaltung/email"
              value={
                status.data ? (
                  <span className="nav-val">
                    {status.data.usage.used + status.data.usage.reserved} von {status.data.policy.daily_limit} heute
                  </span>
                ) : undefined
              }
            />
            <NavRow
              icon={<RI.log />}
              label="Protokoll"
              to="/verwaltung/protokoll"
              value={sys.data?.backup_stale ? <span className="nav-val badge-val">Sicherung prüfen</span> : undefined}
            />
            {projectsEnabled(session) && (
              <NavRow
                icon={<RI.tag />}
                label="Bereiche"
                to="/verwaltung/bereiche"
                value={<span className="nav-val">{areas.data?.length ?? ''}</span>}
              />
            )}
          </div>
        </section>
      )}
    </>
  );
}
