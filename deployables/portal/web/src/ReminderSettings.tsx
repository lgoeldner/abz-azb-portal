import { Bell, BellOff } from 'lucide-react';
import { api, json } from './api';
import { Failure, Loading, row, rows, switchTrack, useAction, useData } from './ui';

export function Preference() {
  const preference = useData<{ enabled: boolean }>('/me/email-reminders');
  const action = useAction();
  if (preference.isPending) return <Loading />;
  if (preference.error) return <Failure error={preference.error} retry={() => preference.refetch()} />;
  const Icon = preference.data.enabled ? Bell : BellOff;
  return (
    <div className="mt-2 space-y-2">
      <div className={rows}>
        <label className={`${row} cursor-pointer pr-4`}>
          <span className="flex items-center gap-2.5">
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            Erinnerungen an offene Abgaben
          </span>
          <input
            className="peer sr-only"
            type="checkbox"
            role="switch"
            checked={preference.data.enabled}
            disabled={action.busy}
            onChange={(event) => {
              const enabled = event.target.checked;
              action.run(async () => {
                await api('/me/email-reminders', json('PATCH', { enabled }));
                await preference.refetch();
              });
            }}
          />
          <span className={switchTrack}></span>
        </label>
      </div>
      <p className="text-xs text-muted">Anmelde-E-Mails bleiben verfügbar.</p>
      {action.feedback}
    </div>
  );
}
