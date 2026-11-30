// In-match HUD drawn on the canvas in CSS-pixel space (crisp at any DPR).

import { Assets, anim, frameSize, skinFrame } from '../core/assets.js';
import { View } from '../core/view.js';
import { RANGERS, ACTIVES, STAGES, LEVEL_XP, MAX_LEVEL } from '../data/rangers.js';
import { CLASSES, ELEMENT_INFO } from '../data/weapons.js';
import { CREATURES, SKILLS, TIER_INFO } from '../data/creatures.js';
import { T } from '../game/map.js';
import { SUMMONS } from '../data/loadout.js';
import { BIOMES } from '../data/biomes.js';
import { wstats } from '../game/combat.js';
import { MATCH_LEN } from '../game/game.js';

import { TEAM_C } from './palette.js';

export class HUD {
  constructor(controls) {
    this.controls = controls;
    this.announce = [];
    this.feed = [];
    this.pointPops = [];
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
    if (ev.t === 'death' && ev.id === me.id) this.say('KNOCKED OUT', '#ff5a6e', 2);
    if (ev.t === 'possess' && ev.id === me.id) this.say(ev.name.toUpperCase(), '#ffc83a', 1.6, 'Ride it! Your skill button is its move');
    if (ev.t === 'overtime') this.say('SUDDEN DEATH', '#ff5a6e', 3, 'Next takedown wins');
    if (ev.t === 'summonready' && ev.id === me.id) this.say(`${SUMMONS[ev.summon].name.toUpperCase()} READY`, '#ffc83a', 2.2, 'Tap CALL to summon it');
    if (ev.t === 'summon' && ev.team !== me.team) this.say(`ENEMY ${SUMMONS[ev.summon].name.toUpperCase()}`, '#ff5a6e', 2);
    if (ev.t === 'streak' && ev.id === me.id) this.say(ev.n >= 15 ? 'LEGENDARY' : ev.n >= 10 ? 'UNSTOPPABLE' : 'RAMPAGE', '#ffc83a', 2.2, `${ev.n} takedowns in a row`);
    if (ev.t === 'points' && ev.id === me.id) this.pointPops.push({ n: ev.n, why: ev.why, t: 0 });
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
    this.streakMeter(g, game, me, W, H);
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
    // progress toward the score limit
    const lim = game.scoreLimit || 30;
    g.fillStyle = '#120e20'; g.fillRect(cx - 76, y + 30, 152, 4);
    g.fillStyle = TEAM_C.blue; g.fillRect(cx - 2 - 72 * Math.min(1, game.score.blue / lim), y + 30, 72 * Math.min(1, game.score.blue / lim), 4);
    g.fillStyle = TEAM_C.red; g.fillRect(cx + 2, y + 30, 72 * Math.min(1, game.score.red / lim), 4);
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
    // streak badge: current takedown streak, ring = progress to the next summon
    g.font = '24px BoldPixels'; g.textAlign = 'center';
    g.fillStyle = '#1a1020'; g.beginPath(); g.arc(x + 42, y + 42, 10, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffc83a'; g.lineWidth = 2;
    const next = (me.kit && me.kit.summons || []).map((id) => SUMMONS[id].cost).filter((c) => c > me.points).sort((a, b) => a - b)[0];
    const ring = next ? Math.min(1, me.points / next) : 1;
    g.beginPath(); g.arc(x + 42, y + 42, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ring); g.stroke();
    text(g, String(me.streak || 0), x + 42, y + 48, '#ffc83a');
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
    // takedowns / deaths
    g.font = '24px BoldPixels'; g.textAlign = 'left';
    const goldStr = `${me.stats.kills}/${me.stats.deaths}`;
    text(g, goldStr, bx, by + 16, '#ffc83a');
    const gw = g.measureText(goldStr).width - 23;
    // stage name / body name
    g.textAlign = 'left';
    const tag = body ? CREATURES[body.kind].name : (me.stage ? STAGES[me.stage].name + ' ' : '') + me.name;
    fitText(g, tag, bx + 35 + gw, by + 16, Math.max(40, Math.min(150 - gw, View.cssW / 2 - 130 - (bx + 35 + gw))), body ? '#c8d4e8' : info.color, 'left');
    if (me.rideT > 0 && body) { g.font = '16px BoldPixels'; g.textAlign = 'left'; text(g, `RIDE ${Math.ceil(me.rideT)}s`, bx, by + 34, '#ffc83a', 1); }
  }

  minimap(g, game, me, view, W, s) {
    const m = game.map, B = m.bounds;
    const mw = 92, mh = Math.round(mw * (B.y1 - B.y0) / (B.x1 - B.x0));
    const x0 = W - Math.max(s.r, 8) - mw - 10, y0 = Math.max(s.t, 6) + 6;
    panel(g, x0 - 6, y0 - 6, mw + 12, mh + 12);
    // cached terrain
    if (!this.mmCache || this.mmCache.v !== m.version || this.mmCache.w !== mw) {
      const c = document.createElement('canvas'); c.width = mw; c.height = mh;
      const cg = c.getContext('2d');
      const tw = (B.x1 - B.x0) / T, th = (B.y1 - B.y0) / T;
      const r0 = m.room0;
      const floor = mixHex(BIOMES[r0.biome]?.tint || '#3a2e55', '#2a2040', 0.6);
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        const t = m.get(B.x0 / T + tx, B.y0 / T + ty);
        cg.fillStyle = t === 2 ? '#120e20' : t === 4 || t === 0 ? '#0a0814' : t === 5 ? '#2c5f8a' : floor;
        cg.fillRect(Math.floor(tx * mw / tw), Math.floor(ty * mh / th), Math.ceil(mw / tw), Math.ceil(mh / th));
      }
      this.mmCache = { v: m.version, w: mw, c };
    }
    g.drawImage(this.mmCache.c, x0, y0);
    const dot = (ux, uy, col, size) => {
      const px = x0 + ((ux - B.x0) / (B.x1 - B.x0)) * mw, py = y0 + ((uy - B.y0) / (B.y1 - B.y0)) * mh;
      g.fillStyle = col;
      g.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
    };
    for (const it of game.items) if (it.kind === 'bush' && it.ready) dot(it.x, it.y, '#8ee23a', 2);
    for (const u of game.creatures) {
      if (u.state === 'dead' || u.rider) continue;
      if (u.team === me.team || this.visibleTo(game, me, u)) dot(u.x, u.y, TEAM_C[u.team] || '#e8c050', 2);
    }
    for (const r of game.rangers) {
      if (r.dead) continue;
      if (r.team !== me.team && !this.visibleTo(game, me, r)) continue;
      dot(r.x, r.y, r === me ? '#ffffff' : TEAM_C[r.team], r === me ? 4 : 3);
    }
    if (game.scout[me.team] > 0) { g.font = '16px BoldPixels'; g.textAlign = 'center'; text(g, 'SCOUTED', x0 + mw / 2, y0 + mh + 16, '#ffc83a', 1); }
    this.minimapRect = { x: x0 - 5, y: y0 - 5, w: mw + 10, h: mh + 10 };
  }

  // enemies show on the minimap when scouted, when firing, or when a teammate can see them
  visibleTo(game, me, u) {
    if (game.scout[me.team] > 0) return true;
    if (u.type === 'ranger' && game.time - (u.lastShotT || -99) < 1.2) return true;
    for (const a of game.rangers) {
      if (a.team !== me.team || a.dead) continue;
      if (Math.hypot(a.x - u.x, a.y - u.y) < 170 && game.map.los(a.x, a.y - 6, u.x, u.y - 6)) return true;
    }
    return false;
  }

  // streak points toward your three summons, bottom centre above the guns
  streakMeter(g, game, me, W, H) {
    if (me.dead || !me.kit) return;
    const list = me.kit.summons;
    if (!list.length) return;
    const bw = 150, bx = W / 2 - bw / 2, by = H - Math.max(View.safe.b, 6) - 74;
    const max = Math.max(...list.map((id) => SUMMONS[id].cost)) * (me.kit.body === 'summoner' ? 0.85 : 1);
    g.fillStyle = 'rgba(18,14,32,0.7)'; g.fillRect(bx - 2, by - 2, bw + 4, 8);
    g.fillStyle = '#ffc83a'; g.fillRect(bx, by, bw * Math.min(1, me.points / max), 4);
    g.font = '16px BoldPixels'; g.textAlign = 'center';
    for (const id of list) {
      const cost = SUMMONS[id].cost * (me.kit.body === 'summoner' ? 0.85 : 1);
      const px = bx + bw * Math.min(1, cost / max);
      const got = me.earned.includes(id);
      g.fillStyle = got ? '#ffc83a' : '#f4efe6'; g.fillRect(Math.round(px) - 1, by - 4, 2, 10);
    }
    // point pops
    for (const p of this.pointPops) p.t += this.dt || 1 / 60;
    this.pointPops = this.pointPops.filter((p) => p.t < 1.2);
    let py = by - 10;
    for (const p of this.pointPops.slice(-3)) {
      g.globalAlpha = Math.min(1, (1.2 - p.t) * 3);
      text(g, `+${p.n} ${p.why === 'kill' ? '' : p.why === 'assist' ? 'ASSIST' : p.why === 'summon' ? 'SUMMON DOWN' : 'SUMMON KILL'}`, W / 2, py - p.t * 10, '#ffc83a', 1);
      py -= 14;
      g.globalAlpha = 1;
    }
  }

  drawControls(g, game, me) {
    const c = this.controls;
    const L = c.layout;
    if (!L.aim) return;
    const body = me.body ? game.ents.get(me.body) : null;
    // visibility rules
    c.setVisible('summon', !me.dead && me.banked && me.banked.length > 0 && !(body && me.banked.every((id) => SUMMONS[id].ai === 'ride')));
    c.setVisible('eject', !!body && !me.dead && !(me.rideT > 0));
    c.setVisible('skill', !me.dead);
    c.setVisible('ability', !me.dead && !body);
    c.setVisible('swap', !me.dead && !!me.weapons[1]);
    c.setVisible('reload', !me.dead);
    if (me.dead) return;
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
        } else { lbl = 'DODGE'; cd = me.dodgeCd / 3; }
      }
      if (b.id === 'summon') { const id = me.banked[0]; lbl = id ? SUMMONS[id].name.split(' ').pop().toUpperCase() : 'CALL'; accent = '#ffc83a'; sub = me.banked.length > 1 ? `+${me.banked.length - 1}` : ''; }
      if (b.id === 'ability') { const A = ACTIVES[me.ranger]; lbl = A ? A.short : 'SKILL'; cd = A ? me.actCd / A.cd : 0; accent = RANGERS[me.ranger].color; }
      if (b.id === 'reload') {
        const s = wstats(game, me, w);
        if (s.mag && w.ammo === 0 && w.reloading <= 0) accent = Math.floor(this.time * 4) % 2 ? '#ff5a6e' : '#ffc83a';
        if (w.reloading > 0) cd = w.reloading / (w.reloadTotal || 1);
      }
      ready = cd <= 0;
      const pressed = c.held[b.id];
      const gold = (b.id === 'skill' && body) || b.id === 'summon';
      const icon = b.id === 'reload' ? 'reload' : b.id === 'swap' ? 'swap' : null;
      if (b.id === 'summon') { g.globalAlpha = 0.35 + 0.25 * Math.sin(this.time * 6); g.fillStyle = '#ffc83a'; g.beginPath(); g.arc(b.x, b.y, b.r + 5, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
      roundButton(g, b.x, b.y + (pressed ? 2 : 0), b.r, ready ? accent : '#9a8ec0', cd, lbl, { gold: gold && ready, icon });
      if (sub) { g.font = '16px BoldPixels'; g.textAlign = 'center'; text(g, sub, b.x + b.r * 0.8, b.y - b.r * 0.7, '#ffc83a', 1); }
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
      const lastRound = s.element && s.mag > 1 && w.ammo === 1 && w.reloading <= 0;
      if (lastRound && active) { g.globalAlpha = 0.4 + 0.3 * Math.sin(this.time * 10); g.fillStyle = ELEMENT_INFO[s.element].color || '#ffc83a'; g.fillRect(sx + 2, sy + 2, 68, 38); g.globalAlpha = active ? 1 : 0.6; }
      text(g, ammo, sx + 36, sy + 34, w.ammo === 0 && !s.cls.energy && !s.cls.melee ? '#ff5a6e' : lastRound ? '#ffffff' : '#f4efe6');
      if (lastRound && active) { g.font = '16px BoldPixels'; text(g, 'FINISHER', sx + 36, sy - 4, ELEMENT_INFO[s.element].color || '#ffc83a', 1); g.font = '24px BoldPixels'; }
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
    text(g, me.banked && me.banked.length ? `${me.banked.length} summon${me.banked.length > 1 ? 's' : ''} banked` : 'Streak points reset', W / 2, H * 0.68 + 26, '#a99cc8');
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
