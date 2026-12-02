// Scroll edges (design-drafts/chrome.js): one edge, the same everywhere: the page header, the bar's list header,
// and the top and bottom of every scroll area in a card or sheet. Ten backdrop-blur layers that get stronger
// towards the edge, plus a tint in the colour of the surface behind (--edge-bg) shaped by an eased alpha mask
// rendered once to a tall 1px-wide PNG (solid colour + image mask keeps flat areas exact).
import { forwardRef, useEffect, type RefObject } from 'react';
import { smootherstep } from './motion';

export function easedTint({ opaqueUntil = 0, maxAlpha = 1, reverse = false } = {}): string {
  if (typeof document === 'undefined') return '';
  const H = 512;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = H;
  const g = (() => {
    try {
      return c.getContext('2d');
    } catch {
      return null;
    }
  })();
  if (!g) return '';
  const img = g.createImageData(1, H);
  for (let y = 0; y < H; y++) {
    let t = y / (H - 1);
    if (reverse) t = 1 - t;
    const u = Math.min(1, Math.max(0, (t - opaqueUntil) / (1 - opaqueUntil)));
    const a = maxAlpha * (1 - smootherstep(u));
    img.data.set([0, 0, 0, Math.round(a * 255)], y * 4);
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

let tintURL = '';
const edgeTintURL = () => (tintURL = tintURL || easedTint({ opaqueUntil: 0.12 }));
let bottomURL = '';
export const bottomEdgeURL = () => (bottomURL = bottomURL || easedTint({ maxAlpha: 0.9, reverse: true }));

const maskStyle = (url: string) => (url ? { WebkitMaskImage: `url(${url})`, maskImage: `url(${url})` } : {});

// The edge as a component (headers); the ref lets a header grow it with the scroll
export const EdgeLayer = forwardRef<HTMLDivElement, { className: string; style?: React.CSSProperties }>(
  function EdgeLayer({ className, style }, ref) {
    return (
      <div className={`edge ${className}`} style={style} ref={ref}>
        <div className="pblur">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="edge-tint" style={maskStyle(edgeTintURL())} />
      </div>
    );
  },
);

// The edge as a node (placed imperatively next to scroll areas)
export function edgeNode(cls: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = `edge ${cls}`;
  e.innerHTML = `<div class="pblur">${'<i></i>'.repeat(10)}</div><div class="edge-tint"></div>`;
  const t = e.lastChild as HTMLElement;
  const url = edgeTintURL();
  if (url) {
    t.style.webkitMaskImage = `url(${url})`;
    t.style.maskImage = `url(${url})`;
  }
  return e;
}

/* A scroll container's edges: the shared edge layer at each end of a container that overflows, growing with
   the distance to that end, up to max. The layers sit in the container's parent, so they stay put while the
   content scrolls under them. Returns an update function (call it after content changes). */
export function scrollFade(el: HTMLElement, { top = true, bottom = true, max = 48 } = {}) {
  const host = el.parentElement;
  if (!host) return { update: () => {}, dispose: () => {} };
  if (getComputedStyle(host).position === 'static') host.classList.add('edge-host');
  host.querySelectorAll<HTMLElement & { _for?: HTMLElement }>(':scope > .edge-scroll').forEach((x) => {
    if (!x._for || !x._for.isConnected || x._for === el) x.remove();
  });
  const mk = (cls: string) => {
    const x = edgeNode(`edge-scroll ${cls}`) as HTMLDivElement & { _for?: HTMLElement };
    x._for = el;
    host.append(x);
    return x;
  };
  const t = top ? mk('edge-head') : null;
  const b = bottom ? mk('edge-bot') : null;
  const update = () => {
    const room = el.scrollHeight - el.clientHeight;
    const over = room > 1;
    el.classList.toggle('overflowing', over);
    const y = el.offsetTop;
    const cs = getComputedStyle(el);
    const pt = parseFloat(cs.paddingTop) || 0;
    const pb = parseFloat(cs.paddingBottom) || 0;
    // Each layer also reaches a pixel past the area's outer end, so no hairline of unfaded content shows.
    const size = (pad: number, d: number) => (over ? pad + Math.max(0, Math.min(max, d)) + 1 : 0);
    if (t) {
      const h = size(pt, el.scrollTop);
      t.style.top = `${y - 1}px`;
      t.style.height = `${h.toFixed(1)}px`;
    }
    if (b) {
      const h = size(pb, room - el.scrollTop);
      b.style.top = `${(y + el.clientHeight + 1 - h).toFixed(1)}px`;
      b.style.height = `${h.toFixed(1)}px`;
    }
  };
  el.addEventListener('scroll', update, { passive: true });
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(update);
    ro.observe(el);
    ro.observe(host);
  }
  if (document.fonts?.ready) document.fonts.ready.then(() => el.isConnected && update());
  update();
  return {
    update,
    dispose() {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
      t?.remove();
      b?.remove();
    },
  };
}

// scrollFade for a ref; deps re-run it (content changes). Returns nothing; the edges follow the content.
export function useScrollFade(
  ref: RefObject<HTMLElement | null>,
  opts: { top?: boolean; bottom?: boolean; max?: number } = {},
  deps: unknown[] = [],
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = scrollFade(el, opts);
    const mo =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(() => requestAnimationFrame(f.update)) : null;
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      mo?.disconnect();
      f.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
