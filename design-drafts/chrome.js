'use strict';
/* Shared chrome for the card prototypes: floating top/bottom bars, account menu,
   Abgegeben sheet/popover, the pull-down commit capsule and the drop-into-dock flight. */
(function () {
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const rubberBand = (x, limit) => (x * limit) / (Math.abs(x) + limit);
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const wideQuery = window.matchMedia('(min-width: 744px)');
  const isWide = () => wideQuery.matches;

  // Damped spring, sub-stepped so stiff springs stay stable at low frame rates.
  function springStep(val, vel, target, k, d, dt) {
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      vel += ((target - val) * k - vel * d) * h;
      val += vel * h;
    }
    return [val, vel];
  }

  const S = (inner, size = 24, extra = '') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;

  const ICONS = {
    back: S('<path d="M14.5 4.75 7.25 12l7.25 7.25"/>', 22, 'stroke-width="2.4"'),
    person: `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.1" r="4.1"/><path d="M4.4 19.3c1.25-3.5 4.2-5.3 7.6-5.3s6.35 1.8 7.6 5.3c.2.55-.2 1.1-.8 1.1H5.2c-.6 0-1-.55-.8-1.1z"/></svg>`,
    check: S('<path d="M4.3 11.8 9.3 16.8 18.8 5.8"/>', 24, 'stroke-width="3"'),
    checkSmall: S('<path d="M5.3 11.6 9.5 15.6 17.3 6.6"/>', 16, 'stroke-width="3"'),
    search: S('<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.25 4.25"/>', 17, 'stroke-width="2.2"'),
    clock: S('<circle cx="12" cy="12" r="8.75"/><path d="M12 7.25V12l3.1 1.9"/>', 15, 'stroke-width="2"'),
    chevUp: S('<path d="M6.5 14.5 12 9l5.5 5.5"/>', 15, 'stroke-width="2.6"'),
    xmark: S('<path d="M7 7l10 10M17 7 7 17"/>', 17, 'stroke-width="2.4"'),
    lock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 10 0v2h.5A2.5 2.5 0 0 1 20 12.5v7A2.5 2.5 0 0 1 17.5 22h-11A2.5 2.5 0 0 1 4 19.5v-7A2.5 2.5 0 0 1 6.5 10H7zm2.6 0h4.8V8a2.4 2.4 0 0 0-4.8 0v2z"/></svg>`,
    steckbrief: S('<rect x="2.75" y="4.75" width="18.5" height="14.5" rx="3.2"/><circle cx="8.6" cy="10.4" r="2.1"/><path d="M5.6 15.9c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14.25 10h4.25M14.25 13.75h2.75"/>', 22, 'stroke-width="1.8"'),
    gear: S('<circle cx="12" cy="12" r="3"/><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>', 21, 'stroke-width="1.8"'),
    logout: S('<path d="M13.5 4.75H7.25a2 2 0 0 0-2 2v10.5a2 2 0 0 0 2 2h6.25"/><path d="M10.75 12h9.5M17 8.5l3.5 3.5-3.5 3.5"/>', 21, 'stroke-width="1.9"'),
    photo: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zm3.5 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM4.5 17.5h15l-4.4-5.5a1 1 0 0 0-1.56 0l-3.1 3.85-1.58-1.9a1 1 0 0 0-1.54 0L4.5 17.5z"/></svg>`,
    quote: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M4.5 5h4.2A2.3 2.3 0 0 1 11 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46H5.2A2.2 2.2 0 0 1 3 11V7.2A2.2 2.2 0 0 1 4.5 5zm10.5 0h4.2A2.3 2.3 0 0 1 21.5 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46h-2.2A2.2 2.2 0 0 1 13.5 11V7.2A2.2 2.2 0 0 1 15 5z"/></svg>`,
    sparkle: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.4c.42 0 .79.26.93.66l1.95 5.66 5.66 1.95a.98.98 0 0 1 0 1.86l-5.66 1.95-1.95 5.66a.98.98 0 0 1-1.86 0l-1.95-5.66-5.66-1.95a.98.98 0 0 1 0-1.86l5.66-1.95 1.95-5.66c.14-.4.51-.66.93-.66z"/></svg>`,
    // The logo: an alarm clock with three ring dashes left in its face (Notan Crescent; AbiZeitBetrug, from
    // Arbeitszeitbetrug). One ink colour, the page's text colour.
    mark: `<svg class="brand-mark" viewBox="7.57 11.38 88.20 89.92" fill="currentColor" aria-hidden="true"><path d="M 68.3 24.7 A 38 38 0 1 1 13.01 49.32 Q 13.47 47.53 15.25 48.04 L 18.85 49.07 Q 20.63 49.58 20.29 51.4 A 27.4 27.4 0 1 0 63.95 33.56 Q 62.44 32.5 63.25 30.83 L 65.85 25.51 Q 66.66 23.85 68.3 24.7 Z"/><path d="M 18.79 36.32 A 38 38 0 0 1 21.41 32.96 Q 22.67 31.6 24 32.89 L 26.31 35.13 Q 27.65 36.41 26.41 37.79 A 27.4 27.4 0 0 0 24.72 40.02 Q 23.74 41.59 22.17 40.61 L 19.34 38.84 Q 17.77 37.86 18.79 36.32 Z"/><path d="M 32.62 24.21 A 38 38 0 0 1 36.51 22.47 Q 38.26 21.86 38.83 23.62 L 39.96 27.11 Q 40.54 28.87 38.76 29.4 A 27.4 27.4 0 0 0 36.19 30.4 Q 34.53 31.21 33.61 29.61 L 31.93 26.69 Q 31 25.09 32.62 24.21 Z"/><path d="M 50.52 20 A 38 38 0 0 1 54.77 20.3 Q 56.6 20.58 56.28 22.4 L 55.42 27.28 Q 55.1 29.1 53.3 28.64 A 27.4 27.4 0 0 0 50.8 28.21 Q 48.95 28.04 48.89 26.2 L 48.74 21.87 Q 48.67 20.02 50.52 20 Z"/><path d="M 11.81 33.65 L 32.65 16.16 Q 34.34 14.75 32.71 12.81 C 30.18 10.79 23.1 12.17 16.32 17.86 C 9.54 23.55 6.95 30.29 8.5 33.12 Q 10.13 35.06 11.81 33.65 Z"/><path d="M 69.36 16.64 L 90.66 37.21 Q 92.24 38.73 94 36.91 C 96.9 32.93 94.78 25.34 87.93 18.72 C 81.08 12.11 73.42 10.26 69.54 13.3 Q 67.78 15.12 69.36 16.64 Z"/><path d="M 24.72 80.64 L 33.11 87.43 L 21.16 99.39 Q 19.74 100.8 17.74 100.8 L 12.94 100.8 Q 10.94 100.8 12.07 99.15 Z"/><path d="M 65.95 88.19 L 76.21 79.88 L 89.14 99.14 Q 90.26 100.8 88.26 100.8 L 81.06 100.8 Q 79.06 100.8 77.62 99.41 Z"/><path d="M 50.94 54.73 L 36.7 51.79 A 2.3 2.3 0 0 0 35.43 56.21 L 49.06 61.27 A 3.4 3.4 0 0 0 50.94 54.73 Z"/><path d="M 53.06 59.49 L 60.74 40.32 A 1.9 1.9 0 0 0 57.32 38.65 L 46.94 56.51 A 3.4 3.4 0 0 0 53.06 59.49 Z"/></svg>`,
    plus: S('<path d="M12 5.25v13.5M5.25 12h13.5"/>', 18, 'stroke-width="2.6"'),
    ticket: S('<path d="M7.25 3.75h6.9l4.6 4.6v10.9a1.75 1.75 0 0 1-1.75 1.75H7.25A1.75 1.75 0 0 1 5.5 19.25V5.5a1.75 1.75 0 0 1 1.75-1.75z"/><path d="M14 4v4.5h4.5M8.75 12.75h6.5M8.75 16.25h4.25"/>', 21, 'stroke-width="1.8"'),
    poll: S('<path d="M6.5 19.25v-6M12 19.25V4.75M17.5 19.25v-9.5"/>', 21, 'stroke-width="2.4"'),
    folder: S('<path d="M3.75 7.25c0-.97.78-1.75 1.75-1.75h3.9l2.1 2.1h7a1.75 1.75 0 0 1 1.75 1.75v8.4a1.75 1.75 0 0 1-1.75 1.75h-13a1.75 1.75 0 0 1-1.75-1.75z"/>', 21, 'stroke-width="1.8"'),
    bulb: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a6.8 6.8 0 0 0-4.1 12.22c.68.52 1.1 1.32 1.1 2.18v.35A1.25 1.25 0 0 0 10.25 18.5h3.5A1.25 1.25 0 0 0 15 17.25v-.35c0-.86.42-1.66 1.1-2.18A6.8 6.8 0 0 0 12 2.5zM9.6 20a.9.9 0 0 0 0 1.8h4.8a.9.9 0 1 0 0-1.8H9.6z"/></svg>`,
  };

  /* ─────────────────────────── Pull-down commit capsule ───────────────────────────
     Lives in the gap a pulled card leaves behind. Below the threshold it scales up
     uniformly (fixed aspect) so it reaches exactly 100% card width at the threshold;
     past the threshold the width stays locked and it only grows taller. */
  class CommitPill {
    constructor(el) {
      this.el = el;
      this.el.innerHTML = `<span class="pill-knob">${ICONS.check}</span>`;
      this.icon = el.firstElementChild;
      this.armed = false;
      this.w = 0; this.vw = 0;
      this.pop = 0; this.vpop = 0;
      this.completing = false;
      this.fade = 1;
      this.last = null;
      this.revealFrom = null; // e.g. 0.35: stay invisible for the first 35% of the pull
    }
    setArmed(a) {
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
      this.w = 0; this.vw = 0; this.pop = 0; this.vpop = 0;
      this.last = null;
      this.el.style.opacity = '0';
    }
    draw(w, h, r, opacity, extraScale) {
      const s = this.el.style;
      s.width = w.toFixed(2) + 'px';
      s.height = h.toFixed(2) + 'px';
      s.borderRadius = Math.min(h / 2, r).toFixed(2) + 'px';
      s.transform = `translate3d(${(-w / 2).toFixed(2)}px, ${this.m}px, 0) scale(${extraScale})`;
      s.opacity = String(clamp(opacity, 0, 1));
    }
    // pull: how far the card currently sits below its resting slot.
    // The well lives inside the card's resting footprint, inset by M on every side,
    // so its corners are concentric with the card (radius R − M) and it is W − 2M wide.
    step(pull, W, R, ARM, M, dt) {
      W -= 2 * M;
      R -= M;
      this.m = M;
      if (this.completing) {
        this.fade -= dt / 0.16;
        const f = this.last;
        if (this.fade <= 0) { this.reset(); return false; }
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
      this.icon.style.transform = `scale(${iconScale.toFixed(3)})`;
      this.icon.style.opacity = String(smoothstep(18, 34, h));
      this.draw(w, h, R, op, 1);
      this.last = { w, h, r: R, op };
      return (
        Math.abs(geomW - this.w) > 0.25 || Math.abs(this.vw) > 0.5 ||
        Math.abs(this.pop) > 0.002 || Math.abs(this.vpop) > 0.02
      );
    }
  }

  /* ─────────────────────────── Drop into the dock capsule ─────────────────────────── */
  const Drop = {
    // Offset from a card's resting centre (inside `host`) to the centre of the Abgegeben capsule.
    target(host, H) {
      const cap = $('abgBtn').getBoundingClientRect();
      const st = host.getBoundingClientRect();
      return {
        x: cap.left + cap.width / 2 - (st.left + st.width / 2),
        y: cap.top + cap.height / 2 - (st.top + H / 2),
        scale: clamp(62 / H, 0.08, 0.2),
      };
    },
    start(c, host, H) {
      c.mode = 'dropping';
      c.t = 0;
      // A theme may hold the card in place for a beat (e.g. to let a stamp land).
      const hold = (window.Theme && Theme.onDrop && Theme.onDrop(c.el, c.id)) || 0;
      c.dur = 0.38;
      c.caught = false;
      c.t = -hold / c.dur;
      c.from = { x: c.x, y: c.y, scale: c.scale, rot: c.rot || 0, opacity: c.opacity };
      c.to = Drop.target(host, H);
      c.el.style.pointerEvents = 'none';
    },
    step(c, dt) {
      c.t += dt / c.dur;
      const p = clamp(c.t, 0, 1);
      const ex = easeInOutCubic(p);
      const ey = p * (0.28 + 0.72 * p); // starts moving immediately, accelerates into the dock
      c.x = lerp(c.from.x, c.to.x, ex);
      c.y = lerp(c.from.y, c.to.y, ey);
      c.scale = lerp(c.from.scale, c.to.scale, easeInOutCubic(Math.min(1, p * 1.08)));
      c.rot = lerp(c.from.rot, 0, ex);
      c.opacity = c.from.opacity * (1 - smoothstep(0.62, 1, p));
      if (!c.caught && p > 0.84) { c.caught = true; UI.bounce(c.id); }
      return p >= 1;
    },
  };

  /* ─────────────────────────── Chrome (bars, menu, panel) ─────────────────────────── */
  let opts = null;
  let pendingCapsule = null;
  const RING_C = 2 * Math.PI * 14.5;

  // Links from the account menu keep a student account a student account (see page.js).
  function acctLink(path) {
    let konto = null;
    try { konto = sessionStorage.getItem('abz-konto'); } catch (e) { /* no storage: plain link */ }
    return konto === 'schueler' ? `${path}?konto=schueler` : path;
  }
  function mount(o) {
    opts = o;
    // The bottom bar belongs to the home page: other pages pass dock: false (and pages pushed over the home
    // page hide it, see .has-pushed in ios.css)
    if (o.dock === false) document.documentElement.classList.add('no-dock');
    const top = document.createElement('div');
    // Home: the logo at the left edge of the screen; for the team the mode toggle at the right edge and,
    // in the middle, the heading of the section you have scrolled past. Where those would run into the
    // content column (phones, small tablets), the team gets a tab bar instead and students keep the logo.
    top.className = `top-chrome${o.brand ? ' home' : ''}${o.modes ? ' team' : ''}`;
    top.id = 'topChrome';
    top.innerHTML = `
      <div class="top-row">
        ${o.backHref ? `<a class="back-btn glass" href="${o.backHref}" aria-label="Zurück">${ICONS.back}</a>` : ''}
        ${o.brand
          ? `<span class="brand">${ICONS.mark}<span class="brand-word">AbiZeit<span>Betrug</span></span></span>
             <span class="inline-title sec-title" id="secTitle" aria-hidden="true"></span>`
          : `<span class="inline-title">${o.title}</span>`}
        ${o.modes ? `<label class="mode-sw" id="modeSw">
          <span class="mode-name" id="modeName" aria-hidden="true"></span>
          <button type="button" class="sw" role="switch" id="modeSwitch" aria-label="${o.modes[1].label}" aria-checked="${o.mode === o.modes[1].id}"></button>
        </label>
        <div class="mode-seg glass" role="tablist" aria-label="Bereich" id="modeSeg">
          ${o.modes.map((m) => `<button type="button" role="tab" data-mode="${m.id}">${m.label}</button>`).join('')}
        </div>` : ''}
      </div>`;
    document.body.prepend(top);
    wireLogo(top.querySelector('.brand'));
    top.prepend(edgeLayer('edge-top'));
    top.prepend(edgeLayer('edge-top edge-status'));

    const edge = document.createElement('div');
    edge.className = 'edge-bottom';
    const dock = document.createElement('nav');
    dock.className = 'dock';
    dock.setAttribute('aria-label', 'Leiste');
    dock.innerHTML = `
      <div class="dock-row${o.capsule === 'none' ? ' solo' : ''}">${o.capsule === 'none' ? '' : o.capsule === 'suche' ? `
        <label class="dock-capsule cap-search" id="abgBtn">${ICONS.search}<input type="search" id="dockSearch" placeholder="${o.searchPlaceholder || 'Suchen'}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="${o.searchPlaceholder || 'Suchen'}" /></label>` : `
        <button class="dock-capsule" id="abgBtn" type="button" aria-haspopup="dialog" aria-expanded="false">
          <span class="ring" id="ring">
            <svg class="ring-svg" viewBox="0 0 36 36" fill="none">
              <circle class="ring-track" cx="18" cy="18" r="14.5" stroke-width="3.5"/>
              <circle class="ring-fill" id="ringFill" cx="18" cy="18" r="14.5" stroke-width="3.5" stroke-linecap="round"
                stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}"/>
            </svg>
            <span class="ring-disc"></span>
            <span class="ring-check">${ICONS.checkSmall}</span>
          </span>
          <span class="cap-text">
            <span class="cap-title">Abgegeben</span>
            <span class="cap-sub" id="capSub">–</span>
          </span>
          <span class="cap-chev">${ICONS.chevUp}</span>
        </button>`}
        <div class="menu-anchor">
          <button class="dock-circle" id="accountBtn" type="button" aria-label="Konto" aria-haspopup="menu">
            ${ICONS.person}<span class="badge-dot" id="badgeDot"></span>
          </button>
          <div class="menu" id="accountMenu" role="menu">
            <a class="menu-item" id="steckbriefItem" role="menuitem" href="${acctLink('./steckbrief.html')}">
              <span class="mi-icon">${ICONS.steckbrief}</span><span class="mi-label">Steckbrief</span><span class="mi-badge" id="steckbriefBadge">Offen</span>
            </a>
            <a class="menu-item" role="menuitem" href="${acctLink('./einstellungen.html')}">
              <span class="mi-icon">${ICONS.gear}</span><span class="mi-label">Einstellungen</span>
            </a>
            <div class="menu-sep"></div>
            <button class="menu-item destructive" type="button" role="menuitem" data-logout>
              <span class="mi-icon">${ICONS.logout}</span><span class="mi-label">Abmelden</span>
            </button>
          </div>
        </div>
      </div>`;
    edge.style.webkitMaskImage = edge.style.maskImage = `url(${easedTint({ maxAlpha: 0.9, reverse: true })})`;

    // Everything that floats (bar, account menu, Abgegeben) lives on one layer with one shared shadow,
    // so a menu never casts a shadow onto the bar it comes out of. The scrim sits underneath that layer.
    const layer = document.createElement('div');
    layer.className = 'float-layer';
    const scrimRoot = document.createElement('div');
    scrimRoot.className = 'scrim-root';
    scrimRoot.id = 'scrimRoot';
    scrimRoot.innerHTML = '<div class="scrim" id="scrim"></div>';
    document.body.append(edge, scrimRoot, layer);
    layer.append(dock);

    const panelRoot = document.createElement('div');
    panelRoot.className = 'panel-root';
    panelRoot.id = 'panelRoot';
    panelRoot.innerHTML = `
      <section class="panel" id="panel" role="dialog" aria-modal="true" aria-labelledby="panelTitle">
        <div id="panelGrip">
          <div class="grabber"></div>
          <div class="panel-head">
            <h2 class="panel-title" id="panelTitle">Abgegeben</h2>
            <button class="panel-close" id="panelClose" type="button" aria-label="Schließen">${ICONS.xmark}</button>
          </div>
        </div>
        <div class="panel-body" id="panelBody"></div>
      </section>`;
    layer.append(panelRoot);

    // "Ändern": the submitted poll opens as a card of its own above everything (it never goes back into
    // the stack: a submitted answer can be changed, but not un-submitted).
    const editRoot = document.createElement('div');
    editRoot.className = 'edit-root';
    editRoot.id = 'editRoot';
    editRoot.innerHTML = '<div class="edit-scrim" id="editScrim"></div><div class="edit-host" id="editHost" role="dialog" aria-modal="true"></div>';
    document.body.append(editRoot);

    if (o.modes) {
      // Two controls for one choice: the toggle (wide; off = Schüler, on = Redaktion, the current mode
      // written next to it) and the tab bar (narrow). Both always show the same mode.
      const sw = $('modeSwitch');
      const name = $('modeName');
      const seg = $('modeSeg');
      let current = o.mode;
      const mark = (id, animate) => {
        current = id;
        sw.setAttribute('aria-checked', String(id === o.modes[1].id));
        name.textContent = o.modes.find((m) => m.id === id).label;
        seg.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === id)));
        if (animate) name.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      };
      const go = (id) => { if (id === current) return; mark(id, true); o.onMode(id); };
      mark(o.mode, false);
      sw.addEventListener('click', () => go(current === o.modes[1].id ? o.modes[0].id : o.modes[1].id));
      seg.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) go(b.dataset.mode); });
    }
    if (window.Theme && Theme.mount) Theme.mount();
    wireTop();
    wireDock();
    wirePanel();
    wireEditor();
  }

  // Scroll-edge fades: a solid page-coloured layer shaped by an alpha mask that is rendered once to a tall
  // 1px-wide PNG. Solid colour + image mask keeps flat areas exact (CSS gradients get dithered, and a
  // tinted image drifts by a level when scaled). Curve: smootherstep, so the fade has no visible start or end.
  const smootherstep = (x) => x * x * x * (x * (6 * x - 15) + 10);
  function easedTint({ opaqueUntil = 0, maxAlpha = 1, reverse = false } = {}) {
    const H = 512;
    const c = document.createElement('canvas');
    c.width = 1; c.height = H;
    const g = c.getContext('2d');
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
  const edgeTint = () => easedTint({ opaqueUntil: 0.12 });

  // Hand-drawn line art, in ink. Every stroke is a filled shape, not a line: it swells and tapers like a pen
  // (heavier near the start, thinning out at the end) and wanders a little off its path. Plain vectors, so
  // they stay crisp at any size, and overlapping strokes of one colour never darken each other. One red
  // detail per doodle. When a doodle appears its strokes are drawn on one after the other (drawOn: each
  // shape grows along its path; --d / delay staggers them); dotted trails fade in.
  const SVGNS = 'http://www.w3.org/2000/svg';
  let measurer = null;
  function pathEl(dd) {
    if (!measurer) {
      const s = document.createElementNS(SVGNS, 'svg');
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      measurer = document.createElementNS(SVGNS, 'path');
      s.appendChild(measurer);
      (document.body || document.documentElement).appendChild(s);
    }
    measurer.setAttribute('d', dd);
    return measurer;
  }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // A slow, smooth wobble between -1 and 1 (three sine waves with random phases)
  function wave(r) {
    const a = [r() * 6.28, r() * 6.28, r() * 6.28];
    return (t) => 0.6 * Math.sin(t * 5.1 + a[0]) + 0.3 * Math.sin(t * 11.3 + a[1]) + 0.1 * Math.sin(t * 23 + a[2]);
  }
  // One pen stroke along a single subpath: centre, half width and direction every ~0.7 units
  // One pen for every doodle, in screen pixels, whatever its size: a doodle is drawn at the size it is shown
  // (scale), never stretched afterwards, so a big arrow is not drawn with a fatter pen.
  const PEN = 2.6;
  function inkSamples(dd, w, r, k = 1) {
    const p = pathEl(dd);
    const L = p.getTotalLength() * k;
    const n = Math.max(6, Math.ceil(L / 0.7));
    const raw = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength((i / n) * (L / k)); raw.push([q.x * k, q.y * k]); }
    const drift = wave(r), swell = wave(r), amp = Math.min(0.28 * w, 0.2 + 0.015 * L);
    return raw.map(([x, y], i) => {
      const a = raw[Math.max(0, i - 1)], b = raw[Math.min(n, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const t = i / n;
      const press = (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.08))) * (1 - 0.3 * t) * (1 + 0.12 * swell(t));
      const off = amp * drift(t);
      return { x: x - dy * off, y: y + dx * off, h: (w * press) / 2, dx, dy };
    });
  }
  // The filled outline of samples 0..k: along one side, round end, back along the other side, round start
  function inkOutline(S, k) {
    const out = [];
    for (let i = 0; i <= k; i++) { const s = S[i]; out.push([s.x - s.dy * s.h, s.y + s.dx * s.h]); }
    const e = S[k];
    for (let j = 1; j < 8; j++) {
      const a = (Math.PI * j) / 8;
      out.push([e.x + e.h * (Math.cos(a) * -e.dy + Math.sin(a) * e.dx), e.y + e.h * (Math.cos(a) * e.dx + Math.sin(a) * e.dy)]);
    }
    for (let i = k; i >= 0; i--) { const s = S[i]; out.push([s.x + s.dy * s.h, s.y - s.dx * s.h]); }
    const b = S[0];
    for (let j = 1; j < 8; j++) {
      const a = (Math.PI * j) / 8;
      out.push([b.x + b.h * (Math.cos(a) * b.dy - Math.sin(a) * b.dx), b.y + b.h * (Math.cos(a) * -b.dx - Math.sin(a) * b.dy)]);
    }
    return `M${out.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
  }
  // Draw the strokes on once they are on the page (the markup carries the finished shapes, so a doodle
  // that is never animated still shows complete).
  const INK = new Map();
  let inkN = 0;
  const STROKE_MS = 650;
  function drawOn(ids, tries = 0, ms = STROKE_MS) {
    const els = ids.map((id) => document.getElementById(id));
    if (els.some((e) => !e)) {
      if (tries < 30) requestAnimationFrame(() => drawOn(ids, tries + 1, ms));
      else ids.forEach((id) => INK.delete(id));
      return;
    }
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { ids.forEach((id) => INK.delete(id)); return; }
    els.forEach((el) => el.setAttribute('d', ''));
    const t0 = performance.now();
    const step = (now) => {
      let busy = false;
      ids.forEach((id, i) => {
        const k = INK.get(id);
        const p = Math.min(1, Math.max(0, (now - t0 - k.delay) / ms));
        if (p < 1) busy = true;
        const n = k.S.length - 1;
        els[i].setAttribute('d', p <= 0 ? '' : inkOutline(k.S, Math.max(1, Math.round((1 - Math.pow(1 - p, 3)) * n))));
      });
      if (busy) requestAnimationFrame(step); else ids.forEach((id) => INK.delete(id));
    };
    requestAnimationFrame(step);
  }
  // strokes: [d, delay ms, red?] (a d with several M parts becomes several strokes); trails: [d, delay ms];
  // ms: how long one stroke takes to draw; instant: no drawing on (shown complete at once)
  // box: the drawing's own units; scale: how many screen pixels one unit is (the svg is box × scale big)
  function doodle({ box: [W0, H0], scale = 1, strokes, trails = [], label = '', salt = 0, ms = STROKE_MS, instant = false, cls = '' }) {
    const w = PEN, k = scale, W = +(W0 * k).toFixed(1), H = +(H0 * k).toFixed(1);
    let inner = '';
    trails.forEach(([dd, delay]) => {
      const r = rng(hash(dd) + salt), p = pathEl(dd), L = p.getTotalLength();
      let dots = '';
      for (let s = 2; s < L; s += 7 / k) {
        const q = p.getPointAtLength(s);
        dots += `<circle cx="${(q.x * k + r() - 0.5).toFixed(2)}" cy="${(q.y * k + r() - 0.5).toFixed(2)}" r="${(w * 0.5 + r() * 0.35).toFixed(2)}"/>`;
      }
      inner += `<g class="trail" style="--d:${delay}ms">${dots}</g>`;
    });
    const ids = [];
    strokes.forEach(([dd, delay, acc]) => {
      dd.split(/(?=M)/).map((x) => x.trim()).filter(Boolean).forEach((sub, j) => {
        const S = inkSamples(sub, w, rng(hash(sub) + salt), k);
        const id = `ink${++inkN}`;
        if (!instant) { INK.set(id, { S, delay: delay + j * 140 }); ids.push(id); }
        inner += `<path id="${id}" class="ink${acc ? ' acc' : ''}" d="${inkOutline(S, S.length - 1)}"/>`;
      });
    });
    if (ids.length) requestAnimationFrame(() => drawOn(ids, 0, ms));
    return `<svg class="doodle${cls ? ' ' + cls : ''}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${inner}</svg>`;
  }
  const DOODLES = {
    // A swipe hint beside the stack: leaves the card rising a little, arcs over and drops steeply outwards
    // (the left one; the right one is mirrored and drawn with another hand, salt).
    arrow: (salt = 0, size = 26) => doodle({ box: [30, 32], scale: size / 30, salt, strokes: [
      ['M28 12 C 19 8.5, 11 19, 7.5 28', 300],
      ['M7.5 28 L12.9 24.4', 760],
      ['M7.5 28 L6.6 21.6', 880],
    ] }),
    // All polls handed in: a paper plane flying off, its loop dotted behind it, a cloud and two sparkles.
    plane: () => doodle({ box: [168, 126], label: 'Papierflieger',
      trails: [['M14 104 C 34 112, 52 92, 44 78 C 36 64, 18 80, 32 90 C 48 101, 66 76, 76 62', 0]],
      strokes: [
        ['M138 24 L80 48 L100 56 Z', 250],
        ['M100 56 L106 76 L138 24', 650],
        ['M100 56 L112 54', 950],
        ['M110 104 c -1 -7 8 -10 12 -5 c 2 -7 13 -7 14 1 c 7 -1 9 8 2 9 l -24 0 c -5 0 -7 -4 -4 -5', 1050],
        ['M150 50 l0 10 M145 55 l10 0', 1350, true],
        ['M58 22 l0 7 M54.5 25.5 l7 0', 1550, true],
      ] }),
    // Nothing to do: a mug having a nap, steam curling up into z's. Tapped, it wakes up for a moment.
    mug: ({ awake = false, instant = false } = {}) => doodle({ box: [168, 126], instant, label: awake ? 'Wache Tasse' : 'Schlafende Tasse',
      strokes: [
        ['M56 58 L104 58 L102 88 C 101 99, 92 104, 80 104 C 68 104, 59 99, 58 88 Z', 200],
        ['M103 66 C 114 63, 119 70, 117 77 C 115 84, 108 86, 102 83', 600],
        ['M42 110 C 62 115, 100 115, 122 109', 800],
        ...(awake ? [
          ['M73.5 75 l0.2 0.4 M88.5 75 l0.2 0.4', 0],
          ['M78 85 c 0 -3 6 -3 6 0 c 0 3 -6 3 -6 0', 0, true],
          ['M72 50 c -2 -6 2 -10 0 -17', 0],
          ['M86 48 c -2 -6 2 -10 0 -17 c -2 -5 2 -8 0 -13', 0],
          ['M118 30 l1 8 M120.5 44 l0 0.5', 0, true],
        ] : [
          ['M70 76 q 3.5 3.5 7 0 M85 76 q 3.5 3.5 7 0', 1000],
          ['M76.5 86 q 4.5 3.5 9 0', 1250, true],
          ['M72 50 c -5 -6 4 -10 -1 -17', 1350],
          ['M86 48 c -5 -6 4 -10 -1 -17 c -4 -5 3 -8 0 -13', 1450],
          ['M112 34 l9 0 l-9 10 l9 0', 1650],
          ['M128 18 l7 0 l-7 8 l7 0', 1800],
        ]),
      ] }),
    // Nothing found: a magnifying glass with a question mark in it
    search: () => doodle({ box: [120, 84], scale: 0.87, label: 'Lupe',
      strokes: [
        ['M58 38 C 58 28, 50 21, 41 21 C 31 21, 24 29, 24 38 C 24 48, 32 55, 41 55 C 51 55, 58 47, 58 38', 150],
        ['M54 51 L70 67', 600],
        ['M35 33 C 35 27, 46 26, 46 32 C 46 36, 41 36, 41 41 M41 46.5 l0.2 0.5', 850, true],
        ['M78 26 l7 -4 M80 36 l8 0', 1150],
      ] }),
    // Nothing here yet: an empty frame hanging a little crooked on its nail, a cobweb in the corner
    frame: () => doodle({ box: [120, 84], scale: 0.87, label: 'Leerer Rahmen',
      strokes: [
        ['M60 8 L38 28 M60 8 L82 26', 150],
        ['M30 30 L88 26 L91 72 L33 76 Z', 450],
        ['M37 36 L82 33 L84 66 L39 69 Z', 850],
        ['M82 33 C 78 38, 74 39, 70 37.5 M84 42 C 79 41, 76 38, 74 34', 1200],
        ['M59.5 7.5 l0.5 0.5', 1350, true],
      ] }),
    // Nothing written yet: a pencil having a nap
    pencil: () => doodle({ box: [120, 84], scale: 0.87, label: 'Schlafender Bleistift',
      strokes: [
        ['M24 62 L78 38 M28 71 L82 47', 150],
        ['M78 38 L94 39 L82 47', 550],
        ['M24 62 L19 65 C 17 67, 20 74, 23 73 L28 71', 800],
        ['M90.5 38.8 L94 39 L91.3 41.5', 1000, true],
        ['M92 16 l7 0 l-7 8 l7 0 M104 6 l5 0 l-5 6 l5 0', 1200],
      ] }),
    // The photo drop zone (Sammeln): a photo going up. Shown complete (no drawing on: lists re-render).
    upload: () => doodle({ box: [64, 44], instant: true, strokes: [
      ['M9 14 L39 10 L42 36 L12 40 Z', 0],
      ['M14 34 L22 25 L28 31 L32 27 L38 33', 0],
      ['M32 17 l0.3 0.4', 0, true],
      ['M53 37 L53 11', 0, true], ['M53 11 L47.5 17', 0, true], ['M53 11 L58.5 17', 0, true],
    ] }),
    // A pick on a poll: a cross in the circle, as on a paper ballot
    cross: (salt = 0) => doodle({ box: [32, 32], salt, ms: 170, strokes: [['M5 5.5 L27 26.5', 0], ['M26.6 5 L5.6 27', 90]] }),
    // A small paper plane (it takes off from the button that hands something in)
    planeSmall: () => doodle({ box: [28, 28], instant: true, strokes: [
      ['M26 3 L2 13.6 L10.2 17.2 Z', 0], ['M10.2 17.2 L12.7 26 L26 3', 0], ['M10.2 17.2 L15 16.3', 0],
    ] }),
    // A short red pen line under a section heading, W wide
    underline: (W, salt) => doodle({ box: [W, 12], salt, ms: 420, strokes: [
      [`M2 6.5 C ${(W * 0.3).toFixed(1)} 4, ${(W * 0.62).toFixed(1)} 8.5, ${W - 3} 5`, 120, true],
      [`M${(W * 0.5).toFixed(1)} 9.5 C ${(W * 0.66).toFixed(1)} 8.2, ${(W * 0.82).toFixed(1)} 9, ${(W * 0.95).toFixed(1)} 8`, 420, true],
    ] }),
  };

  // A doodle above a short line of text, for lists with nothing in them (or nothing found)
  const emptyNote = (kind, text) => `<div class="doodle-note">${DOODLES[kind]()}<p>${text}</p></div>`;

  // Handing something in: a small paper plane takes off from the button, quick and quiet
  function flyPlane(from) {
    if (!from || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const r = from.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly-plane';
    el.innerHTML = DOODLES.planeSmall();
    el.style.left = `${r.left + r.width / 2 - 14}px`;
    el.style.top = `${r.top + r.height / 2 - 14}px`;
    document.body.append(el);
    el.animate([
      { transform: 'translate(0, 0) rotate(4deg) scale(0.5)', opacity: 0 },
      { transform: 'translate(8px, -20px) rotate(-4deg) scale(1)', opacity: 1, offset: 0.2 },
      { transform: 'translate(64px, -84px) rotate(-12deg) scale(0.9)', opacity: 0.9, offset: 0.7 },
      { transform: 'translate(112px, -140px) rotate(-18deg) scale(0.75)', opacity: 0 },
    ], { duration: 900, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' }).onfinish = () => el.remove();
  }

  // Easter egg: when the last card is done, a little ink confetti around the reward doodle
  function confetti(host) {
    if (!host) return;
    const r = rng((Math.random() * 1e9) | 0);
    const strokes = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + r() * 0.4;
      const rad = 70 + r() * 30;
      const x = 120 + Math.cos(a) * rad * 1.25, y = 85 + Math.sin(a) * rad * 0.75;
      const kind = i % 3;
      const dd = kind === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)} q 3 -4 6 0 t 6 0`
        : kind === 1 ? `M${(x - 3).toFixed(1)} ${(y - 3).toFixed(1)} l6 6 M${(x + 3).toFixed(1)} ${(y - 3).toFixed(1)} l-6 6`
        : `M${x.toFixed(1)} ${y.toFixed(1)} l0.3 0.4`;
      strokes.push([dd, 40 * i, i % 2 === 0]);
    }
    const el = document.createElement('div');
    el.className = 'ink-confetti';
    el.innerHTML = doodle({ box: [240, 170], ms: 240, strokes });
    host.append(el);
  }

  // Magazin: a short red pen line under each section heading, drawn
  // on when it first comes into view, a little different every time. A heading whose text changes gets a
  // new one.
  function wireScribbles() {
    if (!window.IntersectionObserver || !window.MutationObserver) return;
    let rt = null;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => document.querySelectorAll('.section-title').forEach((h) => {
        const s = h.querySelector('.scribble');
        if (s && Math.round(h.getBoundingClientRect().width) !== h._scribbleW) { s.remove(); scribble(h); }
      }), 160);
    });
    const watching = new WeakSet();
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      watching.delete(en.target);
      scribble(en.target);
    }), { rootMargin: '0px 0px -10% 0px' });
    let t = null;
    const scan = () => {
      if (!document.documentElement.classList.contains('t-magazin')) return;
      document.querySelectorAll('.section-title').forEach((h) => {
        if (h.querySelector('.scribble') || watching.has(h)) return;
        watching.add(h);
        io.observe(h);
      });
    };
    // New content, and panes shown or hidden (the two modes of the home page)
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 60); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    scan();
  }
  // A heading on two lines is balanced (text-wrap: balance, so the second line is never a stub) and the line
  // goes under its last line, as wide as the heading's words; when the width changes it is drawn again.
  function scribble(h) {
    if (h.querySelector('.scribble') || !h.firstChild) return;
    const range = document.createRange();
    range.selectNodeContents(h);
    const rr = range.getBoundingClientRect(), hr = h.getBoundingClientRect();
    if (!rr.width) return;
    h._scribbleW = Math.round(hr.width);
    const W = Math.round(rr.width + 6);
    const s = document.createElement('span');
    s.className = 'scribble';
    s.setAttribute('aria-hidden', 'true');
    s.style.left = `${(rr.left - hr.left - 3).toFixed(1)}px`;
    s.innerHTML = DOODLES.underline(W, (Math.random() * 1e9) | 0);
    h.append(s);
  }

  // Easter egg: tap the logo and it wobbles, with a few pen sparkles; tap it five times quickly and it spins
  function wireLogo(brand) {
    const mark = brand && brand.querySelector('.brand-mark');
    if (!mark) return;
    let taps = [];
    brand.addEventListener('click', () => {
      const now = Date.now();
      taps = taps.filter((x) => now - x < 1600).concat(now);
      const spin = taps.length >= 5;
      if (spin) taps = [];
      mark.animate(spin
        ? [{ transform: 'rotate(0)' }, { transform: 'rotate(-20deg) scale(0.9)', offset: 0.15 }, { transform: 'rotate(380deg) scale(1.1)', offset: 0.8 }, { transform: 'rotate(360deg)' }]
        : [{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg)' }, { transform: 'rotate(9deg)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(2deg)' }, { transform: 'rotate(0)' }],
        { duration: spin ? 900 : 560, easing: 'ease-out' });
      const sp = document.createElement('span');
      sp.className = 'logo-sparkle';
      sp.innerHTML = doodle({ box: [24, 24], ms: 160, salt: now & 0xffff, strokes: [
        ['M12 6 L12 1.5', 0, true], ['M16.5 9 L21 6', 70, true], ['M17.5 14.5 L22.5 15', 140, true],
      ] });
      brand.append(sp);
      sp.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 1100 }).onfinish = () => sp.remove();
    });
  }



  // One scroll edge, the same everywhere: the page header, the dock panel's header, and the top and bottom of
  // every scroll area in a card or sheet. Ten backdrop-blur layers that get stronger towards the edge, plus a
  // tint in the colour of the surface behind (--edge-bg) shaped by the eased mask above. A bottom edge is the
  // same layer flipped.
  let tintURL = '';
  function edgeLayer(cls) {
    const e = document.createElement('div');
    e.className = `edge ${cls}`;
    e.innerHTML = `<div class="pblur">${'<i></i>'.repeat(10)}</div><div class="edge-tint"></div>`;
    tintURL = tintURL || edgeTint();
    const t = e.lastChild;
    t.style.webkitMaskImage = t.style.maskImage = `url(${tintURL})`;
    return e;
  }

  // The heading of the section you are in: the last visible section heading that has scrolled under the bar.
  function passedHeading() {
    let last = null;
    document.querySelectorAll('main .section-title').forEach((h) => {
      if (h.offsetParent && h.getBoundingClientRect().bottom < 62) last = h;
    });
    return last ? last.textContent : '';
  }
  function wireTop() {
    const top = $('topChrome');
    const title = document.querySelector('.large-title');
    const edge = top.querySelector('.edge-top:not(.edge-status)');
    const sec = $('secTitle');
    const bareItems = [...top.querySelectorAll('.top-row > :is(.brand, .mode-sw, .mode-seg)')];
    let shown = '';
    const onScroll = () => {
      const y = Math.max(0, window.scrollY || document.body.scrollTop); // the page scrolls in body (ios.css)
      top.classList.toggle('scrolled', y > 2);
      const collapsed = !!title && title.getBoundingClientRect().bottom < 62;
      top.classList.toggle('collapsed', collapsed);
      if (sec) {
        const h = passedHeading();
        if (h !== shown) {
          shown = h;
          if (h) {
            sec.textContent = h;
            sec.animate([{ opacity: 0, transform: 'translate(-50%, -30%)' }, { opacity: 1, transform: 'translate(-50%, -50%)' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
          }
          sec.classList.toggle('on', !!h);
        }
      }
      // The edge only where content could run into something drawn on the bar without a solid background
      // of its own: the logo, the switch and its label, a small title, and the tab pill (its track is a
      // see-through grey, so content would show behind the unselected tab). The back button is solid
      // enough. Only over the content column counts: on wide screens the logo and the switch sit beside
      // it, where nothing scrolls under them.
      const col = [...document.querySelectorAll('main .page')].find((e) => e.getClientRects().length > 0);
      const cr = col ? col.getBoundingClientRect() : { left: 0, right: innerWidth };
      const overCol = (e) => [...e.getClientRects()].some((r) => r.width > 0 && r.right > cr.left && r.left < cr.right);
      const bare = bareItems.some(overCol)
        || (sec ? sec.classList.contains('on') && overCol(sec) : collapsed);
      top.classList.toggle('bare', bare);
      // The edge always starts at the top of the screen. At rest it only covers the bar itself (58px); as
      // content scrolls under the bar it grows to its full 108px. Pages with a large title (subpages) have
      // nothing under the bar for a while on wide screens, so there it grows over ~90px; otherwise the
      // content sits right under the bar and the edge reaches full height within the first ~24px.
      const REST = 58, FULL = 108, ramp = title && isWide() ? 90 : 24;
      const h = REST + (FULL - REST) * Math.min(1, y / ramp);
      edge.style.height = `calc(${h.toFixed(1)}px + env(safe-area-inset-top))`;
    };
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.body.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // While one popup is open, the other button in the bar is muted (that is how you see where it came from).
  function setMenu(open) {
    $('accountMenu').classList.toggle('open', open);
    if ($('abgBtn')) $('abgBtn').classList.toggle('muted', open);
  }
  function closeMenu() { setMenu(false); }
  function wireDock() {
    const menu = $('accountMenu');
    $('accountBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (isPanelOpen()) closePanel();
      setMenu(!menu.classList.contains('open'));
    });
    menu.querySelector('[data-logout]').addEventListener('click', async () => {
      closeMenu();
      if (await confirmDialog({ title: 'Abmelden?', text: 'Zum Anmelden brauchst du dann deinen Passkey oder einen neuen Link per E-Mail.', ok: 'Abmelden', destructive: true })) location.href = './anmelden.html';
    });
    document.addEventListener('pointerdown', (e) => {
      if (menu.classList.contains('open') && !e.target.closest('.menu-anchor')) closeMenu();
    }, true);

    // Other capsules (Redaktion): a search field, or none at all.
    if (opts.capsule === 'suche' || opts.capsule === 'none') {
      const input = $('dockSearch');
      if (input) {
        input.addEventListener('input', () => opts.onSearch && opts.onSearch(input.value));
        input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; input.blur(); opts.onSearch && opts.onSearch(''); } });
      }
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
      return;
    }

    // Tap toggles the list; swiping up on the capsule opens it (like the mini player).
    const cap = $('abgBtn');
    let sy = null, swiped = false;
    cap.addEventListener('pointerdown', (e) => { sy = e.clientY; swiped = false; });
    cap.addEventListener('pointermove', (e) => {
      if (sy !== null && sy - e.clientY > 22) { sy = null; swiped = true; if (!isPanelOpen()) openPanel(); }
    });
    const clear = () => { sy = null; };
    cap.addEventListener('pointerup', clear);
    cap.addEventListener('pointercancel', clear);
    cap.addEventListener('click', () => {
      if (swiped) { swiped = false; return; }
      isPanelOpen() ? closePanel() : openPanel();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (isPanelOpen()) closePanel();
      closeMenu();
    });
  }

  /* Toast with an undo action: a white capsule on the floating layer, right above the bar. */
  let toastTimer = null;
  function toast(text, action, onAction) {
    let t = $('toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'toast';
      t.id = 'toast';
      t.setAttribute('role', 'status');
      document.querySelector('.float-layer').append(t);
    }
    t.innerHTML = `<span class="toast-text"></span>${action ? '<button class="toast-btn hit" type="button"></button>' : ''}`;
    t.querySelector('.toast-text').textContent = text;
    const hide = () => { clearTimeout(toastTimer); t.classList.remove('shown'); };
    if (action) {
      const b = t.querySelector('.toast-btn');
      b.textContent = action;
      b.addEventListener('click', () => { hide(); onAction(); });
    }
    t.classList.remove('shown');
    void t.offsetWidth;
    t.classList.add('shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, 4200);
  }

  /* Abgegeben list: a popover above the bar, exactly as wide as the bar, growing out of the capsule */
  const isPanelOpen = () => $('panelRoot').classList.contains('shown');
  let closeTimer = null;
  let panelFade = () => {};

  function positionPanel() {
    const panel = $('panel');
    const row = document.querySelector('.dock-row').getBoundingClientRect();
    const cap = $('abgBtn').getBoundingClientRect();
    panel.style.left = row.left + 'px';
    panel.style.width = row.width + 'px';
    panel.style.bottom = (window.innerHeight - row.top + 10) + 'px';
    panel.style.transformOrigin = `${(cap.left + cap.width / 2 - row.left).toFixed(1)}px calc(100% + ${(10 + cap.height / 2).toFixed(1)}px)`;
  }

  // The panel and its scrim live on different layers but open and close together.
  const panelRoots = () => [$('panelRoot'), $('scrimRoot')];
  function openPanel() {
    const root = $('panelRoot');
    clearTimeout(closeTimer);
    closeMenu();
    panelRoots().forEach((r) => r.classList.add('open'));
    positionPanel();
    hasRendered = false;
    refreshPanel();
    $('panelBody').scrollTop = 0;
    $('panel').classList.remove('scrolled');
    $('abgBtn').setAttribute('aria-expanded', 'true');
    $('accountBtn').classList.add('muted');
    void root.offsetWidth;
    panelRoots().forEach((r) => r.classList.add('shown'));
  }

  function closePanel() {
    const root = $('panelRoot');
    panelRoots().forEach((r) => r.classList.remove('shown'));
    $('abgBtn').setAttribute('aria-expanded', 'false');
    $('accountBtn').classList.remove('muted');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!root.classList.contains('shown')) {
        panelRoots().forEach((r) => r.classList.remove('open'));
      }
    }, 320);
  }

  function wirePanel() {
    $('scrim').addEventListener('click', closePanel);
    $('panelClose').addEventListener('click', closePanel);
    window.addEventListener('resize', () => { if (isPanelOpen()) positionPanel(); });
    const body = $('panelBody');
    body.addEventListener('scroll', () => $('panel').classList.toggle('scrolled', body.scrollTop > 2), { passive: true });
    $('panelGrip').prepend(edgeLayer('panel-edge'));
    panelFade = scrollFade(body, { top: false });
  }

  let hasRendered = false;
  let renderedIds = new Set();

  function refreshPanel() {
    if (!$('panelRoot').classList.contains('open')) return;
    const body = $('panelBody');
    body.innerHTML = '';
    const fresh = [];
    const ids = [];
    const mkLabel = (t) => { const el = document.createElement('div'); el.className = 'group-label'; el.textContent = t; return el; };
    const mkGroup = () => { const el = document.createElement('div'); el.className = 'group'; return el; };
    const groups = panelGroups().filter((g) => g.rows.length);
    if (!groups.length) body.innerHTML = `<div class="panel-empty">${opts.panelEmpty || 'Noch nichts abgegeben.'}</div>`;
    const ICON = { check: ICONS.checkSmall, lock: ICONS.lock, clock: ICONS.clock };
    groups.forEach((grp) => {
      const g = mkGroup();
      grp.rows.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'lrow' + (r.icon === 'lock' ? ' muted' : '');
        row.dataset.id = r.id;
        row.innerHTML = `<span class="lrow-icon${r.icon === 'check' ? '' : ' ' + (r.icon === 'lock' ? 'closed' : 'wait')}">${ICON[r.icon]}</span><span class="lrow-text"><span class="lrow-title"></span><span class="lrow-sub"></span></span>${r.action ? '<button class="small-btn" type="button"></button>' : ''}`;
        row.querySelector('.lrow-title').textContent = r.title;
        row.querySelector('.lrow-sub').textContent = r.detail;
        if (r.open) {
          row.classList.add('tappable');
          row.addEventListener('click', () => r.open(r.id));
        }
        if (r.action) {
          const b = row.querySelector('button');
          b.textContent = r.action.label;
          b.addEventListener('click', (e) => { e.stopPropagation(); r.action.fn(r.id, row); });
        }
        if (hasRendered && !renderedIds.has(r.id)) fresh.push(row);
        ids.push(r.id);
        g.append(row);
      });
      body.append(mkLabel(grp.label), g);
    });
    renderedIds = new Set(ids);
    hasRendered = true;
    requestAnimationFrame(() => panelFade());
    fresh.forEach((row) => {
      row.classList.add('entering');
      void row.offsetHeight;
      requestAnimationFrame(() => row.classList.remove('entering'));
    });
  }

  // Student default: what you submitted (still changeable) and what has closed.
  function panelGroups() {
    if (opts.panelGroups) return opts.panelGroups();
    const { done, closed } = opts.getLists();
    const row = (id, icon, action) => Object.assign({ id, icon, action }, (({ title, detail }) => ({ title, detail }))(opts.describe(id)));
    return [
      { label: 'Noch änderbar', rows: done.map((id) => row(id, 'check', { label: 'Ändern', fn: openEditor })) },
      { label: 'Beendet', rows: closed.map((id) => row(id, 'lock')) },
    ];
  }

  // Switch what the bar's capsule and its list are about (Schüler: Abgegeben, Redaktion: Erledigt).
  function configure(o) {
    if (isPanelOpen()) closePanel();
    closeMenu();
    Object.assign(opts, { panelGroups: null, panelEmpty: null, themed: true }, o);
    const t = document.querySelector('#abgBtn .cap-title');
    if (t && o.capTitle) t.textContent = o.capTitle;
    if (o.panelTitle) $('panelTitle').textContent = o.panelTitle;
    hasRendered = false;
  }

  /* ─────────── "Ändern" modal ─────────── */
  let editing = null; // { id, snap, root }
  const isEditorOpen = () => !!editing;

  function openEditor(id) {
    const host = $('editHost');
    closeMenu();
    host.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'card edit-card';
    const root = Cards.render(id, { edit: true });
    card.appendChild(root);
    host.appendChild(card);
    editing = { id, snap: Cards.snapshot(id), root };
    root.querySelector('.q-close').addEventListener('click', cancelEditor);
    root.querySelector('.card-cta').addEventListener('click', saveEditor);
    dragToClose(card, cancelEditor);
    const er = $('editRoot');
    er.classList.add('open');
    void er.offsetWidth;
    er.classList.add('shown');
  }

  function closeEditor() {
    const er = $('editRoot');
    const id = editing && editing.id;
    editing = null;
    er.classList.remove('shown');
    setTimeout(() => { if (!editing) { er.classList.remove('open'); $('editHost').innerHTML = ''; } }, 300);
    return id;
  }

  function cancelEditor() {
    if (!editing) return;
    Cards.restore(editing.id, editing.snap);
    closeEditor();
  }

  function saveEditor() {
    if (!editing) return;
    const { id, root } = editing;
    if (!Cards.isValid(id)) { Cards.shake(root.parentElement.parentElement); return; }
    if (!Cards.hasChanged(root, id)) { cancelEditor(); return; }
    closeEditor();
    refreshPanel();
    // The row that changed acknowledges the save.
    const row = $('panelBody').querySelector(`.lrow[data-id="${id}"]`);
    if (row) { row.classList.remove('saved'); void row.offsetWidth; row.classList.add('saved'); }
  }

  /* Any card-shaped content as a modal (poll results, editors, sheets). Same overlay as "Ändern".
     Modals stack: one opened from another (a ticket's text from its detail, "Enddatum ändern" from the
     results) covers it, and closing it shows the one below again. */
  let modalOpen = false;
  const modals = [];
  // Phones: sheets come up from the bottom. Wider screens: a centred card. Alerts are centred everywhere.
  const sheetIn = (over) => (over || isWide()
    ? [{ opacity: 0, transform: 'translateY(12px) scale(0.96)' }, { opacity: 1, transform: 'none' }]
    : [{ transform: 'translateY(105%)' }, { transform: 'none' }]);
  const EASE_IOS = 'cubic-bezier(0.32, 0.72, 0, 1)';
  function showModal(content, { over = false } = {}) {
    const host = $('editHost');
    closeMenu();
    closePop();
    const tst = $('toast');
    if (tst) { clearTimeout(toastTimer); tst.classList.remove('shown'); }
    const card = document.createElement('div');
    card.className = 'card edit-card';
    card.appendChild(content);
    content.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', closeModal));
    const er = $('editRoot');
    if (modals.length && modalOpen) {
      modals[modals.length - 1].classList.add(over ? 'dimmed' : 'under');
      if (over) card.classList.add('over');
      host.appendChild(card);
      modals.push(card);
      card.animate(sheetIn(over), { duration: over ? 240 : 340, easing: EASE_IOS });
      dragToClose(card);
      return;
    }
    host.innerHTML = '';
    host.appendChild(card);
    modals.length = 0;
    modals.push(card);
    modalOpen = true;
    dragToClose(card);
    er.classList.add('open');
    void er.offsetWidth;
    er.classList.add('shown');
  }
  function closeModal() {
    if (!modalOpen) return;
    if (modals.length > 1) {
      const gone = modals.pop();
      gone.remove();
      const below = modals[modals.length - 1];
      if (gone.classList.contains('over')) { below.classList.remove('dimmed'); return; }
      below.classList.remove('under');
      below.animate([{ opacity: 0.4, transform: 'scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE_IOS });
      return;
    }
    modals.length = 0;
    modalOpen = false;
    const er = $('editRoot');
    er.classList.remove('shown');
    setTimeout(() => { if (!editing && !modalOpen) { er.classList.remove('open'); $('editHost').innerHTML = ''; } }, 300);
  }
  // A bottom sheet follows a pull down on its header and closes past ~1/4 of its height (or on a flick).
  function dragToClose(card, close = closeModal) {
    const head = card.querySelector('.q-head');
    if (!head || card.classList.contains('alert-card')) return;
    const grab = document.createElement('button');
    grab.type = 'button';
    grab.className = 'sheet-grab';
    grab.setAttribute('aria-label', 'Schließen');
    card.prepend(grab);
    let dragged = false;
    grab.addEventListener('click', () => { if (!dragged) close(); dragged = false; });
    let y0 = null, dy = 0, t0 = 0;
    const down = (el) => (e) => {
      if (isWide() || (el === head && e.target.closest('button, input, textarea, a'))) return;
      y0 = e.clientY; dy = 0; t0 = performance.now(); dragged = false;
      el.setPointerCapture(e.pointerId);
      card.style.transition = 'none';
    };
    const move = (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy > 4) dragged = true;
      card.style.transform = `translateY(${dy}px)`;
    };
    [head, grab].forEach((el) => { el.addEventListener('pointerdown', down(el)); el.addEventListener('pointermove', move); });
    const end = () => {
      if (y0 == null) return;
      const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
      y0 = null;
      if (!dragged) { card.style.transition = ''; card.style.transform = ''; return; }
      card.style.transition = '';
      if (dy > card.offsetHeight / 4 || (fast && dy > 30)) {
        card.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(105%)' }], { duration: 220, easing: 'ease-in' }).onfinish = () => { card.style.transform = ''; };
        card.style.transform = 'translateY(105%)';
        close();
      } else {
        card.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE_IOS });
        card.style.transform = '';
      }
    };
    [head, grab].forEach((el) => { el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); });
  }
  function closeAllModals() {
    while (modals.length > 1) modals.pop().remove();
    closeModal();
  }

  function shake(r) {
    r.parentElement.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 300 });
  }
  /* A sheet: ✕, title, body, the action at the bottom (foot: a secondary button before it). Every editor uses it. */
  function sheet({ title, body, cta, ready = true, onOk, tall, focus, foot, cls }) {
    const root = document.createElement('div');
    root.className = `card-content q sheet${cls ? ` ${cls}` : ''}`;
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Abbrechen">${ICONS.xmark}</button>
        <h3 class="q-title">${title}</h3>
      </header>
      <div class="q-body">${body}</div>
      ${cta ? `<footer class="q-foot${foot ? ' pair' : ''}">${foot || ''}<button type="button" class="card-cta${ready ? '' : ' off'}" data-ok>${cta}</button></footer>` : ''}`;
    showModal(root);
    if (tall) root.parentElement.classList.add('tall');
    if (cta) root.querySelector('[data-ok]').addEventListener('click', () => onOk(root));
    if (focus) setTimeout(() => { const f = root.querySelector(focus); if (f) { f.focus(); if (f.select) f.select(); } }, 320);
    return root;
  }
  /* A page pushed onto the current one (iOS navigation push): it slides in from the right with a back
     button and a large title that moves into the bar as you scroll; the bottom bar stays. Used for
     everything you open to look at (results, a ticket, a contribution, a person); tasks stay sheets.
     push({ title, sub, render(host, page) }) → page { el, host, setTitle, setSub, repaint, close }.
     The browser's back button closes it too. */
  const pages = [];
  function push({ title, sub = '', render, fill = false }) {
    closeMenu();
    closePop();
    if (isPanelOpen()) closePanel();
    const el = document.createElement('div');
    el.className = `pushed${fill ? ' fill' : ''}`;
    el.innerHTML = `
      <div class="top-chrome pushed-top">
        <div class="top-row"><button type="button" class="back-btn glass" aria-label="Zurück">${ICONS.back}</button><span class="inline-title"></span></div>
      </div>
      <main>
        <header class="page hero"><h1 class="large-title"></h1><p class="hero-sub"></p></header>
        <div class="page pushed-host"></div>
      </main>`;
    el.querySelector('.pushed-top').prepend(edgeLayer('edge-top'));
    el.querySelector('.pushed-top').prepend(edgeLayer('edge-top edge-status'));
    document.body.append(el);
    document.documentElement.classList.add('has-pushed');
    const host = el.querySelector('.pushed-host');
    const page = {
      el,
      host,
      setTitle(t) { el.querySelector('.large-title').textContent = t; el.querySelector('.inline-title').textContent = t; },
      setSub(t) { const s = el.querySelector('.hero-sub'); s.textContent = t; s.hidden = !t; },
      // The line under the title with parts (separators, an orange date), as on a card's meta line.
      setSubHTML(html) { const s = el.querySelector('.hero-sub'); s.innerHTML = html; s.hidden = !html; s.classList.add('q-meta'); },
      repaint() { render(host, page); },
      close: () => popPage(),
    };
    page.setTitle(title);
    page.setSub(sub);
    render(host, page);
    const top = el.querySelector('.pushed-top');
    const big = el.querySelector('.large-title');
    const edge = el.querySelector('.edge-top:not(.edge-status)');
    const onScroll = () => {
      const y = el.scrollTop;
      const collapsed = big.getBoundingClientRect().bottom < 62;
      top.classList.toggle('collapsed', collapsed);
      top.classList.toggle('bare', collapsed); // only the small title sits bare on this bar
      const h = 58 + 50 * Math.min(1, y / (isWide() ? 90 : 24));
      edge.style.height = `calc(${h.toFixed(1)}px + env(safe-area-inset-top))`;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    el.querySelector('.back-btn').addEventListener('click', () => history.back());
    pages.push(el);
    history.pushState({ pushed: pages.length }, '');
    el.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 340, easing: EASE_IOS });
    const below = pages[pages.length - 2];
    if (below) below.animate([{ transform: 'none' }, { transform: 'translateX(-24%)' }], { duration: 340, easing: EASE_IOS });
    return page;
  }
  function popTop() {
    const el = pages.pop();
    if (!el) return;
    const below = pages[pages.length - 1];
    if (below) below.animate([{ transform: 'translateX(-24%)' }, { transform: 'none' }], { duration: 300, easing: EASE_IOS });
    el.animate([{ transform: 'none' }, { transform: 'translateX(100%)' }], { duration: 280, easing: EASE_IOS }).onfinish = () => {
      el.remove();
      if (!pages.length) document.documentElement.classList.remove('has-pushed');
    };
  }
  // Closing from code (after deleting what the page showed) goes through history like the back button.
  function popPage() { if (pages.length) history.back(); }
  window.addEventListener('popstate', () => { if (modalOpen) closeAllModals(); popTop(); });

  /* The text editor (ticket texts, documents): a title, a few formats (bold, italic, heading, list, quote),
     a word count. In the portal this is the Markdown editor (web/src/Editor.tsx).
     textEditor({ sheetTitle, cta, title, body, extraHTML, onSave({ title, body, root }), allowEmpty }) */
  const words = (html) => (String(html).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').match(/[^\s]+/g) || []).length;
  const wordsLabel = (n) => `${n} ${n === 1 ? 'Wort' : 'Wörter'}`;
  // The format bar of a rich-text field: bold, italic, subheading, list, quote, and the word count.
  const FORMAT_BAR = `<div class="tk-ed-bar" role="toolbar" aria-label="Format">
            <button type="button" data-cmd="bold" aria-label="Fett"><b>B</b></button>
            <button type="button" data-cmd="italic" aria-label="Kursiv"><i>I</i></button>
            <button type="button" data-cmd="h3" aria-label="Zwischenüberschrift"><b>H</b></button>
            <button type="button" data-cmd="insertUnorderedList" aria-label="Liste"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9.5 7h10M9.5 12h10M9.5 17h10"/><circle cx="5" cy="7" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17" r="1" fill="currentColor"/></svg></button>
            <button type="button" data-cmd="blockquote" aria-label="Zitat"><span class="qg">“</span></button>
            <span class="tk-ed-n"></span>
          </div>`;
  // Wires a format bar to its field. onSync(words) runs after every change of text or selection.
  function wireFormat(bar, ed, onSync) {
    const block = () => String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    const sync = () => {
      const n = words(ed.innerHTML);
      bar.querySelector('.tk-ed-n').textContent = n ? wordsLabel(n) : '';
      if (!ed.textContent.trim() && !ed.querySelector('li')) ed.innerHTML = '';
      const inside = document.activeElement === ed;
      bar.querySelectorAll('[data-cmd]').forEach((b) => {
        const c = b.dataset.cmd;
        b.classList.toggle('on', inside && (c === 'h3' || c === 'blockquote' ? block() === c : document.queryCommandState(c)));
      });
      if (onSync) onSync(n);
    };
    bar.querySelectorAll('[data-cmd]').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
      b.addEventListener('click', () => {
        ed.focus();
        document.execCommand('defaultParagraphSeparator', false, 'p');
        const c = b.dataset.cmd;
        if (c === 'h3' || c === 'blockquote') document.execCommand('formatBlock', false, block() === c ? 'p' : c);
        else document.execCommand(c);
        ed.dispatchEvent(new Event('input'));
        sync();
      });
    });
    ed.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
    ['input', 'keyup', 'mouseup', 'blur', 'focus'].forEach((ev) => ed.addEventListener(ev, sync));
    sync();
    return sync;
  }
  function textEditor({ sheetTitle, cta, title = '', body = '', extraHTML = '', onSave, allowEmpty = false }) {
    let ed = null;
    const root = sheet({
      title: sheetTitle,
      cta,
      ready: allowEmpty || !!words(body),
      tall: true,
      cls: 'tk-editor',
      body: `
        <div class="grp tk-ed">
          <div class="row f-field"><input class="f-in f-in-title" type="text" placeholder="Titel" aria-label="Titel" maxlength="200" /></div>
          ${FORMAT_BAR}
          <div class="tk-ed-body tk-doc" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text" data-ph="Schreib hier deinen Text …"></div>
        </div>${extraHTML}`,
      onOk: (r) => {
        if (!allowEmpty && !words(ed.innerHTML)) { ed.focus(); return; }
        const t = r.querySelector('.f-in-title').value.trim();
        if (allowEmpty && !t) { shake(r); r.querySelector('.f-in-title').focus(); return; }
        onSave({ title: t, body: ed.innerHTML.trim(), root: r });
        closeModal();
      },
    });
    root.querySelector('.f-in-title').value = title;
    ed = root.querySelector('.tk-ed-body');
    ed.innerHTML = body;
    wireFormat(root.querySelector('.tk-ed-bar'), ed, (n) => { if (!allowEmpty) root.querySelector('[data-ok]').classList.toggle('off', !n); });
    setTimeout(() => (title ? ed : root.querySelector('.f-in-title')).focus(), 320);
    return root;
  }

  /* A question before something that cannot be undone. Resolves true for the second button. */
  function confirmDialog({ title, text = '', ok, cancel = 'Abbrechen', destructive = false }) {
    return new Promise((resolve) => {
      const root = document.createElement('div');
      root.className = 'card-content q alert';
      root.innerHTML = `
        <div class="alert-text"><h3 class="alert-title"></h3>${text ? '<p class="alert-sub"></p>' : ''}</div>
        <footer class="q-foot pair">
          <button type="button" class="card-cta secondary" data-no></button>
          <button type="button" class="card-cta${destructive ? ' destructive' : ''}" data-yes></button>
        </footer>`;
      root.querySelector('.alert-title').textContent = title;
      if (text) root.querySelector('.alert-sub').textContent = text;
      root.querySelector('[data-no]').textContent = cancel;
      root.querySelector('[data-yes]').textContent = ok;
      let done = false;
      const finish = (v) => { if (done) return; done = true; closeModal(); resolve(v); };
      root.querySelector('[data-no]').addEventListener('click', () => finish(false));
      root.querySelector('[data-yes]').addEventListener('click', () => finish(true));
      showModal(root, { over: true });
      root.parentElement.classList.add('alert-card');
      // Side by side only while both labels fit on one line; otherwise stacked full width, as iOS does,
      // with the action on top and Abbrechen under it.
      const foot = root.querySelector('.q-foot');
      if ([...foot.children].some((b) => b.scrollWidth > b.clientWidth + 1)) foot.classList.add('stacked');
    });
  }

  /* A popover menu under (or above) the button it belongs to. items: { label, icon?, detail?, destructive?, fn } or '-' */
  let pop = null;
  function closePop() {
    if (!pop) return;
    const m = pop;
    pop = null;
    m.classList.remove('open');
    setTimeout(() => m.remove(), 200);
  }
  function popMenu(anchor, items) {
    if (pop && pop.anchor === anchor) { closePop(); return; }
    closePop();
    const m = document.createElement('div');
    m.className = 'menu pop-menu' + (items.some((it) => it !== '-' && it.icon) ? '' : ' plain');
    m.setAttribute('role', 'menu');
    m.innerHTML = items.map((it, i) => (it === '-' ? '<div class="menu-sep"></div>' : `
      <button class="menu-item${it.destructive ? ' destructive' : ''}${it.checked ? ' checked' : ''}" type="button" role="menuitem" data-i="${i}">
        ${it.icon ? `<span class="mi-icon">${it.icon}</span>` : ''}<span class="mi-label"></span>${it.detail ? '<span class="mi-detail"></span>' : ''}${it.checked ? `<span class="mi-check">${ICONS.checkSmall}</span>` : ''}
      </button>`)).join('');
    items.forEach((it, i) => {
      if (it === '-') return;
      const b = m.querySelector(`[data-i="${i}"]`);
      b.querySelector('.mi-label').textContent = it.label;
      if (it.detail) b.querySelector('.mi-detail').textContent = it.detail;
      b.addEventListener('click', (e) => { e.stopPropagation(); closePop(); it.fn && it.fn(); });
    });
    document.body.append(m);
    const r = anchor.getBoundingClientRect();
    const w = Math.min(260, window.innerWidth - 32);
    const left = clamp(r.right - w, 16, window.innerWidth - 16 - w);
    const h = m.offsetHeight;
    const below = r.bottom + 8 + h < window.innerHeight - 16;
    m.style.width = w + 'px';
    m.style.left = left + 'px';
    m.style.top = (below ? r.bottom + 8 : r.top - 8 - h) + 'px';
    m.style.transformOrigin = `${(r.left + r.width / 2 - left).toFixed(0)}px ${below ? '-8px' : `${h + 8}px`}`;
    m.anchor = anchor;
    pop = m;
    requestAnimationFrame(() => m.classList.add('open'));
  }
  document.addEventListener('pointerdown', (e) => { if (pop && !e.target.closest('.pop-menu') && !(pop.anchor && pop.anchor.contains(e.target))) closePop(); }, true);
  document.addEventListener('keydown', (e) => { if (pop && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePop(); } }, true);
  window.addEventListener('resize', closePop);
  window.addEventListener('scroll', closePop, { passive: true });
  document.addEventListener('DOMContentLoaded', () => document.body.addEventListener('scroll', closePop, { passive: true }));
  // No pinch zoom on iOS, which ignores user-scalable=no (see ios.css, html)
  ['gesturestart', 'gesturechange'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));

  function wireEditor() {
    $('editScrim').addEventListener('click', () => { if (modalOpen) closeModal(); else cancelEditor(); });
    document.addEventListener('keydown', (e) => {
      if (modalOpen && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeModal(); return; }
      if (!editing) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cancelEditor(); return; }
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'Enter') { e.preventDefault(); saveEditor(); }
      else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (Cards.pressDigit(editing.root, editing.id, Number(e.key) - 1)) e.preventDefault();
      }
    }, true);
  }

  function applyCapsule(s) {
    if (opts.themed !== false && window.Theme && Theme.capsule && Theme.capsule(s, opts.getLists(), $('ring'), $('capSub'))) return;
    const total = s.open + s.done;
    const frac = total ? s.done / total : 1;
    $('ringFill').style.strokeDashoffset = (RING_C * (1 - frac)).toFixed(2);
    $('ring').classList.toggle('complete', s.open === 0);
    $('capSub').textContent = s.open === 0 ? 'Alles erledigt' : `${s.done} von ${total}`;
  }

  const UI = {
    mount,
    // s = { open, done, closed, steckbriefDone } (counts). defer: wait for the card to land.
    update(s, { defer = false } = {}) {
      const sub = $('heroSub');
      const themed = window.Theme && Theme.subtitle && Theme.subtitle(s);
      if (sub) sub.textContent = themed || (s.open === 0 ? 'Alles abgegeben' : s.open === 1 ? '1 Frage offen' : `${s.open} Fragen offen`);
      $('badgeDot').classList.toggle('hidden', !!s.steckbriefDone);
      $('steckbriefBadge').classList.toggle('hidden', !!s.steckbriefDone);
      if (defer) pendingCapsule = s;
      else { pendingCapsule = null; applyCapsule(s); }
    },
    bounce(id) {
      if (pendingCapsule) { applyCapsule(pendingCapsule); pendingCapsule = null; }
      const cap = $('abgBtn');
      if (id && opts.themed !== false && window.Theme && Theme.onCatch) Theme.onCatch(id, cap.getBoundingClientRect());
      cap.classList.remove('catch');
      void cap.offsetWidth;
      cap.classList.add('catch');
    },
    refreshPanel,
    configure,
    openPanel,
    closePanel,
    openEditor,
    toast,
    showModal,
    closeModal,
    closeAllModals,
    confirm: confirmDialog,
    textEditor,
    FORMAT_BAR,
    wireFormat,
    words,
    wordsLabel,
    push,
    pop: popPage,
    sheet,
    shake,
    popMenu,
    closePop,
    refreshTop: () => window.dispatchEvent(new Event('scroll')),
    overlayOpen: () => modalOpen || !!pop || isEditorOpen() || isPanelOpen() || $('accountMenu').classList.contains('open'),
  };

  /* ─────────── Draggable controls ───────────
     Segmented controls (the mode tab bar, Art, filters) get a sliding thumb you can also drag; switches
     have a knob you can drag. A tap works as before. Wired automatically for every control on the page,
     also ones rendered later; call sites only render buttons with aria-checked / aria-selected. */
  const segLast = new Map(); // aria-label → last index, so a re-rendered control still slides
  const segBtns = (seg) => [...seg.children].filter((b) => b.tagName === 'BUTTON');
  const segIndex = (seg) => Math.max(0, segBtns(seg).findIndex((b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-selected') === 'true'));
  function wireSeg(seg) {
    if (seg.dataset.seg) return;
    seg.dataset.seg = '1';
    seg.classList.add('seg');
    const thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    seg.prepend(thumb);
    seg.style.setProperty('--n', segBtns(seg).length);
    const key = seg.getAttribute('aria-label') || '';
    const now = segIndex(seg);
    const from = segLast.has(key) ? segLast.get(key) : now;
    seg.style.setProperty('--i', from);
    if (from !== now) requestAnimationFrame(() => requestAnimationFrame(() => seg.style.setProperty('--i', now)));
    segLast.set(key, now);
    new MutationObserver(() => { const i = segIndex(seg); seg.style.setProperty('--i', i); segLast.set(key, i); })
      .observe(seg, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-selected'] });
    let x0 = null, moved = false, w = 0, left = 0, start = 0;
    seg.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const r = seg.getBoundingClientRect();
      w = (r.width - 6) / segBtns(seg).length;
      left = r.left + 3;
      start = segIndex(seg) * w;
      x0 = e.clientX;
      moved = false;
    });
    seg.addEventListener('pointermove', (e) => {
      if (x0 == null) return;
      if (!moved && Math.abs(e.clientX - x0) < 5) return;
      if (!moved) { moved = true; seg.setPointerCapture(e.pointerId); seg.classList.add('dragging'); }
      const dx = clamp(start + e.clientX - x0, 0, w * (segBtns(seg).length - 1));
      seg.style.setProperty('--dx', `${dx}px`);
      const near = Math.round(dx / w);
      segBtns(seg).forEach((b, j) => b.classList.toggle('under', j === near));
    });
    const end = (e) => {
      if (x0 == null) return;
      x0 = null;
      if (!moved) return;
      seg.classList.remove('dragging');
      segBtns(seg).forEach((b) => b.classList.remove('under'));
      const dx = parseFloat(seg.style.getPropertyValue('--dx')) || 0;
      const i = Math.round(dx / w);
      suppressClick(seg);
      if (i !== segIndex(seg)) segBtns(seg)[i].click();
      else seg.style.setProperty('--i', i);
      if (e && e.pointerId != null && seg.hasPointerCapture(e.pointerId)) seg.releasePointerCapture(e.pointerId);
    };
    seg.addEventListener('pointerup', end);
    seg.addEventListener('pointercancel', end);
  }
  // After a drag, the click the browser sends at pointerup must not count as a tap.
  function suppressClick(el) {
    const stop = (ev) => { if (!ev.isTrusted) return; ev.stopPropagation(); ev.preventDefault(); };
    el.addEventListener('click', stop, true);
    setTimeout(() => el.removeEventListener('click', stop, true), 0);
  }
  function wireSwitch(sw) {
    if (sw.dataset.drag) return;
    sw.dataset.drag = '1';
    let x0 = null, moved = false, start = 0;
    sw.addEventListener('pointerdown', (e) => {
      if (sw.disabled || e.button > 0) return;
      x0 = e.clientX;
      moved = false;
      start = sw.getAttribute('aria-checked') === 'true' ? 22 : 0;
    });
    sw.addEventListener('pointermove', (e) => {
      if (x0 == null) return;
      if (!moved && Math.abs(e.clientX - x0) < 4) return;
      if (!moved) { moved = true; sw.setPointerCapture(e.pointerId); sw.classList.add('dragging'); }
      sw.style.setProperty('--kx', `${clamp(start + e.clientX - x0, 0, 22)}px`);
    });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      if (!moved) return;
      sw.classList.remove('dragging');
      const on = (parseFloat(sw.style.getPropertyValue('--kx')) || 0) > 11;
      suppressClick(sw);
      if (on !== (sw.getAttribute('aria-checked') === 'true')) sw.click();
    };
    sw.addEventListener('pointerup', end);
    sw.addEventListener('pointercancel', end);
  }
  function wireControls(root = document) {
    root.querySelectorAll('.f-seg, .mode-seg').forEach(wireSeg);
    root.querySelectorAll('.sw').forEach(wireSwitch);
  }
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) {
      if (n.matches('.f-seg, .mode-seg')) wireSeg(n);
      if (n.matches('.sw')) wireSwitch(n);
      if (n.querySelector) wireControls(n);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => wireControls());

  const gesture = { moved: false };

  /* Date and time as iOS-style pills: German text on a grey capsule, the native picker on tap.
     pill('date', '2026-12-14', 'data-x') → HTML; wirePills(root) keeps the text in step with the value. */
  const pillText = (type, v) => {
    if (!v) return type === 'date' ? 'Datum' : 'Uhrzeit';
    if (type === 'time') return v;
    return new Date(`${v}T00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const pill = (type, value, attrs = '') =>
    `<span class="f-pill"><span class="f-pill-t">${pillText(type, value)}</span><input class="f-pill-in" type="${type}" value="${value}" ${attrs} /></span>`;
  function wirePills(root) {
    root.querySelectorAll('.f-pill-in').forEach((inp) => {
      if (inp.dataset.wired) return;
      inp.dataset.wired = '1';
      const t = inp.previousElementSibling;
      inp.addEventListener('input', () => { t.textContent = pillText(inp.type, inp.value); });
      inp.addEventListener('change', () => { t.textContent = pillText(inp.type, inp.value); });
      inp.addEventListener('click', () => { try { inp.showPicker(); } catch (e) { /* older browsers open it themselves */ } });
    });
  }

  // A scroll container's edges: the shared edge layer (see edgeLayer) at each end of a container that
  // overflows, growing with the distance to that end, up to max. The layers sit in the container's parent, so
  // they stay put while the content scrolls under them.
  function scrollFade(el, { top = true, bottom = true, max = 48 } = {}) {
    const host = el.parentElement;
    if (getComputedStyle(host).position === 'static') host.classList.add('edge-host'); // the layers are placed in it
    host.querySelectorAll(':scope > .edge-scroll').forEach((x) => { if (!x._for || !x._for.isConnected) x.remove(); });
    const mk = (cls) => { const x = edgeLayer(`edge-scroll ${cls}`); x._for = el; host.append(x); return x; };
    const t = top ? mk('edge-head') : null;
    const b = bottom ? mk('edge-bot') : null;
    const update = () => {
      const room = el.scrollHeight - el.clientHeight;
      const over = room > 1;
      el.classList.toggle('overflowing', over);
      const y = el.offsetTop;
      // The container's padding is the part under the title / footer (--under): the edge always spans it,
      // and grows past it with the distance scrolled, by up to max.
      const cs = getComputedStyle(el);
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      // Each layer also reaches a pixel past the area's outer end (offsetTop is rounded, and browsers round
      // fractional edges differently), so no hairline of unfaded content can show at the very top or bottom.
      const size = (pad, d) => (over ? pad + Math.max(0, Math.min(max, d)) + 1 : 0);
      if (t) { const h = size(pt, el.scrollTop); t.style.top = `${y - 1}px`; t.style.height = `${h.toFixed(1)}px`; }
      if (b) { const h = size(pb, room - el.scrollTop); b.style.top = `${(y + el.clientHeight + 1 - h).toFixed(1)}px`; b.style.height = `${h.toFixed(1)}px`; }
    };
    el.addEventListener('scroll', update, { passive: true });
    // Re-place on any size change of the area or its parent (fonts arriving late move the area, too)
    if (window.ResizeObserver) { const ro = new ResizeObserver(update); ro.observe(el); ro.observe(host); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (el.isConnected) update(); });
    update();
    return update;
  }

  // Release velocity from the last ~100 ms of samples (px/ms), not just the final event.
  function makeVelocity() {
    let pts = [];
    return {
      reset(x) { pts = [[x, performance.now()]]; },
      add(x) {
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
  window.P = { pill, wirePills, gesture, makeVelocity, scrollFade, $, clamp, lerp, smoothstep, rubberBand, springStep, easeInOutCubic, isWide, CommitPill, Drop, UI, ICONS, DOODLES, emptyNote, flyPlane, confetti };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireScribbles, { once: true }); else wireScribbles();
})();
