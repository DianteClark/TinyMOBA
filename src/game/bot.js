// Bot rangers. Two independent dials:
//   difficulty  - how well they execute (reaction, aim, awareness, timing)
//   personality - what they want to do (lane focus, jungle, roaming, builds)
// Bots produce exactly the same input a human does, so nothing is faked.

import { CLASSES } from '../data/weapons.js';
import { CREATURES, TIER_INFO } from '../data/creatures.js';
import { wstats } from './combat.js';
import { T, TOWER_RANGE } from './map.js';
import { safeGround } from './physics.js';

export const DIFFICULTY = {
  rookie: { name: 'Rookie', react: 0.6, aimErr: 0.34, retreat: 0.14, skill: 0.3, strafe: 0.15, dodge: 0, think: 0.8, focusLow: 0.2, towerSense: 0.3, capture: 0.4, smartBuy: 0.3, recallAt: 0.2 },
  ranger: { name: 'Ranger', react: 0.38, aimErr: 0.18, retreat: 0.25, skill: 0.6, strafe: 0.45, dodge: 0.25, think: 0.5, focusLow: 0.5, towerSense: 0.7, capture: 0.7, smartBuy: 0.6, recallAt: 0.3 },
  veteran: { name: 'Veteran', react: 0.24, aimErr: 0.09, retreat: 0.3, skill: 0.85, strafe: 0.75, dodge: 0.55, think: 0.35, focusLow: 0.8, towerSense: 0.9, capture: 0.9, smartBuy: 0.85, recallAt: 0.35 },
  ultra: { name: 'Ultra', react: 0.14, aimErr: 0.045, retreat: 0.33, skill: 1, strafe: 0.95, dodge: 0.8, think: 0.25, focusLow: 1, towerSense: 1, capture: 1, smartBuy: 1, recallAt: 0.38 },
};

export const PERSONALITIES = {
  pusher: { name: 'Pusher', desc: 'Lives in lane, converts minions, hits towers.', lane: 1, jungle: 0.1, roam: 0.05, aggro: 0.6, keepRange: 0.75, rides: 0.4, classes: ['smg', 'rifle', 'heavy'], build: [['handling', 'extmag'], ['stats', 'rate'], ['element', 'electric'], ['stats', 'damage'], ['behavior', 'pierce'], ['stats', 'rate'], ['stats', 'damage'], ['stats', 'range']] },
  hunter: { name: 'Body Hunter', desc: 'Clears jungle and rides the biggest beast it can.', lane: 0.2, jungle: 1, roam: 0.3, aggro: 0.7, keepRange: 0.6, rides: 1, classes: ['rifle', 'smg', 'shotgun', 'pistol'], build: [['element', 'poison'], ['stats', 'damage'], ['handling', 'autoreload'], ['behavior', 'homing'], ['stats', 'damage'], ['stats', 'rate'], ['stats', 'critup']] },
  poke: { name: 'Poke', desc: 'Long range, keeps its distance, punishes mistakes.', lane: 0.9, jungle: 0.1, roam: 0.1, aggro: 0.35, keepRange: 0.95, rides: 0.2, classes: ['sniper', 'bow', 'crossbow', 'rifle'], build: [['stats', 'range'], ['stats', 'critup'], ['behavior', 'pierce'], ['element', 'frost'], ['stats', 'damage'], ['stats', 'critup'], ['handling', 'activereload']] },
  brawler: { name: 'Brawler', desc: 'Dives in close with shotguns and big bodies.', lane: 0.6, jungle: 0.5, roam: 0.3, aggro: 1, keepRange: 0.35, rides: 0.9, classes: ['shotgun', 'melee', 'smg'], build: [['handling', 'lastshot'], ['element', 'fire'], ['stats', 'damage'], ['behavior', 'spread'], ['stats', 'rate'], ['stats', 'damage']] },
  roamer: { name: 'Roamer', desc: 'Rotates between lanes looking for picks.', lane: 0.5, jungle: 0.4, roam: 1, aggro: 0.8, keepRange: 0.6, rides: 0.6, classes: ['pistol', 'smg', 'crossbow', 'rifle'], build: [['handling', 'quickswap'], ['element', 'water'], ['stats', 'rate'], ['stats', 'damage'], ['behavior', 'bounce'], ['stats', 'critup']] },
  anchor: { name: 'Anchor', desc: 'Guards towers and punishes divers.', lane: 0.9, jungle: 0.1, roam: 0, aggro: 0.45, keepRange: 0.7, rides: 0.5, classes: ['heavy', 'launcher', 'throw', 'rifle'], build: [['element', 'frost'], ['behavior', 'bounce'], ['stats', 'damage'], ['handling', 'autoreload'], ['stats', 'rate'], ['stats', 'damage']] },
};

export function pickBotLoadout(game, personality, rng) {
  const p = PERSONALITIES[personality];
  const list = game.weapons.list;
  const cls = rng.pick(p.classes);
  const opts = list.filter((w) => w.cls === cls);
  const primary = rng.pick(opts.length ? opts : list).id;
  const sides = list.filter((w) => ['pistol', 'smg', 'melee'].includes(w.cls) && w.id !== primary);
  return [primary, rng.pick(sides).id];
}

export class BotBrain {
  constructor(game, ranger, difficulty, personality) {
    this.game = game;
    this.r = ranger;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.ranger;
    this.pers = PERSONALITIES[personality] || PERSONALITIES.pusher;
    this.difficulty = difficulty;
    this.personality = personality;
    this.goal = null;
    this.path = null;
    this.pathI = 0;
    this.pathTarget = null;
    this.repath = 0;
    this.think = 0;
    this.target = null;
    this.targetSeen = 0;
    this.strafeDir = 1;
    this.strafeT = 0;
    this.buildI = 0;
    this.stuck = 0;
    this.lastPos = { x: ranger.x, y: ranger.y };
    this.aimNoise = 0;
    this.roamLane = ranger.lane === 'jungle' ? (game.rng.next() < 0.5 ? 'top' : 'bot') : ranger.lane;
    this.rng = game.rng;
  }

  update(dt) {
    const g = this.game, r = this.r;
    const input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
    if (r.dead) { this.shop(); r.input = input; this.path = null; return; }
    const me = g.rangerUnit(r);
    this.think -= dt;
    this.strafeT -= dt;
    if (this.think <= 0) { this.think = this.diff.think * (0.8 + this.rng.next() * 0.4); this.decide(); }
    if (g.canShop(r)) this.shop();

    // combat
    const tgt = this.pickTarget(me);
    if (tgt !== this.target) { this.target = tgt; this.targetSeen = 0; }
    if (tgt) this.targetSeen += dt;
    const w = r.weapons[r.active];
    const s = wstats(g, r, w);
    let moveTo = this.goalPoint();
    // on the crate: hold still and let the channel tick
    if (this.goal === 'drop' && this.dropAt && Math.hypot(this.dropAt.x - me.x, this.dropAt.y - me.y) < (me.r || 6) + 12) moveTo = null;
    let combat = false;
    if (tgt && this.targetSeen > this.diff.react) {
      combat = true;
      const dx = tgt.x - me.x, dy = tgt.y - me.y, d = Math.hypot(dx, dy);
      // aim with personality-scaled error and lead
      this.aimNoise += (this.rng.next() - 0.5) * dt * 6;
      this.aimNoise *= Math.exp(-dt * 3);
      const lead = d / (s.speed || 300);
      const tx = tgt.x + (tgt.vx || 0) * lead, ty = tgt.y + (tgt.vy || 0) * lead;
      let ang = Math.atan2(ty - me.y - 2, tx - me.x) + this.aimNoise * this.diff.aimErr * 3;
      input.ax = Math.cos(ang); input.ay = Math.sin(ang);
      const inRange = d < s.range * 0.98 + (tgt.r || 6);
      input.fire = inRange && g.map.los(me.x, me.y - 6, tgt.x, tgt.y - 6);
      if (s.cls.charge) { input.fire = inRange && (w.charge < 0.9); }
      // spacing
      const want = Math.max(20, s.range * this.pers.keepRange * (r.body ? 0.4 : 1));
      if (!this.unsafe(tgt) || this.pers.aggro > 0.8) {
        if (d > want + 10) moveTo = { x: tgt.x, y: tgt.y };
        else if (d < want - 16) moveTo = { x: me.x - dx / d * 40, y: me.y - dy / d * 40 };
        else moveTo = null;
      }
      // strafe
      if (this.rng.next() < this.diff.strafe && moveTo === null) {
        if (this.strafeT <= 0) { this.strafeDir = this.rng.next() < 0.5 ? -1 : 1; this.strafeT = 0.5 + this.rng.next() * 0.8; }
        input.mx = (-dy / d) * this.strafeDir; input.my = (dx / d) * this.strafeDir;
      }
      // body skill / ult
      if (r.body) {
        const b = me;
        if (b.skillCd <= 0 && d < 90 && this.rng.next() < this.diff.skill * dt * 3) input.skill = true;
        if (b.hp < b.maxHp * 0.15 && this.rng.next() < dt * this.diff.skill) input.eject = true;
      } else {
        if (r.stage >= 2 && r.ultCd <= 0 && d < 70 && this.rng.next() < dt * this.diff.skill * 2) input.ult = true;
        // ranger active
        if (r.actCd <= 0 && this.rng.next() < dt * this.diff.skill * 2.5) {
          const hpR = r.hp / r.maxHp;
          const isRanger = tgt.type === 'ranger' || tgt.rider;
          const use = { red: d < 115, blu: d < 70, green: hpR < 0.7, yellow: d < 60 && isRanger, purple: (hpR < 0.35 && d < 90) || (isRanger && d > 70 && d < 140 && tgt.hp < tgt.maxHp * 0.35), grey: isRanger && d < 90 && hpR < 0.85 }[r.ranger];
          if (use) {
            input.ability = true;
            if (r.ranger === 'purple') { const away = hpR < 0.35; input.mx = (away ? -dx : dx) / d; input.my = (away ? -dy : dy) / d; }
          }
        }
      }
      // swap when the active gun is dry and the sidearm is ready
      if (s.mag && w.ammo === 0 && r.weapons[1] && this.rng.next() < this.diff.skill) {
        const o = r.weapons[r.active ^ 1];
        if (o && (o.ammo > 0 || CLASSES[g.weapons.byId[o.def].cls].melee) && d < 120) input.swap = true;
      }
    } else if (s.mag && w.ammo < s.mag * 0.5 && w.reloading <= 0) input.reload = true;
    if (s.mag && w.ammo === 0 && w.reloading <= 0) input.reload = true;

    // dodge incoming bullets (bare rangers only)
    if (!r.body && r.dodgeCd <= 0 && this.diff.dodge > 0) {
      const threat = this.incoming(me);
      if (threat && this.rng.next() < this.diff.dodge * 0.35) {
        input.skill = true;
        input.mx = -threat.vy; input.my = threat.vx;
        const l = Math.hypot(input.mx, input.my) || 1; input.mx /= l; input.my /= l;
      }
    }

    // capture / ride
    if (!combat || r.hp > r.maxHp * 0.5) {
      const down = this.captureTarget(me);
      if (down) moveTo = { x: down.x, y: down.y };
    }

    // movement along a path
    if (moveTo && !(input.mx || input.my)) {
      const v = this.follow(me, moveTo, dt);
      if (v) { input.mx = v.x; input.my = v.y; }
    }
    // never wander into hazards/void
    this.hazardCheck(me, input);
    if (this.goal === 'recall' && !combat && !r.body) {
      const base = g.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
      const far = Math.hypot(r.x - base.spawn.x, r.y - base.spawn.y) > 200;
      if (far && !g.nearestEnemy(me.x, me.y, 150, r.team, (u) => u.team !== 'neutral')) { input.mx = input.my = 0; if (!r.recallT) input.recall = true; }
    }
    if (r.recallT > 0 && !combat) { input.mx = input.my = 0; input.fire = false; }
    r.input = input;
  }

  unsafe(tgt) {
    // don't chase into an enemy tower's room unless allied minions are tanking
    const g = this.game;
    if (this.rng.next() > this.diff.towerSense) return false;
    if (this.goal === 'siege' && g.rangers.filter((a) => a.team === this.r.team && !a.dead && Math.hypot(a.x - tgt.x, a.y - tgt.y) < 200).length >= 2) return false;
    const room = g.map.roomAt(tgt.x, tgt.y);
    if (!room) return false;
    const tower = g.units.find((u) => u.type === 'tower' && !u.dead && u.room === room.id && u.team !== this.r.team);
    if (!tower) return false;
    if (Math.hypot(tgt.x - tower.x, tgt.y - tower.y) > TOWER_RANGE + 10) return false;
    const tank = g.creatures.some((c) => c.team === this.r.team && c.state === 'walk' && Math.hypot(c.x - tower.x, c.y - tower.y) < TOWER_RANGE);
    return !tank;
  }

  pickTarget(me) {
    const g = this.game, r = this.r;
    const w = r.weapons[r.active];
    const s = wstats(g, r, w);
    const look = Math.max(130, s.range + 30);
    let best = null, bs = Infinity;
    for (const u of g.units) {
      if (u.team === r.team || !g.targetable(u)) continue;
      const d = Math.hypot(u.x - me.x, u.y - me.y);
      if (d > look) continue;
      if (!g.map.los(me.x, me.y - 6, u.x, u.y - 6)) continue;
      let sc = d;
      const isRanger = u.type === 'ranger' || (u.type === 'creature' && u.rider);
      if (isRanger) sc -= 50 * this.pers.aggro + (1 - u.hp / u.maxHp) * 60 * this.diff.focusLow;
      if (u.type === 'creature' && !u.rider) {
        if (u.team === 'neutral') sc += (this.goal === 'jungle' ? -30 : 80);
        else sc += 10 - (u.hp < 25 ? 30 : 0); // last hits
      }
      if (u.type === 'tower' || u.type === 'core') {
        const tanked = g.creatures.some((c) => c.team === r.team && c.state !== 'downed' && Math.hypot(c.x - u.x, c.y - u.y) < 90);
        if (u.shielded) continue;
        // a group push (2+ rangers) or a nearly dead structure is worth diving
        const group = g.rangers.filter((a) => a.team === r.team && !a.dead && Math.hypot(a.x - u.x, a.y - u.y) < 170).length >= 2;
        const finish = u.hp / u.maxHp < 0.25;
        const commit = tanked || (this.goal === 'siege' && (group || finish)) || (u.type === 'core' && (group || g.overtime));
        sc += commit ? (this.goal === 'siege' ? -60 : 20) : 400;
        if (!commit && this.rng.next() < this.diff.towerSense) continue;
      }
      if (u.team === 'neutral' && u.state === 'idle' && this.goal !== 'jungle') continue; // leave camps alone
      if (sc < bs) { bs = sc; best = u; }
    }
    return best;
  }

  incoming(me) {
    for (const p of this.game.projs) {
      if (p.team === this.r.team || p.kind === 'tower') continue;
      const dx = me.x - p.x, dy = me.y - 6 - p.y, d = Math.hypot(dx, dy);
      if (d > 50) continue;
      const sp = Math.hypot(p.vx, p.vy) || 1;
      if ((p.vx * dx + p.vy * dy) / (sp * d) > 0.9) return { vx: p.vx / sp, vy: p.vy / sp };
    }
    return null;
  }

  captureTarget(me) {
    const g = this.game, r = this.r;
    if (this.rng.next() > this.diff.capture) return null;
    let best = null, bd = 90;
    for (const c of g.creatures) {
      if (c.state !== 'downed' || c.converted) continue;
      const d = Math.hypot(c.x - me.x, c.y - me.y);
      if (d > bd) continue;
      if (c.role === 'minion') {
        if (c.team === r.team || this.pers.lane < 0.5) continue;
      } else {
        if (TIER_INFO[c.tier].stage > r.stage) continue;
        if (this.rng.next() > this.pers.rides) continue;
        if (r.body) {
          const cur = g.ents.get(r.body);
          if (cur && TIER_INFO[CREATURES[cur.kind].tier].stage >= TIER_INFO[c.tier].stage && cur.hp > cur.maxHp * 0.4) continue;
        }
      }
      bd = d; best = c;
    }
    return best;
  }

  decide() {
    const g = this.game, r = this.r;
    const u = g.rangerUnit(r);
    const hpR = r.body ? (u.hp / u.maxHp + r.hp / r.maxHp) / 2 : r.hp / r.maxHp;
    // stay in when the enemy house is about to fall
    const finishing = this.goal === 'siege' && this.siege && this.siege.type === 'core' && this.siege.hp / this.siege.maxHp < 0.45 && hpR > 0.15;
    if (!finishing && (hpR < this.diff.retreat || (this.goal === 'recall' && hpR < 0.9))) { this.goal = 'recall'; return; }
    if (r.gold > 650 && (hpR < 0.75 || r.gold > 1100) && !g.nearestEnemy(u.x, u.y, 160, r.team, (e) => e.type === 'ranger') && this.rng.next() < this.diff.smartBuy * 0.5) { this.goal = 'recall'; return; }
    // defend if enemies are in our base or at our inner tower
    const base = g.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
    const invaders = g.units.some((e) => e.team !== r.team && e.team !== 'neutral' && (e.type === 'ranger' || e.type === 'creature') && g.map.roomAt(e.x, e.y) === base);
    if (invaders) { this.goal = 'defend'; this.defendRoom = base; return; }
    if (this.pers === PERSONALITIES.anchor) {
      const hurt = g.units.find((t) => t.type === 'tower' && t.team === r.team && !t.dead && t.hp < t.maxHp && g.units.some((e) => e.team !== r.team && e.team !== 'neutral' && e.type === 'ranger' && g.map.roomAt(e.x, e.y)?.id === t.room));
      if (hurt) { this.goal = 'defend'; this.defendRoom = g.map.rooms[hurt.room]; return; }
    }
    // supply drops are worth a detour (and a fight)
    const drop = g.items.find((it) => it.kind === 'drop' && !it.open) || (g.dropWarn && g.dropWarn.at - g.time < 8 ? g.dropWarn : null);
    if (drop && hpR > 0.5) {
      const d = Math.hypot(drop.x - u.x, drop.y - u.y);
      const mates = g.rangers.filter((a) => a.team === r.team && !a.dead && a !== r);
      const closer = mates.filter((a) => Math.hypot(drop.x - a.x, drop.y - a.y) < d).length;
      if (closer < 2 && d < 900 && (this.goal === 'drop' || this.rng.next() < 0.7)) { this.goal = 'drop'; this.dropAt = { x: drop.x, y: drop.y }; return; }
    }
    if (this.goal === 'drop') this.goal = 'lane';
    // a siege, once chosen, is a commitment (no flip-flopping every think)
    if (this.goal === 'siege' && g.time < (this.siegeUntil || 0) && hpR > 0.35) {
      const t = this.siege && g.ents.get(this.siege.id);
      if (t && !t.dead && t.hp > 0 && !t.shielded) return;
    }
    // ...and so is deciding not to: don't re-roll for a few seconds
    if (this.goal === 'lane' && g.time < (this.laneUntil || 0)) return;
    // press an advantage: numbers up, late game, or overtime -> group up and siege
    const usAlive = g.rangers.filter((a) => a.team === r.team && !a.dead).length;
    const themAlive = g.rangers.filter((a) => a.team !== r.team && !a.dead).length;
    const lead = usAlive - themAlive;
    const enemyCoreOpen = g.units.some((u) => u.type === 'core' && u.team !== r.team && !u.shielded && u.hp > 0);
    if (hpR > 0.45 && (lead >= 2 || g.overtime || (enemyCoreOpen && lead >= 0 && this.rng.next() < 0.8) || (g.time > 600 && this.rng.next() < 0.45) || (lead >= 1 && g.time > 420 && this.rng.next() < 0.5))) {
      const tgt = this.siegeTarget();
      if (tgt) { this.goal = 'siege'; this.siege = tgt; this.siegeUntil = g.time + 10 + this.rng.next() * 6; return; }
    }
    // junglers drift to the other lane now and then (decided at think time, not every frame)
    if (r.lane === 'jungle' && this.goal !== 'lane' && this.rng.next() < 0.15) this.roamLane = this.roamLane === 'top' ? 'bot' : 'top';
    const roll = this.rng.next();
    const wantsJungle = r.lane === 'jungle' || roll < this.pers.jungle * 0.35;
    if (wantsJungle && this.jungleTarget()) { this.goal = 'jungle'; return; }
    if (this.pers.roam > 0.5 && roll < this.pers.roam * 0.25) {
      // pick the lane where an enemy ranger is lowest
      let best = null;
      for (const e of g.rangers) if (e.team !== r.team && !e.dead && (!best || e.hp / e.maxHp < best.hp / best.maxHp)) best = e;
      if (best) { this.roamLane = best.y < g.map.h * T / 2 ? 'top' : 'bot'; }
    }
    if (this.goal !== 'lane') this.laneUntil = g.time + 4 + this.rng.next() * 3;
    this.goal = 'lane';
  }

  // The next enemy structure that can actually be damaged, preferring the lane
  // closest to falling (the whole team picks the same one).
  siegeTarget() {
    const g = this.game, r = this.r;
    const enemy = r.team === 'blue' ? 'red' : 'blue';
    const open = g.units.filter((u) => (u.type === 'tower' || u.type === 'core') && u.team === enemy && !u.dead && u.hp > 0 && !u.shielded);
    if (!open.length) return null;
    const core = open.find((u) => u.type === 'core');
    if (core) return core;
    open.sort((a, b) => (a.inner - b.inner) || (a.hp - b.hp) || (a.id - b.id));
    return open[0];
  }

  jungleTarget() {
    const g = this.game, r = this.r;
    let best = null, bd = Infinity;
    const u = g.rangerUnit(r);
    for (const c of g.creatures) {
      if (c.role !== 'jungle' || c.rider || c.state === 'downed') continue;
      const room = g.map.roomAt(c.x, c.y);
      if (!room) continue;
      if (c.tier === 'boss' && (r.stage < 1 || g.rangers.filter((a) => a.team === r.team && !a.dead).length < 2)) continue;
      // stay on our side unless it's a hunter
      if (room.team && room.team !== r.team && this.pers !== PERSONALITIES.hunter) continue;
      const d = Math.hypot(c.x - u.x, c.y - u.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  goalPoint() {
    const g = this.game, r = this.r;
    const u = g.rangerUnit(r);
    if (this.goal === 'recall') {
      const base = g.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
      return { x: base.spawn.x, y: base.spawn.y };
    }
    if (this.goal === 'defend' && this.defendRoom) {
      const e = g.units.find((x) => x.team !== r.team && x.team !== 'neutral' && (x.type === 'ranger' || x.type === 'creature') && g.map.roomAt(x.x, x.y) === this.defendRoom);
      if (e) return { x: e.x, y: e.y };
      this.goal = 'lane';
    }
    if (this.goal === 'drop' && this.dropAt) return { x: this.dropAt.x + ((r.slot || 0) % 3 - 1) * 6, y: this.dropAt.y };
    if (this.goal === 'siege') {
      const t = this.siege && g.ents.get(this.siege.id);
      if (t && !t.dead && t.hp > 0 && !t.shielded) {
        // gather behind our minions if they're close, otherwise stand at the edge of tower range
        const home = g.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
        const hx = home.spawn.x - t.x, hy = home.spawn.y - t.y, hd = Math.hypot(hx, hy) || 1;
        const tanked = g.creatures.some((c) => c.team === r.team && c.role === 'minion' && c.state !== 'downed' && Math.hypot(c.x - t.x, c.y - t.y) < 120);
        const group = g.rangers.filter((a) => a.team === r.team && !a.dead && Math.hypot(a.x - t.x, a.y - t.y) < 200).length;
        const k = tanked || group >= 2 || t.type === 'core' ? 50 : 175;
        const off = ((r.slot || 0) % 3 - 1) * 14;
        // walk back from the structure toward home and stop on the last solid ground
        let best = { x: t.x, y: t.y + 20 };
        for (let d = 24; d <= k; d += 8) {
          const x = t.x + (hx / hd) * d - (hy / hd) * off, y = t.y + (hy / hd) * d + (hx / hd) * off;
          if (!safeGround(g.map, x, y) || g.map.roomAt(x, y)?.id !== t.room) break;
          best = { x, y };
        }
        return best;
      }
      this.goal = 'lane';
    }
    if (this.goal === 'jungle') {
      const c = this.jungleTarget();
      if (c) return { x: c.x, y: c.y };
      this.goal = 'lane';
    }
    // lane: stand just behind our frontmost minion (or our frontmost tower)
    let lane = r.lane === 'jungle' ? this.roamLane : (this.pers.roam > 0.5 ? this.roamLane : r.lane);
    if (lane !== 'top' && lane !== 'bot') lane = 'top';
    const path = g.lanePaths[r.team + lane];
    if (!path) return null;
    let front = -1, frontUnit = null;
    for (const c of g.creatures) {
      if (c.team !== r.team || c.role !== 'minion' || c.state === 'downed' || c.lane !== lane || c.path !== path) continue;
      if ((c.pathI || 0) > front) { front = c.pathI || 0; frontUnit = c; }
    }
    let idx;
    // our outermost living tower on this lane: never walk back behind it to meet a wave
    const myTowers = g.units.filter((t) => t.type === 'tower' && t.team === r.team && t.lane === lane && !t.dead);
    let ti = 2;
    if (myTowers.length) {
      const ref = myTowers.reduce((a, b) => (Math.abs(b.x - g.map.w * T / 2) < Math.abs(a.x - g.map.w * T / 2) ? b : a));
      let bd = Infinity;
      for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i].x - ref.x, path[i].y - ref.y); if (d < bd) { bd = d; ti = i; } }
    }
    if (frontUnit && front - 1 < ti) frontUnit = null;
    if (frontUnit) {
      // stand a little behind the front of our wave, toward home
      const back = path[Math.max(0, front - 1)];
      const dx = back.x - frontUnit.x, dy = back.y - frontUnit.y, d = Math.hypot(dx, dy) || 1;
      const off = ((r.slot || 0) % 3 - 1) * 10;
      const k = Math.min(d, 26);
      return { x: frontUnit.x + (dx / d) * k - (dy / d) * off, y: frontUnit.y + (dy / d) * k + (dx / d) * off };
    } else {
      // fall back to our outermost living tower in this lane
      const towers = g.units.filter((t) => t.type === 'tower' && t.team === r.team && t.lane === lane && !t.dead);
      let bi = 2, bd = Infinity;
      const ref = towers.length ? towers.reduce((a, b) => (Math.abs(b.x - g.map.w * T / 2) < Math.abs(a.x - g.map.w * T / 2) ? b : a)) : null;
      if (ref) for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i].x - ref.x, path[i].y - ref.y); if (d < bd) { bd = d; bi = i; } }
      idx = bi;
    }
    idx = Math.min(path.length - 1, idx);
    const p = path[idx];
    // small personal offset so bots don't stack
    const off = ((r.slot || 0) % 3 - 1) * 10;
    return { x: p.x + off, y: p.y + off * 0.5 };
  }

  follow(me, to, dt) {
    const g = this.game, r = this.r;
    this.repath -= dt;
    const far = !this.pathTarget || Math.hypot(this.pathTarget.x - to.x, this.pathTarget.y - to.y) > 40;
    // spread path searches out: at most two per simulation tick across all bots
    if ((!this.path || this.repath <= 0 || far) && (g.navTick !== g.tick || g.navCalls < 2)) {
      if (g.navTick !== g.tick) { g.navTick = g.tick; g.navCalls = 0; }
      g.navCalls++;
      const opts = { fly: me.fly, hover: me.passive === 'hover' };
      this.path = g.nav.find(me.x, me.y, to.x, to.y, r.team, opts);
      // if we're off-centre in our start tile and can't walk straight to the next
      // waypoint, step to the start tile's centre first (no cutting corners into the void)
      this.pathI = this.path && this.path.length > 1 && Math.hypot(this.path[0].x - me.x, this.path[0].y - me.y) > 5 && !this.walkClear(me, this.path[1], r.team, opts) ? 0 : 1;
      this.pathTarget = { x: to.x, y: to.y };
      this.repath = 1 + this.rng.next() * 0.5;
    }
    // stuck detection
    const moved = Math.hypot(me.x - this.lastPos.x, me.y - this.lastPos.y);
    this.lastPos = { x: me.x, y: me.y };
    if (moved < 0.2) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 0.6) {
      this.stuck = 0; this.path = null; this.repath = 0;
      // back off toward the middle of our current tile, which is always walkable
      const cx = Math.floor(me.x / T) * T + T / 2 - me.x, cy = Math.floor(me.y / T) * T + T / 2 - me.y, cl = Math.hypot(cx, cy);
      return cl > 1 ? { x: cx / cl, y: cy / cl } : { x: this.rng.next() - 0.5, y: this.rng.next() - 0.5 };
    }
    if (!this.path || !this.path.length) {
      const dx = to.x - me.x, dy = to.y - me.y, d = Math.hypot(dx, dy);
      return d > 6 ? { x: dx / d, y: dy / d } : null;
    }
    while (this.pathI < this.path.length) {
      const p = this.path[this.pathI];
      const q = this.path[this.pathI + 1];
      // reached it, or already past it along the path
      let passed = false;
      if (q) { const sx = q.x - p.x, sy = q.y - p.y; passed = (me.x - p.x) * sx + (me.y - p.y) * sy > 0 && Math.hypot(p.x - me.x, p.y - me.y) < 20; }
      if (Math.hypot(p.x - me.x, p.y - me.y) < 7 || passed) this.pathI++;
      else break;
    }
    // look ahead: if the next-but-one waypoint is in straight reach, skip ahead
    const nxt = this.path[this.pathI + 1];
    if (nxt && this.walkClear(me, nxt, r.team, { fly: me.fly })) this.pathI++;
    const p = this.pathI < this.path.length ? this.path[this.pathI] : to;
    const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
    if (d < 4) return null;
    return { x: dx / d, y: dy / d };
  }

  walkClear(me, p, team, opts) {
    const g = this.game, W = g.map.w;
    const a = Math.floor(me.y / T) * W + Math.floor(me.x / T);
    const b = Math.floor(p.y / T) * W + Math.floor(p.x / T);
    return g.nav.clearLine(a, b, team, opts || {});
  }

  hazardCheck(me, input) {
    const g = this.game;
    if (!input.mx && !input.my) return;
    const ahead = 10;
    const nx = me.x + input.mx * ahead, ny = me.y + input.my * ahead;
    const liq = g.map.liquidAt(nx, ny);
    const t = g.map.trap[g.map.idx(Math.floor(nx / T), Math.floor(ny / T))];
    if ((liq && liq !== 'water' && me.passive !== 'fireproof') || (t && this.rng.next() < this.diff.towerSense)) {
      // slide sideways around it
      const sx = -input.my, sy = input.mx;
      if (safeGround(g.map, me.x + sx * ahead, me.y + sy * ahead)) { input.mx = sx; input.my = sy; }
      else if (safeGround(g.map, me.x - sx * ahead, me.y - sy * ahead)) { input.mx = -sx; input.my = -sy; }
    }
  }

  shop() {
    const g = this.game, r = this.r;
    const build = this.pers.build;
    let guard = 0;
    if (this.buildI >= build.length * 2) {
      // build finished: pour leftover gold into tuning on both guns
      for (const slot of [0, 1]) {
        if (slot === 1 && r.stage < 1) continue;
        const w = r.weapons[slot];
        for (const opt of ['damage', 'rate', 'critup', 'range']) {
          const cost = g.upgradeCost(r, 'stats', opt, w);
          if (w.upgrades.stats[opt] < 3 && r.gold >= cost) g.buy(r, { slot, cat: 'stats', opt });
        }
      }
      return;
    }
    while (this.buildI < build.length * 2 && guard++ < 6) {
      const [cat, opt] = build[this.buildI % build.length];
      const slot = this.buildI >= build.length && r.stage >= 1 ? 1 : 0;
      const w = r.weapons[slot];
      if (cat !== 'stats' && w.upgrades[cat] === opt) { this.buildI++; continue; }
      if (cat === 'stats' && w.upgrades.stats[opt] >= 3) { this.buildI++; continue; }
      const cost = g.upgradeCost(r, cat, opt, w);
      if (r.gold < cost) break;
      if (this.rng.next() > this.diff.smartBuy && cat !== 'stats') { this.buildI++; continue; }
      g.buy(r, { slot, cat, opt });
      this.buildI++;
    }
  }
}
