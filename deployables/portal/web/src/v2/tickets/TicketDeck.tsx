/* The ticket carousel (design-drafts/carousel.js) as a component: the engine (lib/carousel.ts) moves the cards,
   React renders each ticket into its card. Every card shows its place ("2/5"). */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { CarouselEngine } from '../lib/carousel';
import { Icon } from '../lib/icons';

export type CarouselHandle = {
  leave: (id: string, mode?: 'drop' | 'fade') => boolean;
  insert: (id: string, at?: number) => void;
  currentId: () => string | null;
  nudge: (dir: number) => void;
  ids: () => string[];
};

export function TicketDeck({
  ids,
  label,
  render,
  empty,
  onCaught,
  handle,
  hostId,
}: {
  ids: string[];
  label: (id: string) => string;
  render: (id: string, count: string) => ReactNode;
  empty: ReactNode;
  onCaught: (id: string) => void;
  handle: Ref<CarouselHandle>;
  hostId?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<CarouselEngine | null>(null);
  const [mounts, setMounts] = useState<Record<string, HTMLElement>>({});
  const [open, setOpen] = useState<string[]>(ids);
  const cb = useRef({ label, onCaught });
  useLayoutEffect(() => {
    cb.current = { label, onCaught };
  });
  useLayoutEffect(() => {
    if (!host.current) return;
    const e = new CarouselEngine(host.current, {
      ids,
      label: (id) => cb.current.label(id),
      onCaught: (id) => cb.current.onCaught(id),
      onCard: (id, mount) => setMounts((m) => ({ ...m, [id]: mount })),
      onCardGone: (id) =>
        setMounts((m) => {
          const n = { ...m };
          delete n[id];
          return n;
        }),
      onChange: (o) => setOpen(o),
    });
    engine.current = e;
    return () => {
      e.dispose();
      engine.current = null;
      setMounts({});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Tickets that became yours or stopped being yours on the server join or leave
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const live = new Set(ids);
    e.open.filter((id) => !live.has(id)).forEach((id) => e.remove(id));
    ids.forEach((id, i) => {
      if (!e.open.includes(id) && !e.cards.has(id)) e.insert(id, Math.min(i, e.open.length), false);
    });
  }, [ids]);
  useImperativeHandle(handle, () => ({
    leave: (id, mode = 'drop') => engine.current?.leave(id, mode) ?? false,
    insert: (id, at = 0) => engine.current?.insert(id, at),
    currentId: () => engine.current?.currentId() ?? null,
    nudge: (dir) => engine.current?.nudge(dir),
    ids: () => engine.current?.open ?? [],
  }));
  return (
    <div className="deck" id={hostId} ref={host}>
      <div className="sizer" />
      <div className="ring-viewport">{open.length === 0 && <div className="empty">{empty}</div>}</div>
      <button className="paddle prev glass" type="button" aria-label="Vorherige Karte">
        <Icon.back />
      </button>
      <button className="paddle next glass" type="button" aria-label="Nächste Karte">
        <span style={{ display: 'contents' }}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.4"
            style={{ transform: 'scaleX(-1)' }}
            aria-hidden="true"
          >
            <path d="M14.5 4.75 7.25 12l7.25 7.25" />
          </svg>
        </span>
      </button>
      <div className="dots" role="tablist" aria-label="Karten" />
      {Object.entries(mounts).map(([id, el]) => {
        const i = open.indexOf(id);
        const count = i >= 0 && open.length > 1 ? `${i + 1}/${open.length}` : '';
        return createPortal(render(id, count), el, id);
      })}
    </div>
  );
}
