/* The swipe-away card stack (design-drafts/stack.js, with CommitPill and Drop from chrome.js), unchanged physics.
   Swipe either way (or ←/→, trackpad) sends the top card to the back; pull it down to commit (it drops into the
   bar's capsule); tap a card behind to bring it forward. Each card shows its place ("3/6").
   The engine owns the card elements (.stack-card > .card) and their motion; their content is rendered into
   them by React (onCard / onCardGone). The host renders .sizer, .commit-pill and the two .swipe-hint itself. */
import {
  clamp,
  easeInOutCubic,
  gesture,
  isWide,
  lerp,
  makeVelocity,
  rubberBand,
  smoothstep,
  springStep,
} from './motion';

/* Pull-down commit capsule: lives in the gap a pulled card leaves behind. Below the threshold it scales up
   uniformly so it reaches exactly 100% card width at the threshold; past it only grows taller. */
export class CommitPill {
  el: HTMLElement;
  icon: HTMLElement;
  armed = false;
  w = 0;
  vw = 0;
  pop = 0;
  vpop = 0;
  completing = false;
  fade = 1;
  last: { w: number; h: number; r: number; op: number } | null = null;
  revealFrom: number | null = null;
  m = 0;
  constructor(el: HTMLElement) {
    this.el = el;
    this.icon = el.querySelector('.pill-knob') as HTMLElement;
  }
  setArmed(a: boolean) {
    if (a === this.armed) return;
    this.armed = a;
    this.el.classList.toggle('armed', a);
    this.vpop += a ? 7 : -3;
    if (a) this.vw += 420; // tiny elastic overshoot past the card edges
  }
  complete() {
    if (!this.last) return;
    this.completing = true;
    this.el.classList.add('completing');
    this.fade = 1;
  }
  reset() {
    this.completing = false;
    this.el.classList.remove('completing');
    this.fade = 1;
    this.setArmed(false);
    this.w = 0;
    this.vw = 0;
    this.pop = 0;
    this.vpop = 0;
    this.last = null;
    this.el.style.opacity = '0';
  }
  draw(w: number, h: number, r: number, opacity: number, extraScale: number) {
    const s = this.el.style;
    s.width = w.toFixed(2) + 'px';
    s.height = h.toFixed(2) + 'px';
    s.borderRadius = Math.min(h / 2, r).toFixed(2) + 'px';
    s.transform = `translate3d(${(-w / 2).toFixed(2)}px, ${this.m}px, 0) scale(${extraScale})`;
    s.opacity = String(clamp(opacity, 0, 1));
  }
  step(pull: number, W: number, R: number, ARM: number, M: number, dt: number) {
    W -= 2 * M;
    R -= M;
    this.m = M;
    if (this.completing) {
      this.fade -= dt / 0.16;
      const f = this.last!;
      if (this.fade <= 0) {
        this.reset();
        return false;
      }
      this.draw(f.w, f.h, f.r, f.op * smoothstep(0, 1, this.fade), 1 - (1 - this.fade) * 0.04);
      return true;
    }
    const h = Math.max(0, pull - 2 * M);
    const hT = ARM - 2 * M;
    const geomW = this.armed ? W : Math.min(W, (W * h) / hT);
    [this.w, this.vw] = springStep(this.w, this.vw, geomW, 1100, 50, dt);
    [this.pop, this.vpop] = springStep(this.pop, this.vpop, 0, 520, 20, dt);
    const w = clamp(this.w, 0, W + 8);
    const t = clamp(h / hT, 0, 1);
    let op = smoothstep(10, 20, h);
    if (this.revealFrom != null) op *= smoothstep(this.revealFrom, this.revealFrom + 0.14, t);
    this.el.style.setProperty('--t', t.toFixed(3));
    const iconScale = (this.armed ? 1 : clamp((h - 8) / 44, 0.4, 0.86)) * (1 + this.pop * 0.14);
    if (this.icon) {
      this.icon.style.transform = `scale(${iconScale.toFixed(3)})`;
      this.icon.style.opacity = String(smoothstep(18, 34, h));
    }
    this.draw(w, h, R, op, 1);
    this.last = { w, h, r: R, op };
    return (
      Math.abs(geomW - this.w) > 0.25 ||
      Math.abs(this.vw) > 0.5 ||
      Math.abs(this.pop) > 0.002 ||
      Math.abs(this.vpop) > 0.02
    );
  }
}

type Card = {
  id: string;
  el: HTMLElement;
  x: number;
  y: number;
  scale: number;
  rot: number;
  opacity: number;
  vx: number;
  vy: number;
  vScale: number;
  vRot: number;
  tx: number;
  ty: number;
  tScale: number;
  tRot: number;
  tOpacity: number;
  z: number;
  mode: 'stack' | 'flying' | 'dropping';
  throwDir: number;
  count?: string;
  // drop
  t?: number;
  dur?: number;
  caught?: boolean;
  from?: { x: number; y: number; scale: number; rot: number; opacity: number };
  to?: { x: number; y: number; scale: number };
};

/* Drop into the dock capsule: from the card's resting centre to the centre of the capsule (#abgBtn) */
function dropTarget(host: HTMLElement, H: number) {
  const capEl = document.getElementById('abgBtn');
  const cap = capEl ? capEl.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: innerHeight, height: 0 };
  const st = host.getBoundingClientRect();
  return {
    x: cap.left + cap.width / 2 - (st.left + st.width / 2),
    y: cap.top + cap.height / 2 - (st.top + H / 2),
    scale: clamp(62 / H, 0.08, 0.2),
  };
}

export type StackOpts = {
  ids: string[];
  order: () => string[]; // fixed order for the "3/6" numbering
  countLabel: (i: number, n: number) => string;
  canCommit: (id: string) => boolean;
  onRefuse: (id: string, el: HTMLElement) => void;
  onCommit: (id: string, fromSwipe: boolean) => void;
  onCaught: (id: string) => void; // the card reached the capsule
  onCard: (id: string, mount: HTMLElement) => void; // render the content into mount
  onCardGone: (id: string) => void;
  onQueue: (ids: string[]) => void;
};

const THROW_X = 90;
const M = 10;

export class StackEngine {
  host: HTMLElement;
  o: StackOpts;
  vel = makeVelocity();
  queue: string[];
  armed = false;
  bump = 0;
  bumpV = 0;
  dragProgress = 0;
  dropPullY = 0;
  dropActive = false;
  dragId: string | null = null;
  dragMode: 'horiz' | 'drop' | null = null;
  cards = new Map<string, Card>();
  pill: CommitPill;
  W = 360;
  H = 420;
  R = 30;
  ARM = 100;
  SLOT: { y: number; scale: number; opacity: number; z: number }[] = [];
  rafId = 0;
  lastTs = 0;
  pid: number | null = null;
  sx = 0;
  sy = 0;
  didDrag = false;
  scroller: HTMLElement | null = null;
  wheelAcc = 0;
  wheelLockUntil = 0;
  wheelResetT: number | undefined;
  disposers: (() => void)[] = [];

  constructor(host: HTMLElement, o: StackOpts) {
    this.host = host;
    this.o = o;
    host.classList.add('stack');
    this.queue = [...o.ids];
    this.pill = new CommitPill(host.querySelector('.commit-pill') as HTMLElement);
    this.pill.revealFrom = 0.28; // first you see the stack behind, then the well forms over it
    const on = <K extends keyof HTMLElementEventMap>(
      t: HTMLElement | Window,
      ev: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opt?: AddEventListenerOptions,
    ) => {
      t.addEventListener(ev, fn as EventListener, opt);
      this.disposers.push(() => t.removeEventListener(ev, fn as EventListener, opt));
    };
    on(host, 'pointerdown', (e) => this.down(e));
    // While a drag is ours, the browser must not scroll anything with the same finger
    on(
      host,
      'touchmove',
      (e) => {
        if (this.pid !== null && this.dragMode && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
    on(host, 'pointermove', (e) => this.move(e));
    on(host, 'pointerup', (e) => this.end(e));
    on(host, 'pointercancel', (e) => this.end(e));
    on(host, 'wheel', (e) => this.wheel(e), { passive: false });
    on(window, 'resize', () => this.resize());
    this.measure();
    this.sync();
    this.placeAtRest();
    this.wake();
  }
  dispose() {
    cancelAnimationFrame(this.rafId);
    this.disposers.forEach((d) => d());
    for (const c of this.cards.values()) c.el.remove();
    this.cards.clear();
  }

  measure() {
    const sizer = this.host.querySelector('.sizer') as HTMLElement;
    this.W = sizer.offsetWidth || 360;
    this.H = sizer.offsetHeight || 420;
    this.R = parseFloat(getComputedStyle(this.host).getPropertyValue('--card-r')) || 30;
    this.ARM = isWide() ? 124 : 100;
    const peek = isWide() ? [0, 12, 23, 29] : [0, 10, 19, 24];
    const scale = [1, 0.95, 0.9, 0.85];
    this.SLOT = scale.map((s, i) => ({
      y: peek[i] + (this.H * (1 - s)) / 2,
      scale: s,
      opacity: i < 3 ? 1 : 0,
      z: 40 - i * 10,
    }));
  }
  slotPose(depth: number, promote = 0) {
    const i = Math.min(depth, this.SLOT.length - 1);
    if (depth === 0 || promote <= 0) return this.SLOT[i];
    const prev = this.SLOT[i - 1],
      cur = this.SLOT[i];
    return {
      y: lerp(cur.y, prev.y, promote),
      scale: lerp(cur.scale, prev.scale, promote),
      opacity: lerp(cur.opacity, prev.opacity, promote),
      z: cur.z,
    };
  }
  ensure(id: string) {
    let c = this.cards.get(id);
    if (!c) {
      const el = document.createElement('div');
      el.className = 'stack-card';
      const card = document.createElement('div');
      card.className = 'card';
      el.append(card);
      el.addEventListener('click', () => {
        if (this.didDrag) return;
        const idx = this.queue.indexOf(id);
        if (idx > 0) this.bringToFront(idx);
      });
      this.host.appendChild(el);
      const p = this.SLOT[3];
      c = {
        id,
        el,
        x: 0,
        y: p.y,
        scale: p.scale,
        rot: 0,
        opacity: 0,
        vx: 0,
        vy: 0,
        vScale: 0,
        vRot: 0,
        tx: 0,
        ty: p.y,
        tScale: p.scale,
        tRot: 0,
        tOpacity: 0,
        z: 10,
        mode: 'stack',
        throwDir: -1,
      };
      this.cards.set(id, c);
      this.o.onCard(id, card);
    }
    return c;
  }
  setArmed(a: boolean) {
    if (a === this.armed) return;
    this.armed = a;
    this.pill.setArmed(a);
    this.bumpV += a ? 300 : -170;
    if (navigator.vibrate) navigator.vibrate(a ? 12 : 6);
    this.wake();
  }
  sync() {
    this.host.classList.toggle('single', this.queue.length <= 1);
    // Pulling down only moves the top card; the cards behind move up one slot as it leaves.
    const dropPromote =
      this.dragMode === 'drop' && this.queue[0] && this.o.canCommit(this.queue[0])
        ? smoothstep(0, this.ARM, this.dropPullY)
        : 0;
    const promote = this.dragMode === 'horiz' ? this.dragProgress : dropPromote;
    // Every open card knows its place ("3/6"), counted in a fixed order
    const order = this.o.order();
    const ordered = [...this.queue].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    this.queue.forEach((id, depth) => {
      const c = this.ensure(id);
      if (c.mode !== 'stack') return;
      const pose = this.slotPose(depth, promote);
      if (this.dragId !== id) {
        c.tx = 0;
        c.ty = pose.y;
        c.tScale = pose.scale;
        c.tRot = 0;
        c.tOpacity = pose.opacity;
      }
      c.z = pose.z;
      const i = ordered.indexOf(id) + 1;
      const count = ordered.length > 1 ? `${i}/${ordered.length}` : '';
      const el = c.el.querySelector('.q-count');
      if (el && (c.count !== count || el.textContent !== count)) {
        c.count = count;
        el.textContent = count;
        el.setAttribute('aria-label', count ? this.o.countLabel(i, ordered.length) : '');
      }
      c.el.dataset.depth = String(Math.min(depth, 3));
      c.el.style.setProperty('--reveal', depth === 1 ? this.dragProgress.toFixed(3) : '0');
      c.el.classList.toggle('is-top', depth === 0);
      c.el.classList.toggle('is-behind', depth === 1 || depth === 2);
      c.el.style.pointerEvents = depth <= 2 ? '' : 'none';
    });
  }
  resetGesture() {
    this.dragProgress = 0;
    this.dropPullY = 0;
    this.dropActive = false;
    this.dragId = null;
    this.dragMode = null;
  }
  throwTop(dir = -1, initialVx = 0) {
    const top = this.cards.get(this.queue[0]);
    if (this.queue.length <= 1) {
      if (top) {
        top.vx += dir * 260;
        this.wake();
      }
      return;
    }
    this.setArmed(false);
    const id = this.queue.shift()!;
    this.queue.push(id);
    const c = this.cards.get(id);
    if (c) {
      c.mode = 'flying';
      c.throwDir = dir;
      c.vx = dir < 0 ? Math.min(-1100, initialVx) : Math.max(1100, initialVx);
      c.vy = 20;
      c.z = 50;
      c.el.style.pointerEvents = 'none';
    }
    const nextTop = this.cards.get(this.queue[0]);
    if (nextTop && nextTop.mode === 'flying') {
      nextTop.mode = 'stack';
      nextTop.x = -dir * 160;
      nextTop.y = 8;
      nextTop.rot = -dir * 4;
      nextTop.opacity = 0;
      nextTop.vx = dir * 400;
    }
    this.resetGesture();
    this.sync();
    this.wake();
    this.o.onQueue([...this.queue]);
  }
  bringToFront(idx: number) {
    if (idx <= 0 || idx >= this.queue.length) return;
    const [picked] = this.queue.splice(idx, 1);
    this.queue.unshift(picked);
    const c = this.cards.get(picked);
    if (c) c.vy = -260;
    this.resetGesture();
    this.sync();
    this.wake();
    this.o.onQueue([...this.queue]);
  }
  // Commit the top card: it drops into the bar's capsule.
  commit(id = this.queue[0], fromSwipe = false) {
    if (!this.queue.length || id !== this.queue[0]) return false;
    const c = this.cards.get(id);
    if (!c || c.mode !== 'stack') return false;
    if (!this.o.canCommit(id)) {
      this.o.onRefuse(id, c.el);
      return false;
    }
    if (c.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (fromSwipe && this.armed) this.pill.complete();
    this.armed = false;
    this.pill.setArmed(fromSwipe && this.pill.completing);
    this.queue.shift();
    c.el.classList.remove('dragging', 'is-top');
    c.mode = 'dropping';
    c.dur = 0.38;
    c.caught = false;
    c.t = 0;
    c.from = { x: c.x, y: c.y, scale: c.scale, rot: c.rot || 0, opacity: c.opacity };
    c.to = dropTarget(this.host, this.H);
    c.el.style.pointerEvents = 'none';
    c.z = 300;
    this.resetGesture();
    const next = this.queue.length ? this.cards.get(this.queue[0]) : null;
    if (next && fromSwipe) {
      next.el.classList.add('enter-late');
      setTimeout(() => next.el.classList.remove('enter-late'), 600);
    }
    this.sync();
    this.wake();
    this.o.onQueue([...this.queue]);
    this.o.onCommit(id, fromSwipe);
    return true;
  }
  // Put a card (back) on top, rising into place.
  insert(id: string, at = 0) {
    if (this.queue.includes(id)) return;
    const old = this.cards.get(id);
    if (old) {
      old.el.remove();
      this.cards.delete(id);
      this.o.onCardGone(id);
    }
    this.queue.splice(Math.min(at, this.queue.length), 0, id);
    const c = this.ensure(id);
    c.x = 0;
    c.y = this.SLOT[0].y + 40;
    c.scale = 0.94;
    c.opacity = 0;
    c.rot = 0;
    this.resetGesture();
    this.sync();
    this.wake();
    this.o.onQueue([...this.queue]);
  }
  // A card that is no longer open (from the server) leaves without a flight
  remove(id: string) {
    const i = this.queue.indexOf(id);
    if (i < 0) return;
    this.queue.splice(i, 1);
    const c = this.cards.get(id);
    if (c && c.mode !== 'dropping') {
      c.el.remove();
      this.cards.delete(id);
      this.o.onCardGone(id);
    }
    this.resetGesture();
    this.sync();
    this.wake();
    this.o.onQueue([...this.queue]);
  }
  placeAtRest() {
    this.queue.forEach((id, depth) => {
      const c = this.cards.get(id);
      const p = this.SLOT[Math.min(depth, 3)];
      if (c && c.mode === 'stack') {
        c.x = 0;
        c.y = p.y;
        c.scale = p.scale;
        c.opacity = p.opacity;
        c.rot = 0;
        c.vx = c.vy = c.vScale = c.vRot = 0;
      }
    });
  }
  resize() {
    this.measure();
    this.sync();
    this.placeAtRest();
    this.wake();
  }
  wake() {
    if (!this.rafId) {
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame((t) => this.frame(t));
    }
  }
  frame(ts: number) {
    const dt = Math.min(0.034, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    let moving = false;
    [this.bump, this.bumpV] = springStep(this.bump, this.bumpV, 0, 620, 24, dt);
    if (Math.abs(this.bump) > 0.05 || Math.abs(this.bumpV) > 0.5) {
      moving = true;
      if (this.dragMode === 'drop') this.sync();
    } else {
      this.bump = 0;
      this.bumpV = 0;
    }
    if (!this.dragId && this.dragProgress > 0) {
      this.dragProgress *= Math.pow(0.015, dt);
      if (this.dragProgress < 0.002) this.dragProgress = 0;
      this.sync();
      moving = true;
    }
    const top = this.queue.length ? this.cards.get(this.queue[0]) : null;
    if (top && this.dragId === top.id && this.dragMode === 'drop') top.y = this.dropPullY + this.bump;
    for (const [id, c] of this.cards) {
      if (c.mode === 'dropping') {
        c.t! += dt / c.dur!;
        const p = clamp(c.t!, 0, 1);
        const ex = easeInOutCubic(p);
        const ey = p * (0.28 + 0.72 * p); // starts moving immediately, accelerates into the dock
        c.x = lerp(c.from!.x, c.to!.x, ex);
        c.y = lerp(c.from!.y, c.to!.y, ey);
        c.scale = lerp(c.from!.scale, c.to!.scale, easeInOutCubic(Math.min(1, p * 1.08)));
        c.rot = lerp(c.from!.rot, 0, ex);
        c.opacity = c.from!.opacity * (1 - smoothstep(0.62, 1, p));
        if (!c.caught && p > 0.84) {
          c.caught = true;
          this.o.onCaught(id);
        }
        c.el.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.scale}) rotate(${c.rot}deg)`;
        c.el.style.opacity = String(c.opacity);
        c.el.style.zIndex = '300';
        if (p >= 1) {
          this.o.onCardGone(id);
          c.el.remove();
          this.cards.delete(id);
        } else moving = true;
        continue;
      }
      if (c.mode === 'flying') {
        c.vx += c.throwDir * 1400 * dt;
        c.x += c.vx * dt;
        c.y += (c.vy + 70) * dt;
        c.rot += c.throwDir * 18 * dt;
        const dist = Math.abs(c.x);
        c.opacity = clamp(1 - smoothstep(this.W * 0.25, this.W * 0.75, dist), 0, 1);
        c.el.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.scale}) rotate(${c.rot}deg)`;
        c.el.style.opacity = String(c.opacity);
        c.el.style.zIndex = String(c.z);
        if (dist > this.W * 0.8 || c.opacity <= 0.01) {
          const back = this.SLOT[3];
          c.mode = 'stack';
          c.x = 0;
          c.y = back.y;
          c.scale = back.scale;
          c.rot = 0;
          c.opacity = 0;
          c.vx = c.vy = c.vScale = c.vRot = 0;
          this.sync();
        }
        moving = true;
        continue;
      }
      if (this.dragId !== c.id) {
        const k = this.dragMode === 'drop' ? 420 : 310;
        const d = this.dragMode === 'drop' ? 34 : 29;
        [c.x, c.vx] = springStep(c.x, c.vx, c.tx, k, d, dt);
        [c.y, c.vy] = springStep(c.y, c.vy, c.ty, k, d, dt);
        [c.scale, c.vScale] = springStep(c.scale, c.vScale, c.tScale, k, d, dt);
        [c.rot, c.vRot] = springStep(c.rot, c.vRot, c.tRot, k, d, dt);
        c.opacity += (c.tOpacity - c.opacity) * Math.min(1, 15 * dt);
        const settled =
          Math.abs(c.tx - c.x) < 0.25 &&
          Math.abs(c.vx) < 0.5 &&
          Math.abs(c.ty - c.y) < 0.25 &&
          Math.abs(c.vy) < 0.5 &&
          Math.abs(c.tScale - c.scale) < 0.0008 &&
          Math.abs(c.vScale) < 0.002 &&
          Math.abs(c.tRot - c.rot) < 0.05 &&
          Math.abs(c.tOpacity - c.opacity) < 0.004;
        if (settled) {
          c.x = c.tx;
          c.y = c.ty;
          c.scale = c.tScale;
          c.rot = c.tRot;
          c.opacity = c.tOpacity;
          c.vx = c.vy = c.vScale = c.vRot = 0;
        } else moving = true;
      } else moving = true;
      c.el.style.transform = `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${c.scale.toFixed(4)}) rotate(${c.rot.toFixed(3)}deg)`;
      c.el.style.opacity = String(clamp(c.opacity, 0, 1));
      c.el.style.zIndex = String(c.z);
    }
    // Commit capsule tracks the top card's real offset (also while it springs back).
    if (
      this.dropActive &&
      this.dragMode !== 'drop' &&
      (!top || top.mode !== 'stack' || (top.y < 0.5 && Math.abs(top.vy) < 4))
    )
      this.dropActive = false;
    const pull = this.dropActive && top && top.mode === 'stack' && this.o.canCommit(top.id) ? Math.max(0, top.y) : 0;
    if (this.pill.step(pull, this.W, this.R, this.ARM, M, dt)) moving = true;
    this.rafId = moving ? requestAnimationFrame((t) => this.frame(t)) : 0;
  }

  /* Pointer on the top card: left or right = skip (the card goes to the back), down = commit. The first few
     pixels decide the direction, and it stays locked until the finger lifts. */
  down(e: PointerEvent) {
    const t = e.target as Element;
    if (!this.queue.length || t.closest('.card-cta, input, textarea, .no-drag') || e.button > 0) return;
    const top = this.cards.get(this.queue[0]);
    if (!(top && top.mode === 'stack' && top.el.contains(t))) return;
    this.scroller = t.closest('.scroll-fade');
    this.pid = e.pointerId;
    this.sx = e.clientX;
    this.vel.reset(e.clientX);
    this.sy = e.clientY;
    this.dragMode = null;
    this.didDrag = false;
  }
  move(e: PointerEvent) {
    if (this.pid !== e.pointerId) return;
    const top = this.cards.get(this.queue[0]);
    if (!top || top.mode !== 'stack') return;
    const dx = e.clientX - this.sx;
    const dy = e.clientY - this.sy;
    if (!this.dragMode) {
      if (Math.hypot(dx, dy) < 7) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        this.dragMode = 'horiz';
        this.dropActive = false;
        this.host.classList.add('swiping');
      } else if (dy > 0 && !(this.scroller && this.scroller.scrollTop > 0)) {
        this.dragMode = 'drop';
        this.dropActive = true;
        if (this.pill.completing) this.pill.reset();
      } else {
        this.pid = null;
        return;
      }
      this.didDrag = true;
      gesture.moved = true;
      this.dragId = top.id;
      top.el.classList.add('dragging');
      this.host.setPointerCapture?.(this.pid!);
      this.wake();
    }
    this.vel.add(e.clientX);
    if (this.dragMode === 'horiz') {
      this.dropPullY = 0;
      if (this.queue.length <= 1) {
        const rx = rubberBand(dx, 48);
        top.x = rx;
        top.y = 0;
        top.rot = rx * 0.035;
        top.scale = 1;
        this.dragProgress = 0;
      } else {
        top.x = dx;
        top.y = Math.abs(dx) * 0.02;
        top.rot = dx * 0.024;
        top.scale = 1;
        this.dragProgress = smoothstep(0, this.W * 0.4, Math.abs(dx));
      }
      this.sync();
    } else if (this.dragMode === 'drop') {
      const raw = Math.max(0, dy);
      const ok = this.o.canCommit(top.id);
      // Not ready yet: the card resists and never arms.
      this.dropPullY = !ok ? rubberBand(raw, 34) : raw <= this.ARM ? raw : this.ARM + rubberBand(raw - this.ARM, 120);
      top.x = 0;
      top.rot = 0;
      top.scale = 1;
      top.y = this.dropPullY + this.bump;
      this.dragProgress = 0;
      this.setArmed(ok && (this.armed ? this.dropPullY > this.ARM - 16 : this.dropPullY >= this.ARM));
      this.sync();
    }
  }
  end(e: PointerEvent) {
    if (this.pid !== e.pointerId) return;
    const top = this.queue.length ? this.cards.get(this.queue[0]) : null;
    if (top) top.el.classList.remove('dragging');
    this.host.classList.remove('swiping');
    const m = this.dragMode;
    const pulled = this.dropPullY;
    this.dragId = null;
    this.dragMode = null;
    this.dropPullY = 0;
    if (m === 'drop' && top && !this.o.canCommit(top.id) && pulled > 14) this.o.onRefuse(top.id, top.el);
    const vxPx = this.vel.get();
    let dir = 0;
    if (m === 'horiz' && top && this.queue.length > 1) {
      const x = top.x;
      if (Math.abs(vxPx) > 0.5 && (Math.sign(vxPx) === Math.sign(x) || Math.abs(x) < 24)) dir = Math.sign(vxPx);
      else if (Math.abs(x) > THROW_X && vxPx * Math.sign(x) > -0.3) dir = Math.sign(x);
    }
    if (dir) this.throwTop(dir, vxPx * 1000);
    else if (m === 'drop' && top && this.armed) this.commit(top.id, true);
    else {
      this.setArmed(false);
      this.sync();
      this.wake();
    }
    this.pid = null;
    setTimeout(() => {
      this.didDrag = false;
      gesture.moved = false;
    }, 0);
  }
  // Trackpad: one horizontal swipe = one card.
  wheel(e: WheelEvent) {
    if (this.queue.length <= 1) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    e.preventDefault();
    const now = performance.now();
    window.clearTimeout(this.wheelResetT);
    this.wheelResetT = window.setTimeout(() => (this.wheelAcc = 0), 140);
    if (now < this.wheelLockUntil) return;
    this.wheelAcc += d;
    if (Math.abs(this.wheelAcc) > 44) {
      this.throwTop(this.wheelAcc > 0 ? -1 : 1);
      this.wheelAcc = 0;
      this.wheelLockUntil = now + 340;
    }
  }
}
