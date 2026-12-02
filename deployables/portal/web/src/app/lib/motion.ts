// Motion helpers of the drafts (design-drafts/chrome.js), unchanged.

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
export const rubberBand = (x: number, limit: number) => (x * limit) / (Math.abs(x) + limit);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const EASE_IOS = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

const wideQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(min-width: 744px)') : null;
export const isWide = () => !!wideQuery && wideQuery.matches;
export const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Damped spring, sub-stepped so stiff springs stay stable at low frame rates.
export function springStep(
  val: number,
  vel: number,
  target: number,
  k: number,
  d: number,
  dt: number,
): [number, number] {
  const n = Math.max(1, Math.ceil(dt * 240));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    vel += ((target - val) * k - vel * d) * h;
    val += vel * h;
  }
  return [val, vel];
}

// Release velocity from the last ~100 ms of samples (px/ms), not just the final event.
export function makeVelocity() {
  let pts: [number, number][] = [];
  return {
    reset(x: number) {
      pts = [[x, performance.now()]];
    },
    add(x: number) {
      const t = performance.now();
      pts.push([x, t]);
      while (pts.length > 2 && t - pts[0][1] > 100) pts.shift();
    },
    get() {
      if (pts.length < 2) return 0;
      const [x0, t0] = pts[0];
      const [x1, t1] = pts[pts.length - 1];
      if (performance.now() - t1 > 80) return 0; // finger rested before letting go
      return (x1 - x0) / Math.max(8, t1 - t0);
    },
  };
}

// After a drag, the click the browser sends at pointerup must not count as a tap.
export function suppressClick(el: Element) {
  const stop = (ev: Event) => {
    if (!ev.isTrusted) return;
    ev.stopPropagation();
    ev.preventDefault();
  };
  el.addEventListener('click', stop, true);
  setTimeout(() => el.removeEventListener('click', stop, true), 0);
}

// Shared flag: a gesture moved (so the click that follows is not a tap)
export const gesture = { moved: false };
