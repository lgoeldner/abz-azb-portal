/* The pages before the portal (design-drafts/anmelden.html, freigabe.html, einwilligung.html): one card with the
   logo, a heading, the action and the legal links. Signing in itself happens on the authentication service's page
   (/auth/login); the portal links to it. */
import { useRef, useState, type ReactNode } from 'react';
import { api, ApiError, json, type Consent } from '../../api';
import { useData } from '../session';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';

const Brand = () => (
  <span className="brand">
    <Icon.mark />
    <span className="brand-word">
      AbiZeit<span>Betrug</span>
    </span>
  </span>
);
const Legal = () => (
  <p className="auth-legal">
    <a href="/impressum">Impressum</a>
    <a href="/datenschutz">Datenschutz</a>
  </p>
);

export function AuthCard({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-card">
        <Brand />
        <div className="auth-head">
          <h1 className="auth-title">{title}</h1>
          {sub && <p className="auth-sub">{sub}</p>}
        </div>
        {children}
        <Legal />
      </section>
    </main>
  );
}

const Busy = ({ text, secondary }: { text: string; secondary?: boolean }) => (
  <>
    <span
      className="spin"
      style={secondary ? { borderColor: 'rgba(0,0,0,.15)', borderTopColor: 'var(--label)' } : undefined}
    />
    {text} …
  </>
);

async function logout() {
  await api('/auth/logout', json('POST')).catch(() => undefined);
  window.location.assign('/');
}

export function SignIn() {
  const [busy, setBusy] = useState(false);
  return (
    <AuthCard title="Schön, dass du da bist." sub="Melde dich mit deinem Passkey oder einem Anmeldelink per E-Mail an.">
      <div className="auth-acts">
        <a
          className={`card-cta${busy ? ' busy' : ''}`}
          href="/auth/login"
          style={{ display: 'grid', placeItems: 'center' }}
          onClick={() => setBusy(true)}
        >
          {busy ? <Busy text="Einen Moment" /> : 'Anmelden'}
        </a>
      </div>
      <p className="auth-small">
        Privater Bereich für den Jahrgang LMGU 2027. Nur zugelassene Konten erhalten einen Link.
      </p>
    </AuthCard>
  );
}

export function PendingApproval({ recheck }: { recheck: () => Promise<{ data?: { user: { admitted: boolean } } }> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <AuthCard
      title="Dein Platz ist reserviert."
      sub="Die Administration muss deinen Zugang noch freigeben. Melde dich beim Abizeitungsteam."
    >
      <div className="auth-acts">
        <button
          type="button"
          className={`card-cta${busy ? ' busy' : ''}`}
          onClick={async () => {
            setBusy(true);
            const r = await recheck();
            setBusy(false);
            if (!r.data?.user.admitted)
              setMsg('Noch nicht freigegeben. Sobald es so weit ist, kommst du hier direkt rein.');
          }}
        >
          {busy ? <Busy text="Wird geprüft" /> : 'Freigabe prüfen'}
        </button>
        <button type="button" className="card-cta secondary" onClick={logout}>
          Abmelden
        </button>
      </div>
      <p className="auth-msg" role="status" aria-live="polite">
        {msg}
      </p>
    </AuthCard>
  );
}

// Shown after login until the current consent version is accepted; the server blocks everything else meanwhile.
// view: read the accepted text again (from the settings)
export function ConsentPage({
  onAccepted,
  view,
  onBack,
}: {
  onAccepted?: () => void;
  view?: boolean;
  onBack?: () => void;
}) {
  const consent = useData<Consent>('/me/consent');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useScrollFade(box, {}, [consent.data]);
  const accepted =
    consent.data && 'accepted_at' in consent.data
      ? (consent.data as Consent & { accepted_at?: string | null }).accepted_at
      : null;
  return (
    <AuthCard
      title={view ? 'Deine Einwilligung' : 'Bevor es losgeht'}
      sub={
        view
          ? accepted
            ? `Zugestimmt am ${new Date(accepted).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}. Widerrufen kannst du sie beim Abizeitungsteam.`
            : 'Widerrufen kannst du sie beim Abizeitungsteam.'
          : 'Lies kurz, wofür das Portal deine Beiträge und Stimmen verwendet.'
      }
    >
      {consent.data?.draft && <span className="auth-badge">Entwurf, noch nicht final</span>}
      <div className="grp consent scroll-fade" ref={box}>
        {consent.isPending ? (
          <p>Lädt …</p>
        ) : consent.error ? (
          <p>{consent.error.message}</p>
        ) : (
          consent.data.text.map((t) => <p key={t}>{t}</p>)
        )}
      </div>
      <div className="auth-acts">
        {view ? (
          <button type="button" className="card-cta secondary" onClick={onBack}>
            Zurück
          </button>
        ) : (
          <>
            <button
              type="button"
              className={`card-cta${busy || !consent.data ? ' busy' : ''}`}
              disabled={!consent.data || busy}
              onClick={async () => {
                if (!consent.data) return;
                setBusy(true);
                setErr('');
                try {
                  await api('/me/consent', json('POST', { version: consent.data.version }));
                  onAccepted?.();
                } catch (e) {
                  // The text changed while it was open: show the new one instead of failing
                  if (e instanceof ApiError && e.code === 'consent_outdated') await consent.refetch();
                  else setErr((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? <Busy text="Einen Moment" /> : 'Ich stimme zu'}
            </button>
            <button type="button" className="card-cta secondary" onClick={logout}>
              Abmelden
            </button>
          </>
        )}
      </div>
      {err && (
        <p className="auth-msg err" role="alert">
          {err}
        </p>
      )}
    </AuthCard>
  );
}
