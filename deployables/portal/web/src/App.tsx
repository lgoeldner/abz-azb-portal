import { Drawer } from '@base-ui/react/drawer';
import { Popover } from '@base-ui/react/popover';
import {
  ArrowRight,
  ChartNoAxesCombined,
  Check,
  ClipboardList,
  Files,
  FileText,
  Grip,
  Hourglass,
  House,
  LayoutGrid,
  Lock,
  LogOut,
  Mail,
  Plus,
  ScrollText,
  Settings,
  SquareKanban,
  UserCheck,
  UserRound,
  Users,
  Vote,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Moderation, moderationPath } from './Moderation';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import {
  api,
  ApiError,
  canEdit,
  date,
  editorial,
  json,
  setCsrf,
  type Area,
  type Category,
  type Document,
  type Me,
  type MyBallot,
  type Submission,
  type Ticket,
  type User,
  day,
} from './api';
import {
  Arrow,
  Badge,
  Empty,
  Failure,
  KindIcon,
  Loading,
  Session,
  SubmissionList,
  card,
  btn,
  visibleKinds,
  Avatar,
  isBallot,
  isSubmissionCollection,
  heading,
  kindIcon,
  kindLabel,
  newestOpened,
  notice,
  plural,
  projectsEnabled,
  since,
  useAction,
  useData,
  useSession,
} from './ui';
import { ActivityLog, People } from './admin';
import { AreasAdmin } from './AreasAdmin';
import { AnalyticsAdmin } from './AnalyticsAdmin';
import { Board, NewTicket, TicketPage } from './tickets';
import { DocumentPage, DocumentsPage, DocumentTiles, isNewProtocol, NewDocument } from './Documents';
import { EmailAdmin } from './EmailAdmin';
import { ContributionDetail, Contributions, Editorial, NewContribution, NotFound } from './pages';
import { SammlungDetail, Sammlungen } from './sammlungen';
import { Settings as AccountSettings } from './Settings';
import { ConsentStep, LegalLinks } from './Consent';
import { DevDebug } from './DevDebug';
import { hasVoted, PollStack } from './PollStack';
import { ticketAttention, TicketCarousel } from './TicketCards';

export function App() {
  const me = useData<Me>('/me');
  useEffect(() => {
    if (me.data) setCsrf(me.data.csrf_token);
  }, [me.data]);
  if (me.isPending)
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <Loading />
      </main>
    );
  if (me.error)
    return me.error instanceof ApiError && me.error.status === 401 ? (
      <Login />
    ) : (
      <main className="grid min-h-screen place-items-center p-6">
        <Failure error={me.error} retry={() => me.refetch()} />
      </main>
    );
  if (me.data.user.status !== 'active')
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <section className="flex w-full max-w-md flex-col items-start gap-5 rounded-ui border border-line bg-white p-6 sm:p-8">
          <Brand />
          <h1 className="text-4xl leading-[1.05] sm:text-5xl">Dein Zugang ist gesperrt.</h1>
          <p className="text-[15px] text-muted">
            Du kannst keine Beiträge mehr sehen oder hinzufügen. Wenn du das für einen Fehler hältst, schreib an die
            Administration:{' '}
            <a className="font-semibold text-ink underline" href={`mailto:${me.data.contact_email}`}>
              {me.data.contact_email}
            </a>
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Logout />
          </div>
        </section>
      </main>
    );
  if (me.data.consent_required)
    return <ConsentStep brand={<Brand />} logout={<Logout />} onAccepted={() => me.refetch()} />;
  return (
    <Session.Provider value={me.data}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<StudentHome />} />
          <Route path="einstellungen" element={<AccountSettings />} />
          <Route path="beitraege" element={<Contributions />} />
          <Route path="beitraege/neu" element={<NewContribution />} />
          <Route path="beitraege/:id" element={<ContributionDetail />} />
          <Route
            path="sammlungen"
            element={
              <RoleGuard>
                <Sammlungen />
              </RoleGuard>
            }
          />
          <Route path="sammlungen/:id" element={<SammlungDetail />} />
          <Route path="abstimmungen" element={<RedirectKeepSearch to="/sammlungen" />} />
          <Route path="abstimmungen/:id" element={<RedirectToSammlung />} />
          <Route
            path="redaktion"
            element={
              <RoleGuard>
                <EditorialHome />
              </RoleGuard>
            }
          />
          <Route
            path="redaktion/sammlungen/:id"
            element={
              <RoleGuard>
                <SammlungDetail />
              </RoleGuard>
            }
          />
          <Route
            path="redaktion/beitraege"
            element={
              <RoleGuard>
                <Editorial />
              </RoleGuard>
            }
          />
          <Route
            path="redaktion/beitraege/:id"
            element={
              <RoleGuard>
                <ContributionDetail />
              </RoleGuard>
            }
          />
          <Route
            path={moderationPath}
            element={
              <RoleGuard>
                <Moderation />
              </RoleGuard>
            }
          />
          <Route path="admin" element={<Navigate to="/verwaltung/personen" replace />} />
          <Route
            path="verwaltung/statistiken"
            element={
              <RoleGuard admin>
                <AnalyticsAdmin />
              </RoleGuard>
            }
          />
          <Route
            path="verwaltung/personen"
            element={
              <RoleGuard admin>
                <People />
              </RoleGuard>
            }
          />
          <Route
            path="verwaltung/sammlungen"
            element={
              <RoleGuard admin>
                <RedirectKeepSearch to="/sammlungen" />
              </RoleGuard>
            }
          />
          <Route path="verwaltung/rubriken" element={<Navigate to="/verwaltung/sammlungen" replace />} />
          <Route
            path="verwaltung/protokoll"
            element={
              <RoleGuard admin>
                <ActivityLog />
              </RoleGuard>
            }
          />
          <Route
            path="verwaltung/email"
            element={
              <RoleGuard admin>
                <EmailAdmin />
              </RoleGuard>
            }
          />
          <Route
            path="dokumente"
            element={
              <RoleGuard projects>
                <DocumentsPage />
              </RoleGuard>
            }
          />
          <Route
            path="dokumente/neu"
            element={
              <RoleGuard projects>
                <NewDocument />
              </RoleGuard>
            }
          />
          <Route
            path="dokumente/:id"
            element={
              <RoleGuard projects>
                <DocumentPage />
              </RoleGuard>
            }
          />
          <Route
            path="tickets"
            element={
              <RoleGuard projects>
                <Board />
              </RoleGuard>
            }
          />
          <Route
            path="tickets/neu"
            element={
              <RoleGuard projects>
                <NewTicket />
              </RoleGuard>
            }
          />
          <Route
            path="tickets/:id"
            element={
              <RoleGuard projects>
                <TicketPage />
              </RoleGuard>
            }
          />
          <Route
            path="verwaltung/bereiche"
            element={
              <RoleGuard admin projects>
                <AreasAdmin />
              </RoleGuard>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Session.Provider>
  );
}

// ---------- small helpers ----------
// Old bookmarks: /abstimmungen[/:id] now live under /sammlungen.
function RedirectKeepSearch({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}
function RedirectToSammlung() {
  const { id } = useParams();
  return <Navigate to={`/sammlungen/${id}`} replace />;
}
const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : 0);
const statusOrder = { open: 0, draft: 1, expired: 2, closed: 3 } as const;

function Mark({ className }: { className: string }) {
  return <img src="/favicon.svg" alt="" className={`flex-none ${className}`} />;
}
function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark className="size-8" />
      <span
        className={`${compact ? 'hidden min-[408px]:inline' : ''} whitespace-nowrap font-serif text-[1.575rem] leading-7 tracking-tighter`}
      >
        abizeitbetrug.de
      </span>
    </span>
  );
}
function Logout({ iconOnly = false }: { iconOnly?: boolean }) {
  const action = useAction();
  return (
    <>
      <button
        type="button"
        className={
          iconOnly ? `${accountAction} bg-bad-tint text-bad enabled:hover:bg-bad enabled:hover:text-white` : btn.text
        }
        aria-label={iconOnly ? 'Abmelden' : undefined}
        title={iconOnly ? 'Abmelden' : undefined}
        disabled={action.busy}
        onClick={() =>
          action.run(async () => {
            await api('/auth/logout', json('POST'));
            window.location.assign('/auth/login');
          })
        }
      >
        {iconOnly ? (
          <LogOut aria-hidden="true" className="size-6" />
        ) : (
          <>
            Abmelden <Arrow />
          </>
        )}
      </button>
      {action.feedback}
    </>
  );
}

// The auth service's login page (/auth/login) carries the hero and the form, so signed-out visitors go straight there.
function Login() {
  useEffect(() => window.location.replace('/auth/login'), []);
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <a className={btn.primary} href="/auth/login">
        Anmelden <Arrow />
      </a>
    </main>
  );
}

// ---------- layout + floating controls ----------
// Floating controls share one geometry so the corners stay concentric: 48px items, padding = gap = 6px,
// outer radius = 24px item radius + 6px = 30px.
const roundButton =
  'grid size-12 flex-none place-items-center rounded-full border border-black/10 transition-[translate,border-color,box-shadow] duration-100 hover:-translate-y-1 active:translate-y-0.5 active:shadow-none';
const accountAction =
  'menu-outlined account-pill grid size-14 place-items-center transition-colors active:scale-95 motion-reduce:transition-none';
const floatBottom = 'bottom-[max(1rem,env(safe-area-inset-bottom))]';

function Layout() {
  const session = useSession();
  const { user } = session;
  const isEditor = editorial(user);
  const projectTools = isEditor && projectsEnabled(session);
  const tickets = useData<Ticket[]>('/tickets', projectTools);
  const areas = useData<Area[]>('/areas', projectTools);
  const documents = useData<Document[]>('/documents', projectTools);
  const attention =
    projectTools && tickets.data && areas.data ? ticketAttention(tickets.data, areas.data, user.id) : [];
  const protocols = projectTools ? (documents.data ?? []).filter(isNewProtocol) : [];
  const attentionId = useId();
  const attentionDescription = attention.length || protocols.length ? attentionId : undefined;
  const { pathname } = useLocation();
  const pagePath = pathname.replace(/\/+$/, '') || '/';
  const homeMode = editorial(user) && (pagePath === '/' || pagePath === '/redaktion');
  // Styling belongs to the page: editorial pages get the Redaktion theme, all others the default one.
  const redaktion =
    editorial(user) &&
    (pathname === '/sammlungen' ||
      ['/redaktion', '/tickets', '/dokumente', '/verwaltung/'].some((p) => pathname.startsWith(p)));
  const [root, setRoot] = useState<HTMLElement | null>(null); // portal target keeps the workspace theme variables
  return (
    <>
      <div data-workspace={redaktion ? 'redaktion' : undefined} ref={setRoot}>
        {attentionDescription && (
          <span id={attentionDescription} className="sr-only">
            Neues für dich in der Redaktion
          </span>
        )}
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-full focus:bg-white focus:px-3 focus:py-2 focus:text-sm"
          href="#inhalt"
        >
          Zum Inhalt
        </a>
        {/* Account pill and, for editors, the Redaktionsmenü side by side, bottom-left on every screen. */}
        <div
          className={`pointer-events-none fixed ${floatBottom} left-4 z-40 flex items-end gap-1.5 *:pointer-events-auto min-[651px]:bottom-6 min-[651px]:left-6`}
        >
          <Dock />
          {isEditor && (
            <NavDrawer
              container={root}
              attention={attention}
              attentionDescription={attentionDescription}
              protocols={protocols}
            />
          )}
        </div>
        <div className="flex min-h-screen flex-col bg-paper pb-24 min-[651px]:pb-36">
          {/* The one page width: 85ch of content, wider for pages with a data-wide grid; the ticket board is widest. */}
          <main
            id="inhalt"
            className={`mx-auto w-full flex-1 px-6 py-6 sm:px-8 sm:py-8 ${pathname === '/tickets' ? 'max-w-[96rem]' : homeMode ? 'max-w-[calc(85ch+4rem)]' : 'max-w-[calc(85ch+4rem)] has-[[data-wide]]:max-w-5xl'}`}
          >
            <div className="mb-8 flex min-w-0 items-center justify-between gap-3">
              <Link to="/" aria-label="AbiZeitBetrug Startseite" className="inline-flex min-w-0 flex-none rounded-full">
                <Brand compact={editorial(user)} />
              </Link>
              {isEditor && (
                <HomeModeSwitch
                  active={redaktion ? 'redaktion' : 'jahrgang'}
                  attentionDescription={attentionDescription}
                />
              )}
            </div>
            <Outlet />
            {import.meta.env.DEV && (
              <div className="mt-8">
                <DevDebug
                  label="Sitzung"
                  data={{
                    role: user.role,
                    status: user.status,
                    grants: user.category_ids.length,
                    route: location.pathname,
                  }}
                />
              </div>
            )}
          </main>
          <footer className="px-6 pb-6 text-[13px] text-muted sm:px-8">
            AbiZeitBetrug. Privater Jahrgangsbereich LMGU 2027
            <LegalLinks className="mt-2 text-xs" />
            <DeployNotice />
          </footer>
        </div>
      </div>
    </>
  );
}

function DeployNotice() {
  const { deployTime, deployCommit } = document.documentElement.dataset;
  const timestamp = deployTime && new Date(deployTime);
  const formatted =
    timestamp && !Number.isNaN(timestamp.getTime())
      ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
      : 'unbekannt';
  return (
    <p className="mt-2 text-xs">
      Serverstart: {formatted} · Commit: {deployCommit ? deployCommit.slice(0, 7) : 'unbekannt'}
    </p>
  );
}

// Set after each of the first three email logins on a browser without a passkey.
const settingsHintKey = 'abizeit-settings-hint';

// The avatar and progress ring open the same account and contributions panel on every page.
function Dock() {
  const { user } = useSession();
  const location = useLocation();
  const categories = useData<Category[]>('/categories');
  const submissions = useData<Submission[]>('/submissions');
  const myBallots = useData<MyBallot[]>('/me/ballots');
  const [hint, setHint] = useState(() => Boolean(localStorage.getItem(settingsHintKey)));
  const closeHint = () => {
    localStorage.removeItem(settingsHintKey);
    setHint(false);
  };
  const own = (submissions.data ?? []).filter((s) => s.author_id === user.id);
  // Neutral until both lists are in, so a pending or failed load never looks like "alles erledigt".
  const tasks = categories.data && submissions.data ? progress(categories.data, own) : null;
  const total = tasks ? tasks.open.length + tasks.done.length : 0;
  const status = !tasks
    ? 'Deine Beiträge'
    : total === 0
      ? 'Gerade nichts offen'
      : `${tasks.done.length} von ${total} erledigt`;
  return (
    // Pinned to a neutral grey, so the floating controls look the same on every page.
    <section
      aria-label="Konto"
      className="relative rounded-[30px] bg-white p-1.5 shadow-lg ring-1 ring-black/5 [--color-pill:#e4e6e9]"
    >
      {hint && location.pathname !== '/einstellungen' && (
        <div className="absolute bottom-full left-0 mb-3 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-ui bg-ink p-5 text-sm text-white shadow-lg [max-height:calc(100dvh-7rem-env(safe-area-inset-bottom))]">
          <div role="status">
            <h2 className="pr-10 font-display text-lg font-bold">Schneller anmelden</h2>
            <p className="mt-1 text-white/85">Mit diesen Optionen kannst du dich ohne E-Mail-Link anmelden.</p>
            <dl className="mt-4 grid gap-2">
              <div>
                <dt className="font-bold">Passkey</dt>
                <dd className="text-white/85">Mit Fingerabdruck oder Face ID anmelden.</dd>
              </div>
              <div>
                <dt className="font-bold">Google</dt>
                <dd className="text-white/85">Dein Google-Konto verknüpfen und damit anmelden.</dd>
              </div>
            </dl>
          </div>
          <button
            type="button"
            aria-label="Hinweis schließen"
            onClick={closeHint}
            className="absolute right-3 top-3 grid size-9 place-items-center rounded-full hover:bg-white/20"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
          <Link
            to="/einstellungen"
            onClick={closeHint}
            className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-4 font-bold text-ink hover:bg-white/85"
          >
            <Settings aria-hidden="true" className="size-4 shrink-0" />
            Zu den Einstellungen
          </Link>
        </div>
      )}
      <Panel
        key={location.key}
        variant="account"
        label={`Konto öffnen: ${status}`}
        trigger={
          <>
            <Avatar user={user} className="size-12 border-[3px] border-white text-lg ring-1 ring-black/10" />
            <Ring done={tasks?.done.length ?? 0} total={total} loading={!tasks} />
          </>
        }
        title={
          <>
            <Avatar user={user} className="size-14 text-lg" />
            <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={user.name}>
              {user.name}
            </span>
          </>
        }
        actions={
          <>
            <Link
              to="/einstellungen"
              aria-current={location.pathname === '/einstellungen' ? 'page' : undefined}
              aria-label="Einstellungen"
              title="Einstellungen"
              className={`${accountAction} bg-pill text-ink hover:bg-ink hover:text-white`}
              onClick={closeHint}
            >
              <Settings aria-hidden="true" className="size-6" />
            </Link>
            <Logout iconOnly />
          </>
        }
        footer={
          <Link
            to="/beitraege"
            aria-current={location.pathname === '/beitraege' ? 'page' : undefined}
            className="menu-outlined account-pill flex h-14 shrink-0 items-center justify-center gap-2.5 bg-pill px-4 font-sans text-sm font-bold text-ink transition-[background-color,color,scale] hover:bg-ink hover:text-white active:scale-[.98] aria-[current=page]:bg-ink aria-[current=page]:text-white"
          >
            <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
            Meine Beiträge
          </Link>
        }
      >
        <div className="grid gap-1">
          <h3 className="font-display text-lg font-bold">Deine Beiträge</h3>
          {tasks && <p className="text-sm font-semibold text-muted">{status}</p>}
        </div>
        {categories.error || submissions.error || myBallots.error ? (
          <Failure
            error={(categories.error ?? submissions.error ?? myBallots.error)!}
            retry={() => {
              categories.refetch();
              submissions.refetch();
              myBallots.refetch();
            }}
          />
        ) : !tasks || !myBallots.data ? (
          <Loading />
        ) : (
          <>
            {(['open', 'closed'] as const).map((when) => (
              <TaskGroup key={when} label={when === 'open' ? 'Noch änderbar' : 'Beendet'}>
                {taken(own, myBallots.data, categories.data ?? [])
                  .filter((t) => (t.status === 'open') === (when === 'open'))
                  .map((t) => (
                    <TaskRow
                      key={t.id}
                      to={`/sammlungen/${t.id}`}
                      state={when === 'open' ? 'done' : 'closed'}
                      title={t.name}
                      detail={t.detail}
                    />
                  ))}
              </TaskGroup>
            ))}
            {!own.length && !myBallots.data.length && <Empty>Noch nichts abgegeben.</Empty>}
          </>
        )}
      </Panel>
    </section>
  );
}

// Open one-off work on the start page: open ballots and one-off collections. Repeatable ones never count,
// they are never finished.
export function progress(categories: Category[], own: Submission[]) {
  const tasks = categories.filter(
    (c) => c.status === 'open' && !c.hidden && !c.repeatable && (isBallot(c.kind) || isSubmissionCollection(c.kind)),
  );
  const finished = (c: Category) => (isBallot(c.kind) ? hasVoted(c) : own.some((s) => s.category_id === c.id));
  return { open: tasks.filter((c) => !finished(c)), done: tasks.filter(finished) };
}

// One row per collection the person took part in: ballots once, contributions with their count.
function taken(own: Submission[], ballots: MyBallot[], categories: Category[]) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rows = new Map<string, { id: string; name: string; status: string; detail: string }>();
  for (const b of ballots)
    rows.set(b.category_id, {
      id: b.category_id,
      name: b.category_name,
      status: b.category_status,
      detail: 'Abgestimmt',
    });
  for (const s of own) {
    const c = byId.get(s.category_id);
    if (!c) continue;
    const count = own.filter((o) => o.category_id === c.id).length;
    rows.set(c.id, { id: c.id, name: c.name, status: c.status, detail: plural(count, 'Einreichung', 'Einreichungen') });
  }
  return [...rows.values()];
}

// Grouped rows in the panels (structure from the ui-redesign panel, in this app's type and colours).
function TaskGroup({ label, children }: { label: string; children: ReactNode[] }) {
  if (!children.length) return null;
  return (
    <section>
      <h4 className="px-3 pb-2 text-sm font-bold text-muted">{label}</h4>
      <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-white">{children}</ul>
    </section>
  );
}

const taskIcon = {
  done: <Check aria-hidden="true" className="size-4" strokeWidth={3} />,
  closed: <Lock aria-hidden="true" className="size-3.5" />,
};
function TaskRow({
  to,
  state,
  title,
  detail,
}: {
  to: string;
  state: keyof typeof taskIcon;
  title: string;
  detail: string;
}) {
  return (
    <li>
      <Link to={to} className="flex min-h-16 items-center gap-3 px-3 py-3 transition-colors hover:bg-soft">
        <span
          className={`grid size-7 flex-none place-items-center rounded-full ${state === 'done' ? 'bg-ok text-white' : 'bg-pill text-muted'}`}
        >
          {taskIcon[state]}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={`text-[15px] font-semibold leading-5 [overflow-wrap:anywhere] ${state === 'closed' ? 'text-muted' : ''}`}
          >
            {title}
          </span>
          <span className="mt-1 text-[13px] leading-4 text-muted [overflow-wrap:anywhere]">{detail}</span>
        </span>
        {state !== 'closed' && (
          <span className="flex-none whitespace-nowrap rounded-full bg-pill px-3 py-1.5 text-[13px] font-semibold leading-4">
            Ändern
          </span>
        )}
      </Link>
    </li>
  );
}

// Completion ring (from the ui-redesign drafts): green arc for the done share, a check once nothing is open.
const RING_C = 2 * Math.PI * 14.5;
function Ring({ done, total, loading }: { done: number; total: number; loading: boolean }) {
  const complete = !loading && done === total;
  return (
    <span
      aria-hidden="true"
      className={`grid size-12 place-items-center rounded-full border border-black/10 ${complete ? 'bg-ok-tint text-ok' : 'bg-pill'}`}
    >
      {complete ? (
        <Check className="size-6" strokeWidth={3} />
      ) : (
        <svg viewBox="0 0 36 36" className="size-10 -rotate-90" fill="none">
          <circle cx="18" cy="18" r="14.5" strokeWidth="3.5" className="stroke-black/10" />
          {!loading && (
            <circle
              cx="18"
              cy="18"
              r="14.5"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={RING_C.toFixed(2)}
              strokeDashoffset={(RING_C * (1 - done / total)).toFixed(2)}
              className="stroke-ok transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
            />
          )}
        </svg>
      )}
    </span>
  );
}

// The panel radius combines the 28px avatar radius and the 16px header padding.
const accountPanelRadius = '[--account-panel-radius:2.75rem]';

// Both panels use bottom sheets on phones and anchored, nonmodal popovers on desktop.
function Panel({
  variant,
  label,
  descriptionId,
  trigger,
  title,
  actions,
  footer,
  container,
  nav,
  children,
}: {
  variant: 'account' | 'navigation';
  label: string;
  descriptionId?: string;
  trigger: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  container?: HTMLElement | null;
  nav?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const isDesktop = useDesktopViewport();
  const isAccount = variant === 'account';
  const triggerClass = isAccount ? 'flex items-center gap-1.5 rounded-full' : 'flex-none rounded-full';
  const headerClass = isAccount
    ? 'grid flex-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 p-4 [&>[role=alert]]:col-span-full'
    : 'flex flex-none items-center justify-between gap-3 p-1.5';
  const titleClass = `flex min-w-0 items-center ${isAccount ? 'gap-4' : 'gap-3'} text-xl font-extrabold leading-tight tracking-tight`;
  const closeClass = 'grid size-12 flex-none place-items-center rounded-full hover:bg-pill';
  const bodyClass = isAccount
    ? 'flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4'
    : 'min-h-0 overflow-y-auto overscroll-contain px-3 pt-1 pb-3 font-sans sm:px-4 sm:pb-4';
  const closeOnLink = (event: ReactMouseEvent<HTMLElement>) => {
    const link = (event.target as Element).closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setOpen(false);
  };
  const panelFooter = footer && (
    <div className="shrink-0 px-4 pb-4" onClick={closeOnLink}>
      {footer}
    </div>
  );
  if (isDesktop) {
    return (
      <Popover.Root open={open} onOpenChange={setOpen} modal={false}>
        <Popover.Trigger aria-label={label} aria-describedby={descriptionId} className={triggerClass}>
          {trigger}
        </Popover.Trigger>
        <Popover.Portal container={container}>
          <Popover.Positioner
            side="top"
            align="start"
            alignOffset={isAccount ? -6 : -72}
            sideOffset={10}
            collisionPadding={16}
            positionMethod="fixed"
            className="z-50"
          >
            <Popover.Popup
              className={`${accountPanelRadius} relative flex max-h-[min(var(--panel-height),calc(100dvh-8rem),var(--available-height,100dvh))] ${isAccount ? 'w-[360px] rounded-(--account-panel-radius) [--panel-height:36rem]' : 'w-[444px] rounded-[30px] [--panel-height:46rem]'} max-w-[calc(100vw-2rem)] flex-col overflow-hidden bg-white text-ink shadow-lg outline-none ring-1 ring-black/5 [--color-pill:#e4e6e9] transition-[transform,opacity] duration-150 ease-out data-[starting-style]:translate-y-1 data-[ending-style]:translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none`}
            >
              <div className={headerClass} onClick={closeOnLink}>
                <Popover.Title className={titleClass}>{title}</Popover.Title>
                {isAccount ? (
                  actions
                ) : (
                  <Popover.Close aria-label="Schließen" className={closeClass}>
                    <X aria-hidden="true" className="size-5" />
                  </Popover.Close>
                )}
              </div>
              {nav ? (
                <nav aria-label={nav} className={bodyClass} onClick={closeOnLink}>
                  {children}
                </nav>
              ) : (
                <div className={bodyClass} onClick={closeOnLink}>
                  {children}
                </div>
              )}
              {panelFooter}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={setOpen} swipeDirection="down">
      <Drawer.Trigger aria-label={label} aria-describedby={descriptionId} className={triggerClass}>
        {trigger}
      </Drawer.Trigger>
      <Drawer.Portal container={container}>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            className={`flex flex-col bg-white text-ink shadow-lg outline-none ring-1 ring-black/5 [--color-pill:#e4e6e9] transition-[transform,opacity] duration-200 ease-out [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-[swiping]:transition-none motion-reduce:transition-none ${isAccount ? dockBottomSheet : navigationBottomSheet}`}
          >
            <span
              aria-hidden="true"
              className={`w-10 rounded-full bg-pill min-[651px]:hidden ${isAccount ? 'absolute top-1 left-1/2 h-1 -translate-x-1/2' : 'mx-auto mt-2.5 h-1.5 flex-none'}`}
            />
            <div className={headerClass} onClick={closeOnLink}>
              <Drawer.Title className={titleClass}>{title}</Drawer.Title>
              {isAccount ? (
                actions
              ) : (
                <Drawer.Close aria-label="Schließen" className={closeClass}>
                  <X aria-hidden="true" className="size-5" />
                </Drawer.Close>
              )}
            </div>
            <Drawer.Content
              render={nav ? <nav aria-label={nav} /> : undefined}
              className={bodyClass}
              onClick={closeOnLink}
            >
              {children}
            </Drawer.Content>
            {panelFooter}
            {isAccount && (
              <Drawer.Close className="min-h-11 flex-none border-t border-line text-sm font-bold text-muted hover:bg-soft">
                Schließen
              </Drawer.Close>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const desktopPanelQuery = '(min-width: 651px)';
function useDesktopViewport() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(desktopPanelQuery);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(desktopPanelQuery).matches,
    () => false,
  );
}

// The account sheet is bottom-anchored below the desktop breakpoint.
const dockBottomSheet = `${accountPanelRadius} fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] w-screen max-w-[42rem] rounded-t-(--account-panel-radius) rounded-b-none pb-[env(safe-area-inset-bottom)] data-[ending-style]:[transform:translateY(100%)] data-[starting-style]:[transform:translateY(100%)] after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:bg-white`;
const navigationBottomSheet =
  'fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[444px] rounded-t-[30px] pb-[env(safe-area-inset-bottom)] data-[ending-style]:[transform:translateY(100%)] data-[starting-style]:[transform:translateY(100%)] after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:bg-white';

function AttentionDot({ className }: { className?: string }) {
  return <span aria-hidden="true" className={`size-2 shrink-0 rounded-full bg-bad ${className ?? ''}`} />;
}

// Redaktionsmenü for editors on every page, in Redaktion blue, next to the account pill.
function NavDrawer({
  container,
  attention,
  attentionDescription,
  protocols,
}: {
  container: HTMLElement | null;
  attention: ReturnType<typeof ticketAttention>;
  attentionDescription?: string;
  protocols: Document[];
}) {
  const session = useSession();
  const projects = projectsEnabled(session);
  return (
    <span className="flex-none rounded-[30px] bg-white p-1.5 shadow-lg ring-1 ring-black/5">
      <Panel
        variant="navigation"
        label="Redaktionsmenü"
        descriptionId={attentionDescription}
        nav="Redaktionsmenü"
        container={container}
        trigger={
          <span
            className={`${roundButton} relative bg-redaktion text-white hover:border-redaktion-dark hover:bg-redaktion-dark hover:shadow-[0_4px_0_var(--color-redaktion-dark)]`}
          >
            <Grip aria-hidden="true" className="size-6" />
            {attentionDescription && <AttentionDot className="absolute top-1 right-1 ring-2 ring-white" />}
          </span>
        }
        title={
          <>
            <span className="grid size-12 flex-none place-items-center">
              <Mark className="size-9" />
            </span>
            Redaktionsmenü
          </>
        }
      >
        {(attention.length > 0 || protocols.length > 0) && (
          <section aria-label="Deine nächsten Schritte" className="mb-3 grid gap-2">
            <h2 className="px-1 text-sm font-bold">Deine nächsten Schritte</h2>
            {attention.map(({ area, items }) => (
              <section key={area.id} aria-label={area.name} className="rounded-2xl bg-soft p-2">
                <h3 className="flex items-center gap-2 px-2 py-1 text-sm font-bold">
                  <AttentionDot />
                  {area.name}
                </h3>
                <ul>
                  {items.map(({ ticket, reason }) => (
                    <li key={ticket.id}>
                      <Link
                        to={`/tickets/${ticket.id}${reason === 'update' ? '' : '#review-heading'}`}
                        className="flex min-h-11 flex-col justify-center rounded-xl px-2 py-1.5 hover:bg-white"
                      >
                        <span className="break-words text-sm font-semibold">{ticket.title}</span>
                        <span className="text-xs text-muted">{ticketAttentionLabel[reason]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {protocols.length > 0 && (
              <section aria-label="Neue Protokolle" className="rounded-2xl bg-soft p-2">
                <h3 className="flex items-center gap-2 px-2 py-1 text-sm font-bold">
                  <AttentionDot />
                  Neue Protokolle
                </h3>
                <ul>
                  {protocols.map((doc) => (
                    <li key={doc.id}>
                      <Link
                        to={`/dokumente/${doc.id}`}
                        className="flex min-h-11 items-center rounded-xl px-2 py-1.5 hover:bg-white"
                      >
                        <span className="min-w-0 break-words text-sm font-semibold">{doc.title}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </section>
        )}
        <div className="grid grid-cols-4 gap-x-2 gap-y-3">
          <NavigationTile to="/" icon={UserRound} home="jahrgang">
            Startseite
          </NavigationTile>
          <NavigationTile to="/redaktion" icon={House} home="redaktion">
            Überblick
          </NavigationTile>
          {projects && (
            <NavigationGroup label="Projekte" columns={2}>
              <NavigationTile to="/tickets" icon={SquareKanban}>
                Aufgaben
              </NavigationTile>
              <NavigationTile to="/dokumente" icon={Files}>
                Dokumente
              </NavigationTile>
            </NavigationGroup>
          )}
          <NavigationGroup label="Inhalte" columns={2}>
            <NavigationTile to="/sammlungen" icon={Vote} label="Alle Abstimmungen">
              Abstimmungen
            </NavigationTile>
            <NavigationTile to="/redaktion/beitraege" icon={ClipboardList} label="Alle Beiträge">
              Beiträge
            </NavigationTile>
          </NavigationGroup>
          {session.user.role === 'admin' && (
            <NavigationGroup label="Verwaltung" columns={4}>
              <NavigationTile to="/verwaltung/statistiken" icon={ChartNoAxesCombined}>
                Statistiken
              </NavigationTile>
              <NavigationTile to="/verwaltung/personen" icon={Users}>
                Personen
              </NavigationTile>
              <NavigationTile to="/verwaltung/protokoll" icon={ScrollText} label="Aktivitätsprotokoll">
                Protokoll
              </NavigationTile>
              {projects && (
                <NavigationTile to="/verwaltung/bereiche" icon={LayoutGrid}>
                  Bereiche
                </NavigationTile>
              )}
              <NavigationTile to="/verwaltung/email" icon={Mail}>
                E-Mail
              </NavigationTile>
            </NavigationGroup>
          )}
        </div>
        <Link
          to={moderationPath}
          className="mt-3 flex min-h-12 items-center justify-between rounded-2xl bg-[#edf2f9] px-4 font-sans text-sm font-bold text-[#203758] hover:bg-[#dbe7f8]"
        >
          Moderation <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Panel>
    </span>
  );
}

const ticketAttentionLabel = {
  review: 'Freigabe prüfen',
  changes: 'Änderungen gewünscht',
  update: 'Seit mindestens 7 Tagen ohne Update',
};

function NavigationGroup({ label, columns, children }: { label: string; columns: 2 | 4; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid grid-cols-subgrid gap-y-1.5 ${columns === 2 ? 'col-span-2' : 'col-span-4'}`}
    >
      <p className="col-span-full flex items-center gap-2 text-xs font-bold text-[#4c5870] after:h-px after:flex-1 after:bg-[#e1e7f0]">
        {label}
      </p>
      {children}
    </div>
  );
}

function NavigationTile({
  to,
  icon: Icon,
  home,
  label,
  children,
}: {
  to: string;
  icon: LucideIcon;
  home?: 'jahrgang' | 'redaktion';
  label?: string;
  children: string;
}) {
  const { pathname } = useLocation();
  const active = (pathname.replace(/\/+$/, '') || '/') === to;
  const shape = home
    ? 'col-span-2 aspect-square justify-between p-3.5 [--tile-radius:28px] supports-[corner-shape:squircle]:[--tile-radius:58px] sm:p-5'
    : 'min-h-16 aspect-square justify-center gap-1 px-0.5 py-1 text-center [--tile-radius:14px] max-[359px]:px-0 supports-[corner-shape:squircle]:[--tile-radius:29px]';
  const surface = {
    jahrgang: 'bg-[#f8e6e8] text-[#711f2c] hover:bg-[#f4d8dc]',
    redaktion: 'bg-redaktion text-white hover:bg-redaktion-dark',
    default: 'bg-[#edf2f9] text-[#203758] hover:bg-[#dbe7f8]',
  }[home ?? 'default'];
  return (
    <Link
      to={to}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={`menu-outlined navigation-tile flex min-w-0 flex-col rounded-(--tile-radius) transition-[background-color,scale] active:scale-[.98] supports-[corner-shape:squircle]:[corner-shape:squircle] ${shape} ${surface}`}
    >
      <Icon
        aria-hidden="true"
        className={home ? 'size-9 sm:size-11' : 'size-5 self-center sm:size-6'}
        strokeWidth={1.75}
      />
      {home ? (
        <span className="flex flex-col gap-1">
          <span className="text-xl leading-none font-extrabold tracking-tight sm:text-2xl">
            {home === 'jahrgang' ? 'Jahrgang' : 'Redaktion'}
          </span>
          <span className="text-sm leading-tight font-semibold">{children}</span>
        </span>
      ) : (
        <span className="text-[11px] leading-tight font-bold [overflow-wrap:anywhere] max-[359px]:text-[10px] max-[359px]:tracking-[-0.035em] sm:text-xs">
          {children}
        </span>
      )}
    </Link>
  );
}

const participationColor = (percent: number) => {
  const from = [209, 213, 219];
  const to = [22, 101, 52];
  return `rgb(${from.map((value, index) => Math.round(value + ((to[index] - value) * percent) / 100)).join(', ')})`;
};

// projects: the route belongs to the PROJECT_MANAGEMENT tools and disappears with the flag.
function RoleGuard({
  children,
  admin = false,
  projects = false,
}: {
  children: ReactNode;
  admin?: boolean;
  projects?: boolean;
}) {
  const session = useSession();
  const { user } = session;
  const allowed = (admin ? user.role === 'admin' : editorial(user)) && (!projects || projectsEnabled(session));
  return allowed ? children : <Navigate to={editorial(user) ? '/redaktion' : '/'} replace />;
}

// ---------- home ----------

/** Editors can move between the student and editorial side from every page; the active side follows the page's theme. */
function HomeModeSwitch({
  active,
  attentionDescription,
}: {
  active: 'jahrgang' | 'redaktion';
  attentionDescription?: string;
}) {
  return (
    <nav aria-label="Bereich wechseln" className="ml-auto flex min-w-0 flex-none justify-end">
      <div className="flex rounded-full border border-black/10 bg-white p-1">
        <Link
          to="/"
          aria-current={active === 'jahrgang' ? 'page' : undefined}
          className={`min-h-10 rounded-full px-2.5 py-2 text-center text-sm font-bold transition-colors sm:px-3 ${active === 'jahrgang' ? 'bg-ink text-white' : 'text-ink hover:bg-soft'}`}
        >
          Jahrgang
        </Link>
        <Link
          to="/redaktion"
          aria-current={active === 'redaktion' ? 'page' : undefined}
          aria-describedby={attentionDescription}
          className={`relative min-h-10 rounded-full px-2.5 py-2 text-center text-sm font-bold transition-colors sm:px-3 ${active === 'redaktion' ? 'bg-redaktion text-white' : 'text-ink hover:bg-soft'}`}
        >
          Redaktion
          {attentionDescription && <AttentionDot className="absolute top-0 right-0 ring-2 ring-white" />}
        </Link>
      </div>
    </nav>
  );
}

/** Original category marks from the student tiles, kept small beside the repeatable collection title. */
function RepeatableIcon({ kind }: { kind: Category['kind'] }) {
  if (kind === 'photo')
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zm3.5 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM4.5 17.5h15l-4.4-5.5a1 1 0 0 0-1.56 0l-3.1 3.85-1.58-1.9a1 1 0 0 0-1.54 0L4.5 17.5z" />
      </svg>
    );
  if (kind === 'quote')
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M4.5 5h4.2A2.3 2.3 0 0 1 11 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46H5.2A2.2 2.2 0 0 1 3 11V7.2A2.2 2.2 0 0 1 4.5 5zm10.5 0h4.2A2.3 2.3 0 0 1 21.5 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46h-2.2A2.2 2.2 0 0 1 13.5 11V7.2A2.2 2.2 0 0 1 15 5z" />
      </svg>
    );
  if (kind === 'memory')
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.4c.42 0 .79.26.93.66l1.95 5.66 5.66 1.95a.98.98 0 0 1 0 1.86l-5.66 1.95-1.95 5.66a.98.98 0 0 1-1.86 0l-1.95-5.66-5.66-1.95a.98.98 0 0 1 0-1.86l5.66-1.95 1.95-5.66c.14-.4.51-.66.93-.66z" />
      </svg>
    );
  if (kind === 'idea')
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.5a6.8 6.8 0 0 0-4.1 12.22c.68.52 1.1 1.32 1.1 2.18v.35A1.25 1.25 0 0 0 10.25 18.5h3.5A1.25 1.25 0 0 0 15 17.25v-.35c0-.86.42-1.66 1.1-2.18A6.8 6.8 0 0 0 12 2.5zM9.6 20a.9.9 0 0 0 0 1.8h4.8a.9.9 0 1 0 0-1.8H9.6z" />
      </svg>
    );
  if (kind === 'steckbrief')
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2.75" y="4.75" width="18.5" height="14.5" rx="3.2" />
        <circle cx="8.6" cy="10.4" r="2.1" />
        <path d="M5.6 15.9c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14.25 10h4.25M14.25 13.75h2.75" />
      </svg>
    );
  return null;
}

function StudentHome() {
  const { user } = useSession();
  const categories = useData<Category[]>('/categories');
  const submissions = useData<Submission[]>('/submissions');
  const myBallots = useData<MyBallot[]>('/me/ballots');
  const ballots = (categories.data ?? []).filter((c) => isBallot(c.kind));
  const todoBallots = ballots.filter((c) => c.status === 'open' && !c.hidden && !hasVoted(c)).sort(newestOpened);
  const own = (submissions.data ?? []).filter((s) => s.author_id === user.id);
  const ownBallots = myBallots.data ?? [];
  const availableContributions = (categories.data ?? []).filter(
    (c) => c.status === 'open' && isSubmissionCollection(c.kind),
  );
  const repeatableContributions = availableContributions.filter((c) => c.repeatable);
  const waitingForQueue =
    categories.isPending || (submissions.isPending && availableContributions.some((c) => !c.repeatable));
  const oneOffContributions = (submissions.data && !submissions.error ? availableContributions : [])
    .filter((c) => !c.repeatable && !own.some((s) => s.category_id === c.id))
    .sort(newestOpened);
  const todo = [...todoBallots, ...oneOffContributions];
  const profiles = (categories.data ?? []).filter((c) => c.kind === 'steckbrief' && !c.hidden && c.status !== 'draft');
  return (
    <>
      <h1 className="sr-only">Jahrgang</h1>
      {categories.error ? (
        <Failure error={categories.error} retry={() => categories.refetch()} />
      ) : (
        !waitingForQueue && <PollStack items={todo} />
      )}

      {profiles.map((c) => (
        <section key={c.id} aria-label={c.name} className="mt-8 rounded-ui bg-soft p-5 font-sans sm:p-6">
          <h2 className={heading}>{c.name}</h2>
          {!!c.my_suggestion_decisions && (
            <Link className={btn.text + ' mt-2 min-h-11'} to={`/sammlungen/${c.id}`}>
              {plural(c.my_suggestion_decisions, 'Vorschlag wartet', 'Vorschläge warten')} auf deine Freigabe <Arrow />
            </Link>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {(c.status === 'open' || own.some((s) => s.category_id === c.id)) && (
              <Link className={btn.secondary} to={`/sammlungen/${c.id}`}>
                Mein Steckbrief
              </Link>
            )}
            <Link className={btn.primary} to={`/sammlungen/${c.id}?teil=jahrgang`}>
              {c.status === 'open' ? 'Für andere schreiben' : 'Meine Vorschläge'} <Arrow />
            </Link>
          </div>
        </section>
      ))}
      <section aria-labelledby="home-wiederholbar" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="home-wiederholbar" className={heading}>
            Wiederholbar
          </h2>
          {editorial(user) && (
            <Link to="/sammlungen?neu" className={`${btn.redaktion} ml-auto`}>
              <Plus aria-hidden="true" className="size-4 shrink-0" /> Neue Abstimmung
            </Link>
          )}
        </div>
        <div className="mt-4">
          {categories.isPending ? (
            <Loading />
          ) : categories.error ? (
            <Failure error={categories.error} retry={() => categories.refetch()} />
          ) : repeatableContributions.length === 0 ? (
            <Empty>Gerade gibt es keine offenen wiederholbaren Abstimmungen.</Empty>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {repeatableContributions.map((collection) => {
                const ownCount = own.filter((submission) => submission.category_id === collection.id).length;
                return (
                  <li key={collection.id} className="min-w-0">
                    <Link
                      to={`/beitraege/neu?kategorie=${collection.id}`}
                      className="flex h-full flex-col gap-3 rounded-ui border border-line bg-paper p-5 transition-colors [corner-shape:squircle] hover:border-ink"
                    >
                      <h3 className={`${heading} flex min-w-0 items-start gap-2`}>
                        <span className="mt-1 shrink-0 text-muted">
                          <RepeatableIcon kind={collection.kind} />
                        </span>
                        <span className="line-clamp-2 min-w-0 break-words">{collection.name}</span>
                      </h3>
                      {collection.description && (
                        <p className="line-clamp-3 break-words text-[15px] text-muted">{collection.description}</p>
                      )}
                      {collection.closes_at && (
                        <span className="text-sm text-muted">Bis {day(collection.closes_at)}</span>
                      )}
                      <span className="mt-auto flex items-center justify-between gap-3 pt-2 text-sm">
                        <span className="text-muted">
                          {submissions.isPending || submissions.error
                            ? 'Beiträge ansehen'
                            : ownCount === 0
                              ? 'Noch nichts eingereicht'
                              : `${ownCount} eigene ${ownCount === 1 ? 'Einreichung' : 'Einreichungen'}`}
                        </span>
                        <Arrow />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="home-beitraege" className="mt-10">
        <h2 id="home-beitraege" className={heading}>
          Deine Beiträge
        </h2>
        <div className="mt-4">
          {submissions.isPending || categories.isPending || myBallots.isPending ? (
            <Loading />
          ) : submissions.error || categories.error || myBallots.error ? (
            <Failure
              error={(submissions.error ?? categories.error ?? myBallots.error)!}
              retry={() => {
                submissions.refetch();
                categories.refetch();
                myBallots.refetch();
              }}
            />
          ) : own.length || ownBallots.length ? (
            <>
              <SubmissionList items={own} categories={categories.data ?? []} ballots={ownBallots} limit={3} />
              <Link to="/beitraege" className={`${btn.text} mt-4 min-h-11`}>
                Meine Beiträge <Arrow />
              </Link>
            </>
          ) : (
            <Empty>Die erste Geschichte wartet auf dich. Such dir oben eine Abstimmung aus.</Empty>
          )}
        </div>
      </section>

      <p className={`${notice} mt-10 text-muted`}>
        <strong className="font-semibold text-ink">Unsere Erinnerungen bleiben im Jahrgang.</strong> Nur du und
        berechtigte Mitglieder der Redaktion können deine Beiträge sehen.
      </p>
    </>
  );
}

function EditorialHome() {
  const session = useSession();
  const { user } = session;
  const isAdmin = user.role === 'admin';
  const projects = projectsEnabled(session);
  const users = useData<User[]>('/admin/users', isAdmin);
  const categories = useData<Category[]>('/categories');
  const submissions = useData<Submission[]>('/submissions');
  const waiting = (users.data ?? [])
    .filter((u) => u.status === 'commissioned')
    .sort((a, b) => time(b.created_at) - time(a.created_at));
  const latest = isAdmin
    ? (categories.data ?? []).toSorted(newestOpened).slice(0, 4)
    : (categories.data ?? [])
        .filter((c) => isBallot(c.kind) && canEdit(user, c.id))
        .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || newestOpened(a, b));
  const writableCategoryIds = new Set((categories.data ?? []).filter((c) => canEdit(user, c.id)).map((c) => c.id));
  const writableSubmissions = (submissions.data ?? []).filter((s) => writableCategoryIds.has(s.category_id));
  const recentSubmissions = writableSubmissions.toSorted((a, b) => time(b.created_at) - time(a.created_at)).slice(0, 3);
  const figure = 'block text-4xl font-extrabold tabular-nums leading-none tracking-tight';
  const state = (q: { isPending: boolean; error: Error | null; refetch: () => unknown }) =>
    q.isPending ? (
      <div className="mt-4">
        <Loading />
      </div>
    ) : q.error ? (
      <div className="mt-4">
        <Failure error={q.error} retry={() => q.refetch()} />
      </div>
    ) : null;
  const managerCategoriesState =
    categories.isPending || submissions.isPending ? (
      <div className="mt-4">
        <Loading />
      </div>
    ) : categories.error || submissions.error ? (
      <div className="mt-4">
        <Failure
          error={(categories.error ?? submissions.error)!}
          retry={() => {
            categories.refetch();
            submissions.refetch();
          }}
        />
      </div>
    ) : null;
  const initials = (name: string) =>
    name
      .replace(/\(.*?\)/g, '')
      .split(/\s+/)
      .filter((w) => /^\p{L}/u.test(w))
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  const collections = (
    <section aria-labelledby="home-neueste" className={card}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="home-neueste" className={`${heading} flex items-center gap-2`}>
          <Vote aria-hidden="true" className="size-[18px] shrink-0" />
          {isAdmin ? 'Neueste Abstimmungen' : 'Meine Abstimmungen'}
        </h2>
        <Link to="/sammlungen" className={btn.text}>
          Alle <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </div>
      {state(categories) ??
        (latest.length === 0 ? (
          <div className="mt-4">
            {isAdmin ? (
              <Empty>Noch keine Abstimmung.</Empty>
            ) : (
              <Empty>Dir sind noch keine Abstimmungen zugewiesen.</Empty>
            )}
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {latest.map((c) => {
              const participation = isBallot(c.kind) ? c.participation : null;
              const showParticipation = Boolean(participation);
              const voted = participation?.voted ?? 0;
              const eligible = participation?.eligible ?? 0;
              const percent = eligible === 0 ? 0 : Math.max(0, Math.min(100, (voted / eligible) * 100));
              return (
                <li key={c.id} className="min-w-0">
                  <Link
                    to={`/redaktion/sammlungen/${c.id}`}
                    className={`-mx-2 flex gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-pop/30 ${showParticipation ? 'items-start' : 'items-center'}`}
                  >
                    <KindIcon
                      icon={kindIcon[c.kind]}
                      className={`size-4 shrink-0 text-muted ${showParticipation ? 'mt-1' : ''}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <strong className="line-clamp-2 min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">
                          {c.name}
                        </strong>
                        {isBallot(c.kind) && <Badge status={c.status} />}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {[kindLabel[c.kind], c.status === 'open' && isBallot(c.kind) ? since(c.opened_at) : '']
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                      {showParticipation && (
                        <span className="mt-2 block">
                          <span className="flex items-center gap-1 text-[12px] leading-4 text-muted">
                            <span className="tabular-nums">
                              {voted} von {eligible}
                            </span>{' '}
                            abgestimmt
                          </span>
                          <span
                            role="progressbar"
                            aria-label={`Wahlbeteiligung: ${c.name}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={percent}
                            aria-valuetext={`${voted} von ${eligible} Personen abgestimmt (${Math.round(percent)} %)`}
                            className="mt-1 block h-1.5 overflow-hidden rounded-full"
                            style={{ backgroundColor: '#e5e7eb' }}
                          >
                            <span
                              aria-hidden="true"
                              className="block h-full rounded-full"
                              style={{ width: `${percent}%`, backgroundColor: participationColor(percent) }}
                            />
                          </span>
                        </span>
                      )}
                    </span>
                    {showParticipation && (
                      <span className="w-24 flex-none whitespace-nowrap pt-0.5 text-right">
                        <strong className="block text-3xl font-extrabold tabular-nums leading-none tracking-tight">
                          {Math.round(percent)}%
                        </strong>
                        <span className="mt-1 block text-[12px] font-normal leading-4 text-muted">Teilgenommen</span>
                      </span>
                    )}
                  </Link>
                  <DevDebug
                    label="Abstimmung"
                    data={{
                      id: c.id,
                      status: c.status,
                      kind: c.kind,
                      version: c.version,
                      options: c.options.length,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        ))}
      {!isAdmin && (
        <Link to="/sammlungen?neu" className={`${btn.redaktion} mt-5`}>
          <Plus aria-hidden="true" className="size-4 shrink-0" /> Neue Abstimmung
        </Link>
      )}
    </section>
  );
  return (
    <>
      <h1 className="sr-only">Redaktion</h1>
      {projects && <TicketCarousel user={session} />}
      <section aria-labelledby="home-arbeitsbereich" className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="home-arbeitsbereich" className={heading}>
            Arbeitsbereich
          </h2>
          <Link className={btn.text + ' min-h-11'} to={moderationPath}>
            Moderation <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div data-wide className={`grid items-start gap-4 ${projects ? 'lg:grid-cols-2' : ''}`}>
          {collections}
          {projects && <DocumentTiles limit={6} />}
        </div>
      </section>
      {(isAdmin || !projects) && (
        <section aria-labelledby="home-sammlungen" className="mb-10">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="home-sammlungen" className={heading}>
              Abstimmungen
            </h2>
            <Link to="/sammlungen?neu" className={btn.redaktion}>
              <Plus aria-hidden="true" className="size-4 shrink-0" /> Neue Abstimmung
            </Link>
          </div>
          {(isAdmin ? state(categories) : managerCategoriesState) ?? (
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-3">
              {visibleKinds(session).map((kind) => {
                const mine = (categories.data ?? []).filter((c) => c.kind === kind && canEdit(user, c.id));
                const ids = new Set(mine.map((c) => c.id));
                const n = writableSubmissions.filter((s) => ids.has(s.category_id)).length;
                const submissionsKind = isSubmissionCollection(kind);
                return (
                  <li key={kind} className="min-w-0">
                    <Link
                      to={`/sammlungen?klasse=${kind}`}
                      className="flex h-full flex-col rounded-ui bg-white p-4 transition-transform hover:-translate-y-0.5 hover:bg-pop/40 active:scale-[.99] sm:p-5"
                    >
                      <span className="flex items-center gap-2">
                        <KindIcon icon={kindIcon[kind]} className="size-4 text-muted" />
                        <strong className="min-w-0 truncate text-[15px] font-bold">{kindLabel[kind]}</strong>
                      </span>
                      <span className="mt-5 flex items-baseline gap-2">
                        <strong className={figure}>{categories.isPending ? '–' : mine.length}</strong>{' '}
                        <span className="text-[13px] text-muted">
                          {mine.length === 1 ? 'Abstimmung' : 'Abstimmungen'}
                        </span>
                      </span>
                      {submissionsKind ? (
                        <span className="mt-4 text-[13px] text-muted">
                          <strong className="text-lg font-extrabold tabular-nums leading-tight text-ink">
                            {submissions.isPending ? '–' : n}
                          </strong>{' '}
                          {n === 1 ? 'Beitrag' : 'Beiträge'}
                        </span>
                      ) : (
                        <span className="mt-4 grid grid-cols-2 gap-2 text-[13px] text-muted">
                          <span>
                            <strong className="block text-lg font-extrabold tabular-nums leading-tight text-ink">
                              {mine.filter((c) => c.status === 'open' && !c.hidden).length}
                            </strong>{' '}
                            offen
                          </span>{' '}
                          <span>
                            <strong className="block text-lg font-extrabold tabular-nums leading-tight text-ink">
                              {mine.filter((c) => c.status === 'closed' || c.status === 'expired').length}
                            </strong>{' '}
                            beendet
                          </span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {isAdmin ? (
        <section aria-labelledby="home-personen" className={card}>
          <h2 id="home-personen" className={`${heading} flex items-center gap-2`}>
            <Users aria-hidden="true" className="size-[18px] shrink-0" />
            Personen
          </h2>
          {state(users) ?? (
            <>
              <div className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
                <p>
                  <strong className={figure}>{users.data?.length}</strong>
                  <span className="mt-1.5 block text-[13px] text-muted">Angemeldet</span>
                </p>
                <p>
                  <strong className={`${figure} ${waiting.length ? 'text-wait' : ''}`}>{waiting.length}</strong>
                  <span className="mt-1.5 block text-[13px] text-muted">
                    {waiting.length === 1 ? 'ist' : 'sind'} vorbereitet
                  </span>
                </p>
              </div>
              <h3 className="mt-7 flex items-center gap-2 text-sm font-bold">
                <Hourglass aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0 text-muted" />
                Vorbereitet, noch nicht freigeschaltet
              </h3>
              {waiting.length === 0 ? (
                <p className="mt-2 flex items-center gap-2 text-[15px] text-muted">
                  <UserCheck aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
                  Alle sind freigeschaltet.
                </p>
              ) : (
                <ul aria-label="Noch nicht freigeschaltet" className="mt-2 divide-y divide-line">
                  {waiting.slice(0, 3).map((u) => (
                    <li key={u.id}>
                      <Link
                        to="/verwaltung/personen"
                        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-pop/30"
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-8 flex-none place-items-center rounded-full bg-soft text-xs font-bold text-ink"
                        >
                          {initials(u.name) || '?'}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{u.name}</span>
                        <span className="flex-none text-[13px] text-muted">{since(u.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {waiting.length > 3 && <p className="mt-1 text-[13px] text-muted">und {waiting.length - 3} weitere</p>}
              <Link to="/verwaltung/personen" className={`${btn.text} mt-5 self-start`}>
                Zugänge verwalten <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
              <Link to="/verwaltung/statistiken" className={`${btn.text} mt-3 self-start`}>
                Statistiken <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
              <Link to="/verwaltung/email" className={`${btn.text} mt-3 self-start`}>
                E-Mail-Versand verwalten <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
              <Link to="/verwaltung/protokoll" className={`${btn.text} mt-3 self-start`}>
                Aktivitätsprotokoll <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
              {projects && (
                <Link to="/verwaltung/bereiche" className={`${btn.text} mt-3 self-start`}>
                  Bereiche verwalten <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </Link>
              )}
              <DevDebug
                label="Personen"
                data={{
                  total: users.data?.length ?? 0,
                  waiting: waiting.length,
                  admins: (users.data ?? []).filter((u) => u.role === 'admin').length,
                }}
              />
            </>
          )}
        </section>
      ) : (
        <section aria-labelledby="home-beitraege" className={card}>
          <h2 id="home-beitraege" className={`${heading} flex items-center gap-2`}>
            <FileText aria-hidden="true" className="size-[18px] shrink-0" />
            Gesammelte Beiträge
          </h2>
          <p className="mt-5">
            <strong className={figure}>
              {categories.isPending || submissions.isPending || categories.error || submissions.error
                ? '–'
                : writableSubmissions.length}
            </strong>
            <span className="mt-1.5 block text-[13px] text-muted">In deinen zugewiesenen Abstimmungen</span>
          </p>
          {categories.isPending || submissions.isPending ? (
            <div className="mt-4">
              <Loading />
            </div>
          ) : categories.error || submissions.error ? (
            <div className="mt-4">
              <Failure
                error={(categories.error ?? submissions.error)!}
                retry={() => {
                  categories.refetch();
                  submissions.refetch();
                }}
              />
            </div>
          ) : recentSubmissions.length === 0 ? (
            <div className="mt-4">
              <Empty>In deinen zugewiesenen Abstimmungen gibt es noch keine Beiträge.</Empty>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentSubmissions.map((submission) => (
                <li key={submission.id}>
                  <Link
                    to={`/redaktion/beitraege/${submission.id}`}
                    className="-mx-2 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-pop/30"
                  >
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[15px] font-semibold">{submission.title}</strong>
                      <small className="mt-0.5 block text-[13px] text-muted">
                        {categories.data?.find((c) => c.id === submission.category_id)?.name ?? 'Beitrag'} ·{' '}
                        {date(submission.created_at)}
                      </small>
                    </span>
                    <Badge status={submission.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
