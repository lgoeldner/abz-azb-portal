import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, day, json, type Category } from './api';
import { Arrow, btn, isSubmissionCollection, useAction } from './ui';
import { BallotForm } from './BallotForm';
import { titleFromText } from './Sammeln';
import { usePollStackGestures } from './usePollStackGestures';
import './PollStack.css';

type Selection = { id: string; index: number; direction: 'next' | 'previous' };

export const hasVoted = (category: Category) =>
  Boolean(category.my_words?.length || category.my_option_ids?.length || category.my_option_id);

function tilt(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return {
    x: ((hash & 0xff) / 127.5 - 1).toFixed(2),
    r: (((hash >> 8) & 0xff) / 127.5 - 1).toFixed(2),
  };
}

function PaperPlaneDoodle() {
  return (
    <svg
      className="poll-stack__plane"
      viewBox="0 0 168 126"
      role="img"
      aria-label="Papierflieger"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.6"
    >
      <path
        className="poll-stack__plane-trail"
        d="M14 104 C 34 112, 52 92, 44 78 C 36 64, 18 80, 32 90 C 48 101, 66 76, 76 62"
      />
      <path className="poll-stack__plane-ink" d="M138 24 L80 48 L100 56 Z" />
      <path className="poll-stack__plane-ink" d="M100 56 L106 76 L138 24" />
      <path className="poll-stack__plane-ink" d="M100 56 L112 54" />
      <path
        className="poll-stack__plane-ink"
        d="M110 104 c -1 -7 8 -10 12 -5 c 2 -7 13 -7 14 1 c 7 -1 9 8 2 9 l -24 0 c -5 0 -7 -4 -4 -5"
      />
      <path className="poll-stack__plane-accent" d="M150 50 v10 M145 55 h10 M58 22 v7 M54.5 25.5 h7" />
    </svg>
  );
}

/** A one-off memory is written right on its card, with the same payload as the Sammeln page. */
function MemoryForm({
  collection,
  text,
  onTextChange,
  onSaved,
  onBusyChange,
  disabled,
}: {
  collection: Category;
  text: string;
  onTextChange: (text: string) => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
  disabled: boolean;
}) {
  const action = useAction();
  // A retry after a failed send reuses the key, so the entry cannot be saved twice.
  const key = useRef(crypto.randomUUID());
  const body = text.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body || action.busy || disabled) return;
    onBusyChange(true);
    void action
      .run(async () => {
        await api(
          '/submissions',
          json('POST', {
            idempotency_key: key.current,
            category_id: collection.id,
            title: titleFromText(body, collection.name),
            body,
            context: '',
          }),
        );
        onSaved();
      }, 'Eingereicht. Danke!')
      .finally(() => onBusyChange(false));
  }

  return (
    <>
      {action.feedback}
      <form className="ballot-form" onSubmit={submit}>
        <label className="block">
          <span className="sr-only">Dein Beitrag</span>
          <textarea
            className="no-drag block h-32 w-full resize-none overflow-y-auto rounded-ui border-2 border-line bg-white px-4 py-3 text-[15px] text-ink placeholder:text-muted focus:border-ink disabled:opacity-60"
            name="body"
            placeholder={collection.description || collection.name}
            maxLength={20000}
            value={text}
            disabled={action.busy || disabled}
            onChange={(event) => onTextChange(event.target.value)}
          />
        </label>
        <button className={`${btn.primary} w-full`} disabled={!body || action.busy || disabled}>
          {action.busy ? 'Wird gespeichert …' : 'Beitrag einreichen'} <Arrow />
        </button>
      </form>
    </>
  );
}

function PollPrompt({ card, active }: { card: Category; active: boolean }) {
  const prompt = useRef<HTMLDivElement | null>(null);
  const [scrollable, setScrollable] = useState(false);

  useLayoutEffect(() => {
    const element = prompt.current;
    if (!active || !element) return;
    const update = () => setScrollable(element.scrollHeight > element.clientHeight);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [active, card.name, card.description]);

  return (
    <div
      ref={prompt}
      className="poll-stack__prompt no-drag"
      role="group"
      aria-label="Text der Abstimmung"
      data-scrollable={active && scrollable ? '' : undefined}
      tabIndex={active && scrollable ? 0 : undefined}
    >
      <h3 className="poll-stack__title">{card.name}</h3>
      {card.description && <p className="poll-stack__description">{card.description}</p>}
    </div>
  );
}

export function PollStack({ items: available, initialId }: { items: Category[]; initialId?: string }) {
  const onDashboard = useLocation().pathname === '/';
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const items = available.filter((item) => !completed.includes(item.id) && !(item.repeatable && hasVoted(item)));
  const [selection, setSelection] = useState<Selection>(() => ({
    id: initialId ?? items[0]?.id ?? '',
    index: Math.max(
      0,
      items.findIndex((item) => item.id === initialId),
    ),
    direction: 'next',
  }));
  const selectedIndex = items.findIndex((item) => item.id === selection.id);
  const index =
    selectedIndex >= 0 ? selectedIndex : items.length === 0 ? 0 : Math.min(selection.index, items.length - 1);
  const item = items[index];
  const hint = useId();
  const deck = useRef<HTMLDivElement | null>(null);
  const activeCard = useRef<HTMLElement | null>(null);
  const observedWidth = useRef(0);
  const [stableHeight, setStableHeight] = useState(0);

  // Only the active card participates in the deck's layout.
  useLayoutEffect(() => {
    const card = activeCard.current;
    if (!card) return;
    const update = () => {
      const width = card.offsetWidth;
      const previousWidth = observedWidth.current;
      const inlineMinHeight = card.style.minHeight;
      card.style.minHeight = '';
      const height = card.offsetHeight;
      card.style.minHeight = inlineMinHeight;
      setStableHeight((previous) => (width === previousWidth ? Math.max(previous, height) : height));
      observedWidth.current = width;
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(card);
    return () => observer.disconnect();
  }, [item?.id]);

  const neighbour = (direction: Selection['direction']) => {
    if (saving || items.length < 2) return undefined;
    const nextIndex = (index + (direction === 'next' ? 1 : -1) + items.length) % items.length;
    return { item: items[nextIndex], index: nextIndex };
  };

  function move(direction: Selection['direction']) {
    const target = neighbour(direction);
    if (!target) return false;
    setSelection({ id: target.item.id, index: target.index, direction });
    return true;
  }

  const { attachDeck, cardProps } = usePollStackGestures({
    canSkip: () => !!neighbour('next'),
    // Either swipe direction sends the current card to the back of the queue, as in the preview deck.
    skip: () => move('next'),
  });

  // A card that was flying out becomes a quiet card behind the new top. Clear its drag styles before paint.
  useLayoutEffect(() => {
    const el = deck.current;
    if (!el) return;
    el.style.removeProperty('--deck-progress');
    for (const card of el.querySelectorAll<HTMLElement>(':scope > .poll-stack__card.is-behind')) {
      card.classList.remove('is-dragging', 'is-leaving');
      card.style.transform = '';
      card.style.opacity = '';
      delete card.dataset.armed;
    }
  }, [item?.id]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (
      (event.target as Element).closest(
        'input, textarea, select, .ballot-selected-chips, [contenteditable], [role="radio"], [role="slider"]',
      )
    )
      return;
    if (move(event.key === 'ArrowRight' ? 'next' : 'previous')) event.preventDefault();
  }

  const depthOf = (cardIndex: number) => (cardIndex - index + items.length) % items.length;

  function cardContent(card: Category) {
    const markCompleted = () =>
      setCompleted((previous) => (previous.includes(card.id) ? previous : [...previous, card.id]));
    if (card.kind === 'memory' && !card.repeatable && card.status === 'open')
      return (
        <MemoryForm
          collection={card}
          text={texts[card.id] ?? ''}
          onTextChange={(text) => setTexts((previous) => ({ ...previous, [card.id]: text }))}
          onSaved={markCompleted}
          onBusyChange={setSaving}
          disabled={saving}
        />
      );
    return isSubmissionCollection(card.kind) ? (
      <div className="poll-stack__bottomline">
        <span className="poll-stack__meta">
          {card.status === 'open' ? 'Noch nichts eingereicht' : 'Diese Abstimmung ist beendet'}
        </span>
        {card.status === 'open' && (
          <Link className={btn.primary} to={`/beitraege/neu?kategorie=${card.id}`}>
            Beitragen <Arrow />
          </Link>
        )}
      </div>
    ) : (
      <BallotForm
        poll={card}
        onBusyChange={setSaving}
        disabled={saving}
        choices={
          drafts[card.id] ??
          (card.kind === 'words'
            ? (card.my_words ?? [])
            : card.my_option_ids?.length
              ? card.my_option_ids
              : card.my_option_id
                ? [card.my_option_id]
                : [])
        }
        onChoicesChange={(choices) => setDrafts((previous) => ({ ...previous, [card.id]: choices }))}
        onSaved={markCompleted}
      />
    );
  }

  return (
    <section
      className={onDashboard ? 'poll-stack poll-stack--dashboard' : 'poll-stack'}
      aria-label="Abstimmungen, die auf dich warten"
      aria-describedby={items.length > 1 ? hint : undefined}
      tabIndex={items.length > 1 ? 0 : undefined}
      onKeyDown={onKeyDown}
    >
      {items.length > 1 && (
        <>
          <p id={hint} className="sr-only">
            Mit den Pfeiltasten links und rechts blätterst du durch die Abstimmungen.
          </p>
          <span className="poll-stack__count" aria-hidden="true">
            {index + 1} / {items.length}
          </span>
        </>
      )}
      <div
        className="poll-stack__deck"
        data-direction={selection.direction}
        ref={(element) => {
          deck.current = element;
          attachDeck(element);
        }}
      >
        {item ? (
          items.map((card, cardIndex) => {
            const depth = depthOf(cardIndex);
            if (depth > 3) return null;
            const active = depth === 0;
            const jitter = tilt(card.id);
            const style = active
              ? stableHeight
                ? { minHeight: `max(30rem, ${stableHeight}px)` }
                : undefined
              : ({ '--depth': depth, '--jx': jitter.x, '--jr': jitter.r } as CSSProperties);
            return (
              <article
                key={card.id}
                ref={active ? activeCard : undefined}
                className={active ? 'poll-stack__card' : 'poll-stack__card is-behind'}
                data-direction={active ? selection.direction : undefined}
                style={style}
                aria-hidden={active ? undefined : true}
                inert={!active}
                onSubmitCapture={(event) => {
                  if (active) return;
                  event.preventDefault();
                  event.stopPropagation();
                }}
                {...(active ? cardProps : undefined)}
              >
                {card.closes_at && <div className="poll-stack__deadline">Bis {day(card.closes_at)}</div>}
                <PollPrompt card={card} active={active} />
                {cardContent(card)}
              </article>
            );
          })
        ) : (
          <div className="poll-stack__empty">
            <PaperPlaneDoodle />
            <p>Alles erledigt. Danke fürs Mitmachen!</p>
            {!onDashboard && (
              <Link className={btn.text} to="/">
                Zur Übersicht <Arrow />
              </Link>
            )}
          </div>
        )}
      </div>
      {items.length > 1 && (
        <div className="poll-stack__dots" aria-hidden="true">
          {items.map((other, otherIndex) => (
            <span key={other.id} className={otherIndex === index ? 'is-active' : undefined} />
          ))}
        </div>
      )}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {item ? `Abstimmung ${index + 1} von ${items.length}: ${item.name}` : 'Keine Abstimmungen verfügbar'}
      </p>
    </section>
  );
}
