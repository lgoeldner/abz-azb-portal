/* Everything that opens over a page (design-drafts/chrome.js): modals (sheets, alerts, any card-shaped content),
   the toast with its undo action and popover menus. Same DOM and classes as the drafts.
   Modals stack: one opened from another covers it (or, an alert, dims it), closing it shows the one below
   again. On phones sheets come up from the bottom and follow a pull down on their header; wider screens get a
   centred card. Alerts are centred everywhere. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../lib/icons';
import { EASE_IOS, clamp, isWide } from '../lib/motion';

type ModalOpts = { over?: boolean; tall?: boolean; alert?: boolean; onClose?: () => void };
type Entry = ModalOpts & { id: number; node: ReactNode };
export type MenuItem =
  '-' | { label: string; icon?: ReactNode; detail?: string; destructive?: boolean; checked?: boolean; fn?: () => void };
type ConfirmOpts = { title: string; text?: string; ok: string; cancel?: string; destructive?: boolean };

type Overlays = {
  show: (node: ReactNode, opts?: ModalOpts) => number;
  close: (id?: number) => void;
  closeAll: () => void;
  toast: (text: string, action?: string, onAction?: () => void) => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  popMenu: (anchor: HTMLElement, items: MenuItem[]) => void;
  closePop: () => void;
  anyOpen: () => boolean;
};
const Ctx = createContext<Overlays | null>(null);
export const useOverlays = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOverlays outside OverlayProvider');
  return v;
};
// Inside a modal: close it
const ModalCtx = createContext<{ close: () => void; id: number }>({ close: () => {}, id: 0 });
export const useModal = () => useContext(ModalCtx);

// Phones: sheets come up from the bottom. Wider screens: a centred card. Alerts are centred everywhere.
const sheetIn = (over: boolean): Keyframe[] =>
  over || isWide()
    ? [
        { opacity: 0, transform: 'translateY(12px) scale(0.96)' },
        { opacity: 1, transform: 'none' },
      ]
    : [{ transform: 'translateY(105%)' }, { transform: 'none' }];

let nextId = 1;

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [modals, setModals] = useState<Entry[]>([]);
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  const modalsRef = useRef<Entry[]>([]);
  useLayoutEffect(() => {
    modalsRef.current = modals;
  });
  const [toastState, setToast] = useState<{ text: string; action?: string; onAction?: () => void; key: number } | null>(
    null,
  );
  const [toastShown, setToastShown] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; items: MenuItem[]; key: number } | null>(null);
  const menuRef = useRef(menu);
  useLayoutEffect(() => {
    menuRef.current = menu;
  });
  const closeTimer = useRef<number | undefined>(undefined);
  const closing = useRef<number[]>([]);

  const closePop = useCallback(() => setMenu(null), []);
  const hideToast = useCallback(() => {
    window.clearTimeout(toastTimer.current);
    setToastShown(false);
  }, []);

  const show = useCallback(
    (node: ReactNode, opts: ModalOpts = {}) => {
      const id = nextId++;
      closePop();
      hideToast();
      window.clearTimeout(closeTimer.current);
      // One that was still closing (an answered alert that opens the next one) goes now instead of staying
      const leaving = closing.current;
      closing.current = [];
      setModals((m) => [...m.filter((e) => !leaving.includes(e.id)), { ...opts, id, node }]);
      setOpen(true);
      requestAnimationFrame(() => setShown(true));
      return id;
    },
    [closePop, hideToast],
  );
  const close = useCallback((id?: number) => {
    const list = modalsRef.current;
    if (!list.length) return;
    const gone = id == null ? list[list.length - 1] : list.find((e) => e.id === id);
    if (!gone) return;
    gone.onClose?.();
    if (list.length > 1) {
      setModals((m) => m.filter((e) => e.id !== gone.id));
      return;
    }
    setShown(false);
    closing.current = [gone.id];
    closeTimer.current = window.setTimeout(() => {
      closing.current = [];
      setModals((m) => m.filter((e) => e.id !== gone.id));
      setOpen(false);
    }, 300);
  }, []);
  const closeAll = useCallback(() => {
    const list = modalsRef.current;
    if (!list.length) return;
    list.forEach((e) => e.onClose?.());
    setShown(false);
    closing.current = list.map((e) => e.id);
    closeTimer.current = window.setTimeout(() => {
      closing.current = [];
      setModals([]);
      setOpen(false);
    }, 300);
  }, []);

  const toast = useCallback((text: string, action?: string, onAction?: () => void) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, action, onAction, key: Date.now() });
    setToastShown(false);
    requestAnimationFrame(() => setToastShown(true));
    toastTimer.current = window.setTimeout(() => setToastShown(false), 4200);
  }, []);

  const confirm = useCallback(
    (o: ConfirmOpts) =>
      new Promise<boolean>((resolve) => {
        let done = false;
        const finish = (v: boolean) => {
          if (done) return;
          done = true;
          resolve(v);
        };
        show(<Alert {...o} onAnswer={finish} />, { over: true, alert: true, onClose: () => finish(false) });
      }),
    [show],
  );

  const popMenu = useCallback((anchor: HTMLElement, items: MenuItem[]) => {
    if (menuRef.current && menuRef.current.anchor === anchor) {
      setMenu(null);
      return;
    }
    setMenu({ anchor, items, key: Date.now() });
  }, []);

  const anyOpen = useCallback(() => modalsRef.current.length > 0 || !!menuRef.current, []);

  // Escape closes the top modal (or the menu); no pinch zoom on iOS, which ignores user-scalable=no
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (menuRef.current) {
        e.preventDefault();
        setMenu(null);
        return;
      }
      if (modalsRef.current.length) {
        e.preventDefault();
        close();
      }
    };
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener('keydown', key, true);
    document.addEventListener('gesturestart', stop, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gesturechange', stop, { passive: false } as AddEventListenerOptions);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('gesturestart', stop);
      document.removeEventListener('gesturechange', stop);
    };
  }, [close]);

  const value = useMemo<Overlays>(
    () => ({ show, close, closeAll, toast, confirm, popMenu, closePop, anyOpen }),
    [show, close, closeAll, toast, confirm, popMenu, closePop, anyOpen],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {createPortal(
        <div className={`edit-root${open ? ' open' : ''}${shown ? ' shown' : ''}`}>
          <div className="edit-scrim" onClick={() => close()} />
          <div className="edit-host" role="dialog" aria-modal="true">
            {modals.map((m, i) => {
              const above = modals[i + 1];
              return (
                <ModalCard
                  key={m.id}
                  entry={m}
                  stacked={i > 0}
                  under={!!above && !above.over}
                  dimmed={!!above && !!above.over}
                  close={() => close(m.id)}
                />
              );
            })}
          </div>
        </div>,
        document.body,
      )}
      {createPortal(
        <div className="float-layer float-layer-toast">
          {toastState && (
            <div className={`toast${toastShown ? ' shown' : ''}`} role="status" key={toastState.key}>
              <span className="toast-text">{toastState.text}</span>
              {toastState.action && (
                <button
                  className="toast-btn hit"
                  type="button"
                  onClick={() => {
                    hideToast();
                    toastState.onAction?.();
                  }}
                >
                  {toastState.action}
                </button>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
      {menu && <PopMenu key={menu.key} anchor={menu.anchor} items={menu.items} close={closePop} />}
    </Ctx.Provider>
  );
}

function ModalCard({
  entry,
  stacked,
  under,
  dimmed,
  close,
}: {
  entry: Entry;
  stacked: boolean;
  under: boolean;
  dimmed: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A modal opened over another slides in on its own (the first one uses the root's transition)
  useLayoutEffect(() => {
    if (stacked && ref.current?.animate)
      ref.current.animate(sheetIn(!!entry.over), { duration: entry.over ? 240 : 340, easing: EASE_IOS });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Coming back from under another one
  const wasUnder = useRef(under);
  useEffect(() => {
    if (wasUnder.current && !under && ref.current?.animate)
      ref.current.animate(
        [
          { opacity: 0.4, transform: 'scale(0.98)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: EASE_IOS },
      );
    wasUnder.current = under;
  }, [under]);
  useDragToClose(ref, close, !entry.alert);
  const cls = [
    'card',
    'edit-card',
    entry.tall && 'tall',
    entry.alert && 'alert-card',
    entry.over && stacked && 'over',
    under && 'under',
    dimmed && 'dimmed',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <ModalCtx.Provider value={{ close, id: entry.id }}>
      <div className={cls} ref={ref}>
        {!entry.alert && <button type="button" className="sheet-grab" aria-label="Schließen" data-grab />}
        {entry.node}
      </div>
    </ModalCtx.Provider>
  );
}

// A bottom sheet follows a pull down on its header and closes past ~1/4 of its height (or on a flick).
function useDragToClose(ref: React.RefObject<HTMLDivElement | null>, close: () => void, enabled: boolean) {
  useEffect(() => {
    const card = ref.current;
    if (!card || !enabled) return;
    const head = card.querySelector<HTMLElement>('.q-head');
    const grab = card.querySelector<HTMLElement>('[data-grab]');
    if (!head || !grab) return;
    let dragged = false;
    let y0: number | null = null,
      dy = 0,
      t0 = 0;
    const onGrabClick = () => {
      if (!dragged) close();
      dragged = false;
    };
    const down = (el: HTMLElement) => (e: PointerEvent) => {
      if (isWide() || (el === head && (e.target as Element).closest('button, input, textarea, a'))) return;
      y0 = e.clientY;
      dy = 0;
      t0 = performance.now();
      dragged = false;
      el.setPointerCapture?.(e.pointerId);
      card.style.transition = 'none';
    };
    const move = (e: PointerEvent) => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy > 4) dragged = true;
      card.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
      if (y0 == null) return;
      const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
      y0 = null;
      card.style.transition = '';
      if (!dragged) {
        card.style.transform = '';
        return;
      }
      if (dy > card.offsetHeight / 4 || (fast && dy > 30)) {
        card.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(105%)' }], {
          duration: 220,
          easing: 'ease-in',
        });
        card.style.transform = 'translateY(105%)';
        close();
      } else {
        card.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
          duration: 260,
          easing: EASE_IOS,
        });
        card.style.transform = '';
      }
    };
    const dHead = down(head),
      dGrab = down(grab);
    head.addEventListener('pointerdown', dHead);
    grab.addEventListener('pointerdown', dGrab);
    grab.addEventListener('click', onGrabClick);
    [head, grab].forEach((el) => {
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    });
    return () => {
      head.removeEventListener('pointerdown', dHead);
      grab.removeEventListener('pointerdown', dGrab);
      grab.removeEventListener('click', onGrabClick);
      [head, grab].forEach((el) => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', end);
        el.removeEventListener('pointercancel', end);
      });
    };
  }, [ref, close, enabled]);
}

export function shake(el: Element | null) {
  const card = el?.closest('.card') ?? el;
  card?.animate?.(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-8px)' },
      { transform: 'translateX(7px)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 300 },
  );
}

/* A sheet: ✕, title, body, the action at the bottom (foot: a secondary button before it). Every editor uses it. */
export function Sheet({
  title,
  children,
  cta,
  ready = true,
  onOk,
  foot,
  cls,
}: {
  title: ReactNode;
  children: ReactNode;
  cta?: ReactNode;
  ready?: boolean;
  onOk?: (root: HTMLDivElement) => void;
  foot?: ReactNode;
  cls?: string;
}) {
  const { close } = useModal();
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className={`card-content q sheet${cls ? ` ${cls}` : ''}`} ref={ref}>
      <header className="q-head">
        <button type="button" className="q-close" aria-label="Abbrechen" onClick={close}>
          <Icon.xmark />
        </button>
        <h3 className="q-title">{title}</h3>
      </header>
      <div className="q-body">{children}</div>
      {cta && (
        <footer className={`q-foot${foot ? ' pair' : ''}`}>
          {foot}
          <button
            type="button"
            className={`card-cta${ready ? '' : ' off'}`}
            onClick={() => ref.current && onOk?.(ref.current)}
          >
            {cta}
          </button>
        </footer>
      )}
    </div>
  );
}

/* A question before something that cannot be undone. */
function Alert({
  title,
  text,
  ok,
  cancel = 'Abbrechen',
  destructive,
  onAnswer,
}: ConfirmOpts & { onAnswer: (v: boolean) => void }) {
  const { close } = useModal();
  const foot = useRef<HTMLElement>(null);
  const [stacked, setStacked] = useState(false);
  // Side by side only while both labels fit on one line; otherwise stacked full width, as iOS does
  useLayoutEffect(() => {
    const f = foot.current;
    if (f && [...f.children].some((b) => b.scrollWidth > b.clientWidth + 1)) setStacked(true);
  }, []);
  const answer = (v: boolean) => {
    onAnswer(v);
    close();
  };
  return (
    <div className="card-content q alert">
      <div className="alert-text">
        <h3 className="alert-title">{title}</h3>
        {text && <p className="alert-sub">{text}</p>}
      </div>
      <footer className={`q-foot pair${stacked ? ' stacked' : ''}`} ref={foot}>
        <button type="button" className="card-cta secondary" onClick={() => answer(false)}>
          {cancel}
        </button>
        <button type="button" className={`card-cta${destructive ? ' destructive' : ''}`} onClick={() => answer(true)}>
          {ok}
        </button>
      </footer>
    </div>
  );
}

/* A popover menu under (or above) the button it belongs to. */
function PopMenu({ anchor, items, close }: { anchor: HTMLElement; items: MenuItem[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(260, window.innerWidth - 32);
    const left = clamp(r.right - w, 16, window.innerWidth - 16 - w);
    const h = m.offsetHeight;
    const below = r.bottom + 8 + h < window.innerHeight - 16;
    setPos({
      width: w,
      left,
      top: below ? r.bottom + 8 : r.top - 8 - h,
      transformOrigin: `${(r.left + r.width / 2 - left).toFixed(0)}px ${below ? '-8px' : `${h + 8}px`}`,
    });
    requestAnimationFrame(() => setOpen(true));
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest('.pop-menu') && !anchor.contains(t)) close();
    };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, { passive: true });
    document.body.addEventListener('scroll', close, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close);
      document.body.removeEventListener('scroll', close);
    };
  }, [anchor, close]);
  const plain = !items.some((it) => it !== '-' && it.icon);
  return createPortal(
    <div className={`menu pop-menu${plain ? ' plain' : ''}${open ? ' open' : ''}`} role="menu" ref={ref} style={pos}>
      {items.map((it, i) =>
        it === '-' ? (
          <div className="menu-sep" key={i} />
        ) : (
          <button
            key={i}
            className={`menu-item${it.destructive ? ' destructive' : ''}${it.checked ? ' checked' : ''}`}
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation();
              close();
              it.fn?.();
            }}
          >
            {it.icon && <span className="mi-icon">{it.icon}</span>}
            <span className="mi-label">{it.label}</span>
            {it.detail && <span className="mi-detail">{it.detail}</span>}
            {it.checked && (
              <span className="mi-check">
                <Icon.checkSmall />
              </span>
            )}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
