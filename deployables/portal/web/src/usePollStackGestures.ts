import { useEffect, useRef, useState, type PointerEvent } from 'react';

/*
 * Gesture mechanics of the poll stack (adapted from the card-stack drafts).
 *   drag left / right  skip to the next / previous card
 *   drag down          submit the card, only while its submit button is enabled
 *   horizontal wheel   one trackpad gesture skips at most one card
 * The first few pixels lock the axis. The card follows the pointer through inline styles (no React state per
 * frame); releasing springs it back through the CSS transition, or flies it out. Pointer capture starts only after
 * the lock, so taps on chips and buttons inside the card keep working.
 */

export type Direction = 'next' | 'previous';

export type GestureOptions = {
  /** True when a neighbour exists in that direction and navigation is not blocked (saving). */
  canSkip: (direction: Direction) => boolean;
  /** Performs the navigation. Returns false when it was refused. */
  skip: (direction: Direction) => boolean;
};

const LOCK_PX = 6; // movement that decides the axis
const SKIP_PX = 80; // horizontal distance that skips
const FLICK_PX = 24; // a faster flick skips after this distance
const FLICK_SPEED = 0.5; // px per ms
const SUBMIT_PX = 96; // pull distance that arms the submit
const WHEEL_STEP = 80; // accumulated deltaX that skips once per gesture (the card follows until then)
const WHEEL_IDLE_MS = 180; // no wheel event for this long ends a gesture, inertia tail included
const WHEEL_WINDOW = 4; // events per half of the window that tells a fading tail from a new swipe
const FLY_MS = 200;
const MAX_TILT = 3; // degrees

const rubberBand = (x: number, limit: number) => (x * limit) / (Math.abs(x) + limit);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function submitButton(card: HTMLElement) {
  return card.querySelector<HTMLButtonElement>('form button:not([type="button"])');
}

/** The card's own submit button decides: the ballot form already knows when the choice is valid. */
function canSubmit(card: HTMLElement) {
  const button = submitButton(card);
  return !!button && !button.disabled;
}

function submit(card: HTMLElement) {
  const button = submitButton(card);
  if (button && !button.disabled) button.form?.requestSubmit(button);
}

/** A scrollable area inside the card that is not at its top owns the downward drag. */
function scrolledInside(target: Element, card: HTMLElement) {
  for (let el: Element | null = target; el && el !== card; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
  }
  return false;
}

type Drag = {
  mode: 'x' | 'y' | null;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  samples: { t: number; x: number }[];
};

export function usePollStackGestures(options: GestureOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const [deck, setDeck] = useState<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const flying = useRef(false);
  const flyTimer = useRef<number | undefined>(undefined);
  const swallowClick = useRef(false);

  function setProgress(value: number) {
    deck?.style.setProperty('--deck-progress', value.toFixed(3));
  }

  function rest(card: HTMLElement) {
    card.classList.remove('is-dragging', 'is-leaving');
    card.style.transform = '';
    card.style.opacity = '';
    delete card.dataset.armed;
    setProgress(0);
  }

  function flyOut(card: HTMLElement, direction: Direction) {
    const done = () => {
      flying.current = false;
      if (!optionsRef.current.skip(direction)) rest(card);
    };
    if (flying.current) return;
    flying.current = true;
    if (prefersReducedMotion()) {
      done();
      return;
    }
    const sign = direction === 'next' ? -1 : 1;
    card.classList.remove('is-dragging');
    card.classList.add('is-leaving');
    card.style.transform = `translate3d(${sign * 110}%, 0, 0) rotate(${sign * MAX_TILT}deg)`;
    card.style.opacity = '0';
    setProgress(1);
    flyTimer.current = window.setTimeout(done, FLY_MS);
  }

  function speed(samples: Drag['samples']) {
    const last = samples[samples.length - 1];
    const first = samples.find((s) => last.t - s.t <= 100) ?? last;
    const span = last.t - first.t;
    return span >= 20 ? (last.x - first.x) / span : 0;
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (flying.current || event.button > 0) return;
    // Typing, selecting text and dropdowns stay with the field.
    if ((event.target as Element).closest('input, textarea, select, [contenteditable="true"], .no-drag')) return;
    drag.current = {
      mode: null,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      samples: [{ t: event.timeStamp, x: event.clientX }],
    };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const state = drag.current;
    const card = event.currentTarget;
    if (!state || flying.current) return;
    state.dx = event.clientX - state.startX;
    state.dy = event.clientY - state.startY;
    if (!state.mode) {
      if (Math.hypot(state.dx, state.dy) < LOCK_PX) return;
      if (Math.abs(state.dx) >= Math.abs(state.dy)) state.mode = 'x';
      else if (
        state.dy > 0 &&
        !scrolledInside(event.target as Element, card) &&
        // A finger on a card that cannot be submitted scrolls the page instead of fighting it.
        (event.pointerType !== 'touch' || canSubmit(card))
      )
        state.mode = 'y';
      else {
        drag.current = null;
        return;
      }
      card.classList.add('is-dragging');
      try {
        card.setPointerCapture?.(event.pointerId);
      } catch {
        // The pointer is already gone; the end handler cleans up.
      }
    }
    state.samples.push({ t: event.timeStamp, x: event.clientX });
    if (state.samples.length > 8) state.samples.shift();
    if (state.mode === 'x') {
      const allowed = optionsRef.current.canSkip(state.dx < 0 ? 'next' : 'previous');
      const offset = allowed ? state.dx : rubberBand(state.dx, 40);
      card.style.transform = `translate3d(${offset}px, 0, 0) rotate(${clamp(offset * 0.01, -MAX_TILT, MAX_TILT)}deg)`;
      setProgress(allowed ? Math.min(1, Math.abs(state.dx) / 160) : 0);
    } else {
      const raw = Math.max(0, state.dy);
      const ready = canSubmit(card);
      // A card that cannot be submitted only resists.
      const offset = !ready
        ? rubberBand(raw, 30)
        : raw <= SUBMIT_PX
          ? raw
          : SUBMIT_PX + rubberBand(raw - SUBMIT_PX, 60);
      card.style.transform = `translate3d(0, ${offset}px, 0)`;
      if (ready && raw >= SUBMIT_PX) card.dataset.armed = '';
      else delete card.dataset.armed;
    }
  }

  function finish(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const state = drag.current;
    const card = event.currentTarget;
    drag.current = null;
    if (!state?.mode) return;
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 0);
    try {
      card.releasePointerCapture?.(event.pointerId);
    } catch {
      // Already released.
    }
    if (!cancelled && state.mode === 'x') {
      const direction: Direction = state.dx < 0 ? 'next' : 'previous';
      const v = speed(state.samples);
      const flick =
        Math.abs(state.dx) >= FLICK_PX && Math.abs(v) >= FLICK_SPEED && Math.sign(v) === Math.sign(state.dx);
      if ((Math.abs(state.dx) >= SKIP_PX || flick) && optionsRef.current.canSkip(direction)) {
        flyOut(card, direction);
        return;
      }
    }
    const armed = !cancelled && state.mode === 'y' && state.dy >= SUBMIT_PX && canSubmit(card);
    rest(card);
    // The card is back in place while it saves; a failed save keeps it and its draft.
    if (armed) submit(card);
  }

  // The browser must not scroll with the same finger once a drag is ours.
  useEffect(() => {
    if (!deck) return;
    const block = (event: TouchEvent) => {
      if (drag.current?.mode && event.cancelable) event.preventDefault();
    };
    deck.addEventListener('touchmove', block, { passive: false });
    return () => deck.removeEventListener('touchmove', block);
  }, [deck]);

  // Trackpad: a horizontal gesture skips at most one card, however long its momentum tail runs. macOS keeps
  // sending decaying deltas for about a second after the fingers lift, often with no gap long enough to end the
  // gesture, so a new swipe is also recognised by its deltas growing again once the tail has started to fade.
  useEffect(() => {
    if (!deck) return;
    let accumulated = 0;
    let used = false; // this gesture already skipped
    let fading = false; // ...and its deltas have started to decay (the fingers are off)
    let recent: number[] = [];
    let idle: number | undefined;
    // The top card only, not the ones waiting behind it or the hidden copies PollStack measures.
    const visibleCard = () => deck.querySelector<HTMLElement>(':scope > .poll-stack__card:not(.is-behind)');
    const reset = () => {
      // A swipe too short to skip lets the card settle back.
      const card = visibleCard();
      if (card && !used && accumulated !== 0 && !flying.current) rest(card);
      accumulated = 0;
      used = false;
      fading = false;
      recent = [];
    };
    const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    const onWheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest('.no-drag')) return;
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const active = accumulated !== 0 || used;
      if (!horizontal && !active) return; // vertical scrolling stays with the page
      if (horizontal) event.preventDefault();
      window.clearTimeout(idle);
      idle = window.setTimeout(reset, WHEEL_IDLE_MS);
      if (!horizontal) return;
      const delta = event.deltaMode === 1 ? event.deltaX * 16 : event.deltaX;
      recent = [...recent.slice(-(WHEEL_WINDOW * 2 - 1)), Math.abs(delta)];
      if (used) {
        if (recent.length < WHEEL_WINDOW * 2) return;
        const older = mean(recent.slice(0, WHEEL_WINDOW));
        const newer = mean(recent.slice(WHEEL_WINDOW));
        if (newer < older * 0.85) fading = true;
        else if (fading && newer > older * 1.3 + 1) reset();
        if (used) return;
      }
      accumulated += delta;
      if (flying.current) return; // the previous card is still leaving: skip as soon as it is gone
      const card = visibleCard();
      const direction: Direction = accumulated > 0 ? 'next' : 'previous';
      const allowed = optionsRef.current.canSkip(direction);
      if (Math.abs(accumulated) < WHEEL_STEP || !allowed) {
        // The card follows the fingers like a drag (content moves with natural scrolling: deltaX > 0 = left).
        if (!card) return;
        const offset = allowed ? -accumulated : rubberBand(-accumulated, 40);
        card.classList.add('is-dragging');
        card.style.transform = `translate3d(${offset}px, 0, 0) rotate(${clamp(offset * 0.01, -MAX_TILT, MAX_TILT)}deg)`;
        setProgress(allowed ? Math.min(1, Math.abs(accumulated) / 160) : 0);
        return;
      }
      used = true;
      recent = [];
      if (card) flyOut(card, direction);
    };
    deck.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      deck.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
    };
    // flyOut only touches refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck]);

  useEffect(() => () => window.clearTimeout(flyTimer.current), []);

  return {
    attachDeck: setDeck,
    cardProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent<HTMLElement>) => finish(event, false),
      onPointerCancel: (event: PointerEvent<HTMLElement>) => finish(event, true),
      // A drag that began on a chip or button must not also count as a tap.
      onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
        if (!swallowClick.current) return;
        event.preventDefault();
        event.stopPropagation();
      },
      onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
    },
  };
}
