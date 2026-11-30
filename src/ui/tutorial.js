// Guided first match: a short checklist of objectives with an arrow that points
// at what to do next. The match carries on normally once it's done.

import { View, viewArt } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { ACTIVES } from '../data/rangers.js';
import { TIER_INFO } from '../data/creatures.js';
import { fitText, text } from './hud.js';

const STEPS = [
  { title: 'MOVE', hint: 'Drag anywhere on the left half of the screen.', done: (t) => t.moved > 90 },
  { title: 'SHOOT', hint: 'Drag the right stick to aim and fire. A quick tap auto-aims.', done: (t) => t.shots >= 6 },
  { title: 'CONVERT A MINION', hint: 'Knock out an enemy minion in your lane, then stand on it.', done: (t, me) => me.stats.captures >= 1, target: 'minion' },
  { title: 'USE YOUR SKILL', hint: (me) => `Tap the coloured button: ${ACTIVES[me.ranger].name}.`, done: (t, me) => me.stats.actives >= 1 },
  { title: 'RIDE A CREATURE', hint: 'Knock out a small jungle creature and stand on it to climb on.', done: (t, me) => me.stats.bodies >= 1, target: 'creature' },
  { title: 'UPGRADE YOUR GUN', hint: 'Hop off (EXIT), go HOME, then tap SHOP and buy something.', done: (t) => t.bought, target: 'base' },
  { title: 'TAKE A TOWER', hint: 'Push with your minions. Let them tank the tower first.', done: (t, me, g) => g.units.some((u) => u.type === 'tower' && u.team !== me.team && u.dead), target: 'tower' },
];

export class Tutorial {
  constructor(match) {
    this.m = match;
    this.i = 0;
    this.moved = 0;
    this.shots = 0;
    this.bought = false;
    this.flash = 0;
    this.doneAll = false;
    this.last = null;
  }

  onEvent(ev, myId) {
    if (ev.t === 'shot' && ev.id === myId) this.shots++;
    if (ev.t === 'bought' && ev.id === myId) this.bought = true;
  }

  update(dt) {
    const m = this.m, g = m.game, me = m.me();
    if (!me || this.doneAll) return;
    if (this.last && !me.dead) this.moved += Math.hypot(me.x - this.last.x, me.y - this.last.y);
    this.last = { x: me.x, y: me.y };
    this.flash = Math.max(0, this.flash - dt);
    const s = STEPS[this.i];
    if (s && s.done(this, me, g)) {
      this.i++;
      this.flash = 1.2;
      sfx('perfect');
      if (this.i >= STEPS.length) {
        this.doneAll = true;
        m.app.profile.tutorialDone = true;
        m.app.save();
        m.hud.say('TRAINING COMPLETE', '#8ee23a', 3, 'Now win the match. Good luck!');
      }
    }
  }

  draw() {
    if (this.doneAll) return;
    const m = this.m, g = View.g, me = m.me();
    if (!me) return;
    const s = STEPS[this.i];
    const W = View.cssW;
    const d = View.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    // objective card under the timer
    const cw = Math.min(420, W * 0.5), cx = W / 2, cy = Math.max(View.safe.t, 6) + 70;
    g.fillStyle = 'rgba(18,10,34,0.82)';
    g.fillRect(cx - cw / 2, cy - 4, cw, 52);
    g.fillStyle = this.flash > 0 ? '#8ee23a' : '#ffc83a';
    g.fillRect(cx - cw / 2, cy - 4, 3, 52);
    g.font = '16px BoldPixels'; g.textAlign = 'left';
    text(g, `TRAINING ${this.i + 1}/${STEPS.length}`, cx - cw / 2 + 10, cy + 10, '#a99cc8', 1);
    g.font = '24px BoldPixels';
    fitText(g, s.title, cx - cw / 2 + 10, cy + 28, cw - 20, '#ffc83a', 'left');
    g.font = '16px BoldPixels';
    const hint = typeof s.hint === 'function' ? s.hint(me) : s.hint;
    fitText(g, hint, cx - cw / 2 + 10, cy + 44, cw - 20, '#f4efe6', 'left', 1);
    // skip
    this.skipRect = { x: cx + cw / 2 - 46, y: cy - 4, w: 46, h: 18 };
    g.textAlign = 'right';
    text(g, 'SKIP', cx + cw / 2 - 8, cy + 10, '#a99cc8', 1);
    // pointer toward the objective
    const tgt = this.targetFor(s, me);
    if (tgt) this.arrow(tgt);
  }

  tapAt(x, y) {
    const r = this.skipRect;
    if (r && !this.doneAll && x >= r.x && x <= r.x + r.w && y >= r.y - 6 && y <= r.y + r.h + 6) {
      this.doneAll = true;
      this.m.app.profile.tutorialDone = true;
      this.m.app.save();
      sfx('close');
      return true;
    }
    return false;
  }

  targetFor(s, me) {
    const g = this.m.game;
    const u = g.rangerUnit(me);
    const near = (list) => list.reduce((b, c) => (!b || Math.hypot(c.x - u.x, c.y - u.y) < Math.hypot(b.x - u.x, b.y - u.y) ? c : b), null);
    if (s.target === 'minion') {
      const down = near(g.creatures.filter((c) => c.role === 'minion' && c.state === 'downed' && c.team !== me.team && !c.converted));
      return down || near(g.creatures.filter((c) => c.role === 'minion' && c.team !== me.team && c.state !== 'dead'));
    }
    if (s.target === 'creature') {
      const down = near(g.creatures.filter((c) => c.role === 'jungle' && c.state === 'downed' && TIER_INFO[c.tier].stage <= me.stage));
      return down || near(g.creatures.filter((c) => c.role === 'jungle' && !c.rider && c.state !== 'dead' && TIER_INFO[c.tier].stage <= me.stage));
    }
    if (s.target === 'base') { const b = g.map.rooms.find((r) => r.role === 'base' && r.team === me.team); return g.canShop(me) ? null : b.spawn; }
    if (s.target === 'tower') return near(g.units.filter((t) => t.type === 'tower' && t.team !== me.team && !t.dead && !t.shielded));
    return null;
  }

  arrow(t) {
    const m = this.m, g = View.g;
    const v = viewArt();
    const left = m.world.cam.x - v.w / 2, top = m.world.cam.y - v.h / 2;
    let x = (t.x - left) * View.scale, y = (t.y - 10 - top) * View.scale;
    const W = View.cssW, H = View.cssH, pad = 46;
    const on = x > pad && x < W - pad && y > pad + 60 && y < H - pad;
    const bob = Math.sin(performance.now() / 160) * 4;
    g.save();
    if (on) {
      // bouncing marker over the target
      g.translate(x, y - 26 + bob);
      g.fillStyle = '#ffc83a'; g.strokeStyle = '#1a1020'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 10); g.lineTo(-8, -2); g.lineTo(8, -2); g.closePath(); g.stroke(); g.fill();
    } else {
      // edge arrow pointing off-screen
      const cx = W / 2, cy = H / 2, a = Math.atan2(y - cy, x - cx);
      const ex = Math.max(pad, Math.min(W - pad, cx + Math.cos(a) * W)), ey = Math.max(pad + 60, Math.min(H - pad, cy + Math.sin(a) * H));
      g.translate(ex, ey); g.rotate(a);
      g.fillStyle = '#ffc83a'; g.strokeStyle = '#1a1020'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(14 + bob, 0); g.lineTo(-4 + bob, -10); g.lineTo(-4 + bob, 10); g.closePath(); g.stroke(); g.fill();
    }
    g.restore();
  }
}
