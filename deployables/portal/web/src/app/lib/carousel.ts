/* The card carousel (design-drafts/carousel.js), unchanged physics: an infinite ring for 3+ cards, a bounded row
   for 2; neighbours fade with their position; hover paddles on desktop; scrub across the dots; trackpad swipes
   page one card. Cards leave by dropping into the bar's capsule ('drop') or sinking away ('fade').
   The engine owns the card elements (.ring-card > .card); React renders their content (onCard / onCardGone).
   The host renders .sizer, .ring-viewport, the two .paddle and .dots itself. */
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

const mod = (n: number, m: number) => ((n % m) + m) % m;

type Card = {
  id: string;
  el: HTMLElement;
  x: number;
  vx: number;
  y: number;
  vy: number;
  scale: number;
  vScale: number;
  opacity: number;
  mode: 'ring' | 'dropping' | 'fading';
  t?: number;
  dur?: number;
  caught?: boolean;
  from?: { x: number; y: number; scale: number; opacity: number };
  to?: { x: number; y: number; scale: number };
};

export type CarouselOpts = {
  ids: string[];
  label: (id: string) => string;
  onCard: (id: string, mount: HTMLElement) => void;
  onCardGone: (id: string) => void;
  onChange: (ids: string[], current: string | null) => void;
  onCaught: (id: string) => void;
};

export class CarouselEngine {
  host: HTMLElement;
  o: CarouselOpts;
  viewport: HTMLElement;
  dotsEl: HTMLElement;
  prevBtn: HTMLElement;
  nextBtn: HTMLElement;
  vel = makeVelocity();
  W = 360;
  H = 420;
  open: string[];
  pos = 0;
  posVel = 0;
  targetPos = 0;
  dragging = false;
  dragMode: 'pan' | null = null;
  cards = new Map<string, Card>();
  rafId = 0;
  lastTs = 0;
  pid: number | null = null;
  sx = 0;
  sy = 0;
  startPos = 0;
  didDrag = false;
  wheelAcc = 0;
  wheelLockUntil = 0;
  wheelResetT: number | undefined;
  scrubbing = false;
  scrubPid: number | null = null;
  scrubIdx = -1;
  disposers: (() => void)[] = [];

  constructor(host: HTMLElement, o: CarouselOpts) {
    this.host = host;
    this.o = o;
    host.classList.add('carousel');
    const q = (s: string) => host.querySelector(s) as HTMLElement;
    this.viewport = q('.ring-viewport');
    this.dotsEl = q('.dots');
    this.prevBtn = q('.paddle.prev');
    this.nextBtn = q('.paddle.next');
    this.open = [...o.ids];
    const on = <K extends keyof HTMLElementEventMap>(
      t: HTMLElement | Window,
      ev: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opt?: AddEventListenerOptions,
    ) => {
      t.addEventListener(ev, fn as EventListener, opt);
      this.disposers.push(() => t.removeEventListener(ev, fn as EventListener, opt));
    };
    const vp = this.viewport;
    on(vp, 'pointerdown', (e) => this.down(e));
    on(
      vp,
      'touchmove',
      (e) => {
        if (this.pid !== null && this.dragMode && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
    on(vp, 'pointermove', (e) => this.move(e));
    on(vp, 'pointerup', (e) => this.end(e));
    on(vp, 'pointercancel', (e) => this.end(e));
    on(vp, 'wheel', (e) => this.wheel(e), { passive: false });
    on(this.dotsEl, 'pointerdown', (e) => this.scrubDown(e));
    on(this.dotsEl, 'pointermove', (e) => {
      if (this.scrubbing && e.pointerId === this.scrubPid) this.scrubTo(e.clientX);
    });
    on(this.dotsEl, 'pointerup', (e) => this.endScrub(e));
    on(this.dotsEl, 'pointercancel', (e) => this.endScrub(e));
    on(this.prevBtn, 'click', () => this.nudge(-1));
    on(this.nextBtn, 'click', () => this.nudge(1));
    on(window, 'resize', () => this.resize());
    this.measure();
    this.syncDom(true);
    this.wake();
  }
  dispose() {
    cancelAnimationFrame(this.rafId);
    this.disposers.forEach((d) => d());
    for (const c of this.cards.values()) c.el.remove();
    this.cards.clear();
  }
  measure() {
    const s = this.host.querySelector('.sizer') as HTMLElement;
    this.W = s.offsetWidth || 360;
    this.H = s.offsetHeight || 420;
  }
  nearShrink = () => (isWide() ? 0.04 : 0.05);
  gapPx = () => (isWide() ? 14 : 10);
  stepPx = () => (this.W * (2 - this.nearShrink())) / 2 + this.gapPx();
  // Signed distance (in cards) from the centre slot. Ring for n >= 3, bounded row for n <= 2.
  cardDelta(index: number, pos: number, n: number) {
    if (n <= 1) return -pos;
    if (n === 2) return index - pos;
    let d = mod(index - pos, n);
    if (d > n / 2) d -= n;
    return d;
  }
  // Whole-card opacity purely from position; reaches 0 before the ring's wrap seam.
  cardOpacity(absD: number, n: number) {
    if (n <= 1) return 1;
    const near = isWide() ? 0.5 : 0.55;
    if (n === 2) return 1 - smoothstep(0, 1, absD) * (1 - near) - smoothstep(1, 1.8, absD) * near * 0.6;
    const fadeEnd = Math.min(2.3, n / 2 - 0.08);
    if (absD <= 1) return 1 - smoothstep(0, 1, absD) * (1 - near);
    return near * (1 - smoothstep(1, fadeEnd, absD));
  }
  cardScale = (absD: number) => 1 - smoothstep(0, 1, absD) * this.nearShrink() - smoothstep(1, 2, absD) * 0.04;
  currentIdx() {
    const n = this.open.length;
    if (!n) return 0;
    if (n <= 2) return clamp(Math.round(this.pos), 0, n - 1);
    return mod(Math.round(this.pos), n);
  }
  targetIdx() {
    const n = this.open.length;
    return n <= 2 ? clamp(Math.round(this.targetPos), 0, Math.max(0, n - 1)) : mod(Math.round(this.targetPos), n);
  }
  currentId() {
    return this.open.length ? this.open[this.currentIdx()] : null;
  }
  goTo(idx: number) {
    const n = this.open.length;
    if (n <= 1 || idx < 0) return;
    if (n === 2) this.targetPos = idx;
    else {
      const base = Math.round(this.targetPos);
      this.targetPos = base + Math.round(this.cardDelta(idx, base, n));
    }
    this.updatePaddles();
    this.wake();
  }
  ensure(id: string) {
    let c = this.cards.get(id);
    if (!c) {
      const el = document.createElement('div');
      el.className = 'ring-card';
      const card = document.createElement('div');
      card.className = 'card';
      el.append(card);
      // A tap on a neighbour brings it to the centre (its own controls are inert until then).
      el.addEventListener(
        'click',
        (e) => {
          if (this.didDrag) {
            e.stopPropagation();
            return;
          }
          if (!el.classList.contains('is-center')) {
            e.stopPropagation();
            this.goTo(this.open.indexOf(id));
          }
        },
        true,
      );
      this.viewport.appendChild(el);
      c = { id, el, x: 0, vx: 0, y: 0, vy: 0, scale: 0.93, vScale: 0, opacity: 0, mode: 'ring' };
      this.cards.set(id, c);
      this.o.onCard(id, card);
    }
    return c;
  }
  syncDom(snap = false) {
    const n = this.open.length;
    this.open.forEach((id, idx) => {
      const c = this.ensure(id);
      if (c.mode !== 'ring') return;
      if (snap) {
        const d = this.cardDelta(idx, this.pos, n);
        const absD = Math.abs(d);
        c.x = d * this.stepPx();
        c.vx = 0;
        c.y = 0;
        c.vy = 0;
        c.scale = this.cardScale(absD);
        c.vScale = 0;
        c.opacity = this.cardOpacity(absD, n);
      }
    });
    // the dots
    this.dotsEl.innerHTML = '';
    if (n > 1)
      this.open.forEach((id, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dot';
        b.dataset.i = String(i);
        b.setAttribute('aria-label', this.o.label(id));
        b.onclick = () => this.goTo(i);
        this.dotsEl.append(b);
      });
    this.updatePaddles();
    this.o.onChange([...this.open], this.currentId());
  }
  updatePaddles() {
    const n = this.open.length;
    const t = Math.round(this.targetPos);
    this.prevBtn.classList.toggle('off', n <= 1 || (n === 2 && t <= 0));
    this.nextBtn.classList.toggle('off', n <= 1 || (n === 2 && t >= 1));
  }
  // Take a card out of the carousel. The others close the gap.
  leave(id: string, mode: 'drop' | 'fade' = 'fade') {
    const c = this.cards.get(id);
    if (!c || c.mode !== 'ring' || !this.open.includes(id)) return false;
    if (mode === 'drop') {
      const capEl = document.getElementById('abgBtn');
      const cap = capEl
        ? capEl.getBoundingClientRect()
        : { left: innerWidth / 2, width: 0, top: innerHeight, height: 0 };
      const st = this.viewport.getBoundingClientRect();
      c.mode = 'dropping';
      c.dur = 0.38;
      c.t = 0;
      c.caught = false;
      c.from = { x: c.x, y: c.y, scale: c.scale, opacity: c.opacity };
      c.to = {
        x: cap.left + cap.width / 2 - (st.left + st.width / 2),
        y: cap.top + cap.height / 2 - (st.top + this.H / 2),
        scale: clamp(62 / this.H, 0.08, 0.2),
      };
      c.el.style.pointerEvents = 'none';
    } else {
      c.mode = 'fading';
      c.t = 0;
      c.from = { x: c.x, y: c.y, scale: c.scale, opacity: c.opacity };
      c.el.style.pointerEvents = 'none';
    }
    c.el.classList.remove('is-center');
    const oldN = this.open.length;
    const idx = this.open.indexOf(id);
    if (oldN === 3) {
      // 3 → 2: keep the left card left and glide the right card into the centre.
      this.open = [this.open[mod(idx - 1, 3)], this.open[mod(idx + 1, 3)]];
      this.pos = this.targetPos = 1;
    } else {
      this.open = this.open.filter((x) => x !== id);
      const nextIdx = this.open.length ? Math.min(idx, this.open.length - 1) : 0;
      this.pos = this.targetPos = nextIdx;
    }
    this.posVel = 0;
    this.syncDom(false);
    this.wake();
    return true;
  }
  // Put a card (back) in and bring it to the centre.
  insert(id: string, at = 0, focus = true) {
    if (this.open.includes(id)) return;
    const old = this.cards.get(id);
    if (old) {
      old.el.remove();
      this.cards.delete(id);
      this.o.onCardGone(id);
    }
    at = clamp(at, 0, this.open.length);
    this.open.splice(at, 0, id);
    const c = this.ensure(id);
    c.y = 24;
    c.scale = 0.94;
    c.opacity = 0;
    if (focus) this.pos = this.targetPos = at;
    this.posVel = 0;
    this.syncDom(false);
    c.x = focus ? 0 : this.cardDelta(at, this.pos, this.open.length) * this.stepPx();
    this.wake();
  }
  // Gone on the server: sinks away
  remove(id: string) {
    if (!this.open.includes(id)) return;
    this.leave(id, 'fade');
  }
  resize() {
    this.measure();
    this.syncDom(true);
    this.wake();
  }
  nudge(dir: number) {
    const n = this.open.length;
    if (n === 1 || (n === 2 && Math.round(this.targetPos) === (dir > 0 ? 1 : 0))) this.posVel += dir * 2.2;
    else if (n === 2) this.targetPos = dir > 0 ? 1 : 0;
    else this.targetPos = Math.round(this.targetPos) + dir;
    this.updatePaddles();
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
    if (!this.dragging) {
      [this.pos, this.posVel] = springStep(this.pos, this.posVel, this.targetPos, 280, 30, dt);
      if (Math.abs(this.targetPos - this.pos) > 0.0008 || Math.abs(this.posVel) > 0.002) moving = true;
      else {
        this.pos = this.targetPos;
        this.posVel = 0;
      }
    } else moving = true;
    const n = this.open.length;
    const step = this.stepPx();
    const centerI = this.currentIdx();
    const centerId = n ? this.open[centerI] : null;
    const prevCenter = this.host.dataset.center;
    for (const [id, c] of this.cards) {
      if (c.mode === 'dropping') {
        c.t! += dt / c.dur!;
        const p = clamp(c.t!, 0, 1);
        const ex = easeInOutCubic(p);
        const ey = p * (0.28 + 0.72 * p);
        c.x = lerp(c.from!.x, c.to!.x, ex);
        c.y = lerp(c.from!.y, c.to!.y, ey);
        c.scale = lerp(c.from!.scale, c.to!.scale, easeInOutCubic(Math.min(1, p * 1.08)));
        c.opacity = c.from!.opacity * (1 - smoothstep(0.62, 1, p));
        if (!c.caught && p > 0.84) {
          c.caught = true;
          this.o.onCaught(id);
        }
        c.el.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.scale})`;
        c.el.style.opacity = String(c.opacity);
        c.el.style.zIndex = '300';
        if (p >= 1) {
          this.o.onCardGone(id);
          c.el.remove();
          this.cards.delete(id);
        } else moving = true;
        continue;
      }
      if (c.mode === 'fading') {
        c.t! += dt / 0.34;
        const p = clamp(c.t!, 0, 1);
        const e = 1 - Math.pow(1 - p, 3);
        c.el.style.transform = `translate3d(${c.x}px, ${(c.from!.y + 18 * e).toFixed(2)}px, 0) scale(${(c.from!.scale * (1 - 0.08 * e)).toFixed(4)})`;
        c.el.style.opacity = String(c.from!.opacity * (1 - smoothstep(0, 1, p)));
        if (p >= 1) {
          this.o.onCardGone(id);
          c.el.remove();
          this.cards.delete(id);
        } else moving = true;
        continue;
      }
      const idx = this.open.indexOf(id);
      if (idx < 0) {
        this.o.onCardGone(id);
        c.el.remove();
        this.cards.delete(id);
        continue;
      }
      const delta = this.cardDelta(idx, this.pos, n);
      const absD = Math.abs(delta);
      const isCenter = id === centerId;
      const tx = delta * step;
      const ty = 0;
      const tScale = this.cardScale(absD);
      const tOpacity = this.cardOpacity(absD, n);
      if (n >= 3 && Math.abs(tx - c.x) > step * n * 0.55) {
        // Wrap across the far seam, where opacity is already 0.
        c.x = tx;
        c.vx = 0;
        c.opacity = Math.min(c.opacity, tOpacity);
      } else if (this.dragging && this.dragMode === 'pan') {
        c.x += (tx - c.x) * Math.min(1, 34 * dt);
        [c.y, c.vy] = springStep(c.y, c.vy, 0, 320, 30, dt);
        c.scale += (tScale - c.scale) * Math.min(1, 26 * dt);
        c.opacity += (tOpacity - c.opacity) * Math.min(1, 28 * dt);
      } else {
        [c.x, c.vx] = springStep(c.x, c.vx, tx, 300, 31, dt);
        [c.y, c.vy] = springStep(c.y, c.vy, ty, 340, 30, dt);
        [c.scale, c.vScale] = springStep(c.scale, c.vScale, tScale, 300, 30, dt);
        c.opacity += (tOpacity - c.opacity) * Math.min(1, 15 * dt);
        if (
          Math.abs(tx - c.x) > 0.3 ||
          Math.abs(c.vx) > 0.6 ||
          Math.abs(ty - c.y) > 0.3 ||
          Math.abs(c.vy) > 0.6 ||
          Math.abs(tScale - c.scale) > 0.0008 ||
          Math.abs(c.vScale) > 0.002 ||
          Math.abs(tOpacity - c.opacity) > 0.004
        )
          moving = true;
        else {
          c.x = tx;
          c.vx = 0;
          c.y = ty;
          c.vy = 0;
          c.scale = tScale;
          c.vScale = 0;
          c.opacity = tOpacity;
        }
      }
      c.el.style.transform = `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${c.scale.toFixed(4)})`;
      c.el.style.opacity = String(clamp(c.opacity, 0, 1));
      c.el.style.zIndex = String(100 - Math.round(absD * 10));
      c.el.style.pointerEvents = c.opacity < 0.12 ? 'none' : '';
      c.el.classList.toggle('is-center', isCenter);
      c.el.style.setProperty('--focus', (1 - smoothstep(0, 0.75, absD)).toFixed(3));
    }
    if ((centerId ?? '') !== prevCenter) {
      this.host.dataset.center = centerId ?? '';
      this.o.onChange([...this.open], centerId);
    }
    const activeI = this.scrubbing ? this.targetIdx() : centerI;
    this.dotsEl.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('active', i === activeI));
    this.rafId = moving ? requestAnimationFrame((t) => this.frame(t)) : 0;
  }
  /* Pointer: sideways = browse. The first few pixels decide the direction; anything that is not sideways is
     left to the browser (it scrolls the timeline in the card, or the page). */
  down(e: PointerEvent) {
    const t = e.target as Element;
    if (!this.open.length || t.closest('.card-cta, input, textarea, .no-drag') || e.button > 0) return;
    this.pid = e.pointerId;
    this.sx = e.clientX;
    this.sy = e.clientY;
    this.vel.reset(e.clientX);
    this.startPos = this.pos;
    this.dragMode = null;
    this.didDrag = false;
  }
  move(e: PointerEvent) {
    if (this.pid !== e.pointerId) return;
    const dx = e.clientX - this.sx;
    const dy = e.clientY - this.sy;
    if (!this.dragMode) {
      if (Math.hypot(dx, dy) < 7) return;
      if (Math.abs(dx) >= Math.abs(dy)) this.dragMode = 'pan';
      else {
        this.pid = null;
        return;
      }
      this.didDrag = true;
      gesture.moved = true;
      this.dragging = true;
      this.viewport.classList.add('dragging');
      this.host.classList.add('is-dragging');
      this.viewport.setPointerCapture?.(this.pid!);
      this.wake();
    }
    this.vel.add(e.clientX);
    const n = this.open.length;
    const step = this.stepPx();
    if (n <= 1) this.pos = -rubberBand(dx, 48) / step;
    else if (n === 2) {
      const raw = this.startPos - dx / step;
      if (raw < 0) this.pos = -rubberBand(-raw * step, 48) / step;
      else if (raw > 1) this.pos = 1 + rubberBand((raw - 1) * step, 48) / step;
      else this.pos = raw;
    } else this.pos = this.startPos - dx / step;
  }
  end(e: PointerEvent) {
    if (this.pid !== e.pointerId) return;
    const m = this.dragMode;
    this.dragging = false;
    this.dragMode = null;
    this.viewport.classList.remove('dragging');
    this.host.classList.remove('is-dragging');
    if (m === 'pan') {
      const n = this.open.length;
      if (n <= 1) {
        this.targetPos = 0;
        this.posVel = 0;
      } else {
        // A fifth of a card or a flick is enough to page; longer drags/flicks can skip several.
        const velCards = (-this.vel.get() * 1000) / this.stepPx();
        const base = Math.round(this.startPos);
        const moved = this.pos - base;
        let target = base;
        if (Math.abs(velCards) > 1.1)
          target = base + Math.sign(velCards) * Math.max(1, Math.round(Math.abs(moved) + Math.abs(velCards) * 0.12));
        else if (Math.abs(moved) > 0.2) target = base + Math.sign(moved) * Math.max(1, Math.round(Math.abs(moved)));
        this.posVel = velCards * 0.4;
        this.targetPos = n === 2 ? clamp(target, 0, 1) : target;
      }
      this.updatePaddles();
    }
    this.wake();
    this.pid = null;
    setTimeout(() => {
      this.didDrag = false;
      gesture.moved = false;
    }, 0);
  }
  // Trackpad: one horizontal swipe = one card (momentum tail ignored).
  wheel(e: WheelEvent) {
    const n = this.open.length;
    if (n <= 1) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    e.preventDefault();
    const now = performance.now();
    window.clearTimeout(this.wheelResetT);
    this.wheelResetT = window.setTimeout(() => (this.wheelAcc = 0), 140);
    if (now < this.wheelLockUntil) return;
    this.wheelAcc += d;
    if (Math.abs(this.wheelAcc) > 42) {
      const dir = this.wheelAcc > 0 ? 1 : -1;
      if (n === 2) {
        const next = clamp(Math.round(this.targetPos) + dir, 0, 1);
        if (next === this.targetPos) this.posVel += dir * 2.4;
        this.targetPos = next;
      } else this.targetPos = Math.round(this.targetPos) + dir;
      this.wheelAcc = 0;
      this.wheelLockUntil = now + 320;
      this.updatePaddles();
      this.wake();
    }
  }
  /* Scrub across the dots: the card under the nearest dot comes to the centre. */
  scrubTo(clientX: number) {
    const dots = [...this.dotsEl.querySelectorAll('.dot')];
    if (!dots.length) return;
    let best = 0,
      bestD = Infinity;
    dots.forEach((d, i) => {
      const r = d.getBoundingClientRect();
      const dist = Math.abs(clientX - (r.left + r.width / 2));
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    });
    if (best !== this.scrubIdx) {
      if (this.scrubIdx !== -1 && navigator.vibrate) navigator.vibrate(4);
      this.scrubIdx = best;
      this.goTo(best);
    }
  }
  scrubDown(e: PointerEvent) {
    if (this.open.length <= 1 || e.button > 0) return;
    e.preventDefault();
    this.scrubbing = true;
    this.scrubPid = e.pointerId;
    this.scrubIdx = this.targetIdx();
    this.dotsEl.setPointerCapture?.(e.pointerId);
    this.dotsEl.classList.add('scrub');
    this.host.classList.add('is-scrubbing');
    this.scrubTo(e.clientX);
  }
  endScrub(e: PointerEvent) {
    if (!this.scrubbing || e.pointerId !== this.scrubPid) return;
    this.scrubbing = false;
    this.scrubPid = null;
    this.scrubIdx = -1;
    this.dotsEl.classList.remove('scrub');
    this.host.classList.remove('is-scrubbing');
    this.wake();
  }
}
