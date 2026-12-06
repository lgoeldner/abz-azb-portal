import { Drawer } from '@base-ui/react/drawer';
import { Popover } from '@base-ui/react/popover';
import {
  ArrowRight,
  Check,
  ClipboardList,
  Files,
  FileText,
  Grip,
  Hourglass,
  House,
  Library,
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
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import {
  api,
  ApiError,
  canEdit,
  date,
  editorial,
  json,
  setCsrf,
  type Category,
  type Me,
  type MyBallot,
  type Submission,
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
  PageHead,
  Session,
  SubmissionList,
  card,
  btn,
  allKinds,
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
import { Board, NewTicket, TicketPage } from './tickets';
import { MyTasks } from './TicketCards';
import { DocumentPage, DocumentsPage, DocumentTiles, NewDocument } from './Documents';
import { EmailAdmin } from './EmailAdmin';
import { ContributionDetail, Contributions, Editorial, NewContribution, NotFound } from './pages';
import { SammlungDetail, Sammlungen } from './sammlungen';
import { Settings as AccountSettings } from './Settings';
import { ConsentStep, LegalLinks } from './Consent';
import { DevDebug } from './DevDebug';
import { PollStack } from './PollStack';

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
          <Route path="admin" element={<Navigate to="/verwaltung/personen" replace />} />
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
const statusOrder = { open: 0, draft: 1, closed: 2 } as const;

// Colours follow the surrounding page; `workspace` pins the Redaktion palette (corner, 27, ink, paper) on any page.
function Mark({ className = 'size-8', workspace }: { className?: string; workspace?: 'redaktion' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className={`flex-none ${className}`} data-workspace={workspace}>
      <g transform="rotate(-7 20 20)">
        <path d="M5 4h30a2 2 0 0 1 2 2v28a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" className="fill-ink" />
        <path d="M37 6v11H26a2 2 0 0 1-2-2V4h11a2 2 0 0 1 2 2z" className="fill-accent" />
        <path d="M24 4v11a2 2 0 0 0 2 2h11" fill="none" strokeWidth="1.5" className="stroke-paper" />
        <text x="4.5" y="31" fontSize="21" fontWeight="800" letterSpacing="-1.5" className="fill-pop font-display">
          27
        </text>
        <rect x="6" y="9" width="13" height="2.4" rx="1.2" className="fill-paper" />
      </g>
    </svg>
  );
}
function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark className="size-8" />
      <span
        className={`${compact ? 'hidden min-[440px]:inline' : ''} font-serif text-[1.575rem] leading-7 tracking-tighter`}
      >
        abizeitbetrug.de
      </span>
    </span>
  );
}
function Logout({ row = false }: { row?: boolean }) {
  const action = useAction();
  return (
    <>
      {action.feedback}
      <button
        type="button"
        className={
          row
            ? 'flex min-h-11 items-center gap-3 rounded-full px-4 text-left text-[15px] font-semibold text-red-700 transition-transform hover:bg-red-100 active:scale-[.98] disabled:opacity-50'
            : btn.text
        }
        disabled={action.busy}
        onClick={() =>
          action.run(async () => {
            await api('/auth/logout', json('POST'));
            window.location.assign('/');
          })
        }
      >
        {row ? (
          <>
            <LogOut aria-hidden="true" className="size-5 shrink-0" /> Abmelden
          </>
        ) : (
          <>
            Abmelden <Arrow />
          </>
        )}
      </button>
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
const floatBottom = 'bottom-[max(1rem,env(safe-area-inset-bottom))]';

function Layout() {
  const { user } = useSession();
  const { pathname } = useLocation();
  const pagePath = pathname.replace(/\/+$/, '') || '/';
  const homeMode = editorial(user) && (pagePath === '/' || pagePath === '/redaktion');
  const redaktionMode = pagePath === '/redaktion';
  // Styling belongs to the page: editorial pages get the Redaktion theme, all others the default one.
  const redaktion =
    editorial(user) &&
    (pathname === '/sammlungen' ||
      ['/redaktion', '/tickets', '/dokumente', '/verwaltung/'].some((p) => pathname.startsWith(p)));
  const [root, setRoot] = useState<HTMLElement | null>(null); // portal target keeps the workspace theme variables
  return (
    <>
      <div data-workspace={redaktion ? 'redaktion' : undefined} ref={setRoot}>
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
          {editorial(user) && <NavDrawer container={root} />}
        </div>
        <div className="flex min-h-screen flex-col bg-paper pb-24 min-[651px]:pb-36">
          {/* The one page width: 85ch of content, wider for pages with a data-wide grid; the ticket board is widest. */}
          <main
            id="inhalt"
            className={`mx-auto w-full flex-1 px-6 py-6 sm:px-8 sm:py-8 ${pathname === '/tickets' ? 'max-w-[96rem]' : 'max-w-[calc(85ch+4rem)] has-[[data-wide]]:max-w-5xl'}`}
          >
            <div className="mb-8 flex min-w-0 items-center justify-start gap-2">
              <Link
                to={redaktion ? '/redaktion' : '/'}
                aria-label="AbiZeitBetrug Startseite"
                className="inline-flex min-w-0 flex-none rounded-full"
              >
                <Brand compact={homeMode} />
              </Link>
              {homeMode && <HomeModeSwitch active={redaktionMode ? 'redaktion' : 'jahrgang'} />}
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
          </footer>
        </div>
      </div>
    </>
  );
}

// Set by the auth service's magic-link page after each of the first three email logins on a browser without a
// passkey; the hint above the settings gear stays until closed or the gear is used.
const settingsHintKey = 'abizeit-settings-hint';

// Account controls, the same pill on every screen: the avatar opens Einstellungen and Abmelden, the ring
// shows how much of the open work is done and opens the own contributions.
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
      className="relative flex items-center gap-1.5 rounded-[30px] bg-white p-1.5 shadow-lg ring-1 ring-black/5 [--color-pill:#e4e6e9]"
    >
      {hint && location.pathname !== '/einstellungen' && (
        <span
          role="status"
          className="absolute bottom-full left-0 mb-3 w-64 rounded-ui bg-ink p-3 pr-9 text-sm text-white"
        >
          Tipp: Richte unter Einstellungen einen Passkey (Login mit Fingerabdruck / Face ID) oder Google ein. Dann
          brauchst du keinen E-Mail-Link mehr.
          <button
            type="button"
            aria-label="Hinweis schließen"
            onClick={closeHint}
            className="absolute right-2 top-2 grid size-6 place-items-center rounded-full hover:bg-white/20"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </span>
      )}
      <Panel
        key={`settings:${location.key}`}
        variant="account"
        label="Konto öffnen"
        trigger={<Avatar user={user} className="size-12 border-[3px] border-white text-lg ring-1 ring-black/10" />}
        title={
          <>
            <Avatar user={user} className="size-12 text-lg" />
            <span className="min-w-0 break-words">{user.name}</span>
          </>
        }
      >
        <DrawerLink to="/einstellungen" icon={Settings} onClick={closeHint}>
          Einstellungen
        </DrawerLink>
        <Logout row />
      </Panel>
      <Panel
        key={`abgaben:${location.key}`}
        variant="progress"
        label={`Abgaben: ${status}`}
        trigger={<Ring done={tasks?.done.length ?? 0} total={total} loading={!tasks} />}
        title={
          <>
            <Ring done={tasks?.done.length ?? 0} total={total} loading={!tasks} />
            <span className="flex min-w-0 flex-col">
              Deine Beiträge
              <span className="text-sm font-semibold tracking-normal text-muted">{status}</span>
            </span>
          </>
        }
      >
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
            <DrawerLink to="/beitraege" icon={ArrowRight}>
              Meine Beiträge
            </DrawerLink>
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
    (c) => c.status === 'open' && !c.repeatable && (isBallot(c.kind) || isSubmissionCollection(c.kind)),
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
      <h3 className="px-3 pb-2 text-sm font-bold text-muted">{label}</h3>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--progress-content-radius)] border border-line bg-white">
        {children}
      </ul>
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

// Account and progress open as bottom sheets on phones. Desktop progress uses an anchored popover.
// The editorial drawer opens above the dock on desktop. Its bottom offset follows the dock in Layout.
function Panel({
  variant,
  label,
  trigger,
  title,
  container,
  nav,
  children,
}: {
  variant: 'account' | 'progress' | 'navigation';
  label: string;
  trigger: ReactNode;
  title: ReactNode;
  container?: HTMLElement | null;
  nav?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useDesktopViewport();
  const isProgress = variant === 'progress';
  const useDesktopPopover = isProgress && isDesktop;
  const bottomAnchored = variant !== 'navigation';
  const headerClass = 'flex flex-none items-center justify-between gap-3 p-1.5';
  const titleClass = 'flex min-w-0 items-center gap-3 text-xl font-extrabold leading-tight tracking-tight';
  const closeClass = 'grid size-12 flex-none place-items-center rounded-full hover:bg-pill';
  const bodyClass = isProgress
    ? 'flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4'
    : 'flex flex-col overflow-y-auto overscroll-contain px-1.5 pb-1.5';
  const closeOnLink = (event: ReactMouseEvent<HTMLElement>) => {
    const link = (event.target as Element).closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setOpen(false);
  };
  // Scale out of the trigger's centre; offsetLeft/Top ignore the running transform.
  const growFromTrigger = (el: HTMLElement | null) => {
    const t = triggerRef.current?.getBoundingClientRect();
    if (el && t)
      el.style.transformOrigin = `${t.left + t.width / 2 - el.offsetLeft}px ${t.top + t.height / 2 - el.offsetTop}px`;
  };

  if (useDesktopPopover) {
    return (
      <Popover.Root open={open} onOpenChange={setOpen} modal={false}>
        <Popover.Trigger ref={triggerRef} aria-label={label} className="flex-none rounded-full">
          {trigger}
        </Popover.Trigger>
        <Popover.Portal container={container}>
          <Popover.Positioner
            side="top"
            align="start"
            alignOffset={-progressChromeInset}
            sideOffset={10}
            collisionPadding={16}
            positionMethod="fixed"
            className="z-50"
          >
            <Popover.Popup
              style={{
                ...progressPanelGeometry,
                maxHeight: 'min(36rem, calc(100dvh - 8rem), var(--available-height, 100dvh))',
              }}
              className="relative flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[var(--progress-shell-radius)] bg-white text-ink shadow-lg outline-none ring-1 ring-black/5 [--color-pill:#e4e6e9] transition-[transform,opacity] duration-150 ease-out data-[starting-style]:translate-y-1 data-[ending-style]:translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none"
            >
              <div className={headerClass}>
                <Popover.Title className={titleClass}>{title}</Popover.Title>
                <Popover.Close aria-label="Schließen" className={closeClass}>
                  <X aria-hidden="true" className="size-5" />
                </Popover.Close>
              </div>
              <div className={bodyClass} onClick={closeOnLink}>
                {children}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={setOpen} swipeDirection="down">
      <Drawer.Trigger ref={triggerRef} aria-label={label} className="flex-none rounded-full">
        {trigger}
      </Drawer.Trigger>
      <Drawer.Portal container={container}>
        <Drawer.Backdrop
          className={`fixed inset-0 z-50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none ${bottomAnchored ? 'bg-black/20' : 'bg-black/20 min-[651px]:bg-transparent'}`}
        />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            ref={growFromTrigger}
            style={isProgress ? progressPanelGeometry : undefined}
            className={`flex flex-col bg-white text-ink shadow-lg outline-none ring-1 ring-black/5 [--color-pill:#e4e6e9] transition-[transform,opacity] duration-200 ease-out [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-[swiping]:transition-none motion-reduce:transition-none ${bottomAnchored ? dockBottomSheet : adaptiveSheet}`}
          >
            <span
              aria-hidden="true"
              className={`w-10 rounded-full bg-pill min-[651px]:hidden ${isProgress ? 'absolute top-1 left-1/2 h-1 -translate-x-1/2' : 'mx-auto mt-2.5 h-1.5 flex-none'}`}
            />
            <div className={headerClass}>
              <Drawer.Title className={titleClass}>{title}</Drawer.Title>
              <Drawer.Close aria-label="Schließen" className={closeClass}>
                <X aria-hidden="true" className="size-5" />
              </Drawer.Close>
            </div>
            <Drawer.Content
              render={nav ? <nav aria-label={nav} /> : undefined}
              className={bodyClass}
              onClick={closeOnLink}
            >
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const desktopPanelQuery = '(min-width: 651px)';
const progressChromeInset = 6;
const progressContentInset = 16;
const progressPanelGeometry = {
  '--progress-shell-radius': '30px',
  '--progress-content-inset': `${progressContentInset}px`,
  '--progress-content-radius': 'calc(var(--progress-shell-radius) - var(--progress-content-inset))',
} as CSSProperties;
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

// Account and Abgaben sheets stay bottom-anchored at every viewport, with a readable width on desktop.
const dockBottomSheet =
  'fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] w-full max-w-[42rem] rounded-t-[30px] rounded-b-none pb-[env(safe-area-inset-bottom)] data-[ending-style]:[transform:translateY(100%)] data-[starting-style]:[transform:translateY(100%)] after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:bg-white';
// The Redaktionsmenü keeps its mobile sheet and desktop popover geometry.
const adaptiveSheet =
  'fixed inset-x-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+70px)] max-h-[min(36rem,calc(100dvh-8rem))] rounded-[30px] [transform:translateY(var(--drawer-swipe-movement-y,0px))] transition-[transform,opacity] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 data-[ending-style]:[transform:scale(.96)] data-[starting-style]:[transform:scale(.96)] min-[651px]:bottom-[94px] min-[651px]:left-6 min-[651px]:right-auto min-[651px]:w-[360px] max-[651px]:inset-x-0 max-[651px]:bottom-0 max-[651px]:max-h-[85dvh] max-[651px]:rounded-b-none max-[651px]:pb-[env(safe-area-inset-bottom)] max-[651px]:after:absolute max-[651px]:after:inset-x-0 max-[651px]:after:top-full max-[651px]:after:h-[50dvh] max-[651px]:after:bg-white max-[651px]:data-[ending-style]:opacity-100 max-[651px]:data-[starting-style]:opacity-100 max-[651px]:data-[ending-style]:[transform:translateY(100%)] max-[651px]:data-[starting-style]:[transform:translateY(100%)]';

// Redaktionsmenü for editors on every page, in Redaktion blue, next to the account pill.
// Static links only; individual Abstimmungen and Beiträge stay on their list pages.
function NavDrawer({ container }: { container: HTMLElement | null }) {
  const session = useSession();
  const projects = projectsEnabled(session);
  // Subheading with a hairline filling the rest of the row.
  const label =
    'flex items-center gap-3 px-4 pb-1 pt-3 text-sm font-bold text-muted after:h-px after:flex-1 after:bg-black/10';
  return (
    <span className="flex-none rounded-[30px] bg-white p-1.5 shadow-lg ring-1 ring-black/5">
      <Panel
        variant="navigation"
        label="Redaktionsmenü"
        nav="Redaktionsmenü"
        container={container}
        trigger={
          <span
            className={`${roundButton} bg-redaktion text-white hover:border-redaktion-dark hover:bg-redaktion-dark hover:shadow-[0_4px_0_var(--color-redaktion-dark)]`}
          >
            <Grip aria-hidden="true" className="size-6" />
          </span>
        }
        title={
          <>
            <span className="grid size-12 flex-none place-items-center">
              <Mark className="size-9" workspace="redaktion" />
            </span>
            Redaktionsmenü
          </>
        }
      >
        <DrawerLink to="/" icon={UserRound}>
          Startseite
        </DrawerLink>
        <DrawerLink to="/redaktion" icon={House}>
          Überblick
        </DrawerLink>
        {projects && (
          <>
            <DrawerLink to="/tickets" icon={SquareKanban}>
              Tickets
            </DrawerLink>
            <DrawerLink to="/dokumente" icon={Files}>
              Dokumente
            </DrawerLink>
          </>
        )}
        <div role="group" aria-labelledby="menu-abstimmungen" className="flex flex-col">
          <p id="menu-abstimmungen" className={label}>
            Abstimmungen
          </p>
          <DrawerLink to="/sammlungen?neu" icon={Plus}>
            Neue Abstimmung
          </DrawerLink>
          <DrawerLink to="/sammlungen" icon={Library}>
            Alle Abstimmungen
          </DrawerLink>
        </div>
        <div role="group" aria-labelledby="menu-beitraege" className="flex flex-col">
          <p id="menu-beitraege" className={label}>
            Beiträge
          </p>
          <DrawerLink to="/redaktion/beitraege" icon={ClipboardList}>
            Alle Beiträge
          </DrawerLink>
        </div>
        {session.user.role === 'admin' && (
          <div role="group" aria-labelledby="menu-verwaltung" className="flex flex-col">
            <p id="menu-verwaltung" className={label}>
              Verwaltung
            </p>
            <DrawerLink to="/verwaltung/personen" icon={Users}>
              Personen
            </DrawerLink>
            <DrawerLink to="/verwaltung/protokoll" icon={ScrollText}>
              Aktivitätsprotokoll
            </DrawerLink>
            {projects && (
              <DrawerLink to="/verwaltung/bereiche" icon={SquareKanban}>
                Bereiche
              </DrawerLink>
            )}
            <DrawerLink to="/verwaltung/email" icon={Mail}>
              E-Mail
            </DrawerLink>
          </div>
        )}
      </Panel>
    </span>
  );
}

function DrawerLink({
  to,
  icon: Icon,
  onClick,
  children,
}: {
  to: string;
  icon: LucideIcon;
  onClick?: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const active = location.pathname + location.search === to;
  return (
    <Link
      to={to}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px] font-semibold transition-transform active:scale-[.98] ${active ? 'bg-ink text-pop' : 'hover:bg-pill'}`}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {children}
    </Link>
  );
}

const hasVoted = (c: Category) => Boolean(c.my_words?.length || c.my_option_ids?.length || c.my_option_id);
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

/** Editors can move between the student and editorial home without opening the navigation drawer. */
function HomeModeSwitch({ active }: { active: 'jahrgang' | 'redaktion' }) {
  return (
    <nav aria-label="Bereich wechseln" className="flex min-w-0 flex-none justify-center">
      <div className="flex rounded-full border border-line bg-white p-1">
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
          className={`min-h-10 rounded-full px-2.5 py-2 text-center text-sm font-bold transition-colors sm:px-3 ${active === 'redaktion' ? 'bg-redaktion text-white' : 'text-ink hover:bg-soft'}`}
        >
          Redaktion
        </Link>
      </div>
    </nav>
  );
}

function StudentHome() {
  const { user } = useSession();
  const categories = useData<Category[]>('/categories');
  const submissions = useData<Submission[]>('/submissions');
  const myBallots = useData<MyBallot[]>('/me/ballots');
  const first = user.name.split(' ')[0];
  const ballots = (categories.data ?? []).filter((c) => isBallot(c.kind));
  const todoBallots = ballots.filter((c) => c.status === 'open' && (!hasVoted(c) || c.repeatable)).sort(newestOpened);
  const own = (submissions.data ?? []).filter((s) => s.author_id === user.id);
  const ownBallots = myBallots.data ?? [];
  const availableContributions = (categories.data ?? []).filter(
    (c) => c.status === 'open' && isSubmissionCollection(c.kind),
  );
  const repeatableContributions = availableContributions.filter((c) => c.repeatable);
  const oneOffContributions = (submissions.data && !submissions.error ? availableContributions : [])
    .filter((c) => !c.repeatable && !own.some((s) => s.category_id === c.id))
    .sort(newestOpened);
  const todo = [...todoBallots, ...oneOffContributions];
  const waiting = [...todo, ...repeatableContributions];
  const title =
    categories.data && submissions.data
      ? waiting.length === 0
        ? `Hey ${first}. Gerade ist alles erledigt.`
        : `Hey ${first}. ${waiting.length === 1 ? '1 Abstimmung wartet' : `${waiting.length} Abstimmungen warten`}.`
      : `Hey ${first}.`;
  return (
    <>
      <PageHead title={title}>
        {waiting.length > 0
          ? 'Deine Stimme und deine Geschichten machen unsere Abizeitung.'
          : 'Vielleicht fällt dir noch eine Geschichte ein, die in die Abizeitung gehört.'}
      </PageHead>

      <section aria-labelledby="home-dran">
        <h2 id="home-dran" className={heading}>
          Jetzt dran
        </h2>
        <div className="mt-4">
          {categories.isPending ? (
            <Loading />
          ) : categories.error ? (
            <Failure error={categories.error} retry={() => categories.refetch()} />
          ) : todo.length === 0 ? (
            <Empty>Gerade gibt es keine neuen Aufgaben. Gespeicherte Stimmen änderst du unter „Meine Beiträge“.</Empty>
          ) : (
            <PollStack items={todo} />
          )}
        </div>
      </section>

      <section aria-labelledby="home-wiederholbar" className="mt-6">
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
                      to={`/sammlungen/${collection.id}`}
                      className="flex h-full flex-col gap-3 rounded-ui border border-line bg-white p-5 transition-colors hover:bg-soft"
                    >
                      <span className="flex items-center gap-2 text-sm text-muted">
                        <KindIcon icon={kindIcon[collection.kind]} />
                        {kindLabel[collection.kind]}
                      </span>
                      <h3 className={`${heading} line-clamp-2 break-words`}>{collection.name}</h3>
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
                        <span className="inline-flex items-center gap-1 font-bold">
                          Abstimmung öffnen <Arrow />
                        </span>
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
      <PageHead
        title="Redaktion"
        action={
          <Link to="/redaktion/beitraege" className={btn.text}>
            Alle Beiträge <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        }
      >
        {isAdmin
          ? 'Zugänge und Abstimmungen im Überblick.'
          : projects
            ? undefined
            : 'Überblick über Rubriken und Beiträge aus den Abstimmungen, die dir zugewiesen sind.'}
      </PageHead>
      {projects && (
        <section aria-labelledby="home-tickets" className="mb-8">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 id="home-tickets" className={heading}>
              Tickets
            </h2>
            <Link to="/tickets" className={btn.text}>
              Alle Tickets <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </div>
          <MyTasks user={session} />
        </section>
      )}
      <section aria-labelledby="home-arbeitsbereich" className="mb-10">
        <h2 id="home-arbeitsbereich" className={`${heading} mb-3`}>
          Arbeitsbereich
        </h2>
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
              {allKinds.map((kind) => {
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
                              {mine.filter((c) => c.status === 'open').length}
                            </strong>{' '}
                            offen
                          </span>{' '}
                          <span>
                            <strong className="block text-lg font-extrabold tabular-nums leading-tight text-ink">
                              {mine.filter((c) => c.status === 'closed').length}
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
