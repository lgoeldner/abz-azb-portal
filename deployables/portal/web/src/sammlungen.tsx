import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ChevronDown, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  api,
  ApiError,
  canEdit,
  date,
  day,
  editorial,
  json,
  patchUser,
  statusLabels,
  type User,
  type BallotAudit,
  type Category,
  type PollResult,
  type WordEntry,
  type Submission,
} from './api';
import {
  Arrow,
  Badge,
  Empty,
  Failure,
  KindIcon,
  Loading,
  PageHead,
  PersonChecklist,
  SubmissionList,
  allKinds,
  btn,
  field,
  heading,
  kindIcon,
  kindLabel,
  label,
  newestOpened,
  notice,
  panel,
  repeatableKinds,
  singleKinds,
  useAction,
  useData,
  useSession,
  visibleKinds,
  type Kind,
  switchTrack,
} from './ui';
import { PeoplePicker } from './PeoplePicker';
import { EndDatePicker } from './EndDatePicker';
import { BallotForm, BallotPrivacyNotice } from './BallotForm';
import { hasVoted, PollStack } from './PollStack';
import { PhotoGallery, photosFromSubmissions } from './PhotoGallery';
import { DevDebug } from './DevDebug';
import { ActionRows, type Action } from './ActionRows';
import { ConfirmDialog, Sheet, sheetButton } from './overlays';
import { NotFound } from './pages';
import { ModerationSwitch } from './Moderation';
import { SteckbriefReview } from './SteckbriefSuggestions';

const isKind = (value: string | null): value is Kind => allKinds.includes(value as Kind);

const debugData = (c: Category) => ({
  id: c.id,
  kind: c.kind,
  repeatable: c.repeatable,
  ongoing: c.ongoing,
  closesAt: c.closes_at,
  status: c.status,
  version: c.version,
  options: c.options.length,
  allowSelfVote: c.allow_self_vote,
  allPeople: c.all_people,
  maxChoices: c.max_choices,
  duo: c.duo,
  hasVoted: Boolean(c.my_option_ids?.length || c.my_option_id),
});
const badgeLabel = (c: Category) =>
  c.hidden ? `Verborgen · ${statusLabels[c.status]}` : c.status === 'draft' && c.opened_at ? 'Verborgen' : undefined;
const canVote = (poll: Category) => poll.status === 'open' && !poll.hidden;
const publishTitle = 'Abstimmung veröffentlichen?';
const publishLabel = 'Abstimmung veröffentlichen';
const publishDescription = 'Die Abstimmung erscheint im Jahrgang. Alle können sofort abstimmen.';
const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
    active ? 'bg-ink text-white hover:bg-accent' : 'bg-pill hover:bg-pop'
  }`;

// ---------- list ----------
export function Sammlungen() {
  const session = useSession();
  const { user } = session;
  const [params, setParams] = useSearchParams();
  const categories = useData<Category[]>('/categories');
  const klasse = isKind(params.get('klasse')) ? (params.get('klasse') as Kind) : null;
  const creating = editorial(user) && params.has('neu');
  // Only `neu` changes, so a selected class chip stays selected.
  const setCreating = (open: boolean) => {
    const next = new URLSearchParams(params);
    if (open) next.set('neu', '');
    else next.delete('neu');
    // Opening adds a history entry so "back" returns to the list; closing replaces it so "back" skips the form.
    setParams(next, { replace: !open });
  };
  const shown = (categories.data ?? []).filter((c) => !klasse || c.kind === klasse);
  const draftPoll = (c: Category) => singleKinds.includes(c.kind) && c.status === 'draft';
  const endedPoll = (c: Category) => singleKinds.includes(c.kind) && (c.status === 'closed' || c.status === 'expired');
  const byDeadline = (a: Category, b: Category) =>
    (a.closes_at ? new Date(a.closes_at).getTime() : Infinity) -
      (b.closes_at ? new Date(b.closes_at).getTime() : Infinity) || a.name.localeCompare(b.name, 'de');
  const drafts = shown.filter(draftPoll).sort(byDeadline);
  const once = shown.filter((c) => !c.repeatable && !draftPoll(c) && !endedPoll(c)).sort(byDeadline);
  const repeatable = shown.filter((c) => c.repeatable && !draftPoll(c) && !endedPoll(c));
  const ended = shown.filter(endedPoll).sort(byDeadline);
  if (creating)
    return (
      <>
        <Link
          className="mb-4 inline-flex text-sm font-semibold text-muted hover:text-ink"
          to={klasse ? `/sammlungen?klasse=${klasse}` : '/sammlungen'}
          replace
        >
          ← Abstimmungen
        </Link>
        <PageHead title="Neue Abstimmung" />
        <SammlungForm initialKind={klasse} onSaved={() => setCreating(false)} />
      </>
    );
  return (
    <>
      <PageHead
        title="Abstimmungen"
        action={
          editorial(user) && (
            <button className={btn.primary} onClick={() => setCreating(true)}>
              Neue Abstimmung <Plus aria-hidden="true" className="size-4 shrink-0" />
            </button>
          )
        }
      >
        Hier sammelt der Jahrgang Geschichten und entscheidet gemeinsam. Trage bei, so oft du willst, oder stimme mit
        ab.
      </PageHead>
      <nav aria-label="Nach Klasse filtern" className="mb-8 flex flex-wrap gap-2">
        <Link to="/sammlungen" className={chip(!klasse)} aria-current={!klasse ? 'true' : undefined}>
          Alle
        </Link>
        {visibleKinds(session).map((k) => (
          <Link
            key={k}
            to={`/sammlungen?klasse=${k}`}
            className={chip(klasse === k)}
            aria-current={klasse === k ? 'true' : undefined}
          >
            <KindIcon icon={kindIcon[k]} />
            {kindLabel[k]}
          </Link>
        ))}
      </nav>
      {categories.isPending ? (
        <Loading />
      ) : categories.error ? (
        <Failure error={categories.error} retry={() => categories.refetch()} />
      ) : shown.length === 0 ? (
        <Empty>
          {klasse
            ? 'In dieser Klasse gibt es noch keine Abstimmungen.'
            : 'Hier geht’s bald los. Aktuell gibt es keine Abstimmungen.'}
        </Empty>
      ) : (
        <div className="space-y-10">
          {drafts.length > 0 && (
            <section aria-labelledby="sammlungen-entwuerfe">
              <h2 id="sammlungen-entwuerfe" className={`${heading} mb-4`}>
                Entwürfe
              </h2>
              <Cards items={drafts} />
            </section>
          )}
          {once.length > 0 && (
            <section aria-labelledby="sammlungen-einmalig">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="sammlungen-einmalig" className={heading}>
                  Einmalig
                </h2>
              </div>
              <Cards items={once} />
            </section>
          )}
          {repeatable.length > 0 && (
            <section aria-labelledby="sammlungen-wiederholbar">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="sammlungen-wiederholbar" className={heading}>
                  Wiederholbar
                </h2>
              </div>
              <Cards items={repeatable} />
            </section>
          )}
          {ended.length > 0 && (
            <details className="rounded-ui border border-line bg-white">
              <summary className="cursor-pointer px-5 py-4 text-[15px] font-semibold">
                Beendete Abstimmungen ({ended.length})
              </summary>
              <div className="border-t border-line p-4">
                <Cards items={ended} />
              </div>
            </details>
          )}
        </div>
      )}
      <Link to="/beitraege" className={`${btn.text} mt-8 inline-flex items-center gap-1`}>
        Meine Beiträge <Arrow />
      </Link>
    </>
  );
}

function CollectionBadge({ collection: c }: { collection: Category }) {
  return (
    <span
      className="col-start-2 flex min-w-0 justify-self-start [&>span]:max-w-full [&>span]:gap-1 [&>span]:px-1.5 [&>span]:py-0.5 [&>span]:whitespace-normal [&>span>span]:shrink-0"
      title={c.closes_at ? `Ende: ${date(c.closes_at)}` : undefined}
    >
      <Badge
        status={c.status}
        label={
          c.closes_at
            ? `${c.hidden || c.status !== 'open' ? `${badgeLabel(c) ?? statusLabels[c.status]} · ` : ''}Bis ${day(c.closes_at)}`
            : badgeLabel(c)
        }
      />
    </span>
  );
}

function Cards({ items }: { items: Category[] }) {
  return (
    <div className="@container">
      <ul
        className="grid grid-cols-1 gap-2 @min-[440px]:grid-cols-2 @min-[660px]:grid-cols-3"
        aria-label="Abstimmungen"
      >
        {items.map((c) => (
          <li key={c.id} className="min-w-0">
            <Link
              to={`/redaktion/sammlungen/${c.id}`}
              className="grid h-full grid-cols-[auto_minmax(0,1fr)] grid-rows-[1fr_auto] items-start gap-x-2 gap-y-1 rounded-[10px] border border-line bg-white px-3 py-2.5 transition-colors hover:bg-soft"
            >
              <KindIcon icon={kindIcon[c.kind]} className="mt-0.5 size-4 text-muted" />
              <span>
                <strong className="font-display line-clamp-2 break-words text-[15px] leading-tight font-semibold">
                  {c.name}
                </strong>
                <span className="mt-0.5 line-clamp-2 break-words text-sm leading-snug text-muted">
                  {c.description || kindLabel[c.kind]}
                </span>
              </span>
              <CollectionBadge collection={c} />
              <span className="sr-only">
                {repeatableKinds.includes(c.kind) ? 'Beiträge lesen' : 'Ergebnisse ansehen'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- create / edit ----------
// Editors pick any class; an existing Abstimmung may change class within its group.
function localDeadline(value?: string | null) {
  if (!value) return '';
  const end = new Date(value);
  return new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** A short pause after the last change, then an existing draft saves itself. */
const AUTOSAVE_MS = 1500;

function PersonPollSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-2 border-t border-line pt-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4"
    >
      <h3 id={titleId} className={label}>
        {title}
      </h3>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}

function PersonPollRadio({
  name,
  text,
  description,
  checked,
  onSelect,
}: {
  name: string;
  text: string;
  description?: string;
  checked: boolean;
  onSelect: () => void;
}) {
  const descriptionId = useId();
  return (
    <label
      className={`min-w-0 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 ${
        description
          ? `rounded-ui border px-3 py-2 text-sm font-semibold ${checked ? 'border-ink bg-pop' : 'border-line bg-white hover:bg-soft'}`
          : chip(checked)
      }`}
    >
      <input
        type="radio"
        name={name}
        className="sr-only"
        checked={checked}
        aria-label={text}
        aria-describedby={description ? descriptionId : undefined}
        onChange={onSelect}
      />
      <span>{text}</span>
      {description && (
        <span id={descriptionId} className="mt-0.5 block text-xs font-normal text-muted">
          {description}
        </span>
      )}
    </label>
  );
}

export function SammlungForm({
  sammlung,
  initialKind,
  onSaved,
}: {
  sammlung?: Category | null;
  initialKind?: Kind | null;
  onSaved: () => void;
}) {
  const session = useSession();
  const { user } = session;
  const action = useAction();
  const queryClient = useQueryClient();
  const current = useRef<Category | null>(sammlung ?? null);
  const [fields, setFields] = useState({ name: sammlung?.name ?? '', description: sammlung?.description ?? '' });
  const [publication, setPublication] = useState<FormData | null>(null);
  const [kind, setKind] = useState<Kind>(sammlung?.kind ?? initialKind ?? 'memory');
  const [repeatable, setRepeatable] = useState(sammlung?.repeatable ?? false);
  const [ongoing, setOngoing] = useState(sammlung?.ongoing ?? true);
  const [closesAt, setClosesAt] = useState(() => localDeadline(sammlung?.closes_at));
  const single = singleKinds.includes(kind);
  const definitionLocked =
    !!sammlung && singleKinds.includes(sammlung.kind) && (sammlung.status !== 'draft' || Boolean(sammlung.opened_at));
  const creatingVote = !sammlung && single;
  const users = useData<User[]>('/admin/users', user.role === 'admin');
  const [grants, setGrants] = useState<Record<string, boolean>>({});
  const managers = (users.data ?? []).filter((u) => u.role === 'manager');
  const roster = useData<{ id: string; name: string }[]>('/roster', kind === 'person');
  const [allPeople, setAllPeople] = useState(sammlung?.kind === 'person' ? sammlung.all_people : true);
  const [allowSelfVote, setAllowSelfVote] = useState(sammlung?.allow_self_vote ?? false);
  const [allowPhrases, setAllowPhrases] = useState(sammlung?.allow_phrases ?? false);
  const [duo, setDuo] = useState(sammlung?.duo ?? false);
  const [exactChoices, setExactChoices] = useState(
    sammlung?.kind === 'person' ? sammlung.exact_choices === true : true,
  );
  const person = kind === 'person';
  const isDuo = person && duo;
  const requireExact = person && !isDuo && exactChoices;
  const [maxChoices, setMaxChoices] = useState(sammlung?.max_choices ?? (initialKind === 'words' ? 3 : 1));
  const [selected, setSelected] = useState<string[]>(
    sammlung?.options.flatMap((o) => (o.user_id ? [o.user_id] : [])) ?? [],
  );
  const [options, setOptions] = useState(sammlung?.options.map((o) => o.label) ?? []);
  const [optionDraft, setOptionDraft] = useState('');
  // A Steckbrief keeps its kind; no other collection can become one.
  const classes: Kind[] = !sammlung
    ? visibleKinds(session)
    : sammlung.kind === 'steckbrief'
      ? ['steckbrief']
      : single
        ? singleKinds
        : repeatableKinds.filter((k) => k !== 'steckbrief');
  function addOption() {
    const next = optionDraft.trim();
    if (
      !next ||
      next.length > 300 ||
      options.length >= 500 ||
      options.some((option) => option.toLowerCase() === next.toLowerCase())
    )
      return;
    setOptions([...options, next]);
    setOptionDraft('');
  }
  // Every client-side check of a definition; the same ones guard the manual save and the autosave.
  // Only the manual save merges the half-typed option; the autosave never sends it.
  function validated(withPendingOption = true) {
    if (!fields.name.trim()) throw new Error('Bitte einen Namen eingeben.');
    const proposalOptions = options.map((option) => option.trim()).filter(Boolean);
    const pendingOption = withPendingOption ? optionDraft.trim() : '';
    if (!definitionLocked && single && kind === 'proposal' && pendingOption) {
      if (pendingOption.length > 300) throw new Error('Antwortoptionen dürfen höchstens 300 Zeichen lang sein.');
      if (proposalOptions.some((option) => option.toLowerCase() === pendingOption.toLowerCase()))
        throw new Error('Diese Antwortoption ist bereits vorhanden.');
      proposalOptions.push(pendingOption);
    }
    if (!definitionLocked && single && kind === 'proposal' && proposalOptions.length > 500)
      throw new Error('Es sind höchstens 500 Antwortoptionen erlaubt.');
    const choices = !single
      ? []
      : kind === 'person'
        ? allPeople
          ? []
          : selected.map((id) => ({
              label:
                roster.data?.find((u) => u.id === id)?.name ??
                sammlung?.options.find((o) => o.user_id === id)?.label ??
                '',
              user_id: id,
            }))
        : kind === 'words'
          ? []
          : proposalOptions.map((text) => ({ label: text }));
    if (!definitionLocked && single && kind === 'proposal' && choices.length < 2)
      throw new Error('Bitte mindestens zwei Optionen auswählen.');
    if (!definitionLocked && single && kind === 'person' && !allPeople && choices.length < 2)
      throw new Error('Bitte mindestens zwei Kandidat:innen auswählen.');
    if (!definitionLocked && single && !isDuo && (!Number.isInteger(maxChoices) || maxChoices < 1 || maxChoices > 500))
      throw new Error('Die Zahl der auswählbaren Optionen muss zwischen 1 und 500 liegen.');
    // A retry after a failed follow-up step must update the Abstimmung saved by the first attempt, not create another.
    const target = current.current;
    const deadlineChanged =
      ongoing !== (target?.ongoing ?? true) || (!ongoing && closesAt !== localDeadline(target?.closes_at));
    if (!ongoing && (!target || deadlineChanged) && (!closesAt || new Date(closesAt).getTime() <= Date.now()))
      throw new Error('Bitte ein Enddatum in der Zukunft auswählen.');
    const deadline = ongoing ? null : deadlineChanged || !target ? new Date(closesAt).toISOString() : target.closes_at;
    return { choices, target, deadlineChanged, deadline };
  }
  const definition = (
    choices: { label: string; user_id?: string }[],
    deadline: string | null,
    name: unknown,
    description: unknown,
  ) => ({
    name,
    description,
    kind,
    repeatable: repeatable && kind !== 'steckbrief',
    ongoing,
    closes_at: deadline,
    allow_self_vote: kind === 'person' && allowSelfVote,
    ...(kind === 'words' ? { allow_phrases: allowPhrases } : {}),
    all_people: kind === 'person' && allPeople,
    ...(person ? { duo: isDuo, exact_choices: requireExact } : {}),
    max_choices: isDuo ? 2 : single ? maxChoices : 1,
    options: choices,
  });
  // An existing draft saves itself: the definition is still editable and the poll is not yet open to votes.
  const autosaving = !!sammlung && single && !definitionLocked;
  const draftKey = JSON.stringify([
    fields,
    kind,
    ongoing,
    closesAt,
    allPeople,
    allowSelfVote,
    allowPhrases,
    isDuo,
    requireExact,
    maxChoices,
    selected,
    options,
  ]);
  const [savedKey, setSavedKey] = useState(draftKey);
  const savedRef = useRef(savedKey);
  const markSaved = (key: string) => {
    savedRef.current = key;
    setSavedKey(key);
  };
  // After a failure the autosave waits for the next change; after a conflict it stops until the form is reopened.
  const [auto, setAuto] = useState<{
    phase: 'idle' | 'saving' | 'incomplete' | 'failed' | 'conflict';
    key: string;
    error?: Error;
  }>({
    phase: 'idle',
    key: draftKey,
  });
  const inflight = useRef<Promise<void> | null>(null);
  const unsaved = autosaving && draftKey !== savedKey;
  const stopped =
    auto.phase === 'conflict' || ((auto.phase === 'incomplete' || auto.phase === 'failed') && auto.key === draftKey);
  // Resolves to false only when the save failed, so a flush before closing can keep the form open.
  async function autosave() {
    const startKey = draftKey;
    let plan: ReturnType<typeof validated>;
    try {
      plan = validated(false);
    } catch {
      setAuto({ phase: 'incomplete', key: startKey });
      return true;
    }
    if (!plan.target) return true;
    const { id, version } = plan.target;
    setAuto({ phase: 'saving', key: startKey });
    let ok = true;
    const run = (async () => {
      try {
        current.current = await api<Category>(
          `/categories/${id}`,
          json('PATCH', { version, ...definition(plan.choices, plan.deadline, fields.name, fields.description) }),
        );
        markSaved(startKey);
        setAuto({ phase: 'idle', key: startKey });
        // The header's publish button reads the poll from the query; it must carry the new version.
        await queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith('/categories'),
        });
      } catch (e) {
        ok = false;
        setAuto({
          phase: e instanceof ApiError && e.status === 409 ? 'conflict' : 'failed',
          key: startKey,
          error: e as Error,
        });
      }
    })();
    inflight.current = run;
    await run;
    return ok;
  }
  // Abbrechen must not drop edits that are still waiting for their autosave.
  async function cancel() {
    await inflight.current;
    if (autosaving && !stopped && draftKey !== savedRef.current && !(await autosave())) return;
    onSaved();
  }
  const autosaveRef = useRef(autosave);
  useEffect(() => {
    autosaveRef.current = autosave;
  });
  useEffect(() => {
    if (!unsaved || stopped || action.busy || auto.phase === 'saving') return;
    const timer = window.setTimeout(() => void autosaveRef.current(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [unsaved, stopped, action.busy, auto.phase, draftKey]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const autoStatus =
    auto.phase === 'saving'
      ? 'Speichert…'
      : auto.phase === 'incomplete' && stopped
        ? 'Entwurf unvollständig – noch nicht gespeichert'
        : unsaved
          ? 'Nicht gespeichert'
          : 'Gespeichert';
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    if (creatingVote && !(submitter instanceof HTMLButtonElement && submitter.value === 'draft')) {
      setPublication(data);
    } else {
      void save(data, false);
    }
  }
  async function save(data: FormData, publish: boolean) {
    await action.run(
      async () => {
        // A running autosave must land first: its version is the one this save has to start from.
        await inflight.current;
        const { choices, target, deadlineChanged, deadline } = validated();
        const lockSavedVote = !!target && singleKinds.includes(target.kind) && !!target.opened_at;
        let saved =
          definitionLocked || lockSavedVote
            ? deadlineChanged && target
              ? await api<Category>(
                  `/categories/${target.id}`,
                  json('PATCH', { version: target.version, closes_at: deadline }),
                )
              : target!
            : await api<Category>(
                target ? `/categories/${target.id}` : '/categories',
                json(target ? 'PATCH' : 'POST', {
                  ...(target ? { version: target.version } : { ...(single ? { publish } : {}) }),
                  ...definition(choices, deadline, data.get('name'), data.get('description')),
                }),
              );
        current.current = saved;
        markSaved(draftKey);
        if (publish && target && saved.status === 'draft') {
          saved = await api<Category>(
            `/categories/${saved.id}/status`,
            json('POST', { version: saved.version, status: 'open' }),
          );
          current.current = saved;
        }
        if (user.role === 'admin' && Object.keys(grants).length) {
          // Apply only changed grants to fresh records so unrelated grants survive.
          const currentUsers = await api<User[]>('/admin/users');
          for (const manager of currentUsers.filter((u) => u.role === 'manager')) {
            const now = manager.category_ids.includes(saved.id);
            const want = grants[manager.id] ?? now;
            if (want !== now)
              await patchUser(manager, {
                category_ids: want
                  ? [...manager.category_ids, saved.id]
                  : manager.category_ids.filter((id) => id !== saved.id),
              });
          }
        }
        setPublication(null);
        onSaved();
      },
      publish ? 'Abstimmung veröffentlicht.' : creatingVote ? 'Entwurf geteilt.' : 'Abstimmung gespeichert.',
    );
  }
  const deadlineFields = (
    <>
      {!ongoing && (
        <EndDatePicker value={closesAt} onChange={setClosesAt} disabled={action.busy || (!!sammlung && !single)} />
      )}
      {(!sammlung || (single && !definitionLocked)) && (
        <button type="button" className={btn.secondary} disabled={action.busy} onClick={() => setOngoing(!ongoing)}>
          {ongoing ? (
            <>
              <Plus aria-hidden="true" className="size-4 shrink-0" /> Ablaufdatum hinzufügen
            </>
          ) : (
            'Ablaufdatum entfernen'
          )}
        </button>
      )}
    </>
  );
  const isAssigned = (manager: User) =>
    grants[manager.id] ?? (!!sammlung && manager.category_ids.includes(sammlung.id));
  const editGrants = user.role === 'admin' && (
    <fieldset className="min-w-0 space-y-3" disabled={action.busy}>
      <legend className={label}>Wer darf bearbeiten</legend>
      <p className="text-sm text-muted">
        Die Administration darf alle Abstimmungen bearbeiten. Redaktionsmitglieder bearbeiten eigene und zugewiesene
        Abstimmungen und lesen alle Beiträge.
      </p>
      {users.isPending ? (
        <Loading />
      ) : users.error ? (
        <Failure error={users.error} retry={() => users.refetch()} />
      ) : managers.length && person ? (
        <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto p-1">
          {managers.map((manager) => {
            const assigned = isAssigned(manager);
            return (
              <button
                key={manager.id}
                type="button"
                className={`${chip(assigned)} min-w-0 max-w-full whitespace-normal text-left [overflow-wrap:anywhere]`}
                aria-pressed={assigned}
                onClick={() => setGrants({ ...grants, [manager.id]: !assigned })}
              >
                {manager.name}
              </button>
            );
          })}
        </div>
      ) : managers.length ? (
        <PersonChecklist
          people={managers}
          checked={isAssigned}
          onToggle={(manager, checked) => setGrants({ ...grants, [manager.id]: checked })}
        />
      ) : (
        <p className="text-sm text-muted">Noch niemand in der Redaktion.</p>
      )}
    </fieldset>
  );
  const voteCountLabelId = useId();
  const choiceCount = (
    <div className="flex items-center gap-2 sm:gap-4">
      <button
        className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white text-ink transition hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
        type="button"
        aria-label={kind === 'person' ? 'Weniger Personen' : kind === 'words' ? 'Weniger Einträge' : 'Weniger Optionen'}
        disabled={maxChoices <= 1 || action.busy}
        onClick={() => setMaxChoices((value) => Math.min(500, Math.max(1, value - 1)))}
      >
        <Minus aria-hidden="true" size={24} />
      </button>
      <input
        className="h-16 w-24 appearance-none [-moz-appearance:textfield] rounded-xl border border-transparent bg-transparent text-center font-display text-4xl font-semibold tabular-nums text-ink outline-none transition focus:border-ink focus:bg-white [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        type="number"
        name="max_choices"
        id="max_choices"
        aria-labelledby={person ? `${voteCountLabelId}-mode ${voteCountLabelId}-suffix` : undefined}
        min={1}
        max={500}
        step={1}
        required
        value={maxChoices}
        disabled={action.busy}
        onChange={(event) => setMaxChoices(Number(event.target.value))}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button
        className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white text-ink transition hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
        type="button"
        aria-label={kind === 'person' ? 'Mehr Personen' : kind === 'words' ? 'Mehr Einträge' : 'Mehr Optionen'}
        disabled={maxChoices >= 500 || action.busy}
        onClick={() => setMaxChoices((value) => Math.max(1, Math.min(500, value + 1)))}
      >
        <Plus aria-hidden="true" size={24} />
      </button>
    </div>
  );
  const settingsSummary = [
    repeatable ? 'Mehrmals pro Person' : 'Einmal pro Person',
    allowSelfVote ? 'Eigenstimme erlaubt' : 'Keine Eigenstimme',
    ongoing ? 'Kein Ablaufdatum' : closesAt ? `Endet am ${day(closesAt)}` : 'Ablaufdatum fehlt',
  ].join(' · ');
  return (
    <form
      className={`${panel} mb-10 space-y-5`}
      onSubmit={submit}
      onInvalid={(event) => {
        if (event.target instanceof HTMLElement) {
          const disclosure = event.target.closest('details');
          if (disclosure) disclosure.open = true;
        }
      }}
    >
      {sammlung && (
        <h2 className={heading}>
          {definitionLocked && ongoing ? 'Berechtigungen bearbeiten' : 'Abstimmung bearbeiten'}
        </h2>
      )}
      {definitionLocked ? (
        <p className="text-sm text-muted">
          Die Definition ist seit dem Öffnen gesperrt.
          {!ongoing && ' Das Enddatum bleibt änderbar.'}
          {user.role === 'admin' && ' Berechtigungen bleiben änderbar.'}
        </p>
      ) : (
        <>
          <fieldset className="min-w-0">
            <legend className="sr-only">Klasse</legend>
            <div className="flex flex-wrap gap-2">
              {classes.map((k) => (
                <label
                  key={k}
                  className={`${chip(kind === k)} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink`}
                >
                  <input
                    type="radio"
                    name="kind"
                    className="sr-only"
                    checked={kind === k}
                    disabled={action.busy}
                    onChange={() => {
                      setKind(k);
                      if (!sammlung && k === 'words') setMaxChoices(3);
                    }}
                  />
                  <KindIcon icon={kindIcon[k]} />
                  {kindLabel[k]}
                </label>
              ))}
            </div>
          </fieldset>
          {person ? (
            <>
              <PersonPollSection title="Titel & Beschreibung">
                <PollTextFields poll={sammlung} fields={fields} onFields={setFields} />
              </PersonPollSection>
              <PersonPollSection title="Wahlmodus">
                <fieldset className="min-w-0" disabled={action.busy}>
                  <legend className="sr-only">Wahlmodus</legend>
                  {!session.hide_duo && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <PersonPollRadio
                        name="person-mode"
                        text="Einzelwahl"
                        description="Personen einzeln zählen"
                        checked={!isDuo}
                        onSelect={() => setDuo(false)}
                      />
                      <PersonPollRadio
                        name="person-mode"
                        text="Pärchen"
                        description="Zwei Personen als Paar zählen"
                        checked={isDuo}
                        onSelect={() => setDuo(true)}
                      />
                    </div>
                  )}
                  {!isDuo && (
                    <div className="mt-4">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-2 rounded-full border border-ink/25 bg-white px-3 text-ink hover:border-ink hover:bg-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                          aria-pressed={!exactChoices}
                          aria-label="Maximale Stimmen"
                          onClick={() => setExactChoices(!exactChoices)}
                        >
                          <span id={`${voteCountLabelId}-mode`}>{exactChoices ? 'Stimmen' : 'Maximale Stimmen'}</span>
                          <ArrowLeftRight size={14} aria-hidden="true" />
                        </button>
                        <label id={`${voteCountLabelId}-suffix`} htmlFor="max_choices">
                          pro Person
                        </label>
                      </div>
                      {choiceCount}
                    </div>
                  )}
                </fieldset>
              </PersonPollSection>
              <PersonPollSection title="Kandidat:innen">
                <fieldset className="min-w-0 space-y-3" disabled={action.busy}>
                  <legend className="sr-only">Kandidat:innen</legend>
                  <div className="flex flex-wrap gap-2">
                    <PersonPollRadio
                      name="candidate-pool"
                      text="Alle"
                      checked={allPeople}
                      onSelect={() => setAllPeople(true)}
                    />
                    <PersonPollRadio
                      name="candidate-pool"
                      text="Liste selbst zusammenstellen"
                      checked={!allPeople}
                      onSelect={() => setAllPeople(false)}
                    />
                  </div>
                  {allPeople ? (
                    <p className="text-sm text-muted">
                      Beim Öffnen werden alle freigegebenen Mitglieder als Kandidat:innen aufgenommen.
                    </p>
                  ) : roster.isPending ? (
                    <Loading />
                  ) : roster.error ? (
                    <Failure error={roster.error} retry={() => roster.refetch()} />
                  ) : (
                    <PeoplePicker
                      legend="Kandidat:innen (mindestens zwei)"
                      options={roster.data.map((candidate) => ({ ...candidate, user_id: candidate.id }))}
                      selectedIds={selected}
                      onChange={setSelected}
                      disabled={action.busy}
                    />
                  )}
                </fieldset>
              </PersonPollSection>
              <details className="group border-y border-line py-3">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 rounded-sm py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className={label}>Weitere Einstellungen</span>
                    <span className="mt-0.5 block text-sm text-muted">{settingsSummary}</span>
                  </span>
                  <ChevronDown size={18} aria-hidden="true" className="mt-0.5 shrink-0 group-open:rotate-180" />
                </summary>
                <div className="mt-4 space-y-4">
                  <label className="grid items-center gap-1.5 text-sm font-bold sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    Stimmabgaben pro Person
                    <select
                      className={field}
                      value={repeatable ? 'multiple' : 'once'}
                      disabled={!!sammlung || action.busy}
                      onChange={(event) => setRepeatable(event.target.value === 'multiple')}
                    >
                      <option value="once">Einmal</option>
                      <option value="multiple">Mehrmals</option>
                    </select>
                  </label>
                  {sammlung && <p className="text-sm text-muted">Die Wiederholbarkeit steht nach dem Anlegen fest.</p>}
                  <label className="grid items-center gap-1.5 text-sm font-bold sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    Eigenstimme
                    <select
                      className={field}
                      value={allowSelfVote ? 'allow' : 'deny'}
                      disabled={action.busy}
                      onChange={(event) => setAllowSelfVote(event.target.value === 'allow')}
                    >
                      <option value="deny">Nicht erlaubt</option>
                      <option value="allow">Erlaubt</option>
                    </select>
                  </label>
                  {deadlineFields}
                  {editGrants}
                </div>
              </details>
            </>
          ) : (
            <>
              <PollTextFields poll={sammlung} fields={fields} onFields={setFields} />
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center justify-between gap-4 text-[15px]">
                  <span>Wiederholbar</span>
                  <input
                    className="peer sr-only"
                    type="checkbox"
                    role="switch"
                    checked={repeatable && kind !== 'steckbrief'}
                    disabled={!!sammlung || action.busy || kind === 'steckbrief'}
                    onChange={(event) => setRepeatable(event.target.checked)}
                  />
                  <span className={switchTrack}></span>
                </label>
                <p className="text-sm text-muted">
                  {kind === 'steckbrief'
                    ? 'Jede Person füllt genau einen Steckbrief aus.'
                    : repeatable
                      ? 'Mehrere Beiträge oder Abstimmungen pro Person erlauben.'
                      : 'Ein Beitrag oder eine änderbare Stimme pro Person.'}
                </p>
              </div>
              {sammlung && (
                <p className="text-sm text-muted">
                  {single
                    ? 'Die Wiederholbarkeit steht nach dem Anlegen fest.'
                    : 'Wiederholbarkeit und Ablaufdatum stehen nach dem Anlegen fest.'}
                </p>
              )}
              {single &&
                (kind === 'words' ? (
                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-center justify-between gap-4 text-[15px]">
                      <span>Mehrere Wörter pro Eintrag erlauben</span>
                      <input
                        className="peer sr-only"
                        type="checkbox"
                        role="switch"
                        checked={allowPhrases}
                        disabled={action.busy}
                        onChange={(event) => setAllowPhrases(event.target.checked)}
                      />
                      <span className={switchTrack}></span>
                    </label>
                    <p className="text-sm text-muted">
                      {allowPhrases
                        ? 'Auch ganze Sätze sind möglich. Jeder Eintrag darf höchstens 64 Zeichen lang sein.'
                        : 'Pro Eintrag ist ein einzelnes Wort mit höchstens 64 Zeichen erlaubt.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className={label}>
                      Antwortoption hinzufügen
                      <input
                        className={field}
                        type="text"
                        maxLength={300}
                        placeholder="Option eingeben"
                        value={optionDraft}
                        disabled={action.busy}
                        onChange={(event) => setOptionDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addOption();
                          }
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className={btn.secondary}
                        disabled={action.busy || !optionDraft.trim() || options.length >= 500}
                        onClick={addOption}
                      >
                        Hinzufügen
                      </button>
                      <span className="text-sm text-muted">{options.length} von 500 Optionen</span>
                    </div>
                    {options.length > 0 && (
                      <ul className="flex flex-wrap gap-2" aria-label="Antwortoptionen">
                        {options.map((option, index) => (
                          <li key={`${index}-${option}`} className="min-w-0 max-w-full">
                            <button
                              type="button"
                              className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full bg-pop px-3 text-sm font-semibold text-ink hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60"
                              aria-label={`${option} entfernen`}
                              disabled={action.busy}
                              onClick={() => setOptions(options.filter((_, itemIndex) => itemIndex !== index))}
                            >
                              <span className="min-w-0 break-words">{option}</span>
                              <span className="shrink-0" aria-hidden="true">
                                ×
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              {single && (
                <>
                  <div className="space-y-2">
                    <label className={label} htmlFor="max_choices">
                      {kind === 'words'
                        ? 'Maximale Zahl der Einträge pro Person'
                        : 'Maximale Zahl der Stimmen pro Person'}
                    </label>
                    {choiceCount}
                  </div>
                  <p className="text-sm text-muted">
                    Pro Person bis zu {maxChoices} Stimme(n). Nach dem Öffnen ist die Definition gesperrt.
                  </p>
                </>
              )}
            </>
          )}
        </>
      )}
      {(!person || definitionLocked) && deadlineFields}
      {(!person || definitionLocked) && editGrants}
      {!publication && action.feedback}
      {autosaving && (
        <>
          {auto.error && stopped && <Failure error={auto.error} />}
          <p className="text-sm text-muted" role="status">
            {auto.error && stopped ? 'Nicht gespeichert' : autoStatus}
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={btn.secondary} onClick={() => void cancel()}>
          Abbrechen
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <button className={btn.primary} disabled={action.busy}>
            {creatingVote
              ? publishLabel
              : definitionLocked && ongoing
                ? 'Berechtigungen speichern'
                : 'Abstimmung speichern'}
          </button>
          {creatingVote && (
            <button type="submit" className={btn.secondary} value="draft" disabled={action.busy}>
              Als Entwurf teilen
            </button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={!!publication}
        onOpenChange={(open) => {
          if (!open && !action.busy) setPublication(null);
        }}
        title={publishTitle}
        confirmLabel="Veröffentlichen"
        busy={action.busy}
        error={publication ? action.feedback : undefined}
        onConfirm={() => {
          if (publication) void save(publication, true);
        }}
      >
        {publishDescription}
      </ConfirmDialog>
    </form>
  );
}

// ---------- detail ----------
export function SammlungDetail() {
  const { id } = useParams();
  const redaktion = useRedaktion();
  const categories = useData<Category[]>('/categories');
  const sammlung = categories.data?.find((c) => c.id === id);
  if (categories.isPending) return <Loading />;
  if (categories.error) return <Failure error={categories.error} retry={() => categories.refetch()} />;
  if (
    !sammlung ||
    (!redaktion && singleKinds.includes(sammlung.kind) && (sammlung.hidden || sammlung.status === 'draft'))
  )
    return <NotFound />;
  return repeatableKinds.includes(sammlung.kind) ? (
    <Fortlaufend key={sammlung.id} sammlung={sammlung} />
  ) : (
    <Ballot key={sammlung.id} sammlung={sammlung} categories={categories.data ?? []} />
  );
}

// /redaktion/sammlungen/:id is the editorial reader, /sammlungen/:id the page for taking part.
const useRedaktion = () => useLocation().pathname.startsWith('/redaktion/');

function BackLink() {
  const redaktion = useRedaktion();
  return (
    <Link
      className="mb-4 inline-flex text-sm font-semibold text-muted hover:text-ink"
      to={redaktion ? '/sammlungen' : '/'}
    >
      ← {redaktion ? 'Abstimmungen' : 'Übersicht'}
    </Link>
  );
}

function ClassLine({ sammlung }: { sammlung: Category }) {
  return (
    <>
      <span className="inline-flex items-center gap-1.5 align-[-3px]">
        <KindIcon icon={kindIcon[sammlung.kind]} />
        {kindLabel[sammlung.kind]}
        {sammlung.duo && ' · Pärchen'}
      </span>
      {sammlung.description && `. ${sammlung.description}`}
      {sammlung.closes_at && <span className="block text-sm text-muted">Ende: {date(sammlung.closes_at)}</span>}
    </>
  );
}

function Fortlaufend({ sammlung }: { sammlung: Category }) {
  return useRedaktion() ? <CollectionReader sammlung={sammlung} /> : <StudentCollection sammlung={sammlung} />;
}

function CollectionReader({ sammlung }: { sammlung: Category }) {
  const { user } = useSession();
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const profile = sammlung.kind === 'steckbrief';
  const noun = profile ? 'Sammlung' : 'Abstimmung';
  const readingProfile = profile && !!params.get('person');
  const action = useAction();
  const setStatus = (status: Category['status']) =>
    action.run(
      () => api(`/categories/${sammlung.id}/status`, json('POST', { version: sammlung.version, status })),
      'Abstimmungsstatus gespeichert.',
    );
  const submissions = useData<Submission[]>(`/submissions?category_id=${sammlung.id}`);
  const items = (submissions.data ?? []).filter((s) =>
    `${s.title} ${s.body} ${s.author_name} ${s.attachments.map((a) => a.caption).join(' ')}`
      .toLocaleLowerCase('de')
      .includes(search.toLocaleLowerCase('de')),
  );
  const photoCollection = sammlung.kind === 'photo';
  const photos = photosFromSubmissions(items, (submission) => `/redaktion/beitraege/${submission.id}`);
  const withoutPhotos = items.filter((submission) => !submission.attachments.length);
  const actions = (
    <div className="flex flex-wrap gap-3">
      {canEdit(user, sammlung.id) && (
        <>
          {sammlung.status === 'draft' && (
            <button className={btn.primary} disabled={action.busy} onClick={() => setStatus('open')}>
              {noun} öffnen
            </button>
          )}
          {sammlung.status === 'open' && (
            <button className={btn.secondary} disabled={action.busy} onClick={() => setStatus('closed')}>
              {noun} schließen
            </button>
          )}
          {sammlung.status !== 'draft' && (
            <button className={btn.secondary} disabled={action.busy} onClick={() => setStatus('draft')}>
              {noun} verbergen
            </button>
          )}
        </>
      )}
      {canEdit(user, sammlung.id) && (
        <button className={btn.secondary} onClick={() => setEditing(!editing)}>
          {editing ? 'Formular schließen' : noun + ' bearbeiten'}
        </button>
      )}
      <a className={btn.secondary} href={`/api/v1/categories/${sammlung.id}/export?status=all`}>
        {sammlung.kind === 'steckbrief' ? 'Eigenteile als ZIP' : 'Alle Beiträge als ZIP'} <Arrow />
      </a>
    </div>
  );
  return (
    <>
      {!readingProfile && (
        <>
          <BackLink />
          <PageHead
            title={sammlung.name}
            action={
              profile ? (
                <details className="min-w-0">
                  <summary className="min-h-11 cursor-pointer py-2 font-sans text-sm font-bold text-accent-dark">
                    {canEdit(user, sammlung.id) ? 'Sammlung verwalten' : 'Export'}
                  </summary>
                  {actions}
                </details>
              ) : (
                actions
              )
            }
          >
            <ClassLine sammlung={sammlung} />
          </PageHead>
          <ModerationSwitch category={sammlung} />
          <DevDebug label="Abstimmung" data={debugData(sammlung)} />
        </>
      )}
      {action.feedback}
      {!readingProfile && editing && canEdit(user, sammlung.id) && (
        <SammlungForm key={sammlung.id} sammlung={sammlung} onSaved={() => setEditing(false)} />
      )}
      {sammlung.kind !== 'steckbrief' && (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className={heading}>{photoCollection ? 'Gesammelte Fotos' : 'Gesammelte Beiträge'}</h2>
          </div>
          <label className={`${label} w-full sm:w-72`}>
            Suchen
            <input
              type="search"
              maxLength={200}
              className={field}
              placeholder={photoCollection ? 'Bildtext, Name …' : 'Titel, Text, Name …'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
      )}
      {submissions.isPending ? (
        <Loading />
      ) : submissions.error ? (
        <Failure error={submissions.error} retry={() => submissions.refetch()} />
      ) : sammlung.kind === 'steckbrief' ? (
        <SteckbriefReview category={sammlung} submissions={submissions.data} />
      ) : (
        <>
          <p className="mb-3 text-sm tabular-nums text-muted">
            {search ? (
              photoCollection ? (
                `${photos.length} von ${submissions.data.reduce((count, item) => count + item.attachments.length, 0)} Fotos`
              ) : (
                `${items.length} von ${submissions.data.length} Beiträgen`
              )
            ) : (
              <>
                <strong style={{ color: 'var(--editorial-data)' }}>
                  {photoCollection ? photos.length : items.length}
                </strong>{' '}
                {photoCollection
                  ? photos.length === 1
                    ? 'Foto'
                    : 'Fotos'
                  : items.length === 1
                    ? 'Beitrag'
                    : 'Beiträge'}
              </>
            )}
          </p>
          {photoCollection ? (
            <>
              {photos.length > 0 && <PhotoGallery photos={photos} />}
              {withoutPhotos.length > 0 && (
                <section className={photos.length ? 'mt-8' : undefined}>
                  <h3 className="mb-3 text-sm font-bold">Einträge ohne Foto</h3>
                  <SubmissionList items={withoutPhotos} categories={[sammlung]} showAuthor editorialView />
                </section>
              )}
              {!photos.length && !withoutPhotos.length && (
                <Empty>{search ? 'Keine Fotos zu dieser Suche.' : 'Hier sind noch keine Fotos eingegangen.'}</Empty>
              )}
            </>
          ) : items.length ? (
            <SubmissionList items={items} categories={[sammlung]} showAuthor editorialView />
          ) : (
            <Empty>{search ? 'Keine Beiträge zu dieser Suche.' : 'Hier sind noch keine Beiträge eingegangen.'}</Empty>
          )}
        </>
      )}
    </>
  );
}

function StudentCollection({ sammlung }: { sammlung: Category }) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const action = useAction();
  const submissions = useData<Submission[]>('/submissions');
  const categories = useData<Category[]>('/categories');
  const [params] = useSearchParams();
  const mine = (submissions.data ?? []).filter((s) => s.category_id === sammlung.id);
  const own = mine.filter((s) => s.author_id === user.id);
  // One canonical editing surface, also when the student's own profile already exists.
  if (sammlung.kind === 'steckbrief') {
    if (submissions.isPending) return <Loading />;
    if (submissions.error) return <Failure error={submissions.error} retry={() => submissions.refetch()} />;
    const query = new URLSearchParams();
    if (!own.length) query.set('kategorie', sammlung.id);
    if (params.get('teil') === 'jahrgang') query.set('teil', 'jahrgang');
    return (
      <Navigate
        replace
        to={{ pathname: own.length ? `/beitraege/${own[0].id}` : '/beitraege/neu', search: query.toString() }}
      />
    );
  }
  const photoCollection = sammlung.kind === 'photo';
  // Withdrawn batches are gone from the student's view; their photos stay on record for history only.
  const photos = photosFromSubmissions(own.filter((s) => s.status !== 'withdrawn'));
  const ownerByPhoto = new Map(own.flatMap((entry) => entry.attachments.map((photo) => [photo.id, entry] as const)));
  const withoutPhotos = own.filter((submission) => !submission.attachments.length);
  return (
    <>
      <BackLink />
      <PageHead title={sammlung.name}>
        <ClassLine sammlung={sammlung} />
      </PageHead>
      <DevDebug label="Abstimmung" data={debugData(sammlung)} />
      <div>
        <section className={`${photoCollection ? '' : panel} min-w-0 space-y-5`}>
          <h2 className={heading}>
            {photoCollection
              ? sammlung.repeatable
                ? 'Fotos beisteuern'
                : 'Einmal Fotos beisteuern'
              : sammlung.repeatable
                ? 'Beliebig oft beitragen'
                : 'Einmal beitragen'}
          </h2>
          <p className="text-sm text-muted">
            {photoCollection
              ? 'Lade deine Fotos mit einem optionalen Bildtext hoch. Nur du und die Redaktion sehen deine Beiträge.'
              : sammlung.repeatable
                ? 'Du kannst hier so viele Beiträge einreichen, wie du möchtest.'
                : 'Du kannst hier einen Beitrag einreichen und deinen eigenen Beitrag anschließend bearbeiten.'}
          </p>
          {!submissions.isPending &&
            !submissions.error &&
            sammlung.status === 'open' &&
            (sammlung.repeatable ||
              !own.length ||
              (photoCollection && own.some((entry) => entry.status === 'pending'))) && (
              <Link className={btn.primary} to={`/beitraege/neu?kategorie=${sammlung.id}`}>
                {photoCollection ? 'Fotos hochladen' : 'Beitrag einreichen'} <Arrow />
              </Link>
            )}
          {sammlung.status === 'closed' && (
            <p className={notice}>Diese Abstimmung ist beendet. Deine bisherigen Beiträge bleiben hier sichtbar.</p>
          )}
          <h3 className="pt-2 text-sm font-bold">{photoCollection ? 'Deine Fotos' : 'Deine Beiträge hier'}</h3>
          {submissions.isPending ? (
            <Loading />
          ) : submissions.error ? (
            <Failure error={submissions.error} retry={() => submissions.refetch()} />
          ) : photoCollection ? (
            <>
              {photos.length > 0 && (
                <PhotoGallery
                  photos={photos}
                  busy={action.busy}
                  allowCaptionEdit={(photo) => ownerByPhoto.get(photo.id)?.status === 'pending'}
                  onSaveCaption={async (attachmentId, caption) => {
                    const entry = ownerByPhoto.get(attachmentId)!;
                    try {
                      await api(
                        `/submissions/${entry.id}/attachments/${attachmentId}`,
                        json('PATCH', { version: entry.version, caption }),
                      );
                    } finally {
                      await queryClient.invalidateQueries();
                    }
                  }}
                  canRemove={(photo) => {
                    return ownerByPhoto.get(photo.id)!.status === 'pending';
                  }}
                  removeWarning={(photo) =>
                    ownerByPhoto.get(photo.id)!.attachments.length === 1
                      ? 'Es ist das letzte Foto dieser Einreichung, sie wird damit zurückgezogen.'
                      : undefined
                  }
                  onRemove={(photo) => {
                    const entry = ownerByPhoto.get(photo.id)!;
                    // A batch always keeps its last photo, so removing that one withdraws the whole batch.
                    if (entry.attachments.length === 1) {
                      void action.run(
                        () =>
                          api(
                            `/submissions/${entry.id}/status`,
                            json('POST', { version: entry.version, status: 'withdrawn' }),
                          ),
                        'Foto entfernt.',
                      );
                      return;
                    }
                    void action.run(
                      () =>
                        api(
                          `/submissions/${entry.id}/attachments/${photo.id}`,
                          json('DELETE', { version: entry.version }),
                        ),
                      'Foto entfernt.',
                    );
                  }}
                />
              )}
              {action.feedback}
              {withoutPhotos.length > 0 && (
                <ul
                  className={`overflow-hidden rounded-ui border-2 border-line bg-white${photos.length ? ' mt-8' : ''}`}
                  aria-label="Einträge ohne Foto"
                >
                  {withoutPhotos.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 last:border-b-0"
                    >
                      <Link className="min-w-0 flex-1" to={`/beitraege/${entry.id}`}>
                        <strong className="font-display block break-words text-[15px] font-semibold">
                          {entry.title}
                        </strong>
                        <span className="mt-1 block text-sm text-muted">
                          {entry.status === 'pending' ? 'Noch ohne Foto' : 'Älterer Eintrag ohne Foto'}
                        </span>
                      </Link>
                      {entry.status === 'pending' && (
                        <Link className={btn.secondary} to={`/beitraege/${entry.id}`}>
                          Foto ergänzen <Arrow />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!photos.length && !withoutPhotos.length && <Empty>Du hast hier noch keine Fotos eingereicht.</Empty>}
            </>
          ) : own.length ? (
            <SubmissionList items={own} categories={categories.data ?? []} />
          ) : (
            <Empty>Du hast hier noch nichts eingereicht.</Empty>
          )}
        </section>
      </div>
    </>
  );
}

function Ballot({ sammlung: poll, categories }: { sammlung: Category; categories: Category[] }) {
  const redaktion = useRedaktion();
  const { user } = useSession();
  const navigate = useNavigate();
  const id = poll.id;
  const action = useAction();
  const savedChoices =
    poll.kind === 'words'
      ? (poll.my_words ?? [])
      : poll.my_option_ids?.length
        ? poll.my_option_ids
        : poll.my_option_id
          ? [poll.my_option_id]
          : [];
  const savedChoicesKey = savedChoices.join('\u0000');
  const [choices, setChoices] = useState<string[]>(savedChoices);
  const [syncedChoicesKey, setSyncedChoicesKey] = useState(savedChoicesKey);
  const [editing, setEditing] = useState(false);
  // Keep the remaining deck visible when the first ballot refreshes this poll.
  const [votingAgain] = useState(() => poll.repeatable && hasVoted(poll));
  const draft = poll.status === 'draft';
  const wholeCohort = poll.kind === 'person' && poll.all_people;
  const results = useData<PollResult[]>(`/categories/${id}/results`, redaktion && editorial(user) && !draft);
  const wordEntries = useData<WordEntry[]>(
    `/categories/${id}/words`,
    redaktion && editorial(user) && !draft && poll.kind === 'words',
  );
  const location = useLocation();
  const [auditOpen, setAuditOpen] = useState(() => location.hash === '#stimmprotokoll');
  const auditId = useId();
  const [sheet, setSheet] = useState<'deadline' | 'reopen' | 'text' | null>(null);
  const [confirming, setConfirming] = useState<'publish' | 'close' | 'delete' | null>(null);
  const audit = useData<BallotAudit[]>(
    `/categories/${id}/audit`,
    redaktion && !draft && auditOpen && user.role === 'admin',
  );
  if (syncedChoicesKey !== savedChoicesKey) {
    setSyncedChoicesKey(savedChoicesKey);
    setChoices(savedChoices);
  } // reset the selection when the saved ballot changes
  const writable = canEdit(user, poll.id);
  const stackItems = [
    poll,
    ...categories
      .filter(
        (category) =>
          category.id !== poll.id && singleKinds.includes(category.kind) && canVote(category) && !hasVoted(category),
      )
      .sort(newestOpened),
  ];
  const total = results.data?.reduce((n, r) => n + r.count, 0) ?? 0;
  const auditGroups = (() => {
    const groups = new Map<string, BallotAudit[]>();
    (audit.data ?? []).forEach((row, index) => {
      const key = row.ballot_id ? `${row.user_id}:${row.ballot_id}` : `legacy:${index}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.entries()].map(([key, rows]) => ({ key, rows }));
  })();
  // Runs a write and tells whether it went through, so dialogs close only on success and stay open with the error.
  const attempt = async (fn: () => Promise<unknown>, message: string) => {
    let ok = false;
    await action.run(async () => {
      await fn();
      ok = true;
    }, message);
    return ok;
  };
  const setStatus = (update: { status: 'open' | 'closed' } | { hidden: boolean }, message: string) =>
    attempt(() => api(`/categories/${id}/status`, json('POST', { version: poll.version, ...update })), message);
  const deletePoll = async () => {
    await attempt(async () => {
      await api<void>(`/categories/${id}`, json('DELETE', { version: poll.version }));
      navigate('/sammlungen');
    }, 'Abstimmung gelöscht.');
  };
  const showForm = redaktion && writable && editing;
  const common: Action[] = [];
  const final: Action[] = [];
  if (redaktion && writable) {
    if (draft) {
      common.push({ label: 'Abstimmung bearbeiten', nav: true, onClick: () => setEditing(true) });
    } else {
      common.push({
        label: 'Titel und Beschreibung bearbeiten',
        nav: true,
        onClick: () => setSheet('text'),
      });
      common.push({
        label: poll.closes_at ? 'Enddatum ändern' : 'Enddatum hinzufügen',
        detail: poll.closes_at ? date(poll.closes_at) : undefined,
        nav: true,
        onClick: () => setSheet('deadline'),
      });
      if (poll.status === 'closed')
        common.push({
          label: 'Abstimmung wieder öffnen',
          onClick: () => {
            if (poll.closes_at && new Date(poll.closes_at).getTime() <= Date.now()) setSheet('reopen');
            else void setStatus({ status: 'open' }, 'Abstimmung wieder geöffnet.');
          },
          disabled: action.busy,
        });
      if (user.role === 'admin')
        common.push({ label: 'Berechtigungen bearbeiten', nav: true, onClick: () => setEditing(true) });
      if (poll.kind === 'words')
        common.push({ label: 'Wortliste als CSV herunterladen', href: `/api/v1/categories/${id}/words/export` });
      common.push({
        label: poll.hidden ? 'Abstimmung anzeigen' : 'Abstimmung verbergen',
        onClick: () =>
          void setStatus(
            { hidden: !poll.hidden },
            poll.hidden ? 'Abstimmung wird angezeigt.' : 'Abstimmung verborgen.',
          ),
        disabled: action.busy,
      });
    }
    if (poll.status === 'open' || poll.status === 'expired')
      final.push({ label: 'Abstimmung beenden', onClick: () => setConfirming('close'), disabled: action.busy });
    if (user.role === 'admin')
      final.push({
        label: 'Abstimmung endgültig löschen',
        destructive: true,
        onClick: () => setConfirming('delete'),
        disabled: action.busy,
      });
  }
  return (
    <>
      <BackLink />
      {!redaktion && canVote(poll) ? (
        <h1 className="sr-only">Abstimmen</h1>
      ) : (
        <PageHead
          title={poll.name}
          action={
            <div className="flex flex-wrap items-center gap-3">
              <Badge status={poll.status} label={badgeLabel(poll)} />
              {redaktion && writable && draft && !editing && (
                <button className={btn.primary} onClick={() => setConfirming('publish')} disabled={action.busy}>
                  {publishLabel}
                </button>
              )}
            </div>
          }
        >
          <ClassLine sammlung={poll} />
        </PageHead>
      )}
      {redaktion && ((!editing && (common.length > 0 || final.length > 0)) || (!draft && user.role === 'admin')) && (
        <div className="mb-6 space-y-4">
          {!editing && <ActionRows groups={[common, final]} />}
          {!draft && user.role === 'admin' && (
            <button
              type="button"
              className={btn.secondary}
              aria-expanded={auditOpen}
              aria-controls={auditId}
              onClick={() => setAuditOpen(!auditOpen)}
            >
              {auditOpen ? 'Stimmprotokoll schließen' : 'Namentliches Stimmprotokoll öffnen'}
            </button>
          )}
        </div>
      )}
      <DevDebug label="Abstimmung" data={debugData(poll)} />
      {!confirming && action.feedback}
      {showForm ? (
        <SammlungForm key={poll.id} sammlung={poll} onSaved={() => setEditing(false)} />
      ) : (
        <div data-wide={redaktion || undefined}>
          {redaktion && draft && poll.kind === 'words' ? (
            <p className={panel}>
              Pro Person bis zu {poll.max_choices} {poll.allow_phrases ? 'Nennungen' : 'Wörter'}.
            </p>
          ) : redaktion && poll.kind === 'words' ? (
            <section className={`${panel} min-w-0 space-y-6`}>
              <div>
                <h2 className={heading}>Gesamtergebnisse</h2>
                <p className="mt-1 text-sm text-muted">
                  Nur für die Redaktion. {poll.ballot_count ?? 0} Teilnehmende, {total} gültige Nennungen.
                </p>
              </div>
              {results.isPending ? (
                <Loading />
              ) : results.error ? (
                <Failure error={results.error} retry={() => results.refetch()} />
              ) : (
                <div className="space-y-4">
                  <h3 className={heading}>Wortwolke</h3>
                  <FoldableResults entries={results.data ?? []}>
                    {(entries) => <WordCloud entries={entries} />}
                  </FoldableResults>
                </div>
              )}
              <section className="space-y-4 border-t border-line pt-6">
                <h3 className={heading}>Stimmen</h3>
                <p className="text-sm text-muted">
                  Anonyme Einträge. Bei entsprechender Berechtigung kannst du Begriffe über die Wortchips ausschließen
                  oder wiederherstellen. Gleiche Bezeichnungen werden in der Wortwolke zusammengezählt.
                </p>
                {wordEntries.isPending ? (
                  <Loading />
                ) : wordEntries.error ? (
                  <Failure error={wordEntries.error} retry={() => wordEntries.refetch()} />
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2" aria-label="Eingegebene Wörter">
                    {wordEntries.data?.map((entry) => (
                      <WordEntryRow
                        key={`${entry.option_id}:${entry.version}`}
                        categoryId={id}
                        entry={entry}
                        editable={writable}
                        allowPhrases={poll.allow_phrases}
                      />
                    ))}
                  </ul>
                )}
              </section>
              <BallotPrivacyNotice />
            </section>
          ) : redaktion && draft ? (
            <details className={`${panel} group`}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  aria-hidden="true"
                  className="size-5 shrink-0 -rotate-90 text-muted transition-transform group-open:rotate-0"
                />
                <span>
                  <span className={`${heading} block`}>Auswahlmöglichkeiten</span>
                  {wholeCohort && <span className="block text-sm text-muted">Ganzer Jahrgang</span>}
                </span>
              </summary>
              {wholeCohort && (
                <p className="mt-3 text-sm text-muted">Beim Veröffentlichen wird die Jahrgangsliste übernommen.</p>
              )}
              {poll.options.length > 0 && (
                <ul className="mt-3 divide-y divide-line" aria-label="Auswahlmöglichkeiten">
                  {poll.options.map((option) => (
                    <li key={option.id} className="min-w-0 break-words py-3 text-[15px]">
                      {option.label}
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ) : redaktion ? (
            <section className={panel}>
              <h2 className={heading}>Gesamtergebnisse</h2>
              {results.isPending ? (
                <Loading />
              ) : results.error ? (
                <Failure error={results.error} retry={() => results.refetch()} />
              ) : (
                <>
                  <p className="mt-1 text-sm text-muted">Nur für die Redaktion. {total} abgegebene Stimme(n).</p>
                  <FoldableResults entries={results.data ?? []}>
                    {(entries) => (
                      <ol className="space-y-4" aria-label="Ergebnisse nach Stimmen">
                        {entries.map((r) => (
                          <li className="min-w-0" key={r.option_id}>
                            <div className="flex items-baseline justify-between gap-3">
                              <strong className="min-w-0 break-words">{r.label}</strong>
                              <span className="tabular-nums">{r.count}</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-pill">
                              <span
                                className="block h-full rounded-full bg-ink"
                                data-ballot-result
                                style={{ width: `${total ? (r.count / total) * 100 : 0}%` }}
                              />
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </FoldableResults>
                </>
              )}
              <BallotPrivacyNotice />
            </section>
          ) : canVote(poll) && !votingAgain ? (
            <PollStack items={stackItems} initialId={poll.id} />
          ) : (
            <section className="poll-stack__card min-w-0 space-y-5">
              <h2 className={heading}>
                {canVote(poll)
                  ? poll.kind === 'person'
                    ? 'Wen wählst du?'
                    : poll.kind === 'words'
                      ? 'Dein Eintrag'
                      : 'Welche Option wählst du?'
                  : poll.status === 'expired'
                    ? 'Die Frist für diese Abstimmung ist abgelaufen.'
                    : 'Diese Abstimmung ist beendet.'}
              </h2>
              <BallotForm poll={poll} choices={choices} onChoicesChange={setChoices} />
            </section>
          )}
        </div>
      )}
      {redaktion && !draft && user.role === 'admin' && (
        <div id={auditId}>
          {auditOpen && (
            <section id="stimmprotokoll" className={`${panel} mt-6 space-y-4`} aria-label="Namentliches Stimmprotokoll">
              <p className="text-sm text-muted">Vertraulich. Enthält die Zuordnung von Stimmen und deren Änderungen.</p>
              {audit.isPending ? (
                <Loading />
              ) : audit.error ? (
                <Failure error={audit.error} />
              ) : (
                <div className="relative overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-[13px] text-muted">
                        <th className="py-2 pr-4 font-normal">Name</th>
                        <th className="py-2 pr-4 font-normal">Auswahl</th>
                        <th className="py-2 text-right font-normal">Zeitpunkt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditGroups.map(({ key, rows }) => (
                        <tr className="border-t border-line" key={key}>
                          <td className="py-3 pr-4 align-top">{rows[0].user_name}</td>
                          <td className="py-3 pr-4 align-top">
                            <ul className="flex flex-wrap gap-1.5" aria-label="Ausgewählte Optionen">
                              {rows.map((row) => (
                                <li className="rounded-full bg-pop px-2.5 py-1 text-sm" key={row.option_id}>
                                  {row.option_label}
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="py-3 text-right align-top tabular-nums">{date(rows[0].created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!audit.data?.length && <p className="mt-3 text-sm text-muted">Noch keine Stimmen.</p>}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      {redaktion && writable && (
        <>
          <Sheet
            open={sheet === 'deadline' || sheet === 'reopen'}
            onOpenChange={(open) => !open && setSheet(null)}
            title={
              sheet === 'reopen'
                ? 'Abstimmung wieder öffnen'
                : poll.closes_at
                  ? 'Enddatum ändern'
                  : 'Enddatum hinzufügen'
            }
          >
            {sheet && sheet !== 'text' && (
              <DeadlineForm poll={poll} reopen={sheet === 'reopen'} onDone={() => setSheet(null)} />
            )}
          </Sheet>
          <Sheet
            open={sheet === 'text'}
            onOpenChange={(open) => !open && setSheet(null)}
            title="Titel und Beschreibung bearbeiten"
          >
            {sheet === 'text' && <PollTextForm poll={poll} onDone={() => setSheet(null)} />}
          </Sheet>
          <ConfirmDialog
            open={confirming === 'publish'}
            onOpenChange={(open) => !open && !action.busy && setConfirming(null)}
            title={publishTitle}
            confirmLabel="Veröffentlichen"
            busy={action.busy}
            error={confirming === 'publish' ? action.feedback : undefined}
            onConfirm={async () => {
              if (await setStatus({ status: 'open' }, 'Abstimmung veröffentlicht.')) setConfirming(null);
            }}
          >
            {publishDescription}
          </ConfirmDialog>
          <ConfirmDialog
            open={confirming === 'close'}
            onOpenChange={(open) => !open && setConfirming(null)}
            title="Abstimmung beenden?"
            confirmLabel="Beenden"
            busy={action.busy}
            error={confirming === 'close' ? action.feedback : undefined}
            onConfirm={async () => {
              if (await setStatus({ status: 'closed' }, 'Abstimmung beendet.')) setConfirming(null);
            }}
          >
            Danach kann niemand mehr abstimmen. Die abgegebenen Stimmen bleiben erhalten.
          </ConfirmDialog>
          <ConfirmDialog
            open={confirming === 'delete'}
            onOpenChange={(open) => !open && setConfirming(null)}
            title="Abstimmung endgültig löschen?"
            confirmLabel="Endgültig löschen"
            destructive
            busy={action.busy}
            error={confirming === 'delete' ? action.feedback : undefined}
            onConfirm={() => void deletePoll()}
          >
            Diese Abstimmung sowie alle Stimmen und das Stimmprotokoll werden gelöscht. Das lässt sich nicht rückgängig
            machen.
          </ConfirmDialog>
        </>
      )}
    </>
  );
}

type PollFields = { name: string; description: string };
// Uncontrolled unless `fields` is given: the poll form needs to see edits to autosave them.
function PollTextFields({
  poll,
  fields,
  onFields,
}: {
  poll?: Category | null;
  fields?: PollFields;
  onFields?: (next: PollFields) => void;
}) {
  return (
    <>
      <label className={label}>
        Name
        <input
          className={field}
          name="name"
          {...(fields
            ? { value: fields.name, onChange: (e) => onFields?.({ ...fields, name: e.target.value }) }
            : { defaultValue: poll?.name })}
          maxLength={100}
          required
        />
      </label>
      <label className={label}>
        Beschreibung
        <textarea
          className={field}
          name="description"
          {...(fields
            ? { value: fields.description, onChange: (e) => onFields?.({ ...fields, description: e.target.value }) }
            : { defaultValue: poll?.description })}
          maxLength={500}
          rows={3}
        />
      </label>
    </>
  );
}

function PollTextForm({ poll, onDone }: { poll: Category; onDone: () => void }) {
  const action = useAction();
  const [version] = useState(poll.version);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.run(async () => {
      await api(
        `/categories/${poll.id}`,
        json('PATCH', { version, name: data.get('name'), description: data.get('description') }),
      );
      onDone();
    }, 'Abstimmung gespeichert.');
  }
  return (
    <form className="space-y-5" onSubmit={save}>
      <PollTextFields poll={poll} />
      {action.feedback}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={sheetButton.secondary} disabled={action.busy} onClick={onDone}>
          Abbrechen
        </button>
        <button className={sheetButton.primary} disabled={action.busy}>
          Speichern
        </button>
      </div>
    </form>
  );
}

function DeadlineForm({ poll, reopen, onDone }: { poll: Category; reopen: boolean; onDone: () => void }) {
  const action = useAction();
  const [version] = useState(poll.version);
  const [stored] = useState(() => localDeadline(poll.closes_at));
  const [value, setValue] = useState(stored);
  const [bounded, setBounded] = useState(true);
  function save(event: FormEvent) {
    event.preventDefault();
    if (!reopen && bounded && value === stored && stored) return onDone();
    void action.run(
      async () => {
        if (bounded && (!value || new Date(value).getTime() <= Date.now()))
          throw new Error('Bitte ein Enddatum in der Zukunft auswählen.');
        const body = { version, closes_at: bounded ? new Date(value).toISOString() : null };
        if (reopen) {
          await api(`/categories/${poll.id}/status`, json('POST', { ...body, status: 'open' }));
        } else {
          await api(`/categories/${poll.id}`, json('PATCH', body));
        }
        onDone();
      },
      reopen ? 'Abstimmung wieder geöffnet.' : 'Enddatum gespeichert.',
    );
  }
  return (
    <form className="space-y-5" onSubmit={save}>
      {reopen && (
        <p className="text-sm text-muted">
          Die bisherige Frist ist abgelaufen. Wähle ein neues Enddatum oder entferne es.
        </p>
      )}
      {bounded && <EndDatePicker value={value} onChange={setValue} disabled={action.busy} />}
      {(stored || !bounded) && (
        <button
          type="button"
          className={sheetButton.secondary}
          disabled={action.busy}
          onClick={() => setBounded(!bounded)}
        >
          {bounded ? 'Enddatum entfernen' : 'Enddatum hinzufügen'}
        </button>
      )}
      {action.feedback}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={sheetButton.secondary} disabled={action.busy} onClick={onDone}>
          Abbrechen
        </button>
        <button className={sheetButton.primary} disabled={action.busy}>
          {reopen ? 'Wieder öffnen' : 'Speichern'}
        </button>
      </div>
    </form>
  );
}

function FoldableResults({
  entries,
  children,
}: {
  entries: PollResult[];
  children: (visible: PollResult[]) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const ranked = entries.toSorted((a, b) => b.count - a.count);
  const previewSize = 5;

  return (
    <div className="mt-4 space-y-4">
      {ranked.length > previewSize && (
        <button
          type="button"
          className={btn.secondary}
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Weniger Ergebnisse anzeigen' : `Alle ${ranked.length} Ergebnisse anzeigen`}
        </button>
      )}
      <div id={contentId}>{children(expanded ? ranked : ranked.slice(0, previewSize))}</div>
    </div>
  );
}

function WordCloud({ entries }: { entries: PollResult[] }) {
  const largest = Math.max(1, entries[0]?.count ?? 0);
  return (
    <div className="mt-5 rounded-ui bg-white px-4 py-6 sm:px-6">
      <p className="mb-4 text-xs text-muted">
        Häufigere Wörter erscheinen größer. Die Zahl daneben zeigt die Nennungen.
      </p>
      {entries.length ? (
        <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-center" aria-label="Wortwolke">
          {entries.map((entry) => (
            <li
              key={entry.option_id}
              className="max-w-full break-words font-extrabold leading-tight text-ink"
              aria-label={`${entry.label}: ${entry.count} ${entry.count === 1 ? 'Nennung' : 'Nennungen'}`}
              style={{ fontSize: `${1 + (entry.count / largest) * 1.5}rem` }}
            >
              {entry.label} <span className="align-baseline text-sm font-semibold text-muted">{entry.count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-center text-sm text-muted">Noch keine gültigen Wörter.</p>
      )}
    </div>
  );
}

function WordEntryRow({
  categoryId,
  entry,
  editable,
  allowPhrases,
}: {
  categoryId: string;
  entry: WordEntry;
  editable: boolean;
  allowPhrases: boolean;
}) {
  const action = useAction();
  const [labelValue, setLabelValue] = useState(entry.label);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLLIElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };
  const normalizedLabel = labelValue.trim().toLowerCase().normalize('NFC');
  const validLabel =
    Boolean(normalizedLabel) &&
    (allowPhrases || !/\p{White_Space}/u.test(normalizedLabel)) &&
    !/\p{Cc}/u.test(labelValue) &&
    Array.from(normalizedLabel).length <= 64;
  const canSave = validLabel && normalizedLabel !== entry.label;

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLInputElement>('input')?.focus();
    const down = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  function updateWord(label: string, excluded: boolean, message: string) {
    return action.run(
      () =>
        api(
          `/categories/${categoryId}/words/${entry.option_id}`,
          json('PATCH', { version: entry.version, label, excluded }),
        ),
      message,
    );
  }

  return (
    <li ref={box} className="relative min-w-0 rounded-ui bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        {editable ? (
          <button
            ref={trigger}
            className={`inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${entry.excluded ? 'bg-pill text-muted line-through' : 'bg-pop text-ink'}`}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={`Aktionen für Begriff ${entry.word}`}
            onClick={() => {
              setLabelValue(entry.label);
              setOpen((value) => !value);
            }}
          >
            <span className="break-all">{entry.word}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{entry.count}</span>
          </button>
        ) : (
          <span
            className={`inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${entry.excluded ? 'bg-pill text-muted line-through' : 'bg-pop text-ink'}`}
          >
            <span className="break-all">{entry.word}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{entry.count}</span>
          </span>
        )}
        {entry.label !== entry.word && <span className="text-sm text-muted">→ {entry.label}</span>}
      </div>
      {editable && open && (
        <div
          role="dialog"
          aria-label={`Begriff ${entry.word} bearbeiten`}
          className="absolute left-0 top-12 z-20 w-full max-w-sm rounded-ui border border-line bg-white p-3 shadow-lg"
        >
          <div className="flex flex-wrap items-end gap-2">
            <label
              className="w-full min-w-0 text-xs font-semibold text-muted"
              htmlFor={`word-label-${entry.option_id}`}
            >
              Bezeichnung bearbeiten
              <input
                className="mt-1.5 block min-h-10 w-full rounded-ui border-2 border-line bg-white px-3 py-1.5 text-sm font-normal text-ink focus:border-ink"
                id={`word-label-${entry.option_id}`}
                value={labelValue}
                disabled={action.busy}
                onChange={(event) => setLabelValue(event.target.value)}
              />
            </label>
            <button
              className="rounded-full bg-ink px-3.5 py-2 text-xs font-bold text-white hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
              type="button"
              disabled={action.busy || !canSave}
              onClick={() => void updateWord(normalizedLabel, entry.excluded, 'Begriff aktualisiert.')}
            >
              Umbenennen
            </button>
            <button
              className="rounded-full border border-line px-3.5 py-2 text-xs font-bold text-ink hover:bg-pill disabled:opacity-40"
              type="button"
              disabled={action.busy}
              onClick={() =>
                void updateWord(
                  entry.label,
                  !entry.excluded,
                  entry.excluded ? 'Begriff wiederhergestellt.' : 'Begriff ausgeschlossen.',
                )
              }
            >
              {entry.excluded ? 'Wiederherstellen' : 'Ausschließen'}
            </button>
          </div>
          {labelValue && !validLabel && (
            <p className="mt-2 text-xs text-bad" role="alert">
              {allowPhrases
                ? 'Ein Eintrag muss 1 bis 64 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
                : 'Ein Begriff muss ein einzelnes Wort mit höchstens 64 Zeichen sein.'}
            </p>
          )}
        </div>
      )}
      {action.feedback}
    </li>
  );
}
