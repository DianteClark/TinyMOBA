// In-match HUD drawn on the canvas in CSS-pixel space (crisp at any DPR).

import { Assets, anim, frameSize, skinFrame } from '../core/assets.js';
import { View } from '../core/view.js';
import { RANGERS, ACTIVES, STAGES, LEVEL_XP, MAX_LEVEL } from '../data/rangers.js';
import { CLASSES, ELEMENT_INFO } from '../data/weapons.js';
import { CREATURES, SKILLS, TIER_INFO } from '../data/creatures.js';
import { T, GX, GY } from '../game/map.js';
import { BIOMES } from '../data/biomes.js';
import { wstats } from '../game/combat.js';
import { MATCH_LEN } from '../game/game.js';

import { TEAM_C } from './palette.js';

export class HUD {
  constructor(controls) {
    this.controls = controls;
    this.announce = [];
    this.feed = [];
    this.time = 0;
  }

  say(text, color = '#ffc83a', dur = 2.2, small = '') {
    // one banner at a time; newer ones queue (and replace stale queued ones)
    this.announce = this.announce.filter((a, i) => i === 0);
    this.announce.push({ text, color, t: 0, dur, small });
  }

  onEvent(ev, game, me) {
    if (ev.t === 'feed') { this.feed.push({ ...ev, life: 6 }); if (this.feed.length > 4) this.feed.shift(); }
    if (!me) return;
    if (ev.t === 'evolve' && ev.id === me.id) this.say(ev.stage === 2 ? 'ULTRA FORM' : 'SUPER FORM', '#ffc83a', 2.6, ev.stage === 2 ? 'Ride boss creatures. ULT unlocked.' : 'Ride mid creatures. Sidearm upgrades unlocked.');
    if (ev.t === 'death' && ev.id === me.id) this.say('KNOCKED OUT', '#ff5a6e', 2);
    if (ev.t === 'possess' && ev.id === me.id) this.say(ev.name.toUpperCase(), '#ffc83a', 1.6, 'Body skill ready');
    if (ev.t === 'shiftwarn') this.say('BIOME SHIFT', '#ffc83a', 3, `${ev.lane === 'top' ? 'Top' : 'Bottom'} lane reshapes in 10s`);
    if (ev.t === 'overtime') this.say('OVERTIME', '#ff5a6e', 3, 'Core shields are down');
    if (ev.t === 'bossup') this.say('VOID CRAB', '#c46cff', 2.6, 'Defeat it for a team buff');
    if (ev.t === 'bossdown') this.say(ev.team === me.team ? 'VOID CHARGE' : 'ENEMY VOID CHARGE', ev.team === me.team ? '#8ee23a' : '#ff5a6e', 2.6, ev.team === me.team ? '+15% damage for 90s' : '');
    if (ev.t === 'towerdown') this.say(ev.team === me.team ? 'TOWER LOST' : 'TOWER DOWN', ev.team === me.team ? '#ff5a6e' : '#8ee23a', 2);
  }

  draw(game, me, view, dt) {
    this.time += dt;
    const g = View.g;
    const d = View.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.imageSmoothingEnabled = false;
    g.textBaseline = 'alphabetic';
    const W = View.cssW, H = View.cssH, s = View.safe;
    if (!me) return;
    this.lowHp(g, game, me, W, H);
    this.dt = dt;
    this.topBar(g, game, me, W, s);
    this.playerPanel(g, game, me, s);
    this.minimap(g, game, me, view, W, s);
    this.drawControls(g, game, me);
    this.weaponPanel(g, game, me);
    this.announcements(g, W, H, dt);
    if (me.dead) this.deathOverlay(g, me, W, H, game);
    // online guest: the host stopped sending (their phone slept or the connection hiccuped)
    const net = this.netGuest;
    if (net && !game.over && (net.reconnecting > 0 || (net.lastSnapAt && performance.now() - net.lastSnapAt > 1500))) {
      g.font = '24px BoldPixels'; g.textAlign = 'center';
      g.fillStyle = 'rgba(18,14,32,0.7)'; g.fillRect(W / 2 - 170, H * 0.3 - 20, 340, 30);
      text(g, net.reconnecting > 0 ? `Reconnecting… ${Math.ceil(net.reconnecting)}s` : 'Waiting for host…', W / 2, H * 0.3, '#ffc83a');
    }
    if (this.fps) {
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      text(g, `${this.fps.avg} fps (low ${this.fps.low})`, W / 2 - 60, Math.max(s.t, 6) + 54, this.fps.avg >= 55 ? '#8ee23a' : this.fps.avg >= 40 ? '#ffc83a' : '#ff5a6e', 1);
    }
    // connection quality under the timer
    if (net && net.ping) {
      const p = Math.round(net.ping);
      g.font = '16px BoldPixels'; g.textAlign = 'center';
      text(g, `${p}ms`, W / 2 + 92, Math.max(s.t, 6) + 54, p < 90 ? '#8ee23a' : p < 180 ? '#ffc83a' : '#ff5a6e', 1);
    }
  }

  lowHp(g, game, me, W, H) {
    const u = me.body ? game.ents.get(me.body) : me;
    if (!u || me.dead) return;
    const r = u.hp / u.maxHp;
    if (r > 0.3) return;
    const a = (0.3 - r) * 1.4 * (0.75 + 0.25 * Math.sin(this.time * 6));
    const grd = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
    grd.addColorStop(0, 'rgba(255,40,60,0)');
    grd.addColorStop(1, `rgba(255,40,60,${a})`);
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  }

  topBar(g, game, me, W, s) {
    const cx = W / 2, y = Math.max(s.t, 6) + 4;
    const t = game.time;
    const remain = Math.max(0, (game.matchLen || MATCH_LEN) - t);
    const mm = Math.floor(remain / 60), ss = Math.floor(remain % 60);
    const txt = game.overtime ? 'OT' : `${mm}:${String(ss).padStart(2, '0')}`;
    panel(g, cx - 80, y - 2, 160, 36);
    g.font = '24px BoldPixels';
    g.textAlign = 'center';
    text(g, txt, cx, y + 21, game.overtime ? '#ff5a6e' : '#f4efe6');
    g.textAlign = 'right';
    text(g, String(game.score.blue), cx - 38, y + 21, TEAM_C.blue);
    g.textAlign = 'left';
    text(g, String(game.score.red), cx + 38, y + 21, TEAM_C.red);
    // feed: right side, under the minimap
    let fy = y + 82;
    g.font = '24px BoldPixels';
    for (const f of this.feed.slice(-3)) {
      f.life -= this.dt || 1 / 60;
      if (f.life <= 0) continue;
      g.globalAlpha = Math.min(1, f.life);
      const col = f.team === 'none' ? '#ffc83a' : TEAM_C[f.team] || '#ff8a8a';
      const fx = W - Math.max(s.r, 8) - 12, fw = Math.min(g.measureText(f.text).width, W * 0.32);
      g.fillStyle = 'rgba(18,14,32,0.55)';
      g.fillRect(fx - fw - 4, fy - 15, fw + 8, 18);
      fitText(g, f.text, fx, fy, W * 0.32, col, 'right');
      fy += 18;
      g.globalAlpha = 1;
    }
    this.feed = this.feed.filter((f) => f.life > 0);
  }

  playerPanel(g, game, me, s) {
    const x = Math.max(s.l, 8) + 6, y = Math.max(s.t, 6) + 4;
    const info = RANGERS[me.ranger];
    // portrait in the kit's coloured round label
    const lab = `new_tileset/hud/circular_${info.label}`.replace('circular_label_', 'circular_label_');
    const key = Assets.frames[`new_tileset/hud/circular_${info.label}`] ? `new_tileset/hud/circular_${info.label}` : 'new_tileset/hud/circular_label';
    spr(g, key, x, y, 1.5);
    const dir = STAGES[me.stage].dir(info.folder);
    const face = anim(dir, 'idle')[0];
    g.save();
    g.beginPath(); g.arc(x + 24, y + 24, 20, 0, Math.PI * 2); g.clip();
    const sk = me.skin && me.skin !== 'classic' ? skinFrame(face, me.skin) : null;
    if (sk) g.drawImage(sk, x, y - 6, sk.width * 1.5, sk.height * 1.5); else spr(g, face, x + 24 - 24, y + 24 - 30, 1.5);
    g.restore();
    // level badge
    g.font = '24px BoldPixels'; g.textAlign = 'center';
    g.fillStyle = '#1a1020'; g.beginPath(); g.arc(x + 42, y + 42, 10, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffc83a'; g.lineWidth = 2;
    const xpRatio = me.level >= MAX_LEVEL ? 1 : me.xp / LEVEL_XP(me.level);
    g.beginPath(); g.arc(x + 42, y + 42, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * xpRatio); g.stroke();
    text(g, String(me.level), x + 42, y + 48, '#ffc83a');
    // bars
    const bx = x + 56, bw = 120;
    const body = me.body ? game.ents.get(me.body) : null;
    let by = y + 6;
    if (body) {
      hbar(g, bx, by, bw, 10, body.hp / body.maxHp, '#c8d4e8', `${Math.ceil(body.hp)}`);
      by += 14;
    }
    hbar(g, bx, by, bw, body ? 8 : 12, me.hp / me.maxHp, '#8ee23a', body ? '' : `${Math.ceil(me.hp)}`);
    by += body ? 12 : 16;
    // gold
    spr(g, 'new_tileset/hud/money_icon', bx, by + 1, 2);
    g.font = '24px BoldPixels'; g.textAlign = 'left';
    const goldStr = String(Math.floor(me.gold));
    text(g, goldStr, bx + 23, by + 16, '#ffc83a');
    const gw = g.measureText(goldStr).width;
    // stage name / body name
    g.textAlign = 'left';
    const tag = body ? CREATURES[body.kind].name : (me.stage ? STAGES[me.stage].name + ' ' : '') + me.name;
    fitText(g, tag, bx + 35 + gw, by + 16, Math.max(40, Math.min(150 - gw, View.cssW / 2 - 130 - (bx + 35 + gw))), body ? '#c8d4e8' : info.color, 'left');
    if (me.overT > 0) { g.font = '16px BoldPixels'; g.textAlign = 'left'; text(g, `OVERCHARGED ${Math.ceil(me.overT)}s`, bx, by + 34, Math.floor(this.time * 4) % 2 ? '#ffc83a' : '#fff3b0', 1); }
  }

  minimap(g, game, me, view, W, s) {
    const cw = 22, ch = 14, gap = 5;
    const mw = GX * cw + (GX - 1) * gap, mh = GY * ch + (GY - 1) * gap;
    const x0 = W - Math.max(s.r, 8) - mw - 10, y0 = Math.max(s.t, 6) + 6;
    panel(g, x0 - 8, y0 - 8, mw + 16, mh + 16);
    const sc = cw / (22 * T);
    for (const r of game.map.rooms) {
      const rx = x0 + r.gx * (cw + gap), ry = y0 + r.gy * (ch + gap);
      g.fillStyle = r.role === 'base' ? (r.team === 'blue' ? '#1f4f6a' : '#6a1f33') : mixHex(BIOMES[r.biome]?.tint || '#3a2e55', '#2a2040', 0.72);
      if (game.shiftWarn && r.lane === game.shiftWarn.lane && r.role !== 'base' && Math.floor(this.time * 4) % 2) g.fillStyle = '#7a6020';
      g.fillRect(rx, ry, cw, ch);
    }
    // links
    g.fillStyle = '#5a4b85';
    for (const b of game.map.bridges) {
      const r = game.map.roomAtTile(b.horiz ? b.x0 - 1 : b.x, b.horiz ? b.y : b.y0 - 1);
      if (!r) continue;
      const rx = x0 + r.gx * (cw + gap), ry = y0 + r.gy * (ch + gap);
      if (b.horiz) g.fillRect(rx + cw, ry + ch / 2 - 1, gap, 2); else g.fillRect(rx + cw / 2 - 1, ry + ch, 2, gap);
    }
    const dot = (ux, uy, col, size) => {
      const r = game.map.roomAt(ux, uy);
      let px, py;
      if (r) {
        px = x0 + r.gx * (cw + gap) + ((ux / T - r.x0) / 22) * cw;
        py = y0 + r.gy * (ch + gap) + ((uy / T - r.y0) / 14) * ch;
      } else { px = x0 + ux * sc; py = y0 + uy * (ch / (14 * T)); }
      g.fillStyle = col;
      g.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
    };
    // supply drop: blinking crate marker
    const dropAt = game.dropWarn || game.items.find((it) => it.kind === 'drop' && !it.open);
    if (dropAt && Math.floor(this.time * 3) % 2) dot(dropAt.x, dropAt.y, '#ffc83a', 5);
    for (const u of game.units) {
      if (u.type === 'tower' || u.type === 'core') {
        const r = game.map.roomAt(u.x, u.y); if (!r) continue;
        const px = Math.round(x0 + r.gx * (cw + gap) + ((u.x / T - r.x0) / 22) * cw), py = Math.round(y0 + r.gy * (ch + gap) + ((u.y / T - r.y0) / 14) * ch);
        if (u.dead || u.hp <= 0) { g.fillStyle = 'rgba(200,190,220,0.5)'; g.fillRect(px - 2, py - 2, 1, 1); g.fillRect(px + 1, py - 2, 1, 1); g.fillRect(px - 1, py - 1, 2, 2); g.fillRect(px - 2, py + 1, 1, 1); g.fillRect(px + 1, py + 1, 1, 1); continue; }
        const sz = u.type === 'core' ? 5 : 4;
        if (u.shielded) { g.fillStyle = '#bfe9ff'; g.fillRect(px - sz / 2 - 1, py - sz / 2 - 1, sz + 2, sz + 2); }
        g.fillStyle = '#120e20'; g.fillRect(px - sz / 2, py - sz / 2, sz, sz);
        g.fillStyle = TEAM_C[u.team]; g.fillRect(px - sz / 2 + 1, py - sz / 2 + 1, sz - 2, sz - 2);
      } else if (u.type === 'creature' && u.state !== 'downed') {
        if (u.role === 'jungle' && !u.rider) dot(u.x, u.y, u.tier === 'boss' ? '#c46cff' : '#e8c050', u.tier === 'boss' ? 4 : 2);
        else if (!u.rider && (u.team === me.team || this.visibleTo(game, me, u))) dot(u.x, u.y, TEAM_C[u.team], 2);
      }
    }
    for (const r of game.rangers) {
      if (r.dead) continue;
      if (r.team !== me.team && !this.visibleTo(game, me, r)) continue;
      dot(r.x, r.y, r === me ? '#ffffff' : TEAM_C[r.team], r === me ? 4 : 3);
    }
    // view box
    if (view) {
      const r = game.map.roomAt(me.x, me.y);
      if (r) {
        g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1;
        g.strokeRect(x0 + r.gx * (cw + gap) - 1.5, y0 + r.gy * (ch + gap) - 1.5, cw + 3, ch + 3);
      }
    }
    this.minimapRect = { x: x0 - 5, y: y0 - 5, w: mw + 10, h: mh + 10 };
  }

  // enemies show on the minimap when they're in a room with your team
  visibleTo(game, me, u) {
    const room = game.map.roomAt(u.x, u.y);
    if (!room) return false;
    if (room.team === me.team && room.role === 'base') return true;
    for (const a of game.units) {
      if (a.team !== me.team) continue;
      if (a.type === 'ranger' && a.dead) continue;
      if (a.type === 'creature' && a.state === 'downed') continue;
      if (game.map.roomAt(a.x, a.y) === room) return true;
    }
    return false;
  }

  drawControls(g, game, me) {
    const c = this.controls;
    const L = c.layout;
    if (!L.aim) return;
    const body = me.body ? game.ents.get(me.body) : null;
    // visibility rules
    c.setVisible('ult', !body && me.stage >= 2 && !me.dead);
    c.setVisible('eject', !!body && !me.dead);
    c.setVisible('shop', game.canShop(me));
    c.setVisible('skill', !me.dead);
    c.setVisible('ability', !me.dead && !body);
    c.setVisible('swap', !me.dead && !!me.weapons[1]);
    c.setVisible('reload', !me.dead);
    c.setVisible('recall', !me.dead && !body);
    if (me.dead) {
      const b = c.buttons.find((x) => x.id === 'shop');
      if (b) roundButton(g, View.cssW / 2, View.cssH * 0.55 + 118, b.r, '#ffc83a', 0, 'SHOP', { gold: true });
      if (b) { b.x = View.cssW / 2; b.y = View.cssH * 0.55 + 118; this.shopMoved = true; }
      return;
    }
    if (this.shopMoved) { this.shopMoved = false; c.relayout(); }
    // move stick
    const mv = c.move;
    if (mv.id !== null) {
      stickBase(g, mv.ox, mv.oy, L.R, true);
      stickKnob(g, mv.ox + mv.vx * L.R * 0.8, mv.oy + mv.vy * L.R * 0.8, L.R * 0.45, true);
    } else if (!c.mouse.active) {
      const hx = c.leftHanded ? View.cssW - View.safe.r - 30 - L.R : View.safe.l + 30 + L.R, hy = View.cssH - 30 - L.R;
      stickBase(g, hx, hy, L.R, false);
      g.globalAlpha = 0.6 + 0.15 * Math.sin(this.time * 2);
      g.font = '24px BoldPixels'; g.textAlign = 'center';
      text(g, 'MOVE', hx, hy + 8, '#f4efe6');
      g.globalAlpha = 1;
    }
    // aim stick
    const a = L.aim;
    const w = me.weapons[me.active];
    const wd = game.weapons.byId[w.def];
    const aimActive = c.aim.id !== null;
    const cx = aimActive ? c.aim.cx : a.x, cy = aimActive ? c.aim.cy : a.y;
    stickBase(g, cx, cy, a.r, aimActive);
    if (aimActive) { g.fillStyle = 'rgba(255,90,110,0.18)'; g.beginPath(); g.arc(cx, cy, a.r * 0.9, 0, Math.PI * 2); g.fill(); }
    stickKnob(g, cx + c.aim.vx * a.r * 0.8, cy + c.aim.vy * a.r * 0.8, a.r * 0.45, aimActive);
    // weapon icon in the aim stick
    const [fw, fh] = frameSize(wd.sprite);
    const sc = Math.min(2, (a.r * 1.0) / Math.max(fw, fh));
    g.globalAlpha = 0.9;
    spr(g, wd.sprite, cx - (fw * sc) / 2 + c.aim.vx * a.r * 0.85, cy - (fh * sc) / 2 + c.aim.vy * a.r * 0.85, sc);
    g.globalAlpha = 1;
    if (CLASSES[wd.cls].manual && !aimActive) {
      g.font = '24px BoldPixels'; g.textAlign = 'center';
      text(g, 'DRAG TO AIM', cx, cy + a.r + 18, '#ffc83a');
    }
    // buttons
    for (const b of c.buttons) {
      if (!c.isVisible(b.id)) continue;
      let lbl = b.label, cd = 0, accent = '#f4efe6', ready = true, sub = '';
      if (b.id === 'skill') {
        if (body) {
          const sk = SKILLS[CREATURES[body.kind].skill];
          lbl = sk ? sk.name.split(' ').pop().toUpperCase() : 'SKILL';
          cd = sk ? Math.max(0, body.skillCd) / sk.cd : 0;
          accent = '#ffc83a';
        } else { lbl = 'DODGE'; cd = me.dodgeCd / 3.2; }
      }
      if (b.id === 'ult') { cd = me.ultCd / 28; accent = RANGERS[me.ranger].color; }
      if (b.id === 'ability') { const A = ACTIVES[me.ranger]; lbl = A ? A.short : 'SKILL'; cd = A ? me.actCd / (A.cd * (me.stage >= 2 ? 0.85 : 1)) : 0; accent = RANGERS[me.ranger].color; }
      if (b.id === 'reload') {
        const s = wstats(game, me, w);
        if (s.mag && w.ammo === 0 && w.reloading <= 0) accent = Math.floor(this.time * 4) % 2 ? '#ff5a6e' : '#ffc83a';
        if (w.reloading > 0) cd = w.reloading / (w.reloadTotal || 1);
      }
      if (b.id === 'shop') accent = '#ffc83a';
      if (b.id === 'recall' && me.recallT > 0) cd = 1 - me.recallT / 3;
      ready = cd <= 0;
      const pressed = c.held[b.id];
      const gold = (b.id === 'skill' && body) || b.id === 'shop' || b.id === 'ult';
      const icon = b.id === 'reload' ? 'reload' : b.id === 'swap' ? 'swap' : null;
      roundButton(g, b.x, b.y + (pressed ? 2 : 0), b.r, ready ? accent : '#9a8ec0', cd, lbl, { gold: gold && ready, icon });
      if (b.id === 'skill' && !ready) {
        g.font = '24px BoldPixels'; g.textAlign = 'center';
        const secs = body ? Math.max(0, body.skillCd) : me.dodgeCd;
        text(g, secs.toFixed(secs < 1 ? 1 : 0), b.x, b.y + 6, '#ffffff');
      }
    }
  }

  weaponPanel(g, game, me) {
    if (me.dead) return;
    const c = this.controls;
    const sw = c.buttons.find((b) => b.id === 'swap');
    if (!sw) return;
    const x = sw.x - 150, y = Math.max(View.safe.t, 6) + 46 + 30;
    const bx = View.cssW / 2 - 75, by = View.cssH - Math.max(View.safe.b, 6) - 46;
    for (let i = 0; i < 2; i++) {
      const w = me.weapons[i];
      if (!w) continue;
      const def = game.weapons.byId[w.def];
      const s = wstats(game, me, w);
      const active = i === me.active;
      const sx = bx + i * 78, sy = by + (active ? 0 : 6);
      g.globalAlpha = active ? 1 : 0.6;
      panel(g, sx, sy, 72, 42, active ? '#ffc83a' : null);
      const [fw, fh] = frameSize(def.sprite);
      const sc = Math.min(2, 40 / fw, 22 / fh);
      spr(g, def.sprite, sx + 36 - (fw * sc) / 2, sy + 14 - (fh * sc) / 2, sc);
      g.font = '24px BoldPixels'; g.textAlign = 'center';
      let ammo;
      if (s.cls.energy) ammo = w.overheat > 0 ? 'HOT' : `${Math.round((w.energy / s.energyMax) * 100)}%`;
      else if (s.cls.melee) ammo = '∞';
      else ammo = w.reloading > 0 ? '...' : `${w.ammo}/${s.mag}`;
      text(g, ammo, sx + 36, sy + 34, w.ammo === 0 && !s.cls.energy && !s.cls.melee ? '#ff5a6e' : '#f4efe6');
      if (s.element) {
        const f = Assets.frames['new_tileset/hud/elemental_effects_chance'];
        if (f) g.drawImage(Assets.atlas, f[0] + ELEMENT_INFO[s.element].icon * 8, f[1], 8, 8, sx + 60, sy + 3, 8, 8);
      }
      if (w.reloading > 0) {
        g.fillStyle = 'rgba(0,0,0,0.5)';
        g.fillRect(sx + 3, sy + 3, 66 * (w.reloading / (w.reloadTotal || 1)), 32);
      }

      g.globalAlpha = 1;
    }
  }

  announcements(g, W, H, dt) {
    if (this.announce.length) this.announce[0].t += dt * (this.announce.length > 1 ? 1.6 : 1);
    this.announce = this.announce.filter((a) => a.t < a.dur);
    let y = Math.max(View.safe.t, 6) + 110 + (this.annOffset || 0);
    for (const a of this.announce.slice(0, 1)) {
      const k = a.t / a.dur;
      const pop = a.t < 0.15 ? 1 + (0.15 - a.t) * 3 : 1;
      g.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      // ribbon behind the text so it reads over anything in the world
      const bw = Math.min(W * 0.8, 520), bh = a.small ? 58 : 40, open = Math.min(1, a.t / 0.12);
      if (!this.ribbon || this.ribbon.w !== bw || this.ribbon.W !== W) {
        const gr = g.createLinearGradient(W / 2 - bw / 2, 0, W / 2 + bw / 2, 0);
        gr.addColorStop(0, 'rgba(18,10,34,0)'); gr.addColorStop(0.2, 'rgba(18,10,34,0.72)');
        gr.addColorStop(0.8, 'rgba(18,10,34,0.72)'); gr.addColorStop(1, 'rgba(18,10,34,0)');
        this.ribbon = { w: bw, W, fill: gr };
      }
      g.fillStyle = this.ribbon.fill;
      g.fillRect(W / 2 - (bw / 2) * open, y - 30, bw * open, bh);
      g.fillStyle = a.color; g.globalAlpha *= 0.6;
      g.fillRect(W / 2 - (bw / 2.6) * open, y - 31, (bw / 1.3) * open, 1);
      g.fillRect(W / 2 - (bw / 2.6) * open, y - 30 + bh, (bw / 1.3) * open, 1);
      g.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      g.save();
      g.translate(W / 2, y);
      g.scale(pop, pop);
      g.font = '32px BoldPixels'; g.textAlign = 'center';
      fitText(g, a.text, 0, 0, W * 0.6, a.color, 'center', 3);
      if (a.small) { g.font = '24px BoldPixels'; fitText(g, a.small, 0, 22, W * 0.6, '#f4efe6'); }
      g.restore();
      g.globalAlpha = 1;
      y += 56;
    }
  }

  deathOverlay(g, me, W, H, game) {
    g.fillStyle = 'rgba(20,10,30,0.3)';
    g.fillRect(0, 0, W, H);
    const cam = this.deathCam;
    if (cam && cam.name) {
      g.font = '24px BoldPixels'; g.textAlign = 'center';
      text(g, `WATCHING ${cam.name.toUpperCase()}`, W / 2, H * 0.3, cam.color || '#ff5a6e', 2);
    }
    // keep the middle clear so the death cam can show the fight
    g.font = '48px BoldPixels'; g.textAlign = 'center';
    text(g, `RESPAWN IN ${Math.ceil(me.respawnT)}`, W / 2, H * 0.68, '#ffc83a', 3);
    g.font = '24px BoldPixels';
    text(g, 'Spend gold while you wait', W / 2, H * 0.68 + 26, '#a99cc8');
  }
}

// ---------------------------------------------------------------- drawing helpers (CSS px)
export function spr(g, key, x, y, s = 1) {
  const f = Assets.frames[key];
  if (!f) return;
  g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], Math.round(x), Math.round(y), Math.round(f[2] * s), Math.round(f[3] * s));
}

export function text(g, str, x, y, color, shadow = 2) {
  g.fillStyle = '#1a1020';
  g.fillText(str, x + shadow, y + shadow);
  g.fillText(str, x - 1, y);
  g.fillText(str, x + 1, y);
  g.fillText(str, x, y - 1);
  g.fillText(str, x, y + 1);
  g.fillStyle = color;
  g.fillText(str, x, y);
}

// Shrink text to fit a width instead of overflowing.
export function fitText(g, str, x, y, maxW, color, align = 'center', shadow = 2) {
  const w = g.measureText(str).width;
  g.textAlign = align;
  if (w > maxW) {
    g.save();
    const k = maxW / w;
    const ax = align === 'left' ? x : align === 'right' ? x : x;
    g.translate(ax, y);
    g.scale(k, 1);
    text(g, str, 0, 0, color, shadow);
    g.restore();
  } else text(g, str, x, y, color, shadow);
}

// 9-slice from a Kenney UI sheet. (sx, sy, sw, sh) source rect, b = border px.
export function nine(g, img, sx, sy, sw, sh, b, x, y, w, h, s = 1) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const bb = b * s;
  const cw = sw - 2 * b, ch = sh - 2 * b;
  const iw = w - 2 * bb, ih = h - 2 * bb;
  g.drawImage(img, sx, sy, b, b, x, y, bb, bb);
  g.drawImage(img, sx + sw - b, sy, b, b, x + w - bb, y, bb, bb);
  g.drawImage(img, sx, sy + sh - b, b, b, x, y + h - bb, bb, bb);
  g.drawImage(img, sx + sw - b, sy + sh - b, b, b, x + w - bb, y + h - bb, bb, bb);
  g.drawImage(img, sx + b, sy, cw, b, x + bb, y, iw, bb);
  g.drawImage(img, sx + b, sy + sh - b, cw, b, x + bb, y + h - bb, iw, bb);
  g.drawImage(img, sx, sy + b, b, ch, x, y + bb, bb, ih);
  g.drawImage(img, sx + sw - b, sy + b, b, ch, x + w - bb, y + bb, bb, ih);
  g.drawImage(img, sx + b, sy + b, cw, ch, x + bb, y + bb, iw, ih);
}

export function panel(g, x, y, w, h, border = null) {
  nine(g, Assets.ui.large, 6 * 16, 0, 32, 32, 6, x, y, w, h, 1);
  if (border) { g.strokeStyle = border; g.lineWidth = 2; g.strokeRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(w) - 2, Math.round(h) - 2); }
}

// A 16px tile from a Kenney sheet drawn at any size.
export function uiTile(g, img, col, row, x, y, size, span = 1) {
  g.drawImage(img, col * 16, row * 16, 16 * span, 16 * span, Math.round(x), Math.round(y), Math.round(size), Math.round(size));
}

function hbar(g, x, y, w, h, ratio, color, label) {
  ratio = Math.max(0, Math.min(1, ratio));
  g.fillStyle = '#1a1020';
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = '#3a2e55';
  g.fillRect(x, y, w, h);
  g.fillStyle = color;
  g.fillRect(x, y, Math.round(w * ratio), h);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(x, y, Math.round(w * ratio), 2);
  if (label && h >= 10) {
    g.font = '24px BoldPixels'; g.textAlign = 'right';
    text(g, label, x + w - 3, y + h - 1, '#ffffff', 1);
  }
}

// Joystick base: the kit's notched ring, plus a soft fill.
function stickBase(g, x, y, r, active) {
  g.globalAlpha = active ? 0.95 : 0.55;
  g.fillStyle = 'rgba(18,14,32,0.35)';
  g.beginPath(); g.arc(x, y, r * 0.92, 0, Math.PI * 2); g.fill();
  uiTile(g, Assets.ui.night, 19, 5, x - r, y - r, r * 2, 2);
  g.globalAlpha = 1;
}

function stickKnob(g, x, y, r, active) {
  g.globalAlpha = active ? 1 : 0.7;
  uiTile(g, Assets.ui.small, active ? 12 : 13, 3, x - r, y - r, r * 2);
  g.globalAlpha = 1;
}

const ICONS = { reload: [29, 19], swap: [33, 17] };

function roundButton(g, x, y, r, accent, cd, label, opts = {}) {
  const gold = opts.gold;
  uiTile(g, gold ? Assets.ui.small : Assets.ui.night, gold ? 11 : 13, 3, x - r, y - r, r * 2);
  if (cd > 0) {
    g.fillStyle = 'rgba(10,6,20,0.6)';
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.78, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, cd)); g.closePath(); g.fill();
  }
  const icon = opts.icon && ICONS[opts.icon];
  if (icon && cd <= 0) {
    const s = Math.round(r * 1.1 / 16) * 16 || 16;
    g.drawImage(Assets.ui.prompts, icon[0] * 16, icon[1] * 16, 16, 16, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    return;
  }
  g.font = '24px BoldPixels'; g.textAlign = 'center';
  fitText(g, label, x, y + (cd > 0 ? -2 : 8), r * 1.6, gold ? '#fff4d8' : accent);
}

const mixCache = new Map();
function mixHex(a, b, k) {
  const key = a + b + k;
  if (mixCache.has(key)) return mixCache.get(key);
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
  const out = `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  mixCache.set(key, out);
  return out;
}
