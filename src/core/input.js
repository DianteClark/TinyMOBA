// Touch controls (twin-stick + buttons) with a keyboard/mouse fallback.
// Layout is in CSS pixels and respects safe-area insets. Pointer events give
// us reliable multi-touch on iOS Safari; each pointer is bound to one control.

import { View } from './view.js';

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.enabled = false;
    this.pointers = new Map();
    this.move = { id: null, ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0 };
    this.aim = { id: null, x: 0, y: 0, vx: 0, vy: 0, t0: 0, max: 0, held: 0 };
    this.buttons = [];
    this.edges = {};
    this.held = {};
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, active: false };
    this.layout = {};
    this.onButton = null;
    this.hidden = new Set();
    this.vis = {};
    const opts = { passive: false };
    canvas.addEventListener('pointerdown', (e) => this.down(e), opts);
    canvas.addEventListener('pointermove', (e) => this.moveEv(e), opts);
    canvas.addEventListener('pointerup', (e) => this.up(e), opts);
    canvas.addEventListener('pointercancel', (e) => this.up(e), opts);
    canvas.addEventListener('lostpointercapture', (e) => this.up(e), opts);
    // iOS: stop the page from scrolling / zooming / showing the magnifier
    for (const t of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) {
      canvas.addEventListener(t, (e) => e.preventDefault(), opts);
    }
    window.addEventListener('keydown', (e) => { if (!this.enabled) return; this.keys.add(e.code); this.keyEdge(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseAll(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.releaseAll(); } });
    View.onResize.push(() => this.relayout());
    this.relayout();
  }

  releaseAll() {
    this.pointers.clear();
    this.move.id = null; this.move.vx = this.move.vy = 0;
    this.aim.id = null; this.aim.vx = this.aim.vy = 0;
    this.held = {};
  }

  relayout() {
    const W = View.cssW, H = View.cssH, s = View.safe;
    const unit = Math.max(0.85, Math.min(1.25, H / 390));
    const R = 54 * unit;
    const ax = W - s.r - 24 - R - 64 * unit, ay = H - Math.max(s.b, 8) - 22 - R;
    const b = 30 * unit;
    this.layout = { unit, R, aim: { x: ax, y: ay, r: R }, moveZone: { x0: s.l, x1: W * 0.45, y0: H * 0.3 } };
    this.buttons = [
      { id: 'skill', x: ax - R - b * 1.15, y: ay - R * 0.55, r: b, label: 'DODGE' },
      { id: 'swap', x: ax - R * 0.15, y: ay - R - b * 1.25, r: b * 0.82, label: 'SWAP' },
      { id: 'reload', x: ax - R - b * 1.2, y: ay + R * 0.62, r: b * 0.78, label: 'RELOAD' },
      { id: 'ability', x: ax - R - b * 0.95, y: ay - R - b * 1.15, r: b * 0.85, label: 'SKILL' },
      { id: 'ult', x: ax + R * 0.95, y: ay - R - b * 0.9, r: b * 0.82, label: 'ULT' },
      { id: 'eject', x: ax + R + b * 0.2 + 8, y: ay - R * 0.35, r: b * 0.62, label: 'EXIT' },
      { id: 'recall', x: W - s.r - 22 - b * 0.55, y: H - Math.max(s.b, 8) - 16 - b * 0.55, r: b * 0.55, label: 'HOME' },
      { id: 'shop', x: s.l + 14 + b * 0.95, y: Math.max(s.t, 6) + 96 + b * 0.8, r: b * 0.85, label: 'SHOP' },
    ];
    // left-handed: aim stick and action buttons on the left, move on the right
    if (this.leftHanded) {
      const mx = (x) => W - x + (s.l - s.r);
      this.layout.aim.x = mx(this.layout.aim.x);
      for (const bt of this.buttons) if (bt.id !== 'shop') bt.x = mx(bt.x);
    }
  }

  setVisible(id, v) { this.vis[id] = !!v; }
  isVisible(id) { return this.vis[id] !== false; }

  toCss(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  down(e) {
    e.preventDefault();
    if (!this.enabled) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
    const p = this.toCss(e);
    if (e.pointerType === 'mouse') {
      this.mouse.active = true;
      // mouse: buttons still work, otherwise it's a fire click
      const btn = this.hitButton(p.x, p.y);
      if (btn) { this.press(btn.id); this.pointers.set(e.pointerId, { kind: 'btn', id: btn.id }); return; }
      this.mouse.down = true;
      this.mouse.t0 = performance.now();
      this.pointers.set(e.pointerId, { kind: 'mouse' });
      return;
    }
    const btn = this.hitButton(p.x, p.y);
    if (btn) { this.press(btn.id); this.pointers.set(e.pointerId, { kind: 'btn', id: btn.id }); return; }
    const L = this.layout;
    const da = Math.hypot(p.x - L.aim.x, p.y - L.aim.y);
    const aimSide = this.leftHanded ? p.x < View.cssW * 0.45 : p.x > View.cssW * 0.55;
    if (this.aim.id === null && (da < L.aim.r * 1.6 || aimSide)) {
      this.aim.id = e.pointerId;
      this.aim.cx = da < L.aim.r * 1.6 ? L.aim.x : p.x;
      this.aim.cy = da < L.aim.r * 1.6 ? L.aim.y : p.y;
      this.aim.x = p.x; this.aim.y = p.y;
      this.aim.t0 = performance.now();
      this.aim.max = 0;
      this.updAim(p);
      this.pointers.set(e.pointerId, { kind: 'aim' });
      return;
    }
    if (this.move.id === null && (this.leftHanded ? p.x > View.cssW * 0.45 : p.x < View.cssW * 0.55)) {
      this.move.id = e.pointerId;
      const zx = this.leftHanded ? Math.min(p.x, View.cssW - View.safe.r - L.R - 10) : Math.max(p.x, View.safe.l + L.R + 10);
      const zy = Math.min(Math.max(p.y, L.R + 40), View.cssH - L.R - 10);
      this.move.ox = zx; this.move.oy = zy;
      this.move.x = p.x; this.move.y = p.y;
      this.updMove(p);
      this.pointers.set(e.pointerId, { kind: 'move' });
    }
  }

  moveEv(e) {
    const p = this.toCss(e);
    if (e.pointerType === 'mouse') { this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.active = true; }
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    if (ptr.kind === 'move') this.updMove(p);
    if (ptr.kind === 'aim') this.updAim(p);
  }

  up(e) {
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    this.pointers.delete(e.pointerId);
    if (ptr.kind === 'move') { this.move.id = null; this.move.vx = this.move.vy = 0; }
    if (ptr.kind === 'aim') {
      const dt = performance.now() - this.aim.t0;
      if (dt < 260 && this.aim.max < 0.35) this.edges.tap = true;
      this.aim.id = null; this.aim.vx = this.aim.vy = 0;
    }
    if (ptr.kind === 'btn') this.held[ptr.id] = false;
    if (ptr.kind === 'mouse') {
      this.mouse.down = false;
      if (performance.now() - this.mouse.t0 < 200) this.edges.mouseTap = true;
    }
  }

  updMove(p) {
    const L = this.layout;
    let dx = p.x - this.move.ox, dy = p.y - this.move.oy;
    const d = Math.hypot(dx, dy);
    if (d > L.R) { // drag the base along so the stick never "sticks"
      this.move.ox += (dx / d) * (d - L.R);
      this.move.oy += (dy / d) * (d - L.R);
      dx = p.x - this.move.ox; dy = p.y - this.move.oy;
    }
    this.move.x = p.x; this.move.y = p.y;
    const m = Math.min(1, Math.hypot(dx, dy) / L.R);
    const a = Math.atan2(dy, dx);
    const dead = 0.12;
    const mm = m < dead ? 0 : (m - dead) / (1 - dead);
    this.move.vx = Math.cos(a) * mm;
    this.move.vy = Math.sin(a) * mm;
  }

  updAim(p) {
    const L = this.layout;
    const dx = p.x - this.aim.cx, dy = p.y - this.aim.cy;
    const m = Math.min(1, Math.hypot(dx, dy) / L.R);
    this.aim.x = p.x; this.aim.y = p.y;
    this.aim.max = Math.max(this.aim.max, m);
    const a = Math.atan2(dy, dx);
    this.aim.vx = Math.cos(a) * m;
    this.aim.vy = Math.sin(a) * m;
  }

  hitButton(x, y) {
    for (const b of this.buttons) {
      if (!this.isVisible(b.id)) continue;
      if (Math.hypot(x - b.x, y - b.y) < b.r + 6) return b;
    }
    return null;
  }

  press(id) {
    this.edges[id] = true;
    this.held[id] = true;
    if (this.onButton) this.onButton(id);
  }

  keyEdge(code) {
    const map = { Space: 'skill', ShiftLeft: 'skill', KeyQ: 'swap', KeyR: 'reload', KeyF: 'ult', KeyE: 'eject', KeyB: 'recall', KeyG: 'shop', Tab: 'shop', KeyC: 'ability' };
    if (map[code]) this.press(map[code]);
  }

  // Build the sim input for this frame. `worldAim` maps a screen point to an aim vector.
  read(worldAim) {
    const k = this.keys;
    let mx = this.move.vx, my = this.move.vy;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    let ax = 0, ay = 0, fire = false;
    const am = Math.hypot(this.aim.vx, this.aim.vy);
    if (this.aim.id !== null) {
      const held = (performance.now() - this.aim.t0) / 1000;
      if (am > 0.3) { ax = this.aim.vx / am; ay = this.aim.vy / am; fire = true; }
      else if (held > 0.22) fire = true; // hold without dragging = auto-aim fire
    }
    let tap = !!this.edges.tap;
    if (this.mouse.active && worldAim) {
      const v = worldAim(this.mouse.x, this.mouse.y);
      if (this.mouse.down) { ax = v.x; ay = v.y; fire = true; }
      if (this.edges.mouseTap) tap = true;
      // mouse users always aim manually
      if (tap) { ax = v.x; ay = v.y; }
    }
    const e = this.edges;
    const out = { mx, my, ax, ay, fire, tap, skill: !!e.skill, swap: !!e.swap, reload: !!e.reload, ult: !!e.ult, eject: !!e.eject, recall: !!e.recall, ability: !!e.ability };
    this.edges = {};
    return out;
  }
}
