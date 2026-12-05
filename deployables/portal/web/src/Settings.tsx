import { PageHead } from './ui';
import { Mail } from 'lucide-react';
import { GoogleAccount } from './GoogleAccount';
import { Passkeys } from './Passkeys';
import { Preference } from './ReminderSettings';

export function Settings({ compact = false }: { compact?: boolean }) {
  return (
    <>
      {compact ? (
        <header className="mb-5 px-3 pt-1">
          <h2 className="text-xl font-extrabold tracking-tight">Kontoeinstellungen</h2>
          <p className="mt-1 text-sm text-muted">E-Mail-Benachrichtigungen, Passkeys und Google-Anmeldung.</p>
        </header>
      ) : (
        <PageHead title="Einstellungen">Dein Konto: E-Mail-Benachrichtigungen, Passkeys und Google-Anmeldung.</PageHead>
      )}
      <div className="divide-y divide-line">
        <section className="space-y-3 py-8 first:pt-0" aria-labelledby="settings-email">
          <h2 id="settings-email" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <Mail aria-hidden="true" className="size-5 shrink-0" />
            E-Mail-Benachrichtigungen
          </h2>
          <Preference />
        </section>
        <Passkeys />
        <GoogleAccount processReturn={!compact} />
      </div>
    </>
  );
}
