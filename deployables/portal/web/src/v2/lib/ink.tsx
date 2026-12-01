// Hand-drawn line art, in ink (design-drafts/chrome.js, doodle and DOODLES). Every stroke is a filled shape: it
// swells and tapers like a pen and wanders a little off its path. Plain vectors, crisp at any size; overlapping
// strokes of one colour never darken each other. One red (accent) detail per doodle. When a doodle appears its
// strokes are drawn on one after the other; dotted trails fade in. One pen for every doodle, in screen pixels.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { reducedMotion } from './motion';

type Sample = { x: number; y: number; h: number; dx: number; dy: number };
// [d, delay ms, accent?] (a d with several M parts becomes several strokes)
export type InkStroke = [string, number, boolean?];
export type DoodleSpec = {
  box: [number, number];
  scale?: number;
  strokes: InkStroke[];
  trails?: [string, number][];
  label?: string;
  salt?: number;
  ms?: number;
  instant?: boolean;
  cls?: string;
};

const SVGNS = 'http://www.w3.org/2000/svg';
let measurer: SVGPathElement | null = null;
function pathEl(dd: string): SVGPathElement | null {
  if (typeof document === 'undefined') return null;
  if (!measurer) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    measurer = document.createElementNS(SVGNS, 'path');
    s.appendChild(measurer);
    (document.body || document.documentElement).appendChild(s);
  }
  measurer.setAttribute('d', dd);
  // jsdom has no geometry: no doodles there
  return typeof measurer.getTotalLength === 'function' ? measurer : null;
}
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// A slow, smooth wobble between -1 and 1 (three sine waves with random phases)
function wave(r: () => number) {
  const a = [r() * 6.28, r() * 6.28, r() * 6.28];
  return (t: number) =>
    0.6 * Math.sin(t * 5.1 + a[0]) + 0.3 * Math.sin(t * 11.3 + a[1]) + 0.1 * Math.sin(t * 23 + a[2]);
}
const PEN = 2.6;
function inkSamples(dd: string, w: number, r: () => number, k = 1): Sample[] {
  const p = pathEl(dd);
  if (!p) return [];
  const L = p.getTotalLength() * k;
  const n = Math.max(6, Math.ceil(L / 0.7));
  const raw: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const q = p.getPointAtLength((i / n) * (L / k));
    raw.push([q.x * k, q.y * k]);
  }
  const drift = wave(r),
    swell = wave(r),
    amp = Math.min(0.28 * w, 0.2 + 0.015 * L);
  return raw.map(([x, y], i) => {
    const a = raw[Math.max(0, i - 1)],
      b = raw[Math.min(n, i + 1)];
    let dx = b[0] - a[0],
      dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const t = i / n;
    const press =
      (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.08))) * (1 - 0.3 * t) * (1 + 0.12 * swell(t));
    const off = amp * drift(t);
    return { x: x - dy * off, y: y + dx * off, h: (w * press) / 2, dx, dy };
  });
}
// The filled outline of samples 0..k: along one side, round end, back along the other side, round start
function inkOutline(S: Sample[], k: number) {
  if (!S.length) return '';
  const out: [number, number][] = [];
  for (let i = 0; i <= k; i++) {
    const s = S[i];
    out.push([s.x - s.dy * s.h, s.y + s.dx * s.h]);
  }
  const e = S[k];
  for (let j = 1; j < 8; j++) {
    const a = (Math.PI * j) / 8;
    out.push([
      e.x + e.h * (Math.cos(a) * -e.dy + Math.sin(a) * e.dx),
      e.y + e.h * (Math.cos(a) * e.dx + Math.sin(a) * e.dy),
    ]);
  }
  for (let i = k; i >= 0; i--) {
    const s = S[i];
    out.push([s.x + s.dy * s.h, s.y - s.dx * s.h]);
  }
  const b = S[0];
  for (let j = 1; j < 8; j++) {
    const a = (Math.PI * j) / 8;
    out.push([
      b.x + b.h * (Math.cos(a) * b.dy - Math.sin(a) * b.dx),
      b.y + b.h * (Math.cos(a) * -b.dx - Math.sin(a) * b.dy),
    ]);
  }
  return `M${out.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
}

const STROKE_MS = 650;
type Built = {
  W: number;
  H: number;
  trails: { delay: number; dots: { cx: string; cy: string; r: string }[] }[];
  strokes: { S: Sample[]; delay: number; acc: boolean; d: string }[];
};
function build(spec: DoodleSpec): Built {
  const {
    box: [W0, H0],
    scale = 1,
    strokes,
    trails = [],
    salt = 0,
  } = spec;
  const w = PEN,
    k = scale,
    W = +(W0 * k).toFixed(1),
    H = +(H0 * k).toFixed(1);
  const out: Built = { W, H, trails: [], strokes: [] };
  trails.forEach(([dd, delay]) => {
    const r = rng(hash(dd) + salt),
      p = pathEl(dd);
    if (!p) return;
    const L = p.getTotalLength();
    const dots = [];
    for (let s = 2; s < L; s += 7 / k) {
      const q = p.getPointAtLength(s);
      dots.push({
        cx: (q.x * k + r() - 0.5).toFixed(2),
        cy: (q.y * k + r() - 0.5).toFixed(2),
        r: (w * 0.5 + r() * 0.35).toFixed(2),
      });
    }
    out.trails.push({ delay, dots });
  });
  strokes.forEach(([dd, delay, acc]) => {
    dd.split(/(?=M)/)
      .map((x) => x.trim())
      .filter(Boolean)
      .forEach((sub, j) => {
        const S = inkSamples(sub, w, rng(hash(sub) + salt), k);
        out.strokes.push({ S, delay: delay + j * 140, acc: !!acc, d: inkOutline(S, S.length - 1) });
      });
  });
  return out;
}

// A doodle: the finished shapes are in the markup (so one that is never animated still shows complete); unless
// instant, its strokes are drawn on once it is on the page.
export function Doodle({ spec, className }: { spec: DoodleSpec; className?: string }) {
  const key = JSON.stringify(spec);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const built = useMemo(() => build(spec), [key]);
  const ref = useRef<SVGSVGElement>(null);
  const ms = spec.ms ?? STROKE_MS;
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || spec.instant || reducedMotion()) return;
    const els = [...svg.querySelectorAll<SVGPathElement>('path.ink')];
    els.forEach((el) => el.setAttribute('d', ''));
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      let busy = false;
      els.forEach((el, i) => {
        const k = built.strokes[i];
        if (!k || !k.S.length) return;
        const p = Math.min(1, Math.max(0, (now - t0 - k.delay) / ms));
        if (p < 1) busy = true;
        const n = k.S.length - 1;
        el.setAttribute('d', p <= 0 ? '' : inkOutline(k.S, Math.max(1, Math.round((1 - Math.pow(1 - p, 3)) * n))));
      });
      if (busy) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      els.forEach((el, i) => built.strokes[i] && el.setAttribute('d', built.strokes[i].d));
    };
  }, [built, ms, spec.instant]);
  const cls = ['doodle', spec.cls, className].filter(Boolean).join(' ');
  return (
    <svg
      ref={ref}
      className={cls}
      viewBox={`0 0 ${built.W} ${built.H}`}
      width={built.W}
      height={built.H}
      {...(spec.label ? { role: 'img', 'aria-label': spec.label } : { 'aria-hidden': true })}
    >
      {built.trails.map((t, i) => (
        <g key={`t${i}`} className="trail" style={{ ['--d' as string]: `${t.delay}ms` }}>
          {t.dots.map((d, j) => (
            <circle key={j} cx={d.cx} cy={d.cy} r={d.r} />
          ))}
        </g>
      ))}
      {built.strokes.map((s, i) => (
        <path key={i} className={`ink${s.acc ? ' acc' : ''}`} d={s.d} />
      ))}
    </svg>
  );
}

export const DOODLES = {
  // A swipe hint beside the stack: leaves the card rising a little, arcs over and drops steeply outwards
  arrow: (salt = 0, size = 26): DoodleSpec => ({
    box: [30, 32],
    scale: size / 30,
    salt,
    strokes: [
      ['M28 12 C 19 8.5, 11 19, 7.5 28', 300],
      ['M7.5 28 L12.9 24.4', 760],
      ['M7.5 28 L6.6 21.6', 880],
    ],
  }),
  // All polls handed in: a paper plane flying off, its loop dotted behind it, a cloud and two sparkles.
  plane: (): DoodleSpec => ({
    box: [168, 126],
    label: 'Papierflieger',
    trails: [['M14 104 C 34 112, 52 92, 44 78 C 36 64, 18 80, 32 90 C 48 101, 66 76, 76 62', 0]],
    strokes: [
      ['M138 24 L80 48 L100 56 Z', 250],
      ['M100 56 L106 76 L138 24', 650],
      ['M100 56 L112 54', 950],
      ['M110 104 c -1 -7 8 -10 12 -5 c 2 -7 13 -7 14 1 c 7 -1 9 8 2 9 l -24 0 c -5 0 -7 -4 -4 -5', 1050],
      ['M150 50 l0 10 M145 55 l10 0', 1350, true],
      ['M58 22 l0 7 M54.5 25.5 l7 0', 1550, true],
    ],
  }),
  // Nothing to do: a mug having a nap, steam curling up into z's. Tapped, it wakes up for a moment.
  mug: ({ awake = false, instant = false } = {}): DoodleSpec => ({
    box: [168, 126],
    instant,
    label: awake ? 'Wache Tasse' : 'Schlafende Tasse',
    strokes: [
      ['M56 58 L104 58 L102 88 C 101 99, 92 104, 80 104 C 68 104, 59 99, 58 88 Z', 200],
      ['M103 66 C 114 63, 119 70, 117 77 C 115 84, 108 86, 102 83', 600],
      ['M42 110 C 62 115, 100 115, 122 109', 800],
      ...((awake
        ? [
            ['M73.5 75 l0.2 0.4 M88.5 75 l0.2 0.4', 0],
            ['M78 85 c 0 -3 6 -3 6 0 c 0 3 -6 3 -6 0', 0, true],
            ['M72 50 c -2 -6 2 -10 0 -17', 0],
            ['M86 48 c -2 -6 2 -10 0 -17 c -2 -5 2 -8 0 -13', 0],
            ['M118 30 l1 8 M120.5 44 l0 0.5', 0, true],
          ]
        : [
            ['M70 76 q 3.5 3.5 7 0 M85 76 q 3.5 3.5 7 0', 1000],
            ['M76.5 86 q 4.5 3.5 9 0', 1250, true],
            ['M72 50 c -5 -6 4 -10 -1 -17', 1350],
            ['M86 48 c -5 -6 4 -10 -1 -17 c -4 -5 3 -8 0 -13', 1450],
            ['M112 34 l9 0 l-9 10 l9 0', 1650],
            ['M128 18 l7 0 l-7 8 l7 0', 1800],
          ]) as InkStroke[]),
    ],
  }),
  // Nothing found: a magnifying glass with a question mark in it
  search: (): DoodleSpec => ({
    box: [120, 84],
    scale: 0.87,
    label: 'Lupe',
    strokes: [
      ['M58 38 C 58 28, 50 21, 41 21 C 31 21, 24 29, 24 38 C 24 48, 32 55, 41 55 C 51 55, 58 47, 58 38', 150],
      ['M54 51 L70 67', 600],
      ['M35 33 C 35 27, 46 26, 46 32 C 46 36, 41 36, 41 41 M41 46.5 l0.2 0.5', 850, true],
      ['M78 26 l7 -4 M80 36 l8 0', 1150],
    ],
  }),
  // Nothing here yet: an empty frame hanging a little crooked on its nail, a cobweb in the corner
  frame: (): DoodleSpec => ({
    box: [120, 84],
    scale: 0.87,
    label: 'Leerer Rahmen',
    strokes: [
      ['M60 8 L38 28 M60 8 L82 26', 150],
      ['M30 30 L88 26 L91 72 L33 76 Z', 450],
      ['M37 36 L82 33 L84 66 L39 69 Z', 850],
      ['M82 33 C 78 38, 74 39, 70 37.5 M84 42 C 79 41, 76 38, 74 34', 1200],
      ['M59.5 7.5 l0.5 0.5', 1350, true],
    ],
  }),
  // Nothing written yet: a pencil having a nap
  pencil: (): DoodleSpec => ({
    box: [120, 84],
    scale: 0.87,
    label: 'Schlafender Bleistift',
    strokes: [
      ['M24 62 L78 38 M28 71 L82 47', 150],
      ['M78 38 L94 39 L82 47', 550],
      ['M24 62 L19 65 C 17 67, 20 74, 23 73 L28 71', 800],
      ['M90.5 38.8 L94 39 L91.3 41.5', 1000, true],
      ['M92 16 l7 0 l-7 8 l7 0 M104 6 l5 0 l-5 6 l5 0', 1200],
    ],
  }),
  // The photo drop zone (Sammeln): a photo going up. Shown complete (no drawing on: lists re-render).
  upload: (): DoodleSpec => ({
    box: [64, 44],
    instant: true,
    strokes: [
      ['M9 14 L39 10 L42 36 L12 40 Z', 0],
      ['M14 34 L22 25 L28 31 L32 27 L38 33', 0],
      ['M32 17 l0.3 0.4', 0, true],
      ['M53 37 L53 11', 0, true],
      ['M53 11 L47.5 17', 0, true],
      ['M53 11 L58.5 17', 0, true],
    ],
  }),
  // A pick on a poll: a cross in the circle, as on a paper ballot
  cross: (salt = 0): DoodleSpec => ({
    box: [32, 32],
    salt,
    ms: 170,
    strokes: [
      ['M5 5.5 L27 26.5', 0],
      ['M26.6 5 L5.6 27', 90],
    ],
  }),
  // A small paper plane (it takes off from the button that hands something in)
  planeSmall: (): DoodleSpec => ({
    box: [28, 28],
    instant: true,
    strokes: [
      ['M26 3 L2 13.6 L10.2 17.2 Z', 0],
      ['M10.2 17.2 L12.7 26 L26 3', 0],
      ['M10.2 17.2 L15 16.3', 0],
    ],
  }),
  // A short red pen line under a section heading, W wide
  underline: (W: number, salt: number): DoodleSpec => ({
    box: [W, 12],
    salt,
    ms: 420,
    strokes: [
      [`M2 6.5 C ${(W * 0.3).toFixed(1)} 4, ${(W * 0.62).toFixed(1)} 8.5, ${W - 3} 5`, 120, true],
      [
        `M${(W * 0.5).toFixed(1)} 9.5 C ${(W * 0.66).toFixed(1)} 8.2, ${(W * 0.82).toFixed(1)} 9, ${(W * 0.95).toFixed(1)} 8`,
        420,
        true,
      ],
    ],
  }),
  sparkles: (salt: number): DoodleSpec => ({
    box: [24, 24],
    ms: 160,
    salt,
    strokes: [
      ['M12 6 L12 1.5', 0, true],
      ['M16.5 9 L21 6', 70, true],
      ['M17.5 14.5 L22.5 15', 140, true],
    ],
  }),
  confetti: (seed: number): DoodleSpec => {
    const r = rng(seed);
    const strokes: InkStroke[] = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + r() * 0.4;
      const rad = 70 + r() * 30;
      const x = 120 + Math.cos(a) * rad * 1.25,
        y = 85 + Math.sin(a) * rad * 0.75;
      const kind = i % 3;
      const dd =
        kind === 0
          ? `M${x.toFixed(1)} ${y.toFixed(1)} q 3 -4 6 0 t 6 0`
          : kind === 1
            ? `M${(x - 3).toFixed(1)} ${(y - 3).toFixed(1)} l6 6 M${(x + 3).toFixed(1)} ${(y - 3).toFixed(1)} l-6 6`
            : `M${x.toFixed(1)} ${y.toFixed(1)} l0.3 0.4`;
      strokes.push([dd, 40 * i, i % 2 === 0]);
    }
    return { box: [240, 170], ms: 240, strokes };
  },
};

// The same doodle as markup, for effects placed imperatively (the paper plane, confetti, logo sparkles); drawn on
// right away unless instant.
export function doodleNode(spec: DoodleSpec): SVGSVGElement {
  const b = build(spec);
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', ['doodle', spec.cls].filter(Boolean).join(' '));
  svg.setAttribute('viewBox', `0 0 ${b.W} ${b.H}`);
  svg.setAttribute('width', String(b.W));
  svg.setAttribute('height', String(b.H));
  svg.setAttribute('aria-hidden', 'true');
  b.trails.forEach((t) => {
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('class', 'trail');
    g.style.setProperty('--d', `${t.delay}ms`);
    t.dots.forEach((d) => {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', d.cx);
      c.setAttribute('cy', d.cy);
      c.setAttribute('r', d.r);
      g.append(c);
    });
    svg.append(g);
  });
  const paths = b.strokes.map((s) => {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('class', `ink${s.acc ? ' acc' : ''}`);
    p.setAttribute('d', s.d);
    svg.append(p);
    return p;
  });
  if (!spec.instant && !reducedMotion()) {
    const ms = spec.ms ?? STROKE_MS;
    paths.forEach((p) => p.setAttribute('d', ''));
    const t0 = performance.now();
    const step = (now: number) => {
      let busy = false;
      paths.forEach((el, i) => {
        const k = b.strokes[i];
        if (!k.S.length) return;
        const p = Math.min(1, Math.max(0, (now - t0 - k.delay) / ms));
        if (p < 1) busy = true;
        const n = k.S.length - 1;
        el.setAttribute('d', p <= 0 ? '' : inkOutline(k.S, Math.max(1, Math.round((1 - Math.pow(1 - p, 3)) * n))));
      });
      if (busy) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return svg;
}

// Handing something in: a small paper plane takes off from the button, quick and quiet
export function flyPlane(from: Element | null) {
  if (!from || reducedMotion() || typeof document === 'undefined') return;
  const r = from.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'fly-plane';
  el.append(doodleNode(DOODLES.planeSmall()));
  el.style.left = `${r.left + r.width / 2 - 14}px`;
  el.style.top = `${r.top + r.height / 2 - 14}px`;
  document.body.append(el);
  if (!el.animate) {
    el.remove();
    return;
  }
  el.animate(
    [
      { transform: 'translate(0, 0) rotate(4deg) scale(0.5)', opacity: 0 },
      { transform: 'translate(8px, -20px) rotate(-4deg) scale(1)', opacity: 1, offset: 0.2 },
      { transform: 'translate(64px, -84px) rotate(-12deg) scale(0.9)', opacity: 0.9, offset: 0.7 },
      { transform: 'translate(112px, -140px) rotate(-18deg) scale(0.75)', opacity: 0 },
    ],
    { duration: 900, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
  ).onfinish = () => el.remove();
}

// Easter egg: when the last card is done, a little ink confetti around the reward doodle
export function confetti(host: Element | null) {
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'ink-confetti';
  el.append(doodleNode(DOODLES.confetti((Math.random() * 1e9) | 0)));
  host.append(el);
}

// A doodle above a short line of text, for lists with nothing in them (or nothing found)
export function EmptyNote({
  kind,
  children,
}: {
  kind: 'search' | 'frame' | 'pencil' | 'mug' | 'plane';
  children: React.ReactNode;
}) {
  const spec = kind === 'mug' ? DOODLES.mug() : DOODLES[kind]();
  return (
    <div className="doodle-note">
      <Doodle spec={spec} />
      <p>{children}</p>
    </div>
  );
}
