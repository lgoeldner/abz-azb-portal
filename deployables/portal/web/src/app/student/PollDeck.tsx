/* The student poll stack (design-drafts/stack.js) as a component: the engine (lib/stack.ts) moves the cards,
   React renders each card's content into it. Hand-drawn arrows beside the stack say it can be swiped away
   (hidden with one card left, and while swiping); drawn at the size the margin allows. */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../lib/icons';
import { Doodle, DOODLES } from '../lib/ink';
import { StackEngine } from '../lib/stack';

export type DeckHandle = {
  commit: (id: string) => boolean;
  throwTop: (dir: number) => void;
  topId: () => string | null;
  insert: (id: string, at?: number) => void;
  cardEl: (id: string) => HTMLElement | undefined;
  ids: () => string[];
};

export function PollDeck({
  ids,
  order,
  render,
  canCommit,
  onRefuse,
  onCommit,
  onCaught,
  empty,
  countLabel,
  handle,
  hostId,
}: {
  ids: string[];
  order: string[];
  render: (id: string) => ReactNode;
  canCommit: (id: string) => boolean;
  onRefuse: (id: string, el: HTMLElement) => void;
  onCommit: (id: string, fromSwipe: boolean) => void;
  onCaught: (id: string) => void;
  empty: ReactNode;
  countLabel: (i: number, n: number) => string;
  handle: Ref<DeckHandle>;
  hostId?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<StackEngine | null>(null);
  const [mounts, setMounts] = useState<Record<string, HTMLElement>>({});
  const [queue, setQueue] = useState<string[]>(ids);
  // Latest callbacks for the engine
  const cb = useRef({ canCommit, onRefuse, onCommit, onCaught, order, countLabel });
  useLayoutEffect(() => {
    cb.current = { canCommit, onRefuse, onCommit, onCaught, order, countLabel };
  });

  useLayoutEffect(() => {
    if (!host.current) return;
    const e = new StackEngine(host.current, {
      ids,
      order: () => cb.current.order,
      countLabel: (i, n) => cb.current.countLabel(i, n),
      canCommit: (id) => cb.current.canCommit(id),
      onRefuse: (id, el) => cb.current.onRefuse(id, el),
      onCommit: (id, s) => cb.current.onCommit(id, s),
      onCaught: (id) => cb.current.onCaught(id),
      onCard: (id, mount) => setMounts((m) => ({ ...m, [id]: mount })),
      onCardGone: (id) =>
        setMounts((m) => {
          const n = { ...m };
          delete n[id];
          return n;
        }),
      onQueue: setQueue,
    });
    engine.current = e;
    return () => {
      e.dispose();
      engine.current = null;
      setMounts({});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cards that opened or closed on the server join or leave the stack
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const live = new Set(ids);
    e.queue.filter((id) => !live.has(id)).forEach((id) => e.remove(id));
    ids.filter((id) => !e.queue.includes(id) && !e.cards.has(id)).forEach((id) => e.insert(id, e.queue.length));
  }, [ids]);
  // Counts follow the content (the slot is in the rendered card)
  useLayoutEffect(() => {
    engine.current?.sync();
  });

  useImperativeHandle(handle, () => ({
    commit: (id) => engine.current?.commit(id) ?? false,
    throwTop: (dir) => engine.current?.throwTop(dir),
    topId: () => engine.current?.queue[0] ?? null,
    insert: (id, at = 0) => engine.current?.insert(id, at),
    cardEl: (id) => engine.current?.cards.get(id)?.el,
    ids: () => engine.current?.queue ?? [],
  }));

  // The arrows, drawn again when the margin changes size
  const [hint, setHint] = useState(0);
  useEffect(() => {
    const draw = () => {
      const h = host.current?.querySelector('.swipe-hint');
      const size = h ? Math.round(h.getBoundingClientRect().width) : 0;
      if (size) setHint(size);
    };
    const raf = requestAnimationFrame(draw);
    const r = () => requestAnimationFrame(draw);
    window.addEventListener('resize', r);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', r);
    };
  }, []);

  return (
    <div className="deck" id={hostId} ref={host}>
      <div className="sizer" />
      <div className="commit-pill">
        <span className="pill-knob">
          <Icon.check />
        </span>
      </div>
      <div className="swipe-hint prev">{hint > 0 && <Doodle spec={DOODLES.arrow(1, hint)} />}</div>
      <div className="swipe-hint next">{hint > 0 && <Doodle spec={DOODLES.arrow(2, hint)} />}</div>
      {queue.length === 0 && <div className="empty">{empty}</div>}
      {Object.entries(mounts).map(([id, el]) => createPortal(render(id), el, id))}
    </div>
  );
}
