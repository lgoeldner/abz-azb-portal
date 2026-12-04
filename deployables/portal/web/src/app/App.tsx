/* The portal in the design of design-drafts/. Session first (/me: sign-in, approval, consent), then the
   pages. The html element carries the drafts' style classes (t-magazin t-pult) and the side of each page. */
import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ApiError, setCsrf, type Me } from '../api';
import { Session, useData, useSession, projectsEnabled } from './session';
import { ConsentPage, AccountDisabled, SignIn } from './auth/AuthPages';
import { OverlayProvider } from './chrome/overlays';
import { Home } from './home/Home';
import { DocumentPage, DocumentsPage } from './redaktion/Documents';
import { AuditPage, DraftsPage, PollPage } from './redaktion/Polls';
import { CollectionRoute, KindPage, ReaderPage } from './beitraege/Redaktion';
import { OwnPage, SammelnPage, VersionsPage } from './beitraege/Sammeln';
import { SteckbriefPage } from './beitraege/Steckbrief';
import { TicketPage } from './tickets/TicketPage';
import { ConsentView, SettingsPage } from './settings/Settings';
import { AreasPage, EmailPage, LogPage, MessagePage, PeoplePage, PersonPage } from './verwaltung/Verwaltung';
import './styles/index.css';

function useDraftStyle() {
  useLayoutEffect(() => {
    const h = document.documentElement;
    h.classList.add('t-magazin', 't-pult');
    const vp = document.querySelector('meta[name="viewport"]');
    // No zoom (pinch, double tap, focusing a field): the drafts' viewport
    vp?.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover',
    );
    return () => h.classList.remove('t-magazin', 't-pult');
  }, []);
}

export function App() {
  useDraftStyle();
  const me = useData<Me>('/me');
  useEffect(() => {
    if (me.data) setCsrf(me.data.csrf_token);
  }, [me.data]);
  if (me.isPending) return <main className="auth" />;
  if (me.error) {
    if (me.error instanceof ApiError && me.error.status === 401) return <SignIn />;
    return (
      <main className="auth">
        <section className="auth-card">
          <p className="auth-msg err" role="alert">
            {me.error.message}
          </p>
          <button type="button" className="card-cta" onClick={() => me.refetch()}>
            Nochmal versuchen
          </button>
        </section>
      </main>
    );
  }
  if (me.data.user.status !== 'active') return <AccountDisabled contact={me.data.contact_email} />;
  if (me.data.consent_required) return <ConsentPage onAccepted={() => me.refetch()} />;
  return (
    <Session.Provider value={me.data}>
      <OverlayProvider>
        <Routes>
          <Route path="/" element={<Home />}>
            <Route
              path="tickets/:id"
              element={
                <Guard projects>
                  <TicketPage />
                </Guard>
              }
            />
            <Route
              path="umfragen/:id"
              element={
                <Guard>
                  <PollPage />
                </Guard>
              }
            >
              <Route path="verlauf" element={<AuditPage />} />
            </Route>
          </Route>
          <Route
            path="/entwuerfe"
            element={
              <Guard>
                <DraftsPage />
              </Guard>
            }
          >
            <Route path=":id" element={<PollPage />}>
              <Route path="verlauf" element={<AuditPage />} />
            </Route>
          </Route>
          <Route
            path="/dokumente"
            element={
              <Guard projects>
                <DocumentsPage />
              </Guard>
            }
          >
            <Route path=":id" element={<DocumentPage />} />
          </Route>
          <Route path="/sammeln/:kind" element={<SammelnPage />}>
            <Route path=":id" element={<OwnPage />}>
              <Route path="verlauf" element={<VersionsPage />} />
            </Route>
          </Route>
          <Route path="/steckbrief" element={<SteckbriefPage />} />
          <Route
            path="/beitraege/:kind"
            element={
              <Guard>
                <KindPage />
              </Guard>
            }
          >
            <Route path=":subId" element={<ReaderPage />}>
              <Route path="verlauf" element={<VersionsPage />} />
            </Route>
          </Route>
          <Route
            path="/sammlungen/:id"
            element={
              <Guard>
                <CollectionRoute />
              </Guard>
            }
          >
            <Route path=":subId" element={<ReaderPage />}>
              <Route path="verlauf" element={<VersionsPage />} />
            </Route>
          </Route>
          <Route path="/einstellungen" element={<SettingsPage />} />
          <Route path="/einstellungen/einwilligung" element={<ConsentView />} />
          <Route
            path="/verwaltung/personen"
            element={
              <Guard admin>
                <PeoplePage />
              </Guard>
            }
          >
            <Route path=":id" element={<PersonPage />} />
          </Route>
          <Route
            path="/verwaltung/email"
            element={
              <Guard admin>
                <EmailPage />
              </Guard>
            }
          >
            <Route path=":msgId" element={<MessagePage />} />
          </Route>
          <Route
            path="/verwaltung/protokoll"
            element={
              <Guard admin>
                <LogPage />
              </Guard>
            }
          />
          <Route
            path="/verwaltung/bereiche"
            element={
              <Guard admin projects>
                <AreasPage />
              </Guard>
            }
          />
          {/* Bookmarks from the previous interface */}
          <Route path="/redaktion/*" element={<Navigate to="/?modus=redaktion" replace />} />
          <Route path="/admin" element={<Navigate to="/verwaltung/personen" replace />} />
          <Route path="/tickets" element={<Navigate to="/?modus=redaktion" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </OverlayProvider>
    </Session.Provider>
  );
}

// Editors only (and the project tools behind their flag); everyone else goes home
export function Guard({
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
  const allowed = (admin ? user.role === 'admin' : user.role !== 'student') && (!projects || projectsEnabled(session));
  return allowed ? children : <Navigate to="/" replace />;
}
