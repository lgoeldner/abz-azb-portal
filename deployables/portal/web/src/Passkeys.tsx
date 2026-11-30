import { Check, Fingerprint, KeyRound, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError, json } from './api';
import { btn, Failure, field, Loading, notice, row, rows, useAction, useData } from './ui';

type Passkey = { id: string; name: string | null; created_at: string };
const base = '/api/auth/passkey';
const day = (value: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(value));
// The server fills in the provider ("Apple Passwords", "Windows Hello", …) when it knows the authenticator.
const label = (key: Passkey) => key.name ?? `Passkey vom ${day(key.created_at)}`;
const supported = () =>
  typeof PublicKeyCredential !== 'undefined' && 'parseCreationOptionsFromJSON' in PublicKeyCredential;

const hintKey = 'abizeit-passkey';

async function register() {
  const options = await api<PublicKeyCredentialCreationOptionsJSON>(`${base}/generate-register-options`, json('POST'));
  const credential = await navigator.credentials.create({
    publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
  });
  if (!credential) return false;
  await api(`${base}/verify-registration`, json('POST', { response: (credential as PublicKeyCredential).toJSON() }));
  localStorage.setItem(hintKey, '1'); // the login page then asks for this passkey right away
  return true;
}

export function Passkeys() {
  const passkeys = useData<Passkey[]>(`${base}/list-user-passkeys`);
  const action = useAction();
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState('');
  const stale = action.error instanceof ApiError && action.error.code === 'session_not_fresh';
  const add = () =>
    action.run(async () => {
      setStatus('');
      try {
        if (!(await register())) return;
        setStatus('Passkey hinzugefügt.');
      } catch (e) {
        if (e instanceof DOMException && e.name === 'NotAllowedError') return; // dialog cancelled or timed out
        if (e instanceof DOMException && e.name === 'InvalidStateError')
          throw new Error('Auf diesem Gerät gibt es schon einen Passkey für dein Konto.', { cause: e });
        throw e;
      }
    });
  const rename = (event: React.FormEvent<HTMLFormElement>, key: Passkey) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    setStatus('');
    return action.run(async () => {
      await api(`${base}/update-passkey`, json('POST', { id: key.id, name }));
      setEditing('');
      setStatus('Name gespeichert.');
    });
  };
  const remove = (key: Passkey) => {
    if (!window.confirm(`${label(key)} entfernen?`)) return;
    setStatus('');
    return action.run(async () => {
      await api(`${base}/delete-passkey`, json('POST', { id: key.id }));
      setStatus('Passkey entfernt.');
    });
  };
  return (
    <>
      <section className="space-y-4 py-8 first:pt-0" aria-labelledby="passkey-list">
        <h2 id="passkey-list" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <KeyRound aria-hidden="true" className="size-5 shrink-0" />
          Passkeys
        </h2>
        <p className="text-[15px] text-muted">
          Login mit Fingerabdruck / Face ID: Mit einem Passkey meldest du dich ohne E-Mail-Link an, per Fingerabdruck,
          Face ID oder Geräte-PIN. Der Anmeldelink per E-Mail bleibt als Ersatz.
        </p>
        {passkeys.isPending ? (
          <Loading />
        ) : passkeys.error ? (
          <Failure error={passkeys.error} retry={() => passkeys.refetch()} />
        ) : passkeys.data.length === 0 ? (
          <p>Du hast noch keinen Passkey.</p>
        ) : (
          <ul className={rows}>
            {passkeys.data.map((key) =>
              editing === key.id ? (
                <li key={key.id} className="p-4">
                  <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => rename(e, key)}>
                    <label className="w-full min-w-0 text-sm font-bold sm:w-auto sm:flex-1">
                      Umbenennen: {label(key)}
                      <input
                        name="name"
                        className={field}
                        defaultValue={key.name ?? ''}
                        maxLength={60}
                        required
                        autoFocus
                      />
                    </label>
                    <button type="submit" className={btn.secondary} disabled={action.busy}>
                      <Check aria-hidden="true" className="size-4" />
                      Speichern
                    </button>
                    <button
                      type="button"
                      className={btn.icon}
                      aria-label="Abbrechen"
                      title="Abbrechen"
                      onClick={() => setEditing('')}
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  </form>
                </li>
              ) : (
                <li key={key.id} className={row}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Fingerprint aria-hidden="true" className="size-4 shrink-0" />
                    <span className="min-w-0 break-words">
                      {label(key)}
                      {key.name && <span className="block text-sm text-muted">seit {day(key.created_at)}</span>}
                    </span>
                  </span>
                  <span className="flex shrink-0">
                    <button
                      type="button"
                      className={btn.icon}
                      aria-label={`Umbenennen: ${label(key)}`}
                      title="Umbenennen"
                      disabled={action.busy}
                      onClick={() => setEditing(key.id)}
                    >
                      <Pencil aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      className={btn.iconDanger}
                      aria-label={`Entfernen: ${label(key)}`}
                      title="Entfernen"
                      disabled={action.busy}
                      onClick={() => remove(key)}
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        )}
        {supported() ? (
          <button type="button" className={btn.secondary} disabled={action.busy} onClick={add}>
            <Plus aria-hidden="true" className="size-4" />
            Passkey hinzufügen
          </button>
        ) : (
          <p className={notice}>
            Dieser Browser unterstützt keine Passkeys. Du kannst dich weiter per E-Mail-Link anmelden.
          </p>
        )}
        <div aria-live="polite">
          {status && <p>{status}</p>}
          {stale ? (
            <p className={notice} role="alert">
              Deine Anmeldung ist älter als eine Stunde. Melde dich erneut an, um einen Passkey hinzuzufügen.{' '}
              <a className="underline" href="/auth/login">
                Erneut anmelden
              </a>
            </p>
          ) : (
            action.feedback
          )}
        </div>
      </section>
    </>
  );
}
