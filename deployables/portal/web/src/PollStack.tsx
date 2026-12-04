import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { day, type Category } from './api';
import { Arrow, btn, isSubmissionCollection, KindIcon, kindIcon, kindLabel } from './ui';
import { BallotForm } from './BallotForm';
import { usePollStackGestures } from './usePollStackGestures';
import './PollStack.css';

// The height that fits at least 90% of the cards (nearest rank); taller ones still grow.
export function sharedHeight(heights: number[]) {
  const sorted = [...heights].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.9) - 1] ?? 0;
}

type Selection = { id: string; index: number; direction: 'next' | 'previous' };

export function PollStack({ items: available, initialId }: { items: Category[]; initialId?: string }) {
  const onDashboard = useLocation().pathname === '/';
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const items = available.filter((item) => !completed.includes(item.id));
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
  // One layer per other open card, so the deck thins out as polls get done; ponytail: capped at 4 layers.
  const behind = Math.min(items.length - 1, 4);
  const hint = useId();
  const measure = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const ids = items.map((i) => i.id).join(',');
  useLayoutEffect(() => {
    const box = measure.current;
    if (!box) return;
    const update = () => setCardHeight(sharedHeight([...box.children].map((c) => (c as HTMLElement).offsetHeight)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, [ids]);

  // Like the ui-redesign deck, a skip in either direction sends the card to the back: the next one comes up and
  // the last wraps to the first. `direction` only says which side the card leaves on.
  function neighbour() {
    if (saving || items.length < 2) return undefined;
    const nextIndex = (index + 1) % items.length;
    return { item: items[nextIndex], index: nextIndex };
  }

  function move(direction: Selection['direction']) {
    const target = neighbour();
    if (target) setSelection({ id: target.item.id, index: target.index, direction });
    return !!target;
  }

  const { attachDeck, cardProps } = usePollStackGestures({
    canSkip: () => !!neighbour(),
    skip: move,
  });

  // Keyboard replacement for swiping: ←/→ browse, except where the keys edit or choose something.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (
      (event.target as Element).closest('input, textarea, select, [contenteditable], [role="radio"], [role="slider"]')
    )
      return;
    if (move(event.key === 'ArrowRight' ? 'next' : 'previous')) event.preventDefault();
  }

  // The card's content; `live` is false for the hidden copies that only measure the height.
  const cardContent = (item: Category, live: boolean) => (
    <>
      <span className="poll-stack__topline">
        <span className="poll-stack__kind">
          <KindIcon icon={kindIcon[item.kind]} className="size-5" />
          {kindLabel[item.kind]}
        </span>
        {item.closes_at && <span className="text-sm text-muted">Bis {day(item.closes_at)}</span>}
      </span>
      <div>
        <h3 className="poll-stack__title">{item.name}</h3>
        {item.description && <span className="poll-stack__description">{item.description}</span>}
      </div>
      {isSubmissionCollection(item.kind) ? (
        <div className="poll-stack__bottomline">
          <span className="poll-stack__meta">
            {item.status === 'open' ? 'Noch nichts eingereicht' : 'Diese Abstimmung ist beendet'}
          </span>
          {item.status === 'open' && (
            <Link className={btn.primary} to={`/beitraege/neu?kategorie=${item.id}`}>
              Beitragen <Arrow />
            </Link>
          )}
        </div>
      ) : (
        <BallotForm
          poll={item}
          onBusyChange={live ? setSaving : undefined}
          disabled={!live || saving}
          choices={
            drafts[item.id] ??
            (item.kind === 'words'
              ? (item.my_words ?? [])
              : item.my_option_ids?.length
                ? item.my_option_ids
                : item.my_option_id
                  ? [item.my_option_id]
                  : [])
          }
          onChoicesChange={(choices) => live && setDrafts((previous) => ({ ...previous, [item.id]: choices }))}
          onSaved={() => {
            if (live && !item.repeatable) setCompleted((previous) => [...previous, item.id]);
          }}
        />
      )}
    </>
  );

  return (
    <section
      className="poll-stack"
      aria-label="Abstimmungen, die auf dich warten"
      aria-describedby={hint}
      onKeyDown={onKeyDown}
    >
      <p id={hint} className="sr-only">
        Mit den Pfeiltasten links und rechts kommt die nächste Abstimmung.
      </p>
      <div className="poll-stack__deck" data-direction={selection.direction} ref={attachDeck}>
        {Array.from({ length: behind }, (_, i) => behind - i).map((depth) => (
          <span
            key={depth}
            className={`poll-stack__rear${depth === 1 ? ' poll-stack__rear--front' : ''}`}
            style={{ '--depth': depth, '--side': depth % 2 ? -1 : 1 } as CSSProperties}
            aria-hidden="true"
          />
        ))}
        {/* Every open card, hidden and out of flow, measured so the visible card can take the height most of them
            need: swiping through then hardly changes the layout. */}
        <div className="poll-stack__measure" ref={measure} aria-hidden="true" inert>
          {items.map((other) => (
            <article key={other.id} className="poll-stack__card">
              {cardContent(other, false)}
            </article>
          ))}
        </div>
        {item ? (
          <article
            key={item.id}
            className="poll-stack__card"
            data-direction={selection.direction}
            style={cardHeight ? { minHeight: `max(17rem, ${cardHeight}px)` } : undefined}
            {...cardProps}
          >
            {cardContent(item, true)}
          </article>
        ) : (
          <div className="poll-stack__empty">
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
          {items.map((other, i) => (
            <span key={other.id} className={i === index ? 'is-active' : undefined} />
          ))}
        </div>
      )}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {item ? `Abstimmung ${index + 1} von ${items.length}: ${item.name}` : 'Keine Abstimmungen verfügbar'}
      </p>
    </section>
  );
}
