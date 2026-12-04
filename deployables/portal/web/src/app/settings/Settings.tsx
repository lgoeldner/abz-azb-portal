/* Account settings (design-drafts/einstellungen.html): who you are (read-only, the Administration changes it),
   passkeys (named, renamable), the linked Google account, reminder mail, the consent and legal texts, signing out.
   Your consent opens on its own page. */
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, json, type Consent } from '../../api';
import { useSession } from '../session';
import { ConsentPage } from '../auth/AuthPages';
import { Switch } from '../chrome/controls';
import { Sheet, useModal, useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { SectionTitle } from '../chrome/SectionTitle';
import type { Mode } from '../chrome/frame';
import { Icon } from '../lib/icons';

type Passkey = { id: string; name: string | null; created_at: string };
type GoogleLink = { id: string; email: string | null; created_at: string };
const PK = '/api/auth/passkey';
const ROLE = { student: 'Jahrgang', manager: 'Redaktion', admin: 'Administration' } as const;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const supported = () =>
  typeof PublicKeyCredential !== 'undefined' && 'parseCreationOptionsFromJSON' in PublicKeyCredential;
// The login page then asks for this passkey right away (same key as the sign-in page uses)
const HINT = 'abizeit-passkey';
// The auth service fills in the provider ("Apple Passwords", "Windows Hello", …) when it knows the authenticator.
const keyLabel = (k: Passkey) => k.name ?? `Passkey vom ${day(k.created_at)}`;
// Where the Google linking flow comes back to (?google=linked|failed, set by the auth service)
const GOOGLE_RETURN = {
  linked: 'Google ist verknüpft. Du kannst dich jetzt mit Google anmelden.',
  failed:
    'Google konnte nicht verknüpft werden. Dieses Google-Konto ist vielleicht schon mit einem anderen Zugang verbunden.',
} as const;
const staleSession = (e: unknown) => e instanceof ApiError && e.code === 'session_not_fresh';

function RenameSheet({ k, onSave }: { k: Passkey; onSave: (name: string) => Promise<void> }) {
  const { close } = useModal();
  const [name, setName] = useState(k.name ?? '');
  const save = async () => {
    await onSave(name.trim());
    close();
  };
  return (
    <Sheet title="Passkey umbenennen" cta="Sichern" ready={!!name.trim()} onOk={() => void save()}>
      <div className="grp">
        <div className="row f-field">
          <input
            className="f-in"
            type="text"
            maxLength={100}
            autoFocus
            placeholder="z. B. iPhone oder Laptop"
            aria-label="Name des Passkeys"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && name.trim()) void save();
            }}
          />
        </div>
      </div>
    </Sheet>
  );
}

const Key = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8.5-8.5M16.5 6.5l2.5 2.5M14.5 8.5l2 2" />
  </svg>
);

export function SettingsPage() {
  const ov = useOverlays();
  const client = useQueryClient();
  const { user } = useSession();
  const from = (useLocation().state as { mode?: Mode } | null)?.mode;
  const mode: Mode = user.role === 'student' ? 'schueler' : (from ?? 'redaktion');
  const passkeys = useQuery({
    queryKey: [PK],
    queryFn: () => api<Passkey[]>(`${PK}/list-user-passkeys`),
    retry: false,
  });
  const reminders = useQuery({
    queryKey: ['/me/email-reminders'],
    queryFn: () => api<{ enabled: boolean }>('/me/email-reminders'),
  });
  const consent = useQuery({ queryKey: ['/me/consent'], queryFn: () => api<Consent>('/me/consent') });
  // 404 while Google sign-in is not configured: then the section stays hidden
  const google = useQuery({
    queryKey: ['/api/auth/list-accounts'],
    queryFn: () => api<GoogleLink[]>('/api/auth/list-accounts'),
    retry: false,
  });
  const noGoogle = google.error instanceof ApiError && google.error.status === 404;
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const back = params.get('google') as keyof typeof GOOGLE_RETURN | null;
    if (!back) return;
    setParams({}, { replace: true });
    if (GOOGLE_RETURN[back]) ov.toast(GOOGLE_RETURN[back]);
  }, [params, setParams, ov]);
  const [adding, setAdding] = useState(false);
  const keys = passkeys.data ?? [];
  // Deployments without the authentication service (local mock sign-in) have no passkeys
  const noPasskeys = passkeys.error instanceof ApiError && passkeys.error.status === 404;

  const add = async () => {
    if (adding) return;
    if (!supported()) {
      ov.toast('Dieser Browser kann keine Passkeys. Der Anmeldelink per E-Mail geht weiter.');
      return;
    }
    setAdding(true);
    try {
      const options = await api<PublicKeyCredentialCreationOptionsJSON>(
        `${PK}/generate-register-options`,
        json('POST'),
      );
      const credential = await navigator.credentials.create({
        publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
      });
      if (!credential) return;
      await api(`${PK}/verify-registration`, json('POST', { response: (credential as PublicKeyCredential).toJSON() }));
      try {
        localStorage.setItem(HINT, '1');
      } catch {
        /* storage blocked */
      }
      await passkeys.refetch();
      ov.toast('Passkey hinzugefügt');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') return; // cancelled or timed out
      if (e instanceof DOMException && e.name === 'InvalidStateError')
        ov.toast('Auf diesem Gerät gibt es schon einen Passkey für dein Konto.');
      else if (staleSession(e)) await askFreshLogin('den Passkey hinzufügen');
      else ov.toast((e as Error).message);
    } finally {
      setAdding(false);
    }
  };
  // Passkey and Google changes need a sign-in from the last hour
  const askFreshLogin = async (what: string) => {
    const again = await ov.confirm({
      title: 'Bitte neu anmelden',
      text: `Deine Anmeldung ist älter als eine Stunde. Melde dich kurz neu an, dann kannst du ${what}.`,
      ok: 'Neu anmelden',
    });
    if (again) window.location.assign('/auth/login');
  };
  const rename = (k: Passkey) =>
    ov.show(
      <RenameSheet
        k={k}
        onSave={async (name) => {
          try {
            await api(`${PK}/update-passkey`, json('POST', { id: k.id, name }));
            await passkeys.refetch();
            ov.toast('Name gesichert');
          } catch (e) {
            if (staleSession(e)) await askFreshLogin('den Passkey umbenennen');
            else ov.toast((e as Error).message);
          }
        }}
      />,
    );
  const linkGoogle = async () => {
    try {
      const { url } = await api<{ url: string }>('/api/auth/link-social', json('POST'));
      window.location.assign(url);
    } catch (e) {
      if (staleSession(e)) await askFreshLogin('Google verknüpfen');
      else ov.toast((e as Error).message);
    }
  };
  const unlinkGoogle = async (g: GoogleLink) => {
    const ok = await ov.confirm({
      title: 'Google-Verknüpfung entfernen?',
      text: 'Mit Google kannst du dich danach nicht mehr anmelden. Der Anmeldelink per E-Mail geht weiter.',
      ok: 'Entfernen',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api('/api/auth/unlink-account', json('POST', { id: g.id }));
      await google.refetch();
      ov.toast('Google-Verknüpfung entfernt');
    } catch (e) {
      if (staleSession(e)) await askFreshLogin('Google ändern');
      else ov.toast((e as Error).message);
    }
  };
  const remove = async (k: Passkey) => {
    const ok = await ov.confirm({
      title: `${keyLabel(k)} entfernen?`,
      text: `Mit diesem Passkey kannst du dich danach nicht mehr anmelden.`,
      ok: 'Entfernen',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`${PK}/delete-passkey`, json('POST', { id: k.id }));
      await passkeys.refetch();
      ov.toast('Passkey entfernt');
    } catch (e) {
      ov.toast((e as Error).message);
    }
  };
  const toggleReminders = async (enabled: boolean) => {
    client.setQueryData(['/me/email-reminders'], { enabled });
    try {
      await api('/me/email-reminders', json('PATCH', { enabled }));
      ov.toast(enabled ? 'Erinnerungen sind an' : 'Erinnerungen sind aus');
    } catch (e) {
      ov.toast((e as Error).message);
      await reminders.refetch();
    }
  };
  const logout = async () => {
    const ok = await ov.confirm({
      title: 'Abmelden?',
      text: 'Zum Anmelden brauchst du dann deinen Passkey oder einen neuen Link per E-Mail.',
      ok: 'Abmelden',
      destructive: true,
    });
    if (!ok) return;
    await api('/auth/logout', json('POST')).catch(() => undefined);
    window.location.assign('/');
  };

  return (
    <PageFrame title="Einstellungen" mode={mode}>
      <section className="sec">
        <div className="ig">
          <div className="irow vrow">
            <span className="v-label">Name</span>
            <span className="nav-val">{user.name}</span>
          </div>
          {user.email && (
            <div className="irow vrow">
              <span className="v-label">E-Mail</span>
              <span className="nav-val">{user.email}</span>
            </div>
          )}
          <div className="irow vrow">
            <span className="v-label">Rolle</span>
            <span className="nav-val">
              {mode === 'schueler' && user.role !== 'student' ? 'Jahrgang' : ROLE[user.role]}
            </span>
          </div>
        </div>
        <p className="sec-foot">Name und E-Mail-Adresse ändert die Administration.</p>
      </section>

      {!noPasskeys && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Passkeys</SectionTitle>
          </div>
          <div className="ig">
            {keys.map((k) => (
              <div className="irow prow" key={k.id}>
                <span className="picon">
                  <Key />
                </span>
                <span className="p-main">
                  <span className="p-title">{keyLabel(k)}</span>
                  {k.name && <span className="p-sub">seit {day(k.created_at)}</span>}
                </span>
                <button
                  type="button"
                  className="row-btn"
                  onClick={() => rename(k)}
                  aria-label={`Umbenennen: ${keyLabel(k)}`}
                >
                  Umbenennen
                </button>
                <button
                  type="button"
                  className="row-btn danger"
                  onClick={() => remove(k)}
                  aria-label={`Entfernen: ${keyLabel(k)}`}
                >
                  Entfernen
                </button>
              </div>
            ))}
            <button type="button" className="irow vrow add-row" onClick={add} disabled={adding}>
              <span className="v-label">{adding ? 'Warte auf dein Gerät …' : 'Passkey hinzufügen'}</span>
            </button>
          </div>
          <p className="sec-foot">
            {keys.length
              ? 'Mit einem Passkey meldest du dich ohne E-Mail-Link an (Login mit Fingerabdruck / Face ID).'
              : 'Du hast noch keinen Passkey. Damit meldest du dich ohne E-Mail-Link an (Login mit Fingerabdruck / Face ID).'}{' '}
            Der Anmeldelink per E-Mail bleibt als Ersatz.
          </p>
        </section>
      )}

      {!noGoogle && (
        <section className="sec">
          <div className="sec-head">
            <SectionTitle>Google</SectionTitle>
          </div>
          <div className="ig">
            {(google.data ?? []).map((g) => (
              <div className="irow prow" key={g.id}>
                <span className="p-main">
                  <span className="p-title">{g.email ?? 'Google-Konto'}</span>
                  <span className="p-sub">verknüpft seit {day(g.created_at)}</span>
                </span>
                <button
                  type="button"
                  className="row-btn danger"
                  onClick={() => unlinkGoogle(g)}
                  aria-label="Entfernen: Google-Verknüpfung"
                >
                  Entfernen
                </button>
              </div>
            ))}
            {google.data && google.data.length === 0 && (
              <button type="button" className="irow vrow add-row" onClick={linkGoogle}>
                <span className="v-label">Google verknüpfen</span>
              </button>
            )}
          </div>
          <p className="sec-foot">
            {google.error
              ? google.error.message
              : 'Verknüpfe dein Google-Konto, um dich mit „Mit Google anmelden“ einzuloggen. Der Anmeldelink per E-Mail bleibt als Ersatz.'}
          </p>
        </section>
      )}

      <section className="sec">
        <div className="sec-head">
          <SectionTitle>Benachrichtigungen</SectionTitle>
        </div>
        <div className="ig">
          <div className="irow vrow">
            <span className="v-label">Erinnerungen per E-Mail</span>
            <Switch
              checked={!!reminders.data?.enabled}
              disabled={!reminders.data}
              label="Erinnerungen per E-Mail"
              onChange={toggleReminders}
            />
          </div>
        </div>
        <p className="sec-foot">
          Kurz bevor eine Umfrage oder Sammlung endet, bei der du noch fehlst. Höchstens eine E-Mail am Tag.
          Anmeldelinks kommen immer.
        </p>
      </section>

      <section className="sec">
        <div className="ig">
          <Link className="irow vrow" to="/einstellungen/einwilligung" state={{ mode }}>
            <span className="v-label">Einwilligung</span>
            <span className="nav-val">
              {consent.data?.accepted_at ? `zugestimmt am ${day(consent.data.accepted_at)}` : ''}
            </span>
            <Icon.chevRight />
          </Link>
          <a className="irow vrow" href="/datenschutz">
            <span className="v-label">Datenschutz</span>
            <Icon.chevRight />
          </a>
          <a className="irow vrow" href="/impressum">
            <span className="v-label">Impressum</span>
            <Icon.chevRight />
          </a>
        </div>
      </section>

      <section className="sec">
        <div className="ig">
          <button type="button" className="irow vrow danger-row" onClick={logout}>
            <span className="v-label">Abmelden</span>
          </button>
        </div>
      </section>
    </PageFrame>
  );
}

// The accepted consent text again, on the drafts' consent card
export function ConsentView() {
  const navigate = useNavigate();
  const state = useLocation().state;
  return <ConsentPage view onBack={() => navigate('/einstellungen', { state })} />;
}
