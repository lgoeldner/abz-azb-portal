/* The frame of every page (design-drafts/chrome.js mount, page.js): the floating top bar (logo or back button
   and title; for the team the Schüler/Redaktion switch), the floating bar at the bottom (home only: the capsule
   with its list, the account button and menu) and pages pushed over the current one. Same DOM and classes. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { api, json } from '../../api';
import { Doodle, doodleNode, DOODLES } from '../lib/ink';
import { EdgeLayer, bottomEdgeURL, useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';
import { EASE_IOS, EASE_OUT, isWide } from '../lib/motion';
import { Seg, Switch } from './controls';
import { useOverlays } from './overlays';

export type Mode = 'schueler' | 'redaktion';

// Which side the page belongs to (Pult shows it: the Redaktion's cooler desk, blue accent)
export function useModeClass(mode: Mode) {
  useLayoutEffect(() => {
    const h = document.documentElement;
    h.classList.toggle('mode-redaktion', mode === 'redaktion');
    h.classList.toggle('mode-schueler', mode === 'schueler');
  }, [mode]);
}

// The heading of the section you are in: the last visible section heading that has scrolled under the bar.
function passedHeading() {
  let last: Element | null = null;
  document.querySelectorAll('main .section-title').forEach((h) => {
    if ((h as HTMLElement).offsetParent && h.getBoundingClientRect().bottom < 62) last = h;
  });
  return last ? ((last as Element).firstChild?.textContent ?? (last as Element).textContent ?? '') : '';
}

// Easter egg: tap the logo and it wobbles, with a few pen sparkles; tap it five times quickly and it spins
function Brand() {
  const ref = useRef<HTMLSpanElement>(null);
  const taps = useRef<number[]>([]);
  const onClick = () => {
    const brand = ref.current;
    const mark = brand?.querySelector('.brand-mark');
    if (!brand || !mark?.animate) return;
    const now = Date.now();
    taps.current = taps.current.filter((x) => now - x < 1600).concat(now);
    const spin = taps.current.length >= 5;
    if (spin) taps.current = [];
    mark.animate(
      spin
        ? [
            { transform: 'rotate(0)' },
            { transform: 'rotate(-20deg) scale(0.9)', offset: 0.15 },
            { transform: 'rotate(380deg) scale(1.1)', offset: 0.8 },
            { transform: 'rotate(360deg)' },
          ]
        : [
            { transform: 'rotate(0)' },
            { transform: 'rotate(-12deg)' },
            { transform: 'rotate(9deg)' },
            { transform: 'rotate(-5deg)' },
            { transform: 'rotate(2deg)' },
            { transform: 'rotate(0)' },
          ],
      { duration: spin ? 900 : 560, easing: 'ease-out' },
    );
    const sp = document.createElement('span');
    sp.className = 'logo-sparkle';
    sp.append(doodleNode(DOODLES.sparkles(now & 0xffff)));
    brand.append(sp);
    sp.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 1100 }).onfinish = () =>
      sp.remove();
  };
  return (
    <span className="brand" ref={ref} onClick={onClick}>
      <Icon.mark />
      <span className="brand-word">
        AbiZeit<span>Betrug</span>
      </span>
    </span>
  );
}

export type ModesProp = { mode: Mode; onMode: (m: Mode) => void };

/* The top bar. Home: the logo at the left edge; for the team the mode toggle at the right edge and, in the
   middle, the heading of the section you have scrolled past. Where those would run into the content column,
   the team gets a tab bar instead and students keep the logo. Subpages: a back button and the page title,
   which shows once the large title has scrolled under the bar. */
export function TopChrome({
  brand,
  title,
  back,
  modes,
}: {
  brand?: boolean;
  title?: ReactNode;
  back?: string | (() => void);
  modes?: ModesProp | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const sec = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const top = ref.current;
    if (!top) return;
    const bareItems = [...top.querySelectorAll('.top-row > :is(.brand, .mode-sw, .mode-seg)')];
    let shown = '';
    const onScroll = () => {
      const y = Math.max(0, window.scrollY || document.body.scrollTop); // the page scrolls in body (ios.css)
      top.classList.toggle('scrolled', y > 2);
      const big = document.querySelector('main .large-title');
      const collapsed = !!big && big.getBoundingClientRect().bottom < 62;
      top.classList.toggle('collapsed', collapsed);
      const s = sec.current;
      if (s) {
        const h = passedHeading();
        if (h !== shown) {
          shown = h;
          if (h) {
            s.textContent = h;
            s.animate?.(
              [
                { opacity: 0, transform: 'translate(-50%, -30%)' },
                { opacity: 1, transform: 'translate(-50%, -50%)' },
              ],
              { duration: 200, easing: EASE_OUT },
            );
          }
          s.classList.toggle('on', !!h);
        }
      }
      // The edge only where content could run into something drawn bare on the bar over the content column
      const col = [...document.querySelectorAll('main .page')].find((e) => e.getClientRects().length > 0);
      const cr = col ? col.getBoundingClientRect() : { left: 0, right: innerWidth };
      const overCol = (e: Element) =>
        [...e.getClientRects()].some((r) => r.width > 0 && r.right > cr.left && r.left < cr.right);
      const bare = bareItems.some(overCol) || (s ? s.classList.contains('on') && overCol(s) : collapsed);
      top.classList.toggle('bare', bare);
      const REST = 58,
        FULL = 108,
        ramp = big && isWide() ? 90 : 24;
      const hgt = REST + (FULL - REST) * Math.min(1, y / ramp);
      if (edge.current) edge.current.style.height = `calc(${hgt.toFixed(1)}px + env(safe-area-inset-top))`;
    };
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.body.addEventListener('scroll', onScroll, { passive: true });
    const mo = new MutationObserver(() => requestAnimationFrame(onScroll));
    const main = document.querySelector('main');
    if (main) mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    onScroll();
    return () => {
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll);
      document.body.removeEventListener('scroll', onScroll);
      mo.disconnect();
    };
  }, []);
  const modeOpts = [
    { value: 'schueler' as Mode, label: 'Schüler' },
    { value: 'redaktion' as Mode, label: 'Redaktion' },
  ];
  const [nameKey, setNameKey] = useState(0);
  return (
    <div className={`top-chrome${brand ? ' home' : ''}${modes ? ' team' : ''}`} id="topChrome" ref={ref}>
      <EdgeLayer className="edge-top edge-status" />
      <EdgeLayer className="edge-top" ref={edge} />
      <div className="top-row">
        {back &&
          (typeof back === 'string' ? (
            <Link className="back-btn glass" to={back} aria-label="Zurück">
              <Icon.back />
            </Link>
          ) : (
            <button type="button" className="back-btn glass" aria-label="Zurück" onClick={back}>
              <Icon.back />
            </button>
          ))}
        {brand ? (
          <>
            <Brand />
            <span className="inline-title sec-title" id="secTitle" aria-hidden="true" ref={sec} />
          </>
        ) : (
          <span className="inline-title">{title}</span>
        )}
        {modes && (
          <>
            <label className="mode-sw" id="modeSw">
              <span className="mode-name" aria-hidden="true" key={nameKey}>
                {modes.mode === 'redaktion' ? 'Redaktion' : 'Schüler'}
              </span>
              <Switch
                checked={modes.mode === 'redaktion'}
                label="Redaktion"
                onChange={(on) => {
                  setNameKey((k) => k + 1);
                  modes.onMode(on ? 'redaktion' : 'schueler');
                }}
              />
            </label>
            <Seg
              className="mode-seg glass"
              role="tablist"
              label="Bereich"
              options={modeOpts}
              value={modes.mode}
              onChange={modes.onMode}
            />
          </>
        )}
      </div>
    </div>
  );
}

/* ─────────── The bar at the bottom (home only) ─────────── */
export type PanelRow = {
  id: string;
  icon: 'check' | 'lock' | 'clock';
  title: string;
  detail: string;
  action?: { label: string; fn: (id: string, row: HTMLElement) => void };
  open?: (id: string) => void;
};
export type PanelGroup = { label: string; rows: PanelRow[] };
export type DockProps = {
  capTitle: string; // Abgegeben / Erledigt
  ring: { open: number; done: number };
  catchKey?: number; // changes when a card lands in the capsule (it bounces)
  panelTitle: string;
  panelEmpty: string;
  groups: PanelGroup[];
  steckbriefOpen: boolean | null; // null: no Steckbrief collection
};
const RING_C = 2 * Math.PI * 14.5;

export function Dock(p: DockProps) {
  const ov = useOverlays();
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<'closed' | 'open' | 'shown'>('closed');
  const cap = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const panelOpen = panel !== 'closed';
  const total = p.ring.open + p.ring.done;
  const frac = total ? p.ring.done / total : 1;

  // The capsule catches a landing card
  useEffect(() => {
    if (!p.catchKey || !cap.current) return;
    cap.current.classList.remove('catch');
    void cap.current.offsetWidth;
    cap.current.classList.add('catch');
  }, [p.catchKey]);

  const position = () => {
    const panelEl = panelRef.current,
      row = rowRef.current?.getBoundingClientRect(),
      c = cap.current?.getBoundingClientRect();
    if (!panelEl || !row || !c) return;
    panelEl.style.left = `${row.left}px`;
    panelEl.style.width = `${row.width}px`;
    panelEl.style.bottom = `${window.innerHeight - row.top + 10}px`;
    panelEl.style.transformOrigin = `${(c.left + c.width / 2 - row.left).toFixed(1)}px calc(100% + ${(10 + c.height / 2).toFixed(1)}px)`;
  };
  const openPanel = () => {
    window.clearTimeout(closeTimer.current);
    setMenuOpen(false);
    setPanel('open');
    requestAnimationFrame(() => {
      position();
      if (body.current) body.current.scrollTop = 0;
      requestAnimationFrame(() => setPanel('shown'));
    });
  };
  const closePanel = () => {
    setPanel((s) => (s === 'closed' ? s : 'open'));
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPanel('closed'), 320);
  };
  useEffect(() => {
    if (!panelOpen) return;
    const r = () => position();
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, [panelOpen]);
  // Escape closes; a tap outside the account menu closes it
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || ov.anyOpen()) return;
      if (panel === 'shown') closePanel();
      setMenuOpen(false);
    };
    const down = (e: PointerEvent) => {
      if (menuOpen && !(e.target as Element).closest('.menu-anchor')) setMenuOpen(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down, true);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down, true);
    };
  });
  // Swiping up on the capsule opens the list (like the mini player); a tap toggles it
  const sy = useRef<number | null>(null);
  const swiped = useRef(false);

  useScrollFade(body, { top: false }, [panelOpen, p.groups]);
  // New rows slide in
  const seen = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    if (panel !== 'shown') {
      seen.current = null;
      return;
    }
    const ids = new Set(p.groups.flatMap((g) => g.rows.map((r) => r.id)));
    if (seen.current && body.current) {
      body.current.querySelectorAll<HTMLElement>('.lrow').forEach((row) => {
        if (!seen.current!.has(row.dataset.id ?? '')) {
          row.classList.add('entering');
          void row.offsetHeight;
          requestAnimationFrame(() => row.classList.remove('entering'));
        }
      });
    }
    seen.current = ids;
  }, [p.groups, panel]);

  const logout = async () => {
    setMenuOpen(false);
    const ok = await ov.confirm({
      title: 'Abmelden?',
      text: 'Zum Anmelden brauchst du dann deinen Passkey oder einen neuen Link per E-Mail.',
      ok: 'Abmelden',
      destructive: true,
    });
    if (!ok) return;
    await api('/auth/logout', json('POST')).catch(() => undefined);
    window.location.assign('/');
  };
  const groups = p.groups.filter((g) => g.rows.length);
  const steckbriefDone = p.steckbriefOpen === false || p.steckbriefOpen === null;
  const ICON = { check: <Icon.checkSmall />, lock: <Icon.lock />, clock: <Icon.clock /> };
  const roots = `${panel !== 'closed' ? ' open' : ''}${panel === 'shown' ? ' shown' : ''}`;

  return createPortal(
    <>
      <div
        className="edge-bottom"
        style={
          bottomEdgeURL()
            ? { WebkitMaskImage: `url(${bottomEdgeURL()})`, maskImage: `url(${bottomEdgeURL()})` }
            : undefined
        }
      />
      <div className={`scrim-root${roots}`} id="scrimRoot">
        <div className="scrim" id="scrim" onClick={closePanel} />
      </div>
      <div className="float-layer">
        <nav className="dock" aria-label="Leiste">
          <div className="dock-row" ref={rowRef}>
            <button
              className={`dock-capsule${menuOpen ? ' muted' : ''}`}
              id="abgBtn"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={panel === 'shown'}
              ref={cap}
              onPointerDown={(e) => {
                sy.current = e.clientY;
                swiped.current = false;
              }}
              onPointerMove={(e) => {
                if (sy.current !== null && sy.current - e.clientY > 22) {
                  sy.current = null;
                  swiped.current = true;
                  if (!panelOpen) openPanel();
                }
              }}
              onPointerUp={() => (sy.current = null)}
              onPointerCancel={() => (sy.current = null)}
              onClick={() => {
                if (swiped.current) {
                  swiped.current = false;
                  return;
                }
                if (panel === 'shown') closePanel();
                else openPanel();
              }}
            >
              <span className={`ring${p.ring.open === 0 ? ' complete' : ''}`} id="ring">
                <svg className="ring-svg" viewBox="0 0 36 36" fill="none">
                  <circle className="ring-track" cx="18" cy="18" r="14.5" strokeWidth="3.5" />
                  <circle
                    className="ring-fill"
                    id="ringFill"
                    cx="18"
                    cy="18"
                    r="14.5"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={RING_C.toFixed(2)}
                    strokeDashoffset={(RING_C * (1 - frac)).toFixed(2)}
                  />
                </svg>
                <span className="ring-disc" />
                <span className="ring-check">
                  <Icon.checkSmall />
                </span>
              </span>
              <span className="cap-text">
                <span className="cap-title">{p.capTitle}</span>
                <span className="cap-sub" id="capSub">
                  {p.ring.open === 0 ? 'Alles erledigt' : `${p.ring.done} von ${total}`}
                </span>
              </span>
              <span className="cap-chev">
                <Icon.chevUp />
              </span>
            </button>
            <div className="menu-anchor">
              <button
                className={`dock-circle${panelOpen ? ' muted' : ''}`}
                id="accountBtn"
                type="button"
                aria-label="Konto"
                aria-haspopup="menu"
                onClick={(e) => {
                  e.stopPropagation();
                  if (panelOpen) closePanel();
                  setMenuOpen((o) => !o);
                }}
              >
                <Icon.person />
                <span className={`badge-dot${steckbriefDone ? ' hidden' : ''}`} id="badgeDot" />
              </button>
              <div className={`menu${menuOpen ? ' open' : ''}`} id="accountMenu" role="menu">
                {p.steckbriefOpen !== null && (
                  <Link className="menu-item" role="menuitem" to="/steckbrief" onClick={() => setMenuOpen(false)}>
                    <span className="mi-icon">
                      <Icon.steckbrief />
                    </span>
                    <span className="mi-label">Steckbrief</span>
                    <span className={`mi-badge${steckbriefDone ? ' hidden' : ''}`}>Offen</span>
                  </Link>
                )}
                <Link
                  className="menu-item"
                  role="menuitem"
                  to="/einstellungen"
                  state={{
                    mode: document.documentElement.classList.contains('mode-redaktion') ? 'redaktion' : 'schueler',
                  }}
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="mi-icon">
                    <Icon.gear />
                  </span>
                  <span className="mi-label">Einstellungen</span>
                </Link>
                <div className="menu-sep" />
                <button className="menu-item destructive" type="button" role="menuitem" onClick={logout}>
                  <span className="mi-icon">
                    <Icon.logout />
                  </span>
                  <span className="mi-label">Abmelden</span>
                </button>
              </div>
            </div>
          </div>
        </nav>
        <div className={`panel-root${roots}`} id="panelRoot">
          <section
            className="panel"
            id="panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="panelTitle"
            ref={panelRef}
          >
            <div id="panelGrip">
              <EdgeLayer className="panel-edge" />
              <div className="grabber" />
              <div className="panel-head">
                <h2 className="panel-title" id="panelTitle">
                  {p.panelTitle}
                </h2>
                <button
                  className="panel-close"
                  id="panelClose"
                  type="button"
                  aria-label="Schließen"
                  onClick={closePanel}
                >
                  <Icon.xmark />
                </button>
              </div>
            </div>
            <div
              className="panel-body"
              id="panelBody"
              ref={body}
              onScroll={(e) => panelRef.current?.classList.toggle('scrolled', e.currentTarget.scrollTop > 2)}
            >
              {panelOpen &&
                (groups.length ? (
                  groups.map((g) => <PanelGroupView key={g.label} g={g} icons={ICON} />)
                ) : (
                  <div className="panel-empty">{p.panelEmpty}</div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </>,
    document.body,
  );
}

function PanelGroupView({ g, icons }: { g: PanelGroup; icons: Record<PanelRow['icon'], ReactNode> }) {
  return (
    <>
      <div className="group-label">{g.label}</div>
      <div className="group">
        {g.rows.map((r) => (
          <div
            key={r.id}
            className={`lrow${r.icon === 'lock' ? ' muted' : ''}${r.open ? ' tappable' : ''}`}
            data-id={r.id}
            onClick={r.open ? () => r.open!(r.id) : undefined}
          >
            <span className={`lrow-icon${r.icon === 'check' ? '' : ` ${r.icon === 'lock' ? 'closed' : 'wait'}`}`}>
              {icons[r.icon]}
            </span>
            <span className="lrow-text">
              <span className="lrow-title">{r.title}</span>
              <span className="lrow-sub">{r.detail}</span>
            </span>
            {r.action && (
              <button
                className="small-btn"
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  r.action!.fn(r.id, e.currentTarget.closest('.lrow') as HTMLElement);
                }}
              >
                {r.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* A page pushed onto the current one (iOS navigation push): it slides in from the right with a back button and
   a large title that moves into the bar as you scroll. Used for everything you open to look at (results, a
   ticket, a contribution, a person); tasks stay sheets. The page below stays mounted. */
let pushedOpen = 0;
export function Pushed({
  title,
  sub,
  subMeta,
  fill,
  onBack,
  children,
  titleRef,
  editableTitle,
}: {
  title: string;
  sub?: ReactNode;
  subMeta?: boolean;
  fill?: boolean;
  onBack?: () => void;
  children: ReactNode;
  // the large title as an editable field (a document's page is its editor)
  titleRef?: React.RefObject<HTMLHeadingElement | null>;
  editableTitle?: { onInput: (t: string) => void; onEnter: () => void; restore: () => string };
}) {
  const navigate = useNavigate();
  const el = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const ownBig = useRef<HTMLHeadingElement>(null);
  const big = titleRef ?? ownBig;
  // An editable title is the page's own text: set once, then left to the person typing
  useLayoutEffect(() => {
    if (editableTitle && big.current) big.current.textContent = title;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const edge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    pushedOpen++;
    document.documentElement.classList.add('has-pushed');
    el.current?.animate?.([{ transform: 'translateX(100%)' }, { transform: 'none' }], {
      duration: 340,
      easing: EASE_IOS,
    });
    return () => {
      pushedOpen--;
      if (!pushedOpen) document.documentElement.classList.remove('has-pushed');
    };
  }, []);
  useEffect(() => {
    const p = el.current;
    if (!p) return;
    const onScroll = () => {
      const y = p.scrollTop;
      const collapsed = !!big.current && big.current.getBoundingClientRect().bottom < 62;
      top.current?.classList.toggle('collapsed', collapsed);
      top.current?.classList.toggle('bare', collapsed); // only the small title sits bare on this bar
      const h = 58 + 50 * Math.min(1, y / (isWide() ? 90 : 24));
      if (edge.current) edge.current.style.height = `calc(${h.toFixed(1)}px + env(safe-area-inset-top))`;
    };
    p.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => p.removeEventListener('scroll', onScroll);
  }, [big]);
  const back = onBack ?? (() => navigate(-1));
  return createPortal(
    <div className={`pushed${fill ? ' fill' : ''}`} ref={el}>
      <div className="top-chrome pushed-top" ref={top}>
        <EdgeLayer className="edge-top edge-status" />
        <EdgeLayer className="edge-top" ref={edge} />
        <div className="top-row">
          <button type="button" className="back-btn glass" aria-label="Zurück" onClick={back}>
            <Icon.back />
          </button>
          <span className="inline-title">{title}</span>
        </div>
      </div>
      <main>
        <header className="page hero">
          {editableTitle ? (
            <h1
              className="large-title"
              ref={big}
              contentEditable="plaintext-only"
              suppressContentEditableWarning
              spellCheck
              data-ph="Titel"
              role="textbox"
              aria-label="Titel"
              onInput={(e) => editableTitle.onInput(e.currentTarget.textContent ?? '')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  editableTitle.onEnter();
                }
              }}
              onBlur={(e) => {
                if (!e.currentTarget.textContent?.trim()) {
                  const t = editableTitle.restore();
                  if (t) {
                    e.currentTarget.textContent = t;
                    editableTitle.onInput(t);
                  }
                }
              }}
            />
          ) : (
            <h1 className="large-title" ref={big}>
              {title}
            </h1>
          )}
          {sub ? <p className={`hero-sub${subMeta ? ' q-meta' : ''}`}>{sub}</p> : null}
        </header>
        <div className="page pushed-host">{children}</div>
      </main>
    </div>,
    document.body,
  );
}

// A doodle that wakes up when tapped (the mug)
export function WakingMug() {
  const [awake, setAwake] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      className="empty-doodle"
      data-wake
      ref={ref}
      onClick={() => {
        if (awake) return;
        setAwake(true);
        ref.current?.animate?.(
          [{ transform: 'translateY(0)' }, { transform: 'translateY(-6px)' }, { transform: 'translateY(0)' }],
          {
            duration: 260,
            easing: 'ease-out',
          },
        );
        setTimeout(() => setAwake(false), 2200);
      }}
    >
      <Doodle spec={awake ? DOODLES.mug({ awake: true, instant: true }) : DOODLES.mug()} />
    </div>
  );
}
