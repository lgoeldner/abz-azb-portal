import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  api,
  ApiError,
  canEdit,
  json,
  type Category,
  type Submission,
  type Suggestion,
  type SuggestionDirectory,
  type SuggestionPerson,
} from './api';
import { ConfirmDialog } from './overlays';
import { PeerQuestions, peerLabels } from './Steckbrief';
import { Avatar, btn, Empty, Failure, heading, Loading, plural, useData, useSession } from './ui';

const path = (category: Category) => `/categories/${category.id}/suggestions`;
type Status = Suggestion['status'];
const labels: Record<Status, string> = {
  pending: 'Offen',
  accepted: 'Angenommen',
  rejected: 'Abgelehnt',
  referred: 'Wartet auf persönliche Freigabe',
  approved: 'Persönlich freigegeben',
  declined: 'Persönlich abgelehnt',
};

const byName = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
export function byCourse(a: SuggestionPerson, b: SuggestionPerson) {
  return Number(!a.lk) - Number(!b.lk) || byName.compare(a.lk, b.lk) || byName.compare(a.name, b.name);
}

export function SteckbriefSides({ category, children }: { category: Category; children: ReactNode }) {
  const { user } = useSession();
  const [params] = useSearchParams();
  const peers = params.get('teil') === 'jahrgang';
  const directory = useData<SuggestionDirectory>(path(category));
  const me = directory.data?.people.find((p) => p.id === user.id);
  const decisions = directory.data?.decisions ?? [];
  const count = directory.data ? decisions.length : category.my_suggestion_decisions;
  const link = (other: boolean) => {
    const next = new URLSearchParams(params);
    if (other) next.set('teil', 'jahrgang');
    else next.delete('teil');
    return (
      <Link
        to={{ search: next.toString() }}
        aria-current={other === peers ? 'page' : undefined}
        className="flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-center text-sm font-bold transition-colors hover:bg-white/70 aria-[current]:bg-ink aria-[current]:text-white"
      >
        {other ? 'Für andere' : 'Mein Steckbrief'}
        {!other && !!count && (
          <span className="rounded-full bg-pop px-2 py-0.5 text-xs text-accent-dark">
            {count}
            <span className="sr-only"> zur Freigabe</span>
          </span>
        )}
      </Link>
    );
  };
  return (
    <>
      <nav aria-label="Steckbrief" className="mb-6 grid grid-cols-2 gap-1 rounded-full bg-soft p-1 font-sans">
        {link(false)}
        {link(true)}
      </nav>
      {directory.error && <Failure error={directory.error} retry={() => directory.refetch()} />}
      {peers && directory.isPending && <Loading />}
      {directory.data && (
        <PeerDirectory category={category} directory={directory.data} visible={peers && !directory.error} />
      )}
      {!peers && !directory.error && (
        <div className="space-y-5 font-sans">
          {!!me?.contributors.length && (
            <p className="mb-5 text-sm text-muted">
              <strong className="text-ink">Für dich geschrieben</strong> · {me.contributors.join(', ')}
            </p>
          )}
          {decisions.length > 0 && (
            <section aria-label="Deine Freigaben" className="mb-6 rounded-ui bg-soft p-4 sm:p-6">
              <h2 className={heading}>Du entscheidest</h2>
              <p className="mt-1 text-sm text-muted">
                Die Redaktion fragt dich, was in deinen Steckbrief darf. Deine Entscheidung ist endgültig.
              </p>
              {decisions.map((s) => (
                <Decision key={s.id} category={category} suggestion={s} personal />
              ))}
            </section>
          )}
        </div>
      )}
      {/* Switching sides must keep unfinished answers and local photo selections intact. */}
      <div hidden={peers}>{children}</div>
    </>
  );
}

function Directory({
  people,
  review = false,
  onPick,
  submitted,
}: {
  people: SuggestionPerson[];
  review?: boolean;
  onPick: (person: SuggestionPerson) => void;
  submitted?: Set<string>;
}) {
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const term = search.trim().toLocaleLowerCase('de');
  const matches = people
    .filter((p) => (!pendingOnly || !!p.pending) && `${p.name} ${p.lk}`.toLocaleLowerCase('de').includes(term))
    .sort(byCourse);
  const groups = new Map<string, SuggestionPerson[]>();
  for (const p of matches) {
    const key = p.lk.toLocaleLowerCase('de');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  return (
    <div className="font-sans">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Name oder Leistungskurs"
            placeholder="Name oder Leistungskurs"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-12 w-full rounded-full border border-line bg-white pr-4 pl-11 text-base"
          />
        </label>
        {review && (
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="size-5 accent-accent"
              checked={pendingOnly}
              onChange={(e) => setPendingOnly(e.target.checked)}
            />
            Nur offene Vorschläge
          </label>
        )}
      </div>
      {matches.length === 0 && (
        <Empty>
          {term
            ? 'Kein Treffer für diese Suche.'
            : pendingOnly
              ? 'Alle Vorschläge sind geprüft.'
              : 'Noch keine weiteren Personen im Jahrgang.'}
        </Empty>
      )}
      {[...groups].map(([key, group]) => (
        <section key={key} className="mb-6">
          <h3 className="mb-2 flex items-baseline gap-2 text-base">
            {key ? `LK ${group[0].lk}` : 'Ohne LK-Angabe'}
            <span className="text-sm font-normal text-muted tabular-nums">{group.length}</span>
          </h3>
          <ul className="divide-y divide-line rounded-ui border border-line bg-white">
            {group.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-ui px-3 py-3 text-left hover:bg-soft sm:px-4"
                  onClick={() => onPick(person)}
                >
                  <Avatar user={person} className="size-10 text-sm" />
                  <span className="min-w-0 flex-1">
                    <strong className="block leading-tight [overflow-wrap:anywhere]">{person.name}</strong>
                    <span className="mt-1 block text-sm text-muted [overflow-wrap:anywhere]">
                      {person.contributors.length ? 'Von ' + person.contributors.join(', ') : 'Noch keine Vorschläge'}
                    </span>
                  </span>
                  {review && !!person.pending && (
                    <span className="rounded-full bg-pop px-2.5 py-1 text-xs font-semibold text-accent-dark">
                      {person.pending} offen
                    </span>
                  )}
                  {submitted?.has(person.id) && (
                    <span className="flex items-center gap-1 text-sm font-semibold text-ok">
                      <Check className="size-4" aria-hidden="true" />
                      <span className="max-sm:sr-only">Geschrieben</span>
                    </span>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type Draft = { values: Record<string, string>; key: string };
const questionOrder = Object.keys(peerLabels) as Suggestion['question'][];

function PeerDirectory({
  category,
  directory,
  visible,
}: {
  category: Category;
  directory: SuggestionDirectory;
  visible: boolean;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [sending, setSending] = useState<string>();
  const [failure, setFailure] = useState<{ id: string; error: Error }>();
  const open = category.status === 'open' && !category.hidden;
  const people = directory.people.filter((p) => p.id !== user.id);
  const person = people.find((p) => p.id === params.get('person'));
  const title = useRef<HTMLHeadingElement>(null);
  const directoryTitle = useRef<HTMLHeadingElement>(null);
  const draft = person && drafts[person.id];
  const mine = directory.mine.filter((s) => s.target_id === person?.id);
  const answers = questionOrder.flatMap((question) => {
    const body = draft?.values[question]?.trim();
    return body ? [{ question, body }] : [];
  });
  const hasDrafts = Object.values(drafts).some((d) => Object.values(d.values).some((value) => value.trim()));
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDrafts]);
  useEffect(() => {
    if (visible) (title.current ?? directoryTitle.current)?.focus();
  }, [visible, person?.id]);

  function choose(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('person', id);
    else next.delete('person');
    setParams(next, { replace: !id });
  }

  async function send(target: string) {
    if (!open || !draft || !answers.length || sending) return;
    setSending(target);
    setFailure(undefined);
    try {
      await api<Suggestion[]>(path(category), json('POST', { target_id: target, answers, idempotency_key: draft.key }));
      await client.invalidateQueries({ queryKey: [path(category)] });
      setDrafts((previous) => {
        const updated = { ...previous };
        delete updated[target];
        return updated;
      });
      toast.success(answers.length === 1 ? 'Antwort eingereicht.' : 'Antworten eingereicht.');
      title.current?.focus();
    } catch (e) {
      setFailure({ id: target, error: e as Error });
    } finally {
      setSending(undefined);
    }
  }

  const showForm = open && (!mine.length || !!draft);
  return (
    <section className="font-sans" hidden={!visible}>
      <div hidden={!!person}>
        <h2 ref={directoryTitle} tabIndex={-1} className={heading + ' outline-none'}>
          {open ? 'Für wen möchtest du schreiben?' : 'Vorschläge im Jahrgang'}
        </h2>
        <p className="mt-1 mb-5 text-[15px] text-muted">
          {open
            ? 'Alle sehen, wer geschrieben hat. Nur du und die Redaktion sehen deine Antworten. Einzelne Antworten kann die Redaktion der Person zur Freigabe zeigen.'
            : 'Die Sammlung ist geschlossen. Deine eigenen Antworten kannst du weiterhin lesen.'}
        </p>
        <Directory
          people={people}
          submitted={new Set(directory.mine.map((s) => s.target_id))}
          onPick={(p) => choose(p.id)}
        />
      </div>
      {person && (
        <>
          <button
            type="button"
            className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-muted hover:text-ink"
            onClick={() => choose()}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Zum Jahrgang
          </button>
          <div className="mb-5 flex min-w-0 items-center gap-3">
            <Avatar user={person} className="size-12 text-base" />
            <div className="min-w-0">
              <h2 tabIndex={-1} ref={title} className="text-2xl leading-tight outline-none">
                Für {person.name}
              </h2>
              <p className="mt-1 text-sm text-muted">{person.lk ? 'LK ' + person.lk + ' · ' : ''}Fremdteil</p>
            </div>
          </div>
          {mine.length > 0 && (
            <details key={showForm ? 'writing' : 'sent'} open={!showForm} className="mb-5 rounded-ui bg-soft px-5 py-4">
              <summary className="cursor-pointer text-base font-bold">Deine eingereichten Antworten</summary>
              <dl className="mt-3 space-y-3">
                {questionOrder.map((key) => {
                  const entries = mine.filter((s) => s.question === key);
                  return (
                    entries.length > 0 && (
                      <div key={key}>
                        <dt className="text-sm font-bold text-muted">{peerLabels[key]}</dt>
                        {entries.map((s) => (
                          <dd key={s.id} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                            {s.body}
                          </dd>
                        ))}
                      </div>
                    )
                  );
                })}
              </dl>
              {open && !showForm && (
                <button
                  className={btn.text + ' mt-3 min-h-11'}
                  onClick={() => setDrafts({ ...drafts, [person.id]: { values: {}, key: crypto.randomUUID() } })}
                >
                  Weitere Antworten schreiben
                </button>
              )}
            </details>
          )}
          {showForm ? (
            <form
              aria-label={`Fremdteil für ${person.name}`}
              onSubmit={(event) => {
                event.preventDefault();
                void send(person.id);
              }}
            >
              <p className="mb-5 text-[15px] text-muted">
                Fülle aus, was dir einfällt. Alle sehen deinen Namen. Die Redaktion kann einzelne Antworten zur Freigabe
                zeigen.
              </p>
              <PeerQuestions
                answers={draft?.values ?? {}}
                busy={!!sending}
                set={(key, value) => {
                  setDrafts({
                    ...drafts,
                    [person.id]: { values: { ...draft?.values, [key]: value }, key: crypto.randomUUID() },
                  });
                }}
              />
              {failure?.id === person.id && <Failure error={failure.error} />}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-muted">
                  {plural(answers.length, 'Frage beantwortet', 'Fragen beantwortet')}
                </span>
                <button type="submit" className={btn.primary} disabled={!!sending || !answers.length}>
                  {sending ? 'Wird gesendet …' : 'Antworten einreichen'}
                </button>
              </div>
            </form>
          ) : (
            !mine.length && <Empty>Du hast für diese Person keine Antworten eingereicht.</Empty>
          )}
        </>
      )}
    </section>
  );
}

/** One profile at a time. The directory never needs the text of anyone else's suggestions. */
export function SteckbriefReview({ category, submissions }: { category: Category; submissions: Submission[] }) {
  const directory = useData<SuggestionDirectory>(path(category));
  const [params, setParams] = useSearchParams();
  const selected = directory.data?.people.find((person) => person.id === params.get('person'));
  if (directory.isPending) return <Loading />;
  if (directory.error) return <Failure error={directory.error} retry={() => directory.refetch()} />;
  if (params.get('person') && !selected)
    return (
      <Empty>
        Dieser Steckbrief ist nicht verfügbar.{' '}
        <button className={btn.text} onClick={() => setParams({})}>
          Alle Steckbriefe
        </button>
      </Empty>
    );
  const people = directory.data.people;
  const total = people.reduce((n, p) => n + (p.pending ?? 0), 0);
  return (
    <section className="font-sans">
      <div hidden={!!selected}>
        <h2 className={heading}>Steckbriefe</h2>
        <p className="mt-1 mb-5 text-sm text-muted">
          {plural(submissions.length, 'Eigenteil', 'Eigenteile')} ·{' '}
          {plural(total, 'offener Vorschlag', 'offene Vorschläge')}
        </p>
        <Directory people={people} review onPick={(p) => setParams({ person: p.id })} />
      </div>
      {selected && (
        <ProfileReview
          key={selected.id}
          category={category}
          person={selected}
          submission={submissions.find((s) => s.author_id === selected.id)}
          onBack={() => setParams({})}
        />
      )}
    </section>
  );
}

export function ProfileReview({
  category,
  person,
  submission,
  onBack,
  onlyPending = false,
}: {
  category: Category;
  person: SuggestionPerson;
  submission?: Submission;
  onBack?: () => void;
  onlyPending?: boolean;
}) {
  const { user } = useSession();
  const self = person.id === user.id;
  const review = useData<Suggestion[]>(`${path(category)}/review?target_id=${person.id}`, !self);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  const entries = review.data?.filter((s) => !onlyPending || (s.status === 'pending' && s.author_id !== user.id));
  return (
    <div>
      {onBack && (
        <button
          type="button"
          className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-muted hover:text-ink"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Alle Steckbriefe
        </button>
      )}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar user={person} className="size-12 text-base" />
          <div className="min-w-0">
            <h2 tabIndex={-1} ref={title} className={heading + ' outline-none'}>
              {person.name}
            </h2>
            <p className="text-sm text-muted">{person.lk ? 'LK ' + person.lk : 'Ohne LK-Angabe'}</p>
          </div>
        </div>
        {submission ? (
          <Link to={`/redaktion/beitraege/${submission.id}`} className={btn.secondary}>
            Eigenteil lesen
          </Link>
        ) : (
          !onlyPending && <span className="text-sm text-muted">Noch kein Eigenteil</span>
        )}
      </div>
      <h3 className={heading}>Fremdteil</h3>
      {self ? (
        <p className="mt-3 text-sm text-muted">Deinen eigenen Fremdteil prüft jemand anderes aus der Redaktion.</p>
      ) : review.isPending ? (
        <Loading />
      ) : review.error ? (
        <Failure error={review.error} retry={() => review.refetch()} />
      ) : !entries?.length ? (
        onlyPending ? (
          <Empty>
            Die Vorschläge sind bereits geprüft.{' '}
            <Link className={btn.text} to="/redaktion/moderation">
              Zur Moderation
            </Link>
          </Empty>
        ) : (
          <Empty>Noch keine Vorschläge für diesen Steckbrief.</Empty>
        )
      ) : (
        <>
          <p className="mt-1 mb-4 text-sm text-muted">
            {canEdit(user, category.id)
              ? '„Person fragen“ zeigt der Person nur diese Antwort. Sie entscheidet dann selbst.'
              : 'Du hast Leserechte. Die zugewiesene Redaktion entscheidet über die Vorschläge.'}
          </p>
          <div
            className={
              onlyPending
                ? 'divide-y divide-line'
                : 'divide-y divide-line rounded-ui border border-line bg-white px-4 sm:px-6'
            }
          >
            {questionOrder.map((key) => {
              const group = entries.filter((s) => s.question === key);
              return (
                group.length > 0 && (
                  <section key={key} className="pt-4">
                    <h4 className="text-base">{peerLabels[key]}</h4>
                    <div className="divide-y divide-line">
                      {group.map((s) => (
                        <Decision category={category} key={s.id} suggestion={s} />
                      ))}
                    </div>
                  </section>
                )
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Decision({
  category,
  suggestion: s,
  personal = false,
}: {
  category: Category;
  suggestion: Suggestion;
  personal?: boolean;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState<'referred' | 'approved' | 'declined'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const editable = canEdit(user, category.id) && s.author_id !== user.id && s.target_id !== user.id;
  const direct = s.status === 'accepted' || s.status === 'rejected';
  const ask = confirm === 'referred';
  const yes = confirm === 'approved';
  async function decide(status: Status) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api<Suggestion>(`${path(category)}/${s.id}`, json('PATCH', { version: s.version, status }));
      setConfirm(undefined);
      toast.success(
        status === 'pending'
          ? 'Wieder zur Prüfung geöffnet.'
          : status === 'referred'
            ? 'Zur Freigabe vorgelegt.'
            : 'Entscheidung gespeichert.',
      );
      await client.invalidateQueries();
    } catch (e) {
      setConfirm(undefined);
      if (e instanceof ApiError && e.status === 409) {
        toast.error('Der Vorschlag hat sich geändert. Die aktuelle Fassung wird geladen.');
        await client.invalidateQueries();
      } else setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  const action = 'min-h-11 rounded-full border border-line bg-white px-4 text-sm font-bold hover:bg-soft';
  return (
    <article className="border-line py-4">
      {personal && <h3 className="mb-1 text-base">{peerLabels[s.question]}</h3>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <strong>Von {s.author_name}</strong>
        {!personal && (
          <span
            className={
              s.status === 'pending' || s.status === 'referred' ? 'font-semibold text-accent-dark' : 'text-muted'
            }
          >
            {labels[s.status]}
          </span>
        )}
      </div>
      <p className="mt-3 font-body text-[15px] leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">{s.body}</p>
      {personal ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btn.primary} disabled={busy} onClick={() => setConfirm('approved')}>
            Freigeben
          </button>
          <button type="button" className={action} disabled={busy} onClick={() => setConfirm('declined')}>
            Ablehnen
          </button>
        </div>
      ) : editable && s.status === 'pending' ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={action} disabled={busy} onClick={() => void decide('accepted')}>
            Annehmen
          </button>
          <button type="button" className={action} disabled={busy} onClick={() => void decide('rejected')}>
            Ablehnen
          </button>
          <button
            type="button"
            className={action + ' text-accent-dark'}
            disabled={busy}
            onClick={() => setConfirm('referred')}
          >
            Person fragen
          </button>
        </div>
      ) : editable && direct ? (
        <button
          type="button"
          className={btn.text + ' mt-2 min-h-11'}
          disabled={busy}
          onClick={() => void decide('pending')}
        >
          Erneut prüfen
        </button>
      ) : (
        s.author_id === user.id &&
        s.status === 'pending' && <p className="mt-3 text-sm text-muted">Deinen Vorschlag prüft jemand anderes.</p>
      )}
      {error && <Failure error={error} />}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(undefined);
        }}
        title={ask ? 'Diesen Vorschlag zeigen?' : yes ? 'Für die Abizeitung freigeben?' : 'Vorschlag ablehnen?'}
        confirmLabel={ask ? 'Zur Freigabe zeigen' : yes ? 'Ja, freigeben' : 'Ja, ablehnen'}
        destructive={confirm === 'declined'}
        busy={busy}
        onConfirm={() => {
          if (confirm) void decide(confirm);
        }}
      >
        {ask
          ? `${s.target_name} sieht diesen Text mit dem Namen von ${s.author_name}. Danach entscheidet allein ${s.target_name}.`
          : `Dieser Text ${yes ? 'darf' : 'darf nicht'} in deinen Steckbrief. Du kannst diese Entscheidung nicht rückgängig machen.`}
        <strong className="mt-3 block text-ink">{peerLabels[s.question]}</strong>
        <p className="mt-1 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{s.body}</p>
      </ConfirmDialog>
    </article>
  );
}
