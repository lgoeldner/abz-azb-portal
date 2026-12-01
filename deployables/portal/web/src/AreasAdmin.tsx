import { useState } from 'react';
import { api, json, type Area } from './api';
import {
  Empty,
  Failure,
  Loading,
  PageHead,
  btn,
  field,
  heading,
  label,
  panel,
  useAction,
  useData,
  useSession,
} from './ui';

// Bereiche are plain labels tickets are filed under; admins create and rename them.
export function AreasAdmin() {
  const { user } = useSession();
  const isAdmin = user.role === 'admin';
  const areas = useData<Area[]>('/areas', isAdmin);
  if (!isAdmin) {
    return (
      <>
        <PageHead title="Bereiche" />
        <p role="alert" className="rounded-ui bg-bad-tint px-4 py-3 text-sm text-bad">
          Bereiche verwalten ist nur für Administratoren.
        </p>
      </>
    );
  }
  const areaList = areas.data ?? [];
  return (
    <>
      <PageHead title="Bereiche">Tickets gehören zu einem Bereich.</PageHead>
      {areas.isPending ? (
        <Loading />
      ) : areas.error ? (
        <Failure error={areas.error} retry={() => areas.refetch()} />
      ) : (
        <>
          <NewArea />
          <section aria-labelledby="areas-list" className="mt-10">
            <h2 id="areas-list" className={heading}>
              Bestehende Bereiche
            </h2>
            {areaList.length === 0 ? (
              <div className="mt-4">
                <Empty>Es gibt noch keine Bereiche.</Empty>
              </div>
            ) : (
              <ul className="mt-4 space-y-4">
                {areaList.map((area) => (
                  <AreaRow key={area.id} area={area} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

function NewArea() {
  const action = useAction();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  return (
    <section aria-labelledby="areas-new" className="mt-10">
      <h2 id="areas-new" className={heading}>
        Neuer Bereich
      </h2>
      <form
        aria-label="Neuer Bereich"
        className={`${panel} mt-4 space-y-5`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          action.run(async () => {
            await api('/admin/areas', json('POST', { name: trimmed }));
            setName('');
          }, 'Bereich angelegt.');
        }}
      >
        <label className={label}>
          Name
          <input className={field} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className={btn.primary} disabled={!trimmed || action.busy}>
          Bereich anlegen
        </button>
        {action.feedback}
      </form>
    </section>
  );
}

function AreaRow({ area }: { area: Area }) {
  const action = useAction();
  const [name, setName] = useState(area.name);
  const trimmed = name.trim();
  return (
    <li className={panel}>
      <form
        aria-label={`Bereich ${area.name}`}
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          action.run(
            () => api(`/admin/areas/${area.id}`, json('PATCH', { name: trimmed, version: area.version })),
            'Bereich gespeichert.',
          );
        }}
      >
        <label className={label}>
          Name
          <input className={field} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className={btn.secondary} disabled={!trimmed || trimmed === area.name || action.busy}>
          Speichern
        </button>
        {action.feedback}
      </form>
    </li>
  );
}
