import { ArrowRight, Check, SkipForward } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { api, ApiError, canEdit, json, type Category, type Submission, type SuggestionDirectory } from './api';
import { ModerationCard } from './ModerationCard';
import { byCourse, ProfileReview } from './SteckbriefSuggestions';
import {
  btn,
  Empty,
  Failure,
  isSubmissionCollection,
  kindLabel,
  Loading,
  PageHead,
  plural,
  switchTrack,
  useAction,
  useData,
  useSession,
} from './ui';

export const moderationPath = '/redaktion/moderation';
const queueLink = (c: Category) => `${moderationPath}?sammlung=${c.id}`;

export function ModerationSwitch({ category }: { category: Category }) {
  const { user } = useSession();
  const action = useAction();
  if (!canEdit(user, category.id)) return null;
  function mark(enabled: boolean) {
    void action.run(async () => {
      try {
        await api(
          `/categories/${category.id}/moderation`,
          json('PUT', {
            version: category.version,
            needs_moderation: enabled,
          }),
        );
        toast.success(enabled ? 'Zur Moderation hinzugefügt.' : 'Aus der Moderation entfernt.');
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409)) throw error;
        toast.error('Die Sammlung wurde inzwischen geändert. Die aktuelle Version wird geladen.');
      }
    });
  }
  return (
    <div className="mb-6 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-ui border border-line bg-white px-4 py-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-semibold">
          <input
            type="checkbox"
            className="peer sr-only"
            role="switch"
            checked={!!category.needs_moderation}
            disabled={action.busy}
            onChange={(event) => mark(event.target.checked)}
          />
          <span className={switchTrack} aria-hidden="true" />
          Moderation erforderlich
        </label>
        {category.needs_moderation && (
          <Link className={btn.text + ' min-h-11'} to={queueLink(category)}>
            Zur Moderation <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {action.feedback}
    </div>
  );
}

export function Moderation() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const selected = params.get('sammlung');
  const categories = useData<Category[]>('/categories');
  const submissions = useData<Submission[]>('/submissions');
  if (categories.isPending || submissions.isPending) return <Loading />;
  if (categories.error || submissions.error)
    return (
      <Failure
        error={(categories.error ?? submissions.error)!}
        retry={() => {
          void categories.refetch();
          void submissions.refetch();
        }}
      />
    );
  const assigned = categories.data.filter(
    (c) => c.needs_moderation && isSubmissionCollection(c.kind) && canEdit(user, c.id),
  );
  const shown = selected ? assigned.filter((c) => c.id === selected) : assigned;
  return (
    <div className="font-sans">
      <Link
        to={selected ? moderationPath : '/redaktion'}
        className="mb-4 inline-flex text-sm font-semibold text-muted hover:text-ink"
      >
        ← {selected ? 'Alle Sammlungen' : 'Redaktion'}
      </Link>
      <PageHead
        title={selected && shown.length ? shown[0].name : 'Moderation'}
        action={
          selected && shown.length ? (
            <Link className={btn.text + ' min-h-11'} to={`/redaktion/sammlungen/${shown[0].id}`}>
              Zur Sammlung
            </Link>
          ) : undefined
        }
      >
        {!selected && 'Wähle eine Sammlung und prüfe so viele Beiträge, wie du möchtest.'}
      </PageHead>
      {!shown.length ? (
        <Empty>
          {selected
            ? 'Diese Sammlung steht dir nicht mehr zur Moderation zur Verfügung.'
            : 'Für dich ist gerade keine Sammlung markiert. Du kannst in einer Sammlung „Moderation erforderlich“ einschalten.'}
          <Link className={btn.text + ' mt-3 block'} to={selected ? moderationPath : '/sammlungen'}>
            {selected ? 'Zur Moderation' : 'Zu den Sammlungen'}
          </Link>
        </Empty>
      ) : (
        <div className={selected ? 'mx-auto max-w-2xl' : 'grid gap-4 sm:grid-cols-2'}>
          {shown.map((c) => (
            <CollectionWork
              key={c.id}
              category={c}
              selected={!!selected}
              submissions={submissions.data.filter((s) => s.category_id === c.id && s.author_id !== user.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CollectionWork({
  category,
  submissions,
  selected,
}: {
  category: Category;
  submissions: Submission[];
  selected: boolean;
}) {
  const profiles = category.kind === 'steckbrief';
  const directory = useData<SuggestionDirectory>(`/categories/${category.id}/suggestions`, profiles);
  const [choice, setChoice] = useState('');
  if (profiles && directory.isPending) return <Loading />;
  if (profiles && directory.error) return <Failure error={directory.error} retry={() => directory.refetch()} />;
  const pending = submissions.filter((s) => s.status === 'pending');
  const people = (directory.data?.people ?? []).filter((person) => !!person.pending).sort(byCourse);
  const suggestions = people.reduce((n, person) => n + person.pending!, 0);
  const count = pending.length + suggestions;
  const summary = profiles
    ? `${plural(suggestions, 'Vorschlag', 'Vorschläge')} · ${plural(pending.length, 'Eigenteil', 'Eigenteile')}`
    : plural(count, 'offener Beitrag', 'offene Beiträge');
  if (!selected)
    return (
      <Link
        to={queueLink(category)}
        className="group flex min-w-0 flex-col rounded-[2rem] border border-line bg-white p-5 transition-colors hover:border-accent sm:p-6"
      >
        {category.name !== kindLabel[category.kind] && (
          <span className="text-sm text-muted">{kindLabel[category.kind]}</span>
        )}
        <h2 className="mt-1 !text-2xl leading-tight">{category.name}</h2>
        <p className="mb-6 mt-2 text-[15px] text-muted tabular-nums">{summary}</p>
        <span className="mt-auto flex min-h-11 items-center justify-between rounded-xl bg-soft px-4 text-sm font-bold text-accent-dark group-hover:bg-pop">
          {count ? (
            <>
              Jetzt prüfen <ArrowRight className="size-4" aria-hidden="true" />
            </>
          ) : (
            <>
              Alles geprüft <Check className="size-4" aria-hidden="true" />
            </>
          )}
        </span>
      </Link>
    );
  if (!count)
    return (
      <section className="rounded-[2rem] border border-line bg-white p-6 text-center">
        <h2>Alles geprüft</h2>
        <p className="mt-2 mb-5 text-sm text-muted">Für dich gibt es hier gerade nichts mehr zu entscheiden.</p>
        <Link to={moderationPath} className={btn.primary}>
          Weitere Sammlungen
        </Link>
      </section>
    );

  // Keep the selected item by ID across refetches. Once it is resolved the next
  // open item takes its place, without claiming or locking work for other editors.
  const cards = [
    ...people.map((person) => ({
      id: person.id,
      title: `${person.name} · Fremdteil`,
      content: (
        <div className="rounded-[2rem] border border-line bg-white p-5 sm:p-7">
          <ProfileReview
            category={category}
            person={person}
            submission={submissions.find((s) => s.author_id === person.id)}
            onlyPending
          />
        </div>
      ),
    })),
    ...pending.map((s) => ({
      id: s.id,
      title: profiles ? `${s.author_name} · Eigenteil` : `${s.author_name} · ${s.title}`,
      content: <ModerationCard category={category} submission={s} />,
    })),
  ];
  const index = Math.max(
    0,
    cards.findIndex((c) => c.id === choice),
  );
  const current = cards[index];
  return (
    <section aria-label="Offene Aufgaben">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p role="status" className="text-sm font-semibold text-muted tabular-nums">
          {summary}
        </p>
        {cards.length > 1 && (
          <button className={btn.text + ' min-h-11'} onClick={() => setChoice(cards[(index + 1) % cards.length].id)}>
            Überspringen <SkipForward aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
      {cards.length > 1 && (
        <select
          aria-label="Beitrag auswählen"
          className="mb-4 min-h-11 w-full rounded-ui border border-line bg-white px-3 text-base"
          value={current.id}
          onChange={(e) => setChoice(e.target.value)}
        >
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      )}
      <div key={current.id}>{current.content}</div>
    </section>
  );
}
