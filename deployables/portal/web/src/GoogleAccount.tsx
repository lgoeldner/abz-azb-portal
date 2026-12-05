import { Link2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError, json } from './api';
import { btn, Failure, Loading, notice, row, rows, useAction, useData } from './ui';

type Account = { id: string; email: string | null; created_at: string };
const day = (value: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(value));
const returned = {
  linked: 'Google ist verknüpft. Du kannst dich jetzt mit Google anmelden.',
  failed:
    'Google konnte nicht verknüpft werden. Dieses Google-Konto ist vielleicht schon mit einem anderen Zugang verbunden.',
};

// The same mark as on the login page (deployables/auth/server-core.mjs).
function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5 shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

// The auth service answers 404 for these routes while Google sign-in is not configured: then the section stays hidden.
export function GoogleAccount({ processReturn = true }: { processReturn?: boolean }) {
  const accounts = useData<Account[]>('/api/auth/list-accounts');
  const action = useAction();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(() => {
    const result = params.get('google');
    return processReturn && (result === 'linked' || result === 'failed') ? returned[result] : '';
  });
  useEffect(() => {
    if (processReturn && params.has('google')) {
      const next = new URLSearchParams(params);
      next.delete('google');
      setParams(next, { replace: true });
    }
  }, [params, processReturn, setParams]);
  if (accounts.error instanceof ApiError && accounts.error.status === 404) return null;
  const stale = action.error instanceof ApiError && action.error.code === 'session_not_fresh';
  const link = () =>
    action.run(async () => {
      setStatus('');
      const { url } = await api<{ url: string }>('/api/auth/link-social', json('POST'));
      window.location.assign(url);
    });
  const unlink = (account: Account) => {
    if (!window.confirm('Google-Verknüpfung entfernen?')) return;
    setStatus('');
    return action.run(async () => {
      await api('/api/auth/unlink-account', json('POST', { id: account.id }));
      setStatus('Google-Verknüpfung entfernt.');
    });
  };
  return (
    <section className="space-y-4 py-8 first:pt-0" aria-labelledby="google-account">
      <h2 id="google-account" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
        <GoogleLogo />
        Mit Google anmelden
      </h2>
      <p className="text-[15px] text-muted">
        Verknüpfe dein Google-Konto, um dich mit „Mit Google anmelden“ einzuloggen. Der Anmeldelink per E-Mail bleibt
        als Ersatz.
      </p>
      {accounts.isPending ? (
        <Loading />
      ) : accounts.error ? (
        <Failure error={accounts.error} retry={() => accounts.refetch()} />
      ) : accounts.data.length === 0 ? (
        <button type="button" className={btn.secondary} disabled={action.busy} onClick={link}>
          <Link2 aria-hidden="true" className="size-4" />
          Google verknüpfen
        </button>
      ) : (
        <ul className={rows}>
          {accounts.data.map((account) => (
            <li key={account.id} className={row}>
              <span className="flex min-w-0 items-center gap-2.5">
                <Link2 aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 break-words">
                  <span className="font-bold">{account.email ?? 'Google-Konto'}</span>
                  <span className="block text-sm text-muted">verknüpft seit {day(account.created_at)}</span>
                </span>
              </span>
              <button
                type="button"
                className={btn.iconDanger}
                aria-label="Entfernen: Google-Verknüpfung"
                title="Entfernen"
                disabled={action.busy}
                onClick={() => unlink(account)}
              >
                <Trash2 aria-hidden="true" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">
        {status && <p>{status}</p>}
        {stale ? (
          <p className={notice} role="alert">
            Deine Anmeldung ist älter als eine Stunde. Melde dich erneut an, um Google zu ändern.{' '}
            <a className="underline" href="/auth/login">
              Erneut anmelden
            </a>
          </p>
        ) : (
          action.feedback
        )}
      </div>
    </section>
  );
}
