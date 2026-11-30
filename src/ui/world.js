// Draws the world: ground, hazards, y-sorted walls/props/units, projectiles,
// bars and effects. All in art pixels; the camera scales to the screen.

import { Assets, anim, drawFrame, drawStrip, drawRotated, frameSize, drawDeco, skinFrame } from '../core/assets.js';
import { DECO } from '../data/deco_frames.js';
import { DECOR } from '../data/biomes.js';
import { View, viewArt } from '../core/view.js';
import { MapRenderer } from '../game/maprender.js';
import { TOWER_FRAMES, LIQUIDS } from '../data/biomes.js';
import { CREATURES, TIER_INFO } from '../data/creatures.js';
import { STAGES, RANGERS } from '../data/rangers.js';
import { ELEMENT_INFO, CLASSES } from '../data/weapons.js';
import { T, LIQUID, GATE } from '../game/map.js';
const TOWER_RANGE = 150;
import { wstats } from '../game/combat.js';

import { TEAM_C } from './palette.js';
const DUST = { forest: '#a8d080', autumn: '#d8a070', canyon: '#e0c098', crystal: '#d8e4f0', dunes: '#f8e0a0', volcano: '#c89088', snow: '#ffffff', gold: '#ffe8a0', jungle: '#b0c890', reef: '#d0f0ec' };
const whiteCache = new Map();

function whiteFrame(key) {
  let c = whiteCache.get(key);
  if (c) return c;
  const f = Assets.frames[key];
  if (!f) return null;
  c = document.createElement('canvas');
  c.width = f[2]; c.height = f[3];
  const g = c.getContext('2d');
  g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, f[2], f[3]);
  whiteCache.set(key, c);
  return c;
}

export class WorldView {
  constructor(game, fx) {
    this.game = game;
    this.fx = fx;
    this.mr = new MapRenderer(game.map);
    this.cam = { x: 0, y: 0 };
    this.me = null;
    this.time = 0;
    this.alpha = 1;
    this.focusAim = { x: 0, y: 0 };
  }

  pos(e) {
    if (this.pred && e.id === this.pred.id) return [this.pred.x, this.pred.y];
    const a = this.alpha;
    if (e.ox === undefined) return [e.x, e.y];
    return [e.ox + (e.x - e.ox) * a, e.oy + (e.y - e.oy) * a];
  }

  follow(dt, target, snap) {
    const v = viewArt();
    let tx = target.x, ty = target.y - 8;
    if (this.me && !this.me.dead) {
      this.focusAim.x += ((this.me.aimX || 0) * 22 - this.focusAim.x) * Math.min(1, dt * 3);
      this.focusAim.y += ((this.me.aimY || 0) * 14 - this.focusAim.y) * Math.min(1, dt * 3);
      tx += this.focusAim.x; ty += this.focusAim.y;
    }
    const k = snap ? 1 : Math.min(1, dt * 7);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    const mw = this.game.map.w * T, mh = this.game.map.h * T;
    const hw = v.w / 2, hh = v.h / 2;
    // let the camera drift past the map edge so a unit at the edge isn't under the controls
    const mx = Math.min(140, hw * 0.5), my = Math.min(70, hh * 0.5);
    this.cam.x = Math.max(hw - mx, Math.min(mw - hw + mx, this.cam.x));
    this.cam.y = Math.max(hh - my, Math.min(mh - hh + my, this.cam.y));
  }

  render(dt) {
    const g = View.g;
    const game = this.game;
    this.time += dt;
    this.lastDt = dt;
    this.mr.ensure();
    const v = viewArt();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = Assets.voidColor;
    g.fillRect(0, 0, View.canvas.width, View.canvas.height);
    const shake = this.fx.shake;
    const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
    const kick = this.fx.kick || { x: 0, y: 0 };
    const left = this.cam.x - v.w / 2 + sx + kick.x, top = this.cam.y - v.h / 2 + sy + kick.y;
    // snap camera to device pixels to keep pixel art crisp
    const px = View.px;
    const ox = Math.round(-left * px) / px, oy = Math.round(-top * px) / px;
    g.setTransform(px, 0, 0, px, ox * px, oy * px);
    g.imageSmoothingEnabled = false;
    this.view = { x0: left - 32, y0: top - 48, x1: left + v.w + 32, y1: top + v.h + 64 };

    this.drawVoid(g, left, top, v);
    const c = this.mr.canvas;
    const sx0 = Math.max(0, Math.floor(left)), sy0 = Math.max(0, Math.floor(top));
    const sw = Math.min(c.width - sx0, Math.ceil(v.w) + 2), sh = Math.min(c.height - sy0, Math.ceil(v.h) + 2);
    if (sw > 0 && sh > 0) g.drawImage(c, sx0, sy0, sw, sh, sx0, sy0, sw, sh);

    this.drawLiquidShimmer(g);
    this.drawGroundMarks(g);
    this.drawZones(g);
    this.drawTraps(g);
    this.drawTelegraphs(g);
    this.drawSorted(g);
    this.drawGhost(g);
    this.drawAmbient(g);
    this.drawGlow(g);
    this.drawProjectiles(g);
    this.fx.draw(g, this.time);
    this.drawOverlays(g);
    this.fx.drawTexts(g);
    this.drawShiftWarning(g);
    this.drawVignette(g);
  }

  // Screen-space vignette; flashes red when you take a hit.
  drawVignette(g) {
    if (this.low && !(this.fx.hurtFlash > 0)) return;
    const W = View.canvas.width, H = View.canvas.height;
    if (!this.vig || this.vig.width !== W || this.vig.height !== H) {
      this.vig = document.createElement('canvas');
      this.vig.width = W; this.vig.height = H;
      const vg = this.vig.getContext('2d');
      const gr = vg.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(255,255,255,1)');
      vg.fillStyle = gr; vg.fillRect(0, 0, W, H);
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    // the cached mask is white; tint it with a composite on a scratch pass
    g.globalAlpha = 0.22;
    g.drawImage(tintVig(this.vig, '#14082a'), 0, 0);
    if (this.fx.hurtFlash > 0) { g.globalAlpha = Math.min(0.55, this.fx.hurtFlash * 3); g.drawImage(tintVig(this.vig, '#ff2030'), 0, 0); }
    g.restore();
  }

  // Faint silhouette of the local player drawn over walls/props so you never lose yourself.
  drawGhost(g) {
    const me = this.me;
    if (!me || me.dead) return;
    const u = this.game.rangerUnit(me);
    const [x, y] = this.pos(u);
    if (!this.occluded(x, y, u.r || 6)) return;
    g.globalAlpha = 0.4;
    if (u === me) {
      const key = this.rangerFrames(me).idle[0];
      const [w, h] = frameSize(key);
      const wk = whiteFrame(key);
      if (wk) g.drawImage(wk, Math.round(x - w / 2), Math.round(y - h + 6));
    } else {
      const d = CREATURES[u.kind];
      const key = anim(d.dir, d.idle)[0];
      const [w, h] = frameSize(key);
      const wk = whiteFrame(key);
      if (wk) g.drawImage(wk, Math.round(x - w / 2), Math.round(y - h + Math.round(h * 0.08) - (u.z || 0)));
    }
    g.globalAlpha = 1;
  }

  occluded(x, y, r) {
    const m = this.game.map;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    for (const dx of [-1, 0, 1]) if (m.get(tx + dx, ty + 1) === 2 && Math.abs((tx + dx) * T + 8 - x) < 8 + r) return true;
    for (const p of m.props) if (p.y > y && p.y - p.tall < y - 4 && Math.abs(p.x - x) < p.w / 2 && p.tall > 20) return true;
    for (const c of this.game.units) if (c.type === 'core' && y < c.y && y > c.y - 56 && Math.abs(c.x - x) < 34) return true;
    return false;
  }

  inView(x, y, pad = 0) {
    const vw = this.view;
    return x > vw.x0 - pad && x < vw.x1 + pad && y > vw.y0 - pad && y < vw.y1 + pad;
  }

  drawVoid(g, left, top, v) {
    // deep layer: stars and nebula on a repeating tile, scrolled at half speed
    if (!this.voidLayers) this.voidLayers = buildVoidLayers();
    const L = this.voidLayers;
    for (const [cv, par, drift] of [[L.far, 0.35, 3], [L.near, 0.65, 7]]) {
      const S = cv.width;
      const ox = left * (1 - par) + this.time * drift;
      const oy = top * (1 - par);
      const sx = ((left - ox) % S + S) % S, sy = ((top - oy) % S + S) % S;
      for (let y = top - sy; y < top + v.h; y += S) {
        for (let x = left - sx; x < left + v.w; x += S) g.drawImage(cv, Math.round(x), Math.round(y));
      }
    }
    // twinkling motes
    const t = this.time;
    for (let i = 0; i < 40; i++) {
      const x = ((i * 97.3 + t * (4 + (i % 5))) % (v.w + 40)) + left - 20;
      const y = ((i * 53.7 + (i % 7) * 13) % (v.h + 40)) + top - 20;
      g.fillStyle = `rgba(255,240,255,${0.08 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2 + i))})`;
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  // Additive halos for torches, campfires and lava so rooms feel lit.
  drawGlow(g) {
    if (this.low) return;
    const m = this.game.map;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const p of m.props) {
      if (!p.glow || !this.inView(p.x, p.y, 60)) continue;
      const fl = 0.85 + 0.15 * Math.sin(this.time * 9 + p.phase * 7) + 0.05 * Math.sin(this.time * 23 + p.phase);
      const rad = (p.big ? 46 : 34) * fl;
      g.globalAlpha = p.big ? 0.55 : 0.45;
      g.drawImage(glowSprite(p.glow), p.x - rad, p.y - p.tall * 0.7 - rad, rad * 2, rad * 2);
    }
    // lava pools breathe light
    const vw = this.view;
    const x0 = Math.max(0, Math.floor(vw.x0 / T)), x1 = Math.min(m.w - 1, Math.ceil(vw.x1 / T));
    const y0 = Math.max(0, Math.floor(vw.y0 / T)), y1 = Math.min(m.h - 1, Math.ceil(vw.y1 / T));
    const lava = glowSprite('255,110,30');
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (m.tiles[y * m.w + x] !== LIQUID || ((x + y) & 1)) continue;
        const r = m.roomAtTile(x, y);
        if (!r || r.liquid !== 'lava') continue;
        g.globalAlpha = 0.22 + 0.08 * Math.sin(this.time * 2 + x * 0.9 + y);
        g.drawImage(lava, x * T - 16, y * T - 16, 48, 48);
      }
    }
    g.restore();
  }

  // Weather and life: fireflies, falling leaves, snow, embers, dust, sparkles, bubbles.
  drawAmbient(g) {
    if (this.low) return;
    const t = this.time;
    for (const room of this.game.map.rooms) {
      const rx = room.x0 * T, ry = room.y0 * T, rw = room.w * T, rh = room.h * T;
      if (rx > this.view.x1 || rx + rw < this.view.x0 || ry > this.view.y1 || ry + rh < this.view.y0) continue;
      const kind = DECOR[room.biome]?.ambient;
      if (!kind) continue;
      const n = kind === 'snow' ? 40 : kind === 'dust' ? 18 : 22;
      for (let i = 0; i < n; i++) {
        const s1 = hash(room.id * 131 + i), s2 = hash(room.id * 71 + i * 3 + 1), s3 = hash(i * 17 + room.id);
        let x, y, a, c, w = 1, h = 1;
        if (kind === 'firefly') {
          x = rx + 16 + s1 * (rw - 32) + Math.sin(t * 0.6 + i) * 14;
          y = ry + 24 + s2 * (rh - 40) + Math.cos(t * 0.5 + i * 2) * 10;
          a = Math.max(0, Math.sin(t * 1.7 + i * 2.3)) * 0.9;
          c = '230,255,140';
          g.fillStyle = `rgba(${c},${a * 0.3})`; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
        } else if (kind === 'leaves') {
          const life = (t * 0.12 + s3) % 1;
          x = rx + s1 * rw + Math.sin(t * 2 + i) * 6 + life * 30;
          y = ry + life * rh;
          a = Math.min(1, (1 - life) * 3, life * 6) * 0.9;
          c = s2 < 0.5 ? '230,120,50' : '240,180,60'; w = 2;
        } else if (kind === 'snow') {
          const life = (t * 0.09 * (0.7 + s2 * 0.6) + s3) % 1;
          x = rx + s1 * rw + Math.sin(t * 1.3 + i) * 5;
          y = ry + life * rh;
          a = Math.min(1, (1 - life) * 4, life * 8) * 0.85;
          c = '255,255,255'; if (s2 > 0.7) { w = 2; h = 2; }
        } else if (kind === 'embers') {
          const life = (t * 0.25 * (0.6 + s2) + s3) % 1;
          x = rx + s1 * rw + Math.sin(t * 3 + i) * 4;
          y = ry + rh - life * rh;
          a = (1 - life) * 0.9;
          c = s2 < 0.5 ? '255,160,60' : '255,220,120';
        } else if (kind === 'dust') {
          const life = (t * 0.05 * (0.6 + s2) + s3) % 1;
          x = rx + life * rw; y = ry + 20 + s1 * (rh - 30) + Math.sin(t + i) * 4;
          a = Math.min(1, (1 - life) * 4, life * 4) * 0.35; c = '255,240,210'; w = 2;
        } else if (kind === 'sparkle') {
          x = rx + 16 + s1 * (rw - 32); y = ry + 24 + s2 * (rh - 40);
          const k = Math.max(0, Math.sin(t * 2.2 + i * 1.7));
          a = k * k * 0.9; c = '255,255,255';
          if (a > 0.5) { g.fillStyle = `rgba(${c},${a * 0.6})`; g.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); g.fillRect(Math.round(x), Math.round(y) - 1, 1, 3); }
        } else if (kind === 'bubbles') {
          const life = (t * 0.15 * (0.6 + s2) + s3) % 1;
          x = rx + s1 * rw + Math.sin(t * 2 + i) * 3; y = ry + rh - life * rh;
          a = Math.min(1, (1 - life) * 3) * 0.6; c = '200,250,255';
          g.strokeStyle = `rgba(${c},${a})`; g.lineWidth = 1;
          g.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, 2, 2);
          continue;
        }
        if (x < rx || x > rx + rw || y < ry + 8 || y > ry + rh) continue;
        g.fillStyle = `rgba(${c},${a})`;
        g.fillRect(Math.round(x), Math.round(y), w, h);
      }
    }
  }

  drawLiquidShimmer(g) {
    const m = this.game.map;
    const vw = this.view;
    const x0 = Math.max(0, Math.floor(vw.x0 / T)), x1 = Math.min(m.w - 1, Math.ceil(vw.x1 / T));
    const y0 = Math.max(0, Math.floor(vw.y0 / T)), y1 = Math.min(m.h - 1, Math.ceil(vw.y1 / T));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (m.tiles[y * m.w + x] !== LIQUID) continue;
        if (m.get(x, y - 1) !== LIQUID) continue;
        // bubbling lava / acid
        const rr = m.roomAtTile(x, y);
        if (rr && rr.liquid !== 'water') {
          const cyc = (this.time * 0.5 + hash(x * 7919 + y * 104729) * 4) % 4;
          if (cyc < 1) {
            if (rr.liquid === 'lava') drawFrame(g, `vulcano/tileset/lava_bubble/lava_bubble_${1 + Math.min(5, Math.floor(cyc * 6))}`, x * T, y * T);
            else {
              const k = cyc, bx = x * T + 4 + ((x * 5 + y) % 8), by = y * T + 10 - k * 6;
              g.strokeStyle = `rgba(220,255,140,${1 - k})`; g.lineWidth = 1;
              g.beginPath(); g.arc(bx, by, 1 + k * 2, 0, Math.PI * 2); g.stroke();
            }
          }
        }
        const ph = (this.time * 1.6 + x * 0.7 + y * 1.3) % 3;
        if (ph < 1.2) {
          const r = m.roomAtTile(x, y);
          const kind = r ? r.liquid : 'water';
          g.fillStyle = kind === 'lava' ? 'rgba(255,230,120,0.55)' : kind === 'acid' ? 'rgba(230,255,150,0.5)' : 'rgba(220,250,255,0.5)';
          const k = ph / 1.2;
          g.fillRect(x * T + 3 + Math.round(k * 8), y * T + 5 + ((x + y) % 3) * 3, 3, 1);
        }
      }
    }
  }

  drawGroundMarks(g) {
    const game = this.game;
    const W = game.dropWarn;
    if (W && this.inView(W.x, W.y, 80)) {
      const left = Math.max(0, W.at - game.time), k = 1 - Math.min(1, left / 12);
      g.strokeStyle = `rgba(255,200,80,${0.5 + 0.4 * Math.sin(this.time * 10)})`; g.lineWidth = 1;
      g.setLineDash([3, 3]); g.lineDashOffset = -this.time * 20;
      g.beginPath(); g.ellipse(W.x, W.y, 28, 17, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = `rgba(20,10,30,${0.15 + k * 0.35})`;
      g.beginPath(); g.ellipse(W.x, W.y + 2, 6 + k * 14, (6 + k * 14) * 0.5, 0, 0, Math.PI * 2); g.fill();
      if (left < 2) {
        // crate dropping in from above
        const fr = anim('new_tileset/chests/supplies_chest', 'supplies_chest');
        const [w2, h2] = frameSize(fr[0]);
        const y = W.y - (left / 2) * 220;
        drawFrame(g, fr[0], W.x - w2 / 2, y - h2 + 5);
      }
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      label(g, `DROP ${Math.ceil(left)}`, W.x, W.y - 24, '#ffc83a');
    }
    for (const room of game.map.rooms) {
      if (room.spawn && this.inView(room.spawn.x, room.spawn.y, 40)) {
        const c = TEAM_C[room.team];
        g.globalAlpha = 0.25 + 0.1 * Math.sin(this.time * 3);
        g.fillStyle = c;
        g.beginPath(); g.ellipse(room.spawn.x, room.spawn.y, 28, 18, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.8;
        g.strokeStyle = c; g.lineWidth = 1;
        g.beginPath(); g.ellipse(room.spawn.x, room.spawn.y, 28, 18, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
    }
  }

  drawZones(g) {
    for (const z of this.game.zones) {
      if (!this.inView(z.x, z.y, z.r)) continue;
      if (z.kind === 'tesla') {
        // armed mine: small blinking coil
        const blink = Math.floor(this.time * 4) % 2;
        g.fillStyle = '#2a2440'; g.fillRect(Math.round(z.x) - 4, Math.round(z.y) - 3, 8, 5);
        g.fillStyle = blink ? '#ffe23a' : '#8a7a20'; g.fillRect(Math.round(z.x) - 2, Math.round(z.y) - 5, 4, 3);
        g.globalAlpha = 0.18 + 0.1 * blink; g.strokeStyle = '#ffe23a'; g.lineWidth = 1;
        g.beginPath(); g.ellipse(z.x, z.y, z.r, z.r * 0.6, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
        continue;
      }
      const col = { fire: '#ff7a2a', ramen: '#ffb06a', poison: '#8ee23a', frost: '#7fd6ff', water: '#3ab0ff', steam: '#e8f4ff', bloom: '#9cff6a' }[z.kind] || '#fff';
      const fade = Math.min(1, z.life / 0.6);
      g.globalAlpha = (z.kind === 'steam' ? 0.55 : 0.3) * fade;
      g.fillStyle = col;
      g.beginPath(); g.ellipse(z.x, z.y, z.r, z.r * 0.6, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.7 * fade;
      g.strokeStyle = col; g.lineWidth = 1;
      g.beginPath(); g.ellipse(z.x, z.y, z.r, z.r * 0.6, 0, 0, Math.PI * 2); g.stroke();
      // bubbles
      for (let i = 0; i < 5; i++) {
        const a = this.time * 2 + i * 1.3 + z.id;
        g.fillRect(Math.round(z.x + Math.cos(a) * z.r * 0.6), Math.round(z.y + Math.sin(a * 1.3) * z.r * 0.35 - ((this.time * 10 + i * 5) % 8)), 1, 1);
      }
      g.globalAlpha = 1;
    }
  }

  // Ground warnings for incoming creature skills: where it will hit, and how soon.
  drawTelegraphs(g) {
    const me = this.me;
    for (const c of this.game.creatures) {
      let k, p, ax, ay, tx, ty;
      if (c.tele) { k = c.tele.k; p = 1 - c.tele.t / c.tele.max; ax = c.tele.ax; ay = c.tele.ay; tx = c.tele.tx; ty = c.tele.ty; }
      else if (c.windT > 0 && c.pending) { k = c.pending; p = 1 - c.windT / (k === 'slam' ? 0.35 : 0.4); ax = c.skillDir?.x || 1; ay = c.skillDir?.y || 0; }
      else continue;
      if (!this.inView(c.x, c.y, 160)) continue;
      const friendly = me && c.team === me.team;
      const col = friendly ? '120,200,255' : '255,70,70';
      const [x, y] = this.pos(c);
      p = Math.max(0, Math.min(1, p));
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 20);
      g.save();
      g.lineWidth = 1;
      const zone = (fn) => { g.fillStyle = `rgba(${col},${friendly ? 0.08 : 0.16})`; g.beginPath(); fn(1); g.fill(); g.fillStyle = `rgba(${col},${friendly ? 0.15 : 0.32})`; g.beginPath(); fn(p); g.fill(); g.strokeStyle = `rgba(${col},${0.5 + 0.4 * pulse})`; g.beginPath(); fn(1); g.stroke(); };
      if (k === 'slam' || k === 'volley') {
        const R = k === 'slam' ? 46 : 70;
        zone((s) => g.ellipse(x, y, R * s, R * s * 0.62, 0, 0, Math.PI * 2));
      } else if (k === 'charge' || k === 'beam') {
        const L = k === 'charge' ? 100 : 150, W = k === 'charge' ? 22 : 12;
        g.translate(x, y); g.rotate(Math.atan2(ay, ax));
        zone((s) => g.rect(0, -W / 2, L * s, W));
        // arrow head
        g.fillStyle = `rgba(${col},${0.4 + 0.4 * pulse})`;
        g.beginPath(); g.moveTo(L + 6, 0); g.lineTo(L - 4, -7); g.lineTo(L - 4, 7); g.fill();
      } else if (k === 'leap' || k === 'spit') {
        const R = k === 'leap' ? 30 : 22;
        const lx = tx ?? x + ax * 100, ly = ty ?? y + ay * 100;
        zone((s) => g.ellipse(lx, ly, R * s, R * s * 0.62, 0, 0, Math.PI * 2));
        g.setLineDash([2, 3]); g.strokeStyle = `rgba(${col},0.5)`;
        g.beginPath(); g.moveTo(x, y); g.lineTo(lx, ly); g.stroke(); g.setLineDash([]);
      }
      g.restore();
      // "!" over the creature
      if (!friendly) { g.font = '16px BoldPixels'; g.textAlign = 'center'; label(g, '!', x, y - (c.hitH || 10) * 2 - 8 - Math.round(pulse * 2), '#ff5a5a'); }
    }
  }

  drawTraps(g) {
    for (const tr of this.game.map.traps) {
      const x = tr.x * T, y = tr.y * T;
      if (!this.inView(x, y)) continue;
      const cyc = tr.cycle || 0;
      if (tr.kind === 'spikes') {
        // 6 frames: 0-3 spikes up, 4 retracting, 5 holes
        const f = cyc < 1.0 ? (cyc < 0.08 ? 4 : 1 + Math.floor(this.time * 8) % 3) : cyc < 1.12 ? 4 : cyc > 3.05 ? 4 : 5;
        drawStripFrame(g, 'new_tileset/tileset/ground_trap', f, x, y, 16, 16);
      } else {
        const key = tr.kind === 'firevent' ? 'new_tileset/tileset/fire_trap_1' : tr.kind === 'frostvent' ? 'new_tileset/tileset/fire_trap_2' : 'new_tileset/tileset/fire_trap_3';
        let f = 0;
        if (cyc > 2.8) f = 1; // warning glow
        if (cyc < 1.0) f = 2 + Math.floor((this.time * 12) % 4);
        drawStripFrame(g, key, f, x, y - 16, 16, 32);
      }
    }
  }

  drawSorted(g) {
    const game = this.game;
    const list = [];
    for (const w of this.mr.walls) if (this.inView(w.x, w.y, 16)) list.push({ s: w.sort, k: 0, o: w });
    for (const p of game.map.props) if (this.inView(p.x, p.y, 40)) list.push({ s: p.y, k: 1, o: p });
    for (const u of game.units) {
      const [x, y] = this.pos(u);
      if (!this.inView(x, y, 60)) continue;
      if (u.type === 'ranger' && (u.body || u.dead)) continue;
      list.push({ s: y, k: 2, o: u, x, y });
    }
    for (const it of game.items) if (this.inView(it.x, it.y, 20)) list.push({ s: it.y + 4, k: 3, o: it });
    for (const room of game.map.rooms) if (room.machine && this.inView(room.machine.x, room.machine.y, 40)) list.push({ s: room.machine.y + 6, k: 4, o: room });
    // gate pillars
    for (const b of game.map.bridges) if (b.gate) {
      const xs = b.horiz ? [b.x0, b.x1] : [b.x, b.x + 1];
      if (b.horiz) for (const x of xs) { list.push({ s: (b.y + 2) * T, k: 5, o: { x: x * T, y: b.y * T, gate: b.gate } }); list.push({ s: (b.y + 2) * T, k: 5, o: { x: x * T, y: (b.y + 1) * T, gate: b.gate } }); }
    }
    // footstep dust for anything walking
    this.dustT = (this.dustT || 0) + (this.lastDt || 0);
    if (this.dustT > 0.16 && !this.low) {
      this.dustT = 0;
      for (const it of list) {
        if (it.k !== 2) continue;
        const u = it.o;
        const walking = (u.type === 'ranger' && u.moving && !u.body) || (u.type === 'creature' && u.moving && (u.rider || u.r >= 9) && !u.fly);
        if (!walking || Math.random() < 0.35) continue;
        const room = this.game.map.roomAt(it.x, it.y);
        const col = room ? DUST[room.biome] || '#d8cfc0' : '#c8a878';
        this.fx.parts.push({ x: it.x + (Math.random() - 0.5) * 6, y: it.y - 1, vx: (Math.random() - 0.5) * 12, vy: -6 - Math.random() * 6, life: 0.35, max: 0.35, color: col, size: 1 + (u.r >= 10 ? 1 : 0), drag: 3 });
      }
    }
    list.sort((a, b) => a.s - b.s);
    for (const it of list) {
      if (it.k === 0) { const w = it.o; g.drawImage(Assets.tiles, w.sx, w.sy, 16, 32, w.x, w.y - 16, 16, 32); }
      else if (it.k === 1) this.drawProp(g, it.o);
      else if (it.k === 2) this.drawUnit(g, it.o, it.x, it.y);
      else if (it.k === 3) this.drawItem(g, it.o);
      else if (it.k === 4) this.drawMachine(g, it.o);
      else if (it.k === 5) this.drawGate(g, it.o);
    }
  }

  drawProp(g, p) {
    if (p.hidden) return;
    if (p.solid && p.r >= 5) shadow(g, p.x, p.y + 2, Math.min(18, p.w * 0.42), Math.min(5, 2 + p.w * 0.06));
    if (p.rect) { const r = p.rect; g.drawImage(Assets.tiles, r[0], r[1], r[2], r[3], Math.round(p.x - r[2] / 2), Math.round(p.y - r[3] + 4), r[2], r[3]); return; }
    if (p.anim) {
      const fr = DECO.anims[p.anim];
      const key = fr[Math.floor((this.time + p.phase) * (p.big ? 9 : 7)) % fr.length];
      drawDeco(g, key, p.x, p.y + 4);
      return;
    }
    // tall plants sway a touch in the wind
    if (p.sway) {
      const k = Math.sin(this.time * 1.3 + p.x * 0.05) * 0.03;
      g.save(); g.translate(p.x, p.y + 4); g.transform(1, 0, k, 1, 0, 0); drawDeco(g, p.deco, 0, 0, p.flip); g.restore();
      return;
    }
    drawDeco(g, p.deco, p.x, p.y + 4, p.flip);
  }

  drawGate(g, o) {
    const me = this.me;
    const mine = me && ((o.gate === 'blue') === (me.team === 'blue'));
    const frame = mine ? 5 : 0;
    drawStripFrame(g, 'new_tileset/tileset/barrier', frame, o.x, o.y - 16, 16, 32);
  }

  drawMachine(g, room) {
    const m = room.machine;
    const fr = anim('new_tileset/chests/wapons_update_machine', room.team === 'blue' ? '1_wapons_update_machine' : '2_wapons_update_machine');
    const key = fr[Math.floor(this.time * 6) % fr.length];
    shadow(g, m.x, m.y + 6, 30, 5);
    drawFrame(g, key, m.x - 32, m.y - 10);
    if (this.me && !this.me.dead && Math.hypot(this.me.x - m.x, this.me.y - m.y) < 80) {
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      label(g, 'UPGRADES', m.x, m.y - 16, '#ffc83a');
    }
  }

  drawItem(g, it) {
    if (it.kind === 'drop') {
      // light beacon so the crate reads from across the room
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
      const col = it.contest ? '255,90,90' : it.team ? (it.team === 'blue' ? '80,190,255' : '255,110,120') : '255,210,90';
      const gr = g.createLinearGradient(0, it.y - 140, 0, it.y);
      gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(1, `rgba(${col},${0.25 + 0.15 * pulse})`);
      g.fillStyle = gr; g.fillRect(Math.round(it.x - 6), Math.round(it.y - 140), 12, 140);
      const fr = anim('new_tileset/chests/supplies_chest', 'supplies_chest');
      const i = Math.min(fr.length - 2, Math.floor((it.progress / 3) * (fr.length - 1)));
      const [w2, h2] = frameSize(fr[i]);
      shadow(g, it.x, it.y + 3, w2 / 2 + 2, 4);
      drawFrame(g, fr[i], it.x - w2 / 2, it.y - h2 + 5 + (it.progress > 0 ? Math.round(Math.sin(this.time * 30)) : 0));
      if (it.progress > 0) bar(g, it.x - 12, it.y - h2 - 4, 24, it.progress / 3, it.contest ? '#ff5a5a' : it.team === 'red' ? TEAM_C.red : TEAM_C.blue);
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      label(g, it.contest ? 'CONTESTED' : 'SUPPLY DROP', it.x, it.y - h2 - 8, it.contest ? '#ff5a5a' : '#ffc83a');
      return;
    }
    if (it.kind === 'bush') {
      shadow(g, it.x, it.y + 5, 9, 3);
      g.drawImage(Assets.tiles, 144, 113, 16, 15, Math.round(it.x - 8), Math.round(it.y - 10), 16, 15);
      if (it.ready) {
        const fr = anim('tiny_house/objects/fruits', `${it.fruit}_fruit`);
        const key = fr[Math.floor(this.time * 8) % fr.length];
        drawFrame(g, key, it.x - 8, it.y - 20 + Math.round(Math.sin(this.time * 3) * 1.5));
      }
    } else if (it.kind === 'chest') {
      const fr = anim('new_tileset/chests/' + (it.rare ? 'big_chest' : 'normal_chest'), it.rare ? 'big_chest' : 'normal_chest');
      let i = 0;
      if (it.open) i = fr.length - 1;
      else if (it.progress > 0) i = Math.min(fr.length - 2, Math.floor(it.progress * (fr.length - 1)));
      if (!it.open || it.respawn > 70) {
        const [w, h] = frameSize(fr[i]);
        shadow(g, it.x, it.y + 2, w / 2, 3);
        drawFrame(g, fr[i], it.x - w / 2, it.y - h + 4);
        if (it.progress > 0 && !it.open) bar(g, it.x - 8, it.y - h - 2, 16, it.progress, '#ffc83a');
      }
    }
  }

  drawUnit(g, u, x, y) {
    if (u.type === 'ranger') return this.drawRanger(g, u, x, y);
    if (u.type === 'creature') return this.drawCreature(g, u, x, y);
    if (u.type === 'tower') return this.drawTower(g, u, x, y);
    if (u.type === 'core') return this.drawCore(g, u, x, y);
  }

  ring(g, u, x, y, rad) {
    const isMe = this.me && (u === this.me || (u.rider && u.rider === this.me.id));
    const c = TEAM_C[u.team] || '#fff';
    g.strokeStyle = isMe ? '#ffc83a' : c;
    g.globalAlpha = isMe ? 1 : 0.85;
    g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, y + 1, rad, rad * 0.45, 0, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
  }

  spriteWithFlash(g, key, x, y, flip, hurt, skin) {
    const sk = skin && skin !== 'classic' ? skinFrame(key, skin) : null;
    if (sk) {
      if (flip) { g.save(); g.translate(Math.round(x) + sk.width, Math.round(y)); g.scale(-1, 1); g.drawImage(sk, 0, 0); g.restore(); }
      else g.drawImage(sk, Math.round(x), Math.round(y));
    } else drawFrame(g, key, x, y, flip);
    if (hurt) {
      const w = whiteFrame(key);
      if (w) {
        g.globalAlpha = 0.75;
        if (flip) { g.save(); g.translate(Math.round(x) + w.width, Math.round(y)); g.scale(-1, 1); g.drawImage(w, 0, 0); g.restore(); }
        else g.drawImage(w, Math.round(x), Math.round(y));
        g.globalAlpha = 1;
      }
    }
  }

  rangerFrames(r) {
    const dir = STAGES[r.stage].dir(RANGERS[r.ranger].folder);
    return { idle: anim(dir, 'idle'), walk: anim(dir, 'walk') };
  }

  drawRanger(g, r, x, y, onBody = null) {
    const falling = r.fallT > 0;
    const k = falling ? r.fallT / 0.55 : 1;
    const fr = this.rangerFrames(r);
    const moving = onBody ? false : (r.moving || r.dodgeT > 0);
    const frames = moving ? fr.walk : fr.idle;
    const key = frames[Math.floor(this.time * (moving ? 12 : 6)) % frames.length];
    const [w, h] = frameSize(key);
    if (!onBody) {
      shadow(g, x, y, 6, 2.5);
      this.ring(g, r, x, y, 8);
    }
    const bob = 0;
    const flip = r.facing < 0;
    g.save();
    if (falling) { g.translate(x, y); g.scale(k, k); g.translate(-x, -y); g.globalAlpha = k; }
    if (r.invulnT > 0 && Math.floor(this.time * 16) % 2 === 0) g.globalAlpha = 0.5;
    const top = y - h + 6 + bob;
    const aimDown = r.aimY > 0.2;
    if (!aimDown) this.drawGun(g, r, x, y - 10);
    this.spriteWithFlash(g, key, x - w / 2, top, flip, r.hurtT > 0, r.skin);
    if (r.overT > 0 && Math.random() < 0.35) this.fx.parts.push({ x: x + (Math.random() - 0.5) * 10, y: top + h * 0.6, vx: 0, vy: -25, life: 0.5, max: 0.5, color: Math.random() < 0.5 ? '#ffc83a' : '#fff3b0', size: 1, drag: 1 });
    if (r.guard > 0) {
      g.globalAlpha = 0.35 + 0.15 * Math.sin(this.time * 8);
      g.strokeStyle = '#d8f4ff'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, top + h / 2, w * 0.7, h * 0.65, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.12; g.fillStyle = '#bfe9ff'; g.fill(); g.globalAlpha = 1;
    }
    if (aimDown) this.drawGun(g, r, x, y - 10);
    g.restore();
    this.drawStatus(g, r, x, top + 4);
  }

  drawGun(g, r, x, y) {
    const w = r.weapons[r.active];
    if (!w) return;
    const def = this.game.weapons.byId[w.def];
    const key = def.sprite;
    const [fw, fh] = frameSize(key);
    const ang = Math.atan2(r.aimY, r.aimX);
    const left = r.aimX < 0;
    const cls = CLASSES[def.cls];
    let gx = x + r.aimX * 3, gy = y + 3 + r.aimY * 2;
    let rot = ang;
    if (cls.melee) {
      // melee weapons rest diagonally and swing with the attack cooldown
      const s = wstats(this.game, r, w);
      const swing = w.cd > 0 ? Math.max(0, w.cd / s.cd) : 0;
      rot = ang + (left ? 1 : -1) * (0.9 - swing * 2.2);
    }
    const pivotX = Math.min(6, fw * 0.25), pivotY = fh * 0.55;
    // recoil
    const s = w.cd > 0 && !cls.melee ? Math.max(0, w.cd) : 0;
    gx -= Math.cos(ang) * Math.min(2, s * 12);
    gy -= Math.sin(ang) * Math.min(2, s * 12);
    drawRotated(g, key, Math.round(gx), Math.round(gy), rot, pivotX, pivotY, left);
    // hands on the grip
    const hx = gx + Math.cos(rot) * 1, hy = gy + Math.sin(rot) * 1;
    drawFrame(g, 'wood/players/right_hand', Math.round(hx - 2), Math.round(hy - 1));
    if (fw > 18 && !cls.melee) drawFrame(g, 'wood/players/left_hand', Math.round(gx + Math.cos(rot) * (fw * 0.45) - 2), Math.round(gy + Math.sin(rot) * (fw * 0.45) - 1));
    // bow draw indicator
    if (w.charge > 0) {
      g.strokeStyle = w.charge >= 0.95 ? '#ffc83a' : '#ffffff';
      g.lineWidth = 1;
      g.beginPath(); g.arc(x, y - 12, 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * w.charge); g.stroke();
    }
  }

  drawCreature(g, c, x, y) {
    const d = CREATURES[c.kind];
    const downed = c.state === 'downed';
    let frames;
    if (downed) frames = anim(d.dir, d.dead);
    else frames = c.moving ? anim(d.dir, d.move) : anim(d.dir, d.idle);
    if (!frames.length) frames = anim(d.dir, d.idle);
    const key = frames[Math.floor((this.time + (c.id % 7) * 0.13) * (c.moving ? 10 : 6)) % frames.length];
    const [w, h] = frameSize(key);
    const z = c.z || 0;
    const falling = c.fallT > 0;
    const k = falling ? c.fallT / 0.55 : 1;
    if (c.burrowT > 0) {
      g.fillStyle = 'rgba(40,25,20,0.7)';
      g.beginPath(); g.ellipse(x, y, c.r + 2, (c.r + 2) * 0.45, 0, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 3; i++) g.fillRect(Math.round(x - 6 + i * 5), Math.round(y - 2 - (this.time * 20 + i * 3) % 4), 2, 2);
      if (c.rider) this.drawBars(g, c, x, y - 14);
      return;
    }
    shadow(g, x, y, Math.max(5, c.r * 0.9), Math.max(2, c.r * 0.35));
    if (c.team !== 'neutral' && !downed) this.ring(g, c, x, y, c.r + 2);
    g.save();
    if (falling) { g.translate(x, y); g.scale(k, k); g.translate(-x, -y); g.globalAlpha = k; }
    if (downed) g.globalAlpha = c.downT < 1 ? (Math.floor(this.time * 10) % 2 ? 0.4 : 0.9) : 0.9;
    // sprites are drawn with feet near the bottom of the frame
    const footPad = Math.round(h * 0.08);
    const flip = c.facing < 0;
    this.spriteWithFlash(g, key, x - w / 2, y - h + footPad - z, flip, c.hurtT > 0);
    if (d.gun && !downed && !c.rider) {
      const gx = x + (flip ? -4 : 4), gy = y - h * 0.4 - z;
      drawFrame(g, d.gun, gx - frameSize(d.gun)[0] / 2, gy, flip);
    }
    if (c.frozenT > 0) drawFrame(g, 'wood/effects/ice_block', x - 16, y - 28);
    if (c.shellT > 0) { g.strokeStyle = '#bfe9ff'; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(x, y - h * 0.4, c.r + 5, c.r + 3, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
    g.restore();
    const topY = y - h + footPad - z;
    if (c.rider) {
      const r = this.game.ents.get(c.rider);
      if (r) {
        // rider sits on top
        const seat = topY + Math.min(10, h * 0.25);
        this.drawRanger(g, r, x, seat + 6, c);
      }
    }
    if (downed) {
      this.drawCaptureHint(g, c, x, topY);
      return;
    }
    if (c.windT > 0) { g.globalAlpha = 0.6; g.strokeStyle = '#ffffff'; g.beginPath(); g.ellipse(x, y, 40 * (1 - c.windT / 0.4) + 6, 20 * (1 - c.windT / 0.4) + 3, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
    this.drawStatus(g, c, x, topY + 4);
  }

  drawCaptureHint(g, c, x, topY) {
    const me = this.me;
    if (!me || me.dead) return;
    const isMinion = c.role === 'minion';
    if (isMinion && c.team === me.team) return;
    const need = TIER_INFO[c.tier].stage;
    const ok = isMinion || need <= me.stage;
    const near = Math.hypot(me.x - c.x, me.y - c.y) < 90;
    if (!near) return;
    // only label the closest body so piles of downed minions don't stack prompts
    if (this.hintFrame !== this.time) {
      this.hintFrame = this.time;
      let best = null, bd = 90;
      for (const o of this.game.creatures) {
        if (o.state !== 'downed' || o.converted || (o.role === 'minion' && o.team === me.team)) continue;
        const d = Math.hypot(me.x - o.x, me.y - o.y);
        if (d < bd) { bd = d; best = o.id; }
      }
      this.hintId = best;
    }
    if (c.id !== this.hintId && !(me.capture && me.capture.id === c.id)) return;
    const bob = Math.round(Math.sin(this.time * 6) * 1.5);
    g.font = '16px BoldPixels'; g.textAlign = 'center';
    if (!ok) { label(g, need === 2 ? 'ULTRA ONLY' : 'SUPER ONLY', c.x, topY - 4 + bob, '#ff8a8a'); return; }
    const channeling = me.capture && me.capture.id === c.id;
    if (!channeling) label(g, isMinion ? 'CONVERT' : 'RIDE', c.x, topY - 4 + bob, '#ffc83a');
    if (channeling) {
      const p = me.capture.t / (me.capture.need || 1);
      // tether of light pulling the creature in
      const [mx, my] = this.pos(me);
      g.strokeStyle = '#ffc83a'; g.lineWidth = 1; g.globalAlpha = 0.6 + 0.3 * Math.sin(this.time * 20);
      g.setLineDash([2, 3]); g.lineDashOffset = -this.time * 30;
      g.beginPath(); g.moveTo(mx, my - 8); g.lineTo(c.x, c.y - 6); g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
      if (Math.random() < 0.5) this.fx.parts.push({ x: c.x + (Math.random() - 0.5) * c.r * 2, y: c.y - 2, vx: 0, vy: -30 - Math.random() * 20, life: 0.5, max: 0.5, color: Math.random() < 0.5 ? '#ffc83a' : '#fff3b0', size: 1, drag: 1 });
      g.strokeStyle = '#1a1020'; g.lineWidth = 3;
      g.beginPath(); g.arc(c.x, c.y - 6, c.r + 6, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#ffc83a'; g.lineWidth = 2;
      g.beginPath(); g.arc(c.x, c.y - 6, c.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke();
    }
  }

  drawTower(g, t, x, y) {
    if (t.dead) {
      // broken dais and stump
      g.fillStyle = 'rgba(20,12,34,0.35)';
      g.beginPath(); g.ellipse(x, y + 1, 19, 9, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6e7286';
      g.beginPath(); g.ellipse(x, y - 1, 17, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3a3448';
      g.fillRect(x - 4, y - 4, 3, 1); g.fillRect(x + 8, y, 4, 1); g.fillRect(x + 2, y + 3, 2, 1);
      g.globalAlpha = 0.85;
      drawTileFrame(g, TOWER_FRAMES[t.team][0], x - 8, y - 18, 16, 16, 32);
      g.globalAlpha = 1;
      if (Math.random() < 0.08) this.fx.parts.push({ x: x + (Math.random() - 0.5) * 10, y: y - 8, vx: 2, vy: -12, life: 1.2, max: 1.2, color: 'rgba(120,110,130,0.7)', size: 2, drag: 0.5 });
      return;
    }
    const fr = TOWER_FRAMES[t.team];
    const f = fr[Math.floor(t.frame || this.time * 6) % fr.length];
    // stone dais with a team-coloured inlay
    g.fillStyle = 'rgba(20,12,34,0.35)';
    g.beginPath(); g.ellipse(x, y + 1, 19, 9, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#8a8fa6';
    g.beginPath(); g.ellipse(x, y - 1, 17, 8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b8bccb';
    g.beginPath(); g.ellipse(x, y - 2, 15, 6.5, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = TEAM_C[t.team]; g.globalAlpha = 0.55 + 0.25 * Math.sin(this.time * 3); g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, y - 2, 12, 5, 0, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
    shadow(g, x, y - 1, 11, 4);
    this.ring(g, t, x, y - 1, 11);
    g.drawImage(Assets.tiles, f[0] * 16, f[1] * 16, 24, 48, Math.round(x - 8), Math.round(y - 50), 24, 48);
    if (t.hurtT > 0) { g.globalAlpha = 0.4; g.fillStyle = '#fff'; g.fillRect(Math.round(x - 8), Math.round(y - 38), 16, 36); g.globalAlpha = 1; }
    // range ring when the local player is close
    const me = this.me;
    if (me && !me.dead && me.team !== t.team && (t.target === me.id || (me.body && t.target === me.body))) {
      // locked on: a laser from the tower top to you
      const u = this.game.rangerUnit(me);
      const [ux, uy] = this.pos(u);
      g.strokeStyle = `rgba(255,60,60,${0.45 + 0.35 * Math.sin(this.time * 14)})`; g.lineWidth = 1;
      g.setLineDash([3, 2]); g.lineDashOffset = -this.time * 40;
      g.beginPath(); g.moveTo(x, y - 46); g.lineTo(ux, uy - 8); g.stroke(); g.setLineDash([]);
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      label(g, 'TOWER!', ux, uy - 30, '#ff5a5a');
    }
    if (me && !me.dead && me.team !== t.team) {
      const d = Math.hypot(me.x - x, me.y - y);
      if (d < TOWER_RANGE + 50 && this.game.map.roomAt(me.x, me.y)?.id === t.room) {
        g.globalAlpha = Math.max(0.15, 0.6 - (d - TOWER_RANGE) / 100);
        g.strokeStyle = t.target === me.id || t.target === me.body ? '#ff4a4a' : '#ff9a9a';
        g.setLineDash([3, 3]);
        g.beginPath(); g.ellipse(x, y, TOWER_RANGE, TOWER_RANGE, 0, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    }
    if (t.shielded) {
      g.globalAlpha = 0.3 + 0.12 * Math.sin(this.time * 4);
      g.strokeStyle = '#bfe9ff'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y - 26, 16, 30, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.08; g.fillStyle = '#bfe9ff'; g.fill();
      g.globalAlpha = 1;
    }
    this.drawBars(g, t, x, y - 56, 24);
  }

  drawCore(g, c, x, y) {
    const fr = anim('tiny_house/tiny_house', 'tiny_house');
    const key = fr[Math.floor(this.time * 5) % fr.length];
    const [w, h] = frameSize(key);
    shadow(g, x, y - 4, 30, 8);
    // the kit's house is drawn at half scale so it fits the base room
    const s = 0.5;
    const dw = w * s, dh = h * s;
    const fx = Assets.frames[key];
    // fade the house when the local player is behind it
    const me = this.me ? this.game.rangerUnit(this.me) : null;
    const behind = me && !this.me.dead && me.y < y && Math.abs(me.x - x) < dw / 2 + 4 && me.y > y - dh;
    if (behind) g.globalAlpha = 0.45;
    if (c.hp <= 0) {
      // collapsing: the house sinks into its own rubble
      c.fallT = (c.fallT || 0) + (this.lastDt || 0) * 0.5;
      const k = Math.min(1, c.fallT / 1.2);
      const keep = dh * (1 - k * 0.75);
      g.save();
      g.beginPath(); g.rect(x - dw / 2 - 2, y - dh - 10, dw + 4, dh + 16); g.clip();
      g.globalAlpha = 1 - k * 0.3;
      g.drawImage(Assets.atlas, fx[0], fx[1], fx[2], fx[3] * (keep / dh), Math.round(x - dw / 2 + Math.sin(this.time * 40) * 2 * (1 - k)), Math.round(y - keep + 6), dw, keep);
      g.restore();
      g.fillStyle = '#5a4a5a';
      for (let i = 0; i < 9; i++) g.fillRect(Math.round(x - dw / 2 + 4 + ((i * 37) % (dw - 10))), Math.round(y - 2 - ((i * 13) % 8)), 4 + (i % 3), 3);
      g.globalAlpha = 1;
      return;
    }
    g.drawImage(Assets.atlas, fx[0], fx[1], fx[2], fx[3], Math.round(x - dw / 2), Math.round(y - dh + 6), dw, dh);
    g.globalAlpha = 1;
    if (c.hurtT > 0) { g.globalAlpha = 0.3; g.fillStyle = '#fff'; g.fillRect(Math.round(x - dw / 2 + 6), Math.round(y - dh + 20), dw - 12, dh - 26); g.globalAlpha = 1; }
    // team banner
    g.fillStyle = TEAM_C[c.team];
    g.fillRect(Math.round(x - 1), Math.round(y - dh - 2), 1, 10);
    g.fillRect(Math.round(x), Math.round(y - dh - 2), 6, 4);
    if (c.shielded) {
      g.globalAlpha = 0.25 + 0.1 * Math.sin(this.time * 4);
      g.strokeStyle = '#bfe9ff'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y - dh / 2 + 4, dw / 2 + 4, dh / 2 + 2, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    this.drawBars(g, c, x, y - dh - 6, 40);
  }

  drawStatus(g, u, x, y) {
    const icons = [];
    if (u.burnT > 0) icons.push(1);
    if (u.chillT > 0 || u.frozenT > 0) icons.push(2);
    if (u.poison > 0) icons.push(3);
    if (u.wetT > 0) icons.push(4);
    if (u.shockT > 0) icons.push(5);
    if (u.type === 'ranger' && u.elementBuff) icons.push(ELEMENT_INFO[u.elementBuff.el].icon);
    if (!icons.length) return;
    const f = Assets.frames['new_tileset/hud/elemental_effects_chance'];
    if (!f) return;
    let ix = Math.round(x - icons.length * 3.5);
    for (const i of icons) {
      g.drawImage(Assets.atlas, f[0] + i * 8, f[1], 8, 8, ix, Math.round(y - 22), 8, 8);
      ix += 7;
    }
  }

  drawBars(g, u, x, y, w = 18) {
    const ratio = Math.max(0, u.hp / u.maxHp);
    const me = this.me;
    const ally = me && u.team === me.team;
    const col = u.team === 'neutral' ? '#e8c050' : ally ? (u === me ? '#8ee23a' : '#4fc3ff') : '#ff5a6e';
    bar(g, x - w / 2, y, w, ratio, col);
  }

  drawOverlays(g) {
    const game = this.game;
    g.font = '16px BoldPixels';
    g.textAlign = 'center';
    for (const u of game.units) {
      const [x, y] = this.pos(u);
      if (!this.inView(x, y, 40)) continue;
      if (u.type === 'creature' && u.state !== 'downed' && u.state !== 'dead') {
        const d = CREATURES[u.kind];
        const h = frameSize(anim(d.dir, d.idle)[0] || '')[1] || 24;
        const top = y - h + Math.round(h * 0.08) - (u.z || 0);
        if (u.rider) {
          const r = game.ents.get(u.rider);
          if (!r) continue;
          // body = armor bar, ranger HP under it
          const w = 22;
          const by = top - 22;
          bar(g, x - w / 2, by, w, Math.max(0, u.hp / u.maxHp), '#c8d4e8');
          this.drawBars(g, r, x, by + 3, w);
          this.nameTag(g, r, x, by - 2);
        } else if (u.hp < u.maxHp || u.role === 'jungle') {
          this.drawBars(g, u, x, top - 4, u.role === 'jungle' ? 20 : 12);
        }
      } else if (u.type === 'ranger' && !u.dead && !u.body) {
        const fr = this.rangerFrames(u).idle[0];
        const h = frameSize(fr)[1];
        const top = y - h + 6;
        this.drawBars(g, u, x, top - 2, 18);
        this.nameTag(g, u, x, top - 4);
        this.drawReload(g, u, x, y + 4);
        if (u.recallT > 0) {
          g.strokeStyle = '#7fd6ff'; g.lineWidth = 1;
          g.beginPath(); g.arc(x, y - 8, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (u.recallT / 3)); g.stroke();
        }
      }
      if (u.type === 'ranger' && u.body && !u.dead) {
        const b = game.ents.get(u.body);
        if (b) { const [bx, byy] = this.pos(b); this.drawReload(g, u, bx, byy + 4); }
      }
    }
  }

  nameTag(g, r, x, y) {
    const c = RANGERS[r.ranger].color;
    g.font = '16px BoldPixels';
    g.textAlign = 'center';
    const isMe = this.me && r.id === this.me.id;
    const st = r.streak >= 3 ? ` x${r.streak}` : '';
    if (isMe) { if (st) label(g, st.trim(), x, y, '#ffc83a'); return; }
    label(g, `${r.name}${st}`, x, y, r.streak >= 5 ? '#ffc83a' : c);
  }

  drawReload(g, r, x, y) {
    const w = r.weapons[r.active];
    if (!w) return;
    if (w.reloading > 0) {
      const p = 1 - w.reloading / (w.reloadTotal || 1);
      const bw = 20;
      g.fillStyle = '#1a1020';
      g.fillRect(Math.round(x - bw / 2 - 1), Math.round(y), bw + 2, 4);
      if (w.upgrades.handling === 'activereload' && !w.reloadTapped) {
        g.fillStyle = '#ffc83a';
        g.fillRect(Math.round(x - bw / 2 + bw * 0.45), Math.round(y + 1), Math.round(bw * 0.25), 2);
      }
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(x - bw / 2), Math.round(y + 1), Math.round(bw * p), 2);
    } else if (w.overheat > 0) {
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      label(g, 'HOT', x, y + 8, '#ff7a2a');
    }
  }

  drawProjectiles(g) {
    for (const p of this.game.projs) {
      const [x, y] = this.pos(p);
      if (!this.inView(x, y, 20)) continue;
      const ang = Math.atan2(p.vy || 0, p.vx || 1);
      // hostile shots get a red halo so you can read what's coming at you
      if (this.me && p.team !== this.me.team && p.kind !== 'wave') {
        g.fillStyle = 'rgba(255,60,60,0.35)';
        g.beginPath(); g.arc(x, y - (p.z || 0), p.kind === 'tower' ? 6 : 4, 0, Math.PI * 2); g.fill();
      }
      if (p.kind === 'lob') {
        const z = p.z || 0;
        shadow(g, x, y + 6, 4, 2);
        if (p.sprite) drawRotated(g, p.sprite, x, y - z, this.time * 10, frameSize(p.sprite)[0] / 2, frameSize(p.sprite)[1] / 2);
        else if (p.strip) drawStrip(g, p.strip, 2, x, y - z);
        continue;
      }
      if (p.kind === 'wave') {
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.lineWidth = 2;
        g.beginPath(); g.arc(x - Math.cos(ang) * 6, y - Math.sin(ang) * 6, 8, ang - 0.8, ang + 0.8); g.stroke();
        continue;
      }
      if (p.kind === 'boom') { drawRotated(g, p.sprite, x, y, this.time * 18, frameSize(p.sprite)[0] / 2, frameSize(p.sprite)[1] / 2); continue; }
      if (p.kind === 'flame') {
        const f = p.age || 0;
        const key = anim('wood/effects/fire', 'fire')[Math.min(6, Math.floor(f * 14))];
        if (key) { g.globalAlpha = 0.85; drawFrame(g, key, x - 16, y - 20); g.globalAlpha = 1; }
        continue;
      }
      if (p.sprite) drawRotated(g, p.sprite, x, y, ang, frameSize(p.sprite)[0] / 2, frameSize(p.sprite)[1] / 2);
      else if (p.strip) {
        // first frames: muzzle flash, then projectile
        const idx = (p.age || 0) < 0.04 && !p.minion ? 1 : 2;
        drawStrip(g, p.strip, idx, x, y, 16, ang);
      }
    }
  }

  drawShiftWarning(g) {
    const sw = this.game.shiftWarn;
    if (!sw) return;
    // flash the doors of the shifting lane
    const blink = Math.floor(this.time * 4) % 2 === 0;
    if (!blink) return;
    const lane = sw.lane;
    g.globalAlpha = 0.35;
    g.fillStyle = '#ffc83a';
    for (const room of this.game.map.rooms) {
      if (room.lane !== lane || room.role === 'base') continue;
      g.fillRect(room.x0 * T, room.y0 * T, room.w * T, 2);
      g.fillRect(room.x0 * T, (room.y0 + room.h) * T - 2, room.w * T, 2);
      g.fillRect(room.x0 * T, room.y0 * T, 2, room.h * T);
      g.fillRect((room.x0 + room.w) * T - 2, room.y0 * T, 2, room.h * T);
    }
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- helpers
export function shadow(g, x, y, rx, ry) {
  g.fillStyle = 'rgba(20,10,40,0.35)';
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}

export function bar(g, x, y, w, ratio, color) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w);
  g.fillStyle = '#1a1020';
  g.fillRect(x - 1, y - 1, w + 2, 4);
  g.fillStyle = '#3a2e55';
  g.fillRect(x, y, w, 2);
  g.fillStyle = color;
  g.fillRect(x, y, Math.max(0, Math.round(w * ratio)), 2);
}

export function label(g, text, x, y, color) {
  x = Math.round(x); y = Math.round(y);
  g.fillStyle = '#1a1020';
  g.fillText(text, x + 1, y);
  g.fillText(text, x - 1, y);
  g.fillText(text, x, y + 1);
  g.fillText(text, x, y - 1);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

function drawStripFrame(g, key, i, x, y, fw = 16, fh = 0) {
  const f = Assets.frames[key];
  if (!f) return;
  const h = fh || f[3];
  const n = Math.floor(f[2] / fw);
  i = Math.max(0, Math.min(n - 1, i));
  g.drawImage(Assets.atlas, f[0] + i * fw, f[1], fw, h, Math.round(x), Math.round(y), fw, h);
}

function drawTileFrame(g, cell, x, y, w, h, yoff = 0) {
  g.drawImage(Assets.tiles, cell[0] * 16, cell[1] * 16 + yoff, w, h, Math.round(x), Math.round(y), w, h);
}

// Pre-rendered void layers: soft nebula clouds and stars on seamless tiles.
function buildVoidLayers() {
  const mk = (S, seed, stars, clouds, cloudA) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    let st = seed;
    const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
    for (let i = 0; i < clouds; i++) {
      const x = rnd() * S, y = rnd() * S, rad = 40 + rnd() * 90;
      const hue = rnd() < 0.5 ? '120,80,200' : rnd() < 0.5 ? '70,50,150' : '160,90,190';
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, `rgba(${hue},${cloudA})`);
        gr.addColorStop(1, `rgba(${hue},0)`);
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
    }
    for (let i = 0; i < stars; i++) {
      const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S);
      const a = 0.25 + rnd() * 0.55;
      g.fillStyle = rnd() < 0.7 ? `rgba(255,255,255,${a})` : `rgba(200,180,255,${a})`;
      g.fillRect(x, y, 1, 1);
      if (rnd() < 0.08) { g.globalAlpha = a * 0.5; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); g.globalAlpha = 1; }
    }
    return cv;
  };
  return { far: mk(320, 7, 70, 6, 0.16), near: mk(256, 99, 26, 3, 0.08) };
}

function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }

const glowCache = new Map();
function glowSprite(rgb) {
  let c = glowCache.get(rgb);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},0.9)`);
  gr.addColorStop(0.35, `rgba(${rgb},0.35)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowCache.set(rgb, c);
  return c;
}

const vigTints = new Map();
function tintVig(mask, color) {
  const k = color;
  let c = vigTints.get(k);
  if (c && c.width === mask.width && c.height === mask.height) return c;
  c = document.createElement('canvas');
  c.width = mask.width; c.height = mask.height;
  const g = c.getContext('2d');
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  vigTints.set(k, c);
  return c;
}
