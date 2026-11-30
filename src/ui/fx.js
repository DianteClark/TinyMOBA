// Client-side juice: particles, floating numbers, explosions, beams.
// Driven by the simulation's event stream, never affects gameplay.

import { anim, drawStrip, drawFrame, Assets, skinFrame } from '../core/assets.js';
import { ELEMENT_INFO } from '../data/weapons.js';
import { RANGERS, STAGES } from '../data/rangers.js';

export class FX {
  constructor() {
    this.parts = [];
    this.texts = [];
    this.sprites = [];
    this.lines = [];
    this.rings = [];
    this.shake = 0;
    this.flashes = [];
    this.kick = { x: 0, y: 0 };
    this.hitstop = 0;
    this.hurtFlash = 0;
  }

  update(dt) {
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += (p.g || 0) * dt;
      if (p.floor !== undefined && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.35; p.vx *= 0.5; if (Math.abs(p.vy) < 12) { p.vy = 0; p.g = 0; } }
      p.vx *= Math.exp(-dt * (p.drag || 2)); p.vy *= Math.exp(-dt * (p.drag || 2));
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= dt * (t.rise || 18); }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const s of this.sprites) s.t += dt;
    this.sprites = this.sprites.filter((s) => s.t < s.dur);
    for (const l of this.lines) l.life -= dt;
    this.lines = this.lines.filter((l) => l.life > 0);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.dur);
    this.shake = Math.max(0, this.shake - dt * 18);
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < f.dur);
    this.kick.x *= Math.exp(-dt * 18); this.kick.y *= Math.exp(-dt * 18);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
  }

  // chunky bits that arc out and bounce on the ground
  debris(x, y, colors, n) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.1 + Math.random() * 0.8), s = 60 + Math.random() * 110;
      this.parts.push({ x: x + (Math.random() - 0.5) * 12, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 300, floor: y + 24 + Math.random() * 10, life: 1 + Math.random() * 0.6, max: 1.4, color: colors[i % colors.length], size: 1 + (Math.random() < 0.5 ? 1 : 0), drag: 0.6, shell: true });
    }
  }

  burst(x, y, color, n = 6, speed = 60, life = 0.4, size = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 10, life: life * (0.6 + Math.random() * 0.6), max: life, color, size: size + (Math.random() < 0.3 ? 1 : 0), drag: 4 });
    }
  }

  text(x, y, str, color, opts = {}) {
    // fan numbers out so rapid hits don't print on top of each other
    let ox = (Math.random() - 0.5) * 6;
    for (const t of this.texts) if (Math.abs(t.x - x - ox) < 10 && Math.abs(t.y - y) < 8 && t.life > t.max * 0.6) { ox += (Math.random() < 0.5 ? -1 : 1) * 10; }
    this.texts.push({ x: x + ox, y, str: String(str), color, life: opts.life || 0.8, max: opts.life || 0.8, big: !!opts.big, rise: opts.rise });
  }

  sprite(frames, x, y, dur, opts = {}) {
    if (!frames || !frames.length) return;
    this.sprites.push({ frames, x, y, t: 0, dur, ...opts });
  }

  ring(x, y, r, color, dur = 0.35) { this.rings.push({ x, y, r, color, t: 0, dur }); }

  line(x0, y0, x1, y1, color, life = 0.15, w = 1) { this.lines.push({ x0, y0, x1, y1, color, life, max: life, w }); }

  // Translate a sim event into effects. `me` is the local ranger id.
  onEvent(ev, game, me) {
    const elc = (e) => (ELEMENT_INFO[e] || ELEMENT_INFO.none).color;
    switch (ev.t) {
      case 'dmg': {
        // only numbers that matter to you: damage you deal and damage you take
        const mine = ev.id === me || game.ents.get(ev.id)?.rider === me;
        const byMe = ev.by === me;
        if (!mine && !byMe && me !== -1) break;
        const color = ev.crit ? '#ffe23a' : mine ? '#ff6a6a' : '#ffffff';
        this.burst(ev.x, ev.y + 6, ev.crit ? '#ffe23a' : '#ffffff', ev.crit ? 6 : 3, 70, 0.22);
        if (mine && ev.n >= 8) { this.shake = Math.max(this.shake, Math.min(3, ev.n / 15)); this.hurtFlash = 0.18; }
        if (byMe && (ev.crit || ev.n >= 40)) this.hitstop = Math.max(this.hitstop || 0, 0.035);
        if (ev.n >= 1 || ev.crit) this.text(ev.x, ev.y, ev.n + (ev.crit ? '!' : ''), color, { big: ev.crit || ev.n >= 50 });
        break;
      }
      case 'shot': {
        // muzzle flash + sparks; brass for bullet guns; recoil kick for the shooter
        if (ev.a === undefined) break;
        const ca = Math.cos(ev.a), sa = Math.sin(ev.a);
        const mx = ev.x + ca * 12, my = ev.y - 9 + sa * 9;
        const heavy = ev.cls === 'shotgun' || ev.cls === 'launcher' || ev.cls === 'sniper' || ev.cls === 'heavy';
        this.flashes.push({ x: mx, y: my, a: ev.a, t: 0, dur: heavy ? 0.09 : 0.06, r: heavy ? 6 : 4, color: ev.el ? elc(ev.el) : '#fff3b0' });
        for (let i = 0; i < (heavy ? 4 : 2); i++) {
          const sp = 70 + Math.random() * 60, da = (Math.random() - 0.5) * 0.9;
          this.parts.push({ x: mx, y: my, vx: Math.cos(ev.a + da) * sp, vy: Math.sin(ev.a + da) * sp, life: 0.12, max: 0.12, color: '#ffe9a0', size: 1, drag: 8 });
        }
        if (ev.cls !== 'bow' && ev.cls !== 'energy' && ev.cls !== 'melee' && ev.cls !== 'throw' && Math.random() < 0.7) {
          const side = ca >= 0 ? -1 : 1;
          this.parts.push({ x: ev.x, y: ev.y - 9, vx: side * (25 + Math.random() * 25), vy: -55 - Math.random() * 25, g: 260, floor: ev.y - 1, life: 0.6, max: 0.6, color: '#e8b040', size: 1, drag: 1, shell: true });
        }
        if (ev.id === me) { this.kick = { x: -ca * (heavy ? 3 : 1), y: -sa * (heavy ? 3 : 1) }; if (heavy) this.shake = Math.max(this.shake, 1.5); }
        break;
      }
      case 'active': {
        const C = { red: '#ff7a2a', blu: '#4fc3ff', green: '#8ee23a', yellow: '#ffe23a', purple: '#c46cff', grey: '#d8f4ff' }[ev.kind] || '#fff';
        if (ev.kind === 'blu') { for (let i = 0; i < 16; i++) { const a = Math.atan2(ev.ay, ev.ax) + (Math.random() - 0.5) * 1.3, sp = 120 + Math.random() * 80; this.parts.push({ x: ev.x, y: ev.y - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.4, color: i % 2 ? '#4fc3ff' : '#d8f4ff', size: 2, drag: 4 }); } }
        else if (ev.kind === 'grey') { this.ring(ev.x, ev.y, 56, C, 0.4); this.burst(ev.x, ev.y - 8, '#d8f4ff', 14, 70, 0.5); }
        else if (ev.kind === 'green') { this.ring(ev.x, ev.y, 42, C, 0.6); this.burst(ev.x, ev.y - 4, C, 12, 40, 0.8); }
        else if (ev.kind === 'purple') { this.burst(ev.x, ev.y - 8, C, 12, 60, 0.4); }
        else this.ring(ev.x, ev.y, 20, C, 0.25);
        break;
      }
      case 'guard': if (Math.random() < 0.5) this.burst(ev.x, ev.y, '#d8f4ff', 3, 40, 0.25); break;
      case 'tele': break;
      case 'breach': this.shake = Math.max(this.shake, 3); break;
      case 'droplanded': this.sprite(anim('wood/effects/explosion', 'explosion'), ev.x, ev.y - 6, 0.5, { scale: 0.7 }); this.ring(ev.x, ev.y, 34, '#ffc83a', 0.5); this.debris(ev.x, ev.y - 4, ['#c89a50', '#8a6030', '#ffe8a0'], 14); this.shake = Math.max(this.shake, 3); break;
      case 'dropopen': this.burst(ev.x, ev.y - 8, '#ffc83a', 26, 110, 0.9); this.ring(ev.x, ev.y, 40, '#ffc83a', 0.6); if (ev.id === me) this.text(ev.x, ev.y - 34, 'OVERCHARGED!', '#ffc83a', { big: true, life: 1.6 }); break;
      case 'heal': if (ev.n >= 3) this.text(ev.x, ev.y - 18, '+' + ev.n, '#8ee23a'); break;
      case 'gold': if (ev.id === me) this.text(ev.x + 14, ev.y - 10, '+' + ev.n + 'g', '#ffc83a', { life: 0.9, rise: 26 }); break;
      case 'impact': this.sprite([3, 4], ev.x, ev.y, 0.14, { strip: ev.strip }); break;
      case 'fizzle': this.sprite([4], ev.x, ev.y, 0.08, { strip: ev.strip }); break;
      case 'boom': {
        const fr = anim('wood/effects/explosion', 'explosion');
        const scale = Math.min(1, ev.r / 36);
        this.sprite(fr, ev.x, ev.y, 0.5, { scale });
        if (ev.el) this.burst(ev.x, ev.y, elc(ev.el), 10, 90, 0.5);
        this.shake = Math.max(this.shake, Math.min(5, ev.r / 8));
        break;
      }
      case 'react': this.text(ev.x, ev.y - 14, ev.txt, ev.c, { big: true, life: 0.9 }); break;
      case 'zap': this.line(ev.x0, ev.y0, ev.x1, ev.y1, '#ffe23a', 0.18, 1); break;
      case 'beam': this.line(ev.x0, ev.y0, ev.x1, ev.y1, ev.el ? elc(ev.el) : '#ff4a6a', 0.3, 4); this.shake = 3; break;
      case 'swing': this.sprite(['wood/effects/melee_attack'], ev.x + Math.cos(ev.a) * 14, ev.y - 8 + Math.sin(ev.a) * 12, 0.12, { rot: ev.a, sub: 32 }); break;
      case 'downed': this.burst(ev.x, ev.y - 6, '#ffffff', 6, 50, 0.4); break;
      case 'pop': case 'poof': this.burst(ev.x, ev.y - 6, '#d8d0ff', 10, 60, 0.5); this.sprite(anim('wood/effects/explosion', 'explosion').slice(5), ev.x, ev.y - 4, 0.25, { scale: 0.4 }); break;
      case 'convert': this.ring(ev.x, ev.y, 18, ev.team === 'blue' ? '#4fc3ff' : '#ff5a6e', 0.4); this.text(ev.x, ev.y - 22, 'CONVERTED', ev.team === 'blue' ? '#4fc3ff' : '#ff5a6e'); break;
      case 'possess': this.ring(ev.x, ev.y, 26, '#ffc83a', 0.5); this.burst(ev.x, ev.y - 8, '#ffc83a', 14, 80, 0.6); break;
      case 'eject': this.ring(ev.x, ev.y, 20, '#ffffff', 0.3); break;
      case 'death': {
        // the ranger tumbles off-screen like a knocked-out cartoon
        const r = game.ents.get(ev.id);
        if (r && r.ranger && RANGERS[r.ranger]) {
          const key = anim(STAGES[r.stage || 0].dir(RANGERS[r.ranger].folder), 'idle')[0];
          const side = Math.random() < 0.5 ? -1 : 1;
          this.sprites.push({ frames: [key], x: ev.x, y: ev.y - 10, t: 0, dur: 0.9, toss: { vx: side * 60, vy: 150, spin: side * 12 }, skin: r.skin });
        }
        this.burst(ev.x, ev.y - 8, '#ff5a6e', 14, 80, 0.7);
        this.ring(ev.x, ev.y, 30, '#ffffff', 0.35);
        this.sprite(['wood/effects/dead_spirit'], ev.x, ev.y - 10, 1.2, { float: 30 });
        if (ev.by === me) { this.text(ev.x, ev.y - 30, 'KO!', '#ffc83a', { big: true, life: 1.1 }); this.hitstop = Math.max(this.hitstop || 0, 0.08); this.shake = Math.max(this.shake, 4); }
        if (ev.id === me) this.shake = Math.max(this.shake, 6);
        break;
      }
      case 'level': if (ev.id === me) { this.text(ev.x, ev.y - 30, 'LEVEL ' + ev.level, '#ffc83a', { big: true, life: 1.4 }); this.ring(ev.x, ev.y, 30, '#ffc83a', 0.5); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.parts.push({ x: ev.x, y: ev.y - 8, vx: Math.cos(a) * 30, vy: -60 - Math.random() * 40, life: 0.8, max: 0.8, color: i % 2 ? '#ffc83a' : '#fff3b0', size: 1, drag: 1.5 }); } } break;
      case 'evolve': this.ring(ev.x, ev.y, 34, '#ffc83a', 0.6); this.burst(ev.x, ev.y - 10, '#ffe9a0', 24, 120, 0.9); this.text(ev.x, ev.y - 34, ev.stage === 2 ? 'ULTRA!' : 'SUPER!', '#ffc83a', { big: true, life: 1.8 }); break;
      case 'fall': this.burst(ev.x, ev.y, '#2a1f4a', 6, 30, 0.4); break;
      case 'quake': this.ring(ev.x, ev.y, 46, '#ffe9a0', 0.35); this.shake = 6; break;
      case 'land': this.ring(ev.x, ev.y, 28, '#ffffff', 0.25); this.shake = Math.max(this.shake, 2); break;
      case 'perfect': this.text(ev.x, ev.y - 28, 'PERFECT', '#ffc83a', { big: true }); break;
      case 'towerdown': {
        this.sprite(anim('wood/effects/explosion', 'explosion'), ev.x, ev.y - 20, 0.7, { scale: 1.2 });
        this.sprite(anim('wood/effects/explosion', 'explosion'), ev.x - 8, ev.y - 40, 0.8, { scale: 0.8 });
        this.debris(ev.x, ev.y - 24, ['#c8d0d8', '#8a96a8', '#5a6478', ev.team === 'blue' ? '#4fc3ff' : '#ff5a6e'], 26);
        this.ring(ev.x, ev.y, 60, '#ffffff', 0.5);
        this.shake = 9; this.hitstop = 0.12;
        break;
      }
      case 'coredown': {
        for (let i = 0; i < 4; i++) this.sprite(anim('wood/effects/explosion', 'explosion'), ev.x + (Math.random() - 0.5) * 40, ev.y - 10 - Math.random() * 40, 0.9, { scale: 1.3 });
        this.debris(ev.x, ev.y - 30, ['#ffcc66', '#e07040', '#a84030', '#fff3b0'], 40);
        this.ring(ev.x, ev.y, 90, '#ffffff', 0.8);
        this.shake = 14; this.hitstop = 0.35;
        break;
      }
      case 'fruit': this.burst(ev.x, ev.y - 6, '#8ee23a', 10, 50, 0.5); break;
      case 'chest': this.burst(ev.x, ev.y - 6, '#ffc83a', 18, 90, 0.7); break;
      case 'dodge': this.burst(ev.x, ev.y - 4, '#ffffff', 5, 40, 0.3); break;
      case 'ult': this.ring(ev.x, ev.y, 60, '#ffffff', 0.5); this.shake = 6; break;
      case 'splash': this.burst(ev.x, ev.y, '#ffb06a', 12, 60, 0.5); break;
      case 'deflect': this.burst(ev.x, ev.y, '#ffffff', 5, 60, 0.2); break;
      case 'recalled': case 'respawn': this.ring(ev.x, ev.y, 22, '#ffffff', 0.4); break;
      default: break;
    }
  }

  draw(g, time) {
    for (const f of this.flashes) {
      const k = 1 - f.t / f.dur;
      g.globalAlpha = k;
      g.fillStyle = f.color;
      const r = f.r * (0.6 + k * 0.5);
      g.beginPath(); g.arc(f.x, f.y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(f.x, f.y, r * 0.5, 0, Math.PI * 2); g.fill();
      g.fillRect(Math.round(f.x + Math.cos(f.a) * r), Math.round(f.y + Math.sin(f.a) * r), 2, 1);
    }
    g.globalAlpha = 1;
    for (const r of this.rings) {
      const k = r.t / r.dur;
      g.globalAlpha = 1 - k;
      g.strokeStyle = r.color;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(r.x, r.y, r.r * (0.3 + k * 0.9), r.r * (0.3 + k * 0.9) * 0.55, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const s of this.sprites) {
      const k = s.t / s.dur;
      const i = Math.min(s.frames.length - 1, Math.floor(k * s.frames.length));
      if (s.strip) { drawStrip(g, s.strip, s.frames[i], s.x, s.y); continue; }
      const key = s.frames[i];
      const f = Assets.frames[key];
      if (!f) continue;
      if (s.toss) {
        const t = s.t, T = s.toss;
        g.save();
        g.translate(s.x + T.vx * t, s.y - (T.vy * t - 0.5 * 420 * t * t));
        g.rotate(T.spin * t);
        g.globalAlpha = Math.max(0, 1 - k * k);
        const sk = s.skin && s.skin !== 'classic' ? skinFrame(key, s.skin) : null;
        if (sk) g.drawImage(sk, -f[2] / 2, -f[3] / 2);
        else g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] / 2, f[2], f[3]);
        g.restore();
        continue;
      }
      g.save();
      g.translate(s.x, s.y - (s.float ? k * s.float : 0));
      if (s.rot) g.rotate(s.rot);
      const sc = s.scale || 1;
      g.scale(sc, sc);
      if (s.float) g.globalAlpha = 1 - k;
      const w = s.sub || f[2];
      g.drawImage(Assets.atlas, f[0], f[1], w, f[3], -w / 2, -f[3] / 2, w, f[3]);
      g.restore();
    }
    for (const p of this.parts) {
      g.globalAlpha = Math.min(1, p.life / (p.max * 0.5));
      g.fillStyle = p.color;
      g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    g.globalAlpha = 1;
    for (const l of this.lines) {
      g.globalAlpha = l.life / l.max;
      g.strokeStyle = l.color;
      g.lineWidth = l.w;
      g.beginPath();
      if (l.w <= 1) {
        // jagged lightning
        g.moveTo(l.x0, l.y0);
        const n = 5;
        for (let i = 1; i < n; i++) g.lineTo(l.x0 + (l.x1 - l.x0) * i / n + (Math.random() - 0.5) * 6, l.y0 + (l.y1 - l.y0) * i / n + (Math.random() - 0.5) * 6);
        g.lineTo(l.x1, l.y1);
      } else { g.moveTo(l.x0, l.y0); g.lineTo(l.x1, l.y1); }
      g.stroke();
      if (l.w > 1) { g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.stroke(); }
    }
    g.globalAlpha = 1;
  }

  drawTexts(g) {
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const t of this.texts) {
      const k = 1 - t.life / t.max;
      g.globalAlpha = Math.min(1, t.life / (t.max * 0.4));
      const size = 16;
      g.font = `${size}px BoldPixels`;
      const pop = k < 0.15 ? 1 + (0.15 - k) * 3 : 1;
      g.save();
      g.translate(Math.round(t.x), Math.round(t.y));
      g.scale(pop, pop);
      g.fillStyle = '#1a1020';
      g.fillText(t.str, 1, 1);
      g.fillText(t.str, -1, 1);
      g.fillText(t.str, 0, 2);
      g.fillStyle = t.color;
      g.fillText(t.str, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
