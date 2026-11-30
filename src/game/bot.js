// Bot rangers. Two independent dials:
//   difficulty  - how well they execute (reaction, aim, awareness, timing)
//   personality - how they fight (range, aggression, favourite guns and perks)
// Bots produce exactly the same input a human does, so nothing is faked.

import { CLASSES } from '../data/weapons.js';
import { SUMMON_IDS, ELEMENT_IDS, BEHAVIOR_IDS, BODY_IDS, ATTACH_IDS } from '../data/loadout.js';
import { wstats } from './combat.js';
import { T } from './map.js';
import { safeGround } from './physics.js';

export const DIFFICULTY = {
  rookie: { name: 'Rookie', react: 0.6, aimErr: 0.34, retreat: 0.14, skill: 0.3, strafe: 0.15, dodge: 0, think: 0.8, focusLow: 0.2, towerSense: 0.3, capture: 0.4, smartBuy: 0.3, recallAt: 0.2 },
  ranger: { name: 'Ranger', react: 0.38, aimErr: 0.18, retreat: 0.25, skill: 0.6, strafe: 0.45, dodge: 0.25, think: 0.5, focusLow: 0.5, towerSense: 0.7, capture: 0.7, smartBuy: 0.6, recallAt: 0.3 },
  veteran: { name: 'Veteran', react: 0.24, aimErr: 0.09, retreat: 0.3, skill: 0.85, strafe: 0.75, dodge: 0.55, think: 0.35, focusLow: 0.8, towerSense: 0.9, capture: 0.9, smartBuy: 0.85, recallAt: 0.35 },
  ultra: { name: 'Ultra', react: 0.14, aimErr: 0.045, retreat: 0.33, skill: 1, strafe: 0.95, dodge: 0.8, think: 0.25, focusLow: 1, towerSense: 1, capture: 1, smartBuy: 1, recallAt: 0.38 },
};

export const PERSONALITIES = {
  rusher: { name: 'Rusher', desc: 'Sprints at the nearest fight.', aggro: 1, keepRange: 0.45, classes: ['shotgun', 'smg', 'heavy'], element: ['fire', 'electric'], behavior: ['spread', 'pierce'], body: ['swift', 'dodger'] },
  slayer: { name: 'Slayer', desc: 'Hunts low-health targets and chains takedowns.', aggro: 0.8, keepRange: 0.65, classes: ['rifle', 'smg', 'pistol'], element: ['poison', 'electric', 'fire'], behavior: ['pierce', 'homing'], body: ['tough', 'summoner'] },
  sniper: { name: 'Marksman', desc: 'Holds long sightlines and picks people off.', aggro: 0.35, keepRange: 0.95, classes: ['sniper', 'bow', 'crossbow', 'rifle'], element: ['frost', 'electric'], behavior: ['pierce', 'bounce'], body: ['medic', 'tough'] },
  anchor: { name: 'Anchor', desc: 'Plays near teammates and holds the middle.', aggro: 0.5, keepRange: 0.7, classes: ['heavy', 'launcher', 'rifle'], element: ['water', 'frost'], behavior: ['bounce', 'spread'], body: ['tough', 'medic'] },
  trickster: { name: 'Trickster', desc: 'Flanks around cover and bounces shots off walls.', aggro: 0.7, keepRange: 0.6, classes: ['pistol', 'smg', 'crossbow'], element: ['water', 'poison'], behavior: ['bounce', 'homing'], body: ['dodger', 'swift'] },
};

export function pickBotLoadout(game, personality, rng) {
  const p = PERSONALITIES[personality] || PERSONALITIES.slayer;
  const list = game.weapons.list;
  const cls = rng.pick(p.classes);
  const opts = list.filter((w) => w.cls === cls);
  const primary = rng.pick(opts.length ? opts : list).id;
  const sides = list.filter((w) => ['pistol', 'smg', 'melee'].includes(w.cls) && w.id !== primary);
  return [primary, rng.pick(sides).id];
}

// Full arena kit for a bot: perks, attachments and three summons.
export function pickBotKit(personality, rng) {
  const p = PERSONALITIES[personality] || PERSONALITIES.slayer;
  const att = rng.shuffle(ATTACH_IDS.slice()).slice(0, 2);
  const tiers = [['pups', 'finch'], ['goblins', 'wolf', 'newts'], ['stampede', 'rex', 'ride']];
  return {
    element: rng.pick(p.element), behavior: rng.pick(p.behavior), body: rng.pick(p.body), attach: att,
    summons: tiers.map((t) => rng.pick(t)),
  };
}

export class BotBrain {
  constructor(game, ranger, difficulty, personality) {
    this.game = game;
    this.r = ranger;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.ranger;
    this.pers = PERSONALITIES[personality] || PERSONALITIES.slayer;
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
    this.rng = game.rng;
  }

  update(dt) {
    const g = this.game, r = this.r;
    const input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
    if (r.dead) { r.input = input; this.path = null; return; }
    const me = g.rangerUnit(r);
    this.think -= dt;
    this.strafeT -= dt;
    if (this.think <= 0) { this.think = this.diff.think * (0.8 + this.rng.next() * 0.4); this.decide(); }

    // combat
    const tgt = this.pickTarget(me);
    if (tgt !== this.target) { this.target = tgt; this.targetSeen = 0; }
    if (tgt) this.targetSeen += dt;
    const w = r.weapons[r.active];
    const s = wstats(g, r, w);
    let moveTo = this.goalPoint();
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

    // call in banked summons (sooner in a fight, and always before they'd be wasted)
    if (r.banked.length && !r.body && this.rng.next() < dt * (combat ? 2 : 0.4) * (0.4 + this.diff.skill)) input.summon = r.banked[0];

    // movement along a path
    if (moveTo && !(input.mx || input.my)) {
      const v = this.follow(me, moveTo, dt);
      if (v) { input.mx = v.x; input.my = v.y; }
    }
    // never wander into hazards/void
    this.hazardCheck(me, input);
    r.input = input;
  }

  unsafe() { return false; }

  pickTarget(me) {
    const g = this.game, r = this.r;
    const w = r.weapons[r.active];
    const s = wstats(g, r, w);
    const look = Math.max(150, s.range + 40);
    let best = null, bs = Infinity;
    for (const u of g.units) {
      if (u.team === r.team || !g.targetable(u)) continue;
      const d = Math.hypot(u.x - me.x, u.y - me.y);
      if (d > look) continue;
      if (!g.map.los(me.x, me.y - 6, u.x, u.y - 6)) continue;
      let sc = d;
      const isRanger = u.type === 'ranger' || (u.type === 'creature' && u.rider);
      if (isRanger) sc -= 40 * this.pers.aggro + (1 - u.hp / u.maxHp) * 60 * this.diff.focusLow;
      else if (u.summon) sc += Math.hypot(u.x - me.x, u.y - me.y) < 40 ? -20 : 30; // swat summons that get close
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

  decide() {
    const g = this.game, r = this.r;
    const u = g.rangerUnit(r);
    const hpR = r.hp / r.maxHp;
    // patch up at a health bush when hurt and nothing is shooting
    if (!r.body && hpR < 0.45 + this.diff.retreat * 0.5) {
      const bush = g.items.filter((it) => it.kind === 'bush' && it.ready).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
      if (bush && Math.hypot(bush.x - u.x, bush.y - u.y) < 260) { this.goal = 'heal'; this.goalAt = { x: bush.x, y: bush.y }; return; }
    }
    // otherwise hunt: head for the nearest enemy we know about (we can hear the gunfire)
    const foes = g.rangers.filter((e) => e.team !== r.team && !e.dead);
    const near = foes.map((e) => ({ e, d: Math.hypot(e.x - u.x, e.y - u.y) })).sort((a, b) => a.d - b.d);
    const b = g.map.bounds;
    if (near.length && (near[0].d < 240 || g.scout[r.team] > 0 || this.rng.next() < 0.15 + this.pers.aggro * 0.25)) {
      const t = near[0].e;
      // marksmen hang back on a sightline; anchors stay near a teammate
      if (this.pers.keepRange > 0.9) this.goalAt = { x: t.x + (u.x > t.x ? 120 : -120), y: t.y + (this.rng.next() - 0.5) * 60 };
      else this.goalAt = { x: t.x + (this.rng.next() - 0.5) * 40, y: t.y + (this.rng.next() - 0.5) * 30 };
      if (this.pers.name === 'Anchor') {
        const mate = g.rangers.find((a) => a.team === r.team && !a.dead && a !== r);
        if (mate && Math.hypot(mate.x - u.x, mate.y - u.y) > 120) this.goalAt = { x: mate.x, y: mate.y };
      }
      this.goal = 'hunt';
    } else {
      this.goal = 'roam';
      if (!this.goalAt || Math.hypot(this.goalAt.x - u.x, this.goalAt.y - u.y) < 30 || this.rng.next() < 0.2) {
        this.goalAt = { x: b.x0 + 32 + this.rng.next() * (b.x1 - b.x0 - 64), y: b.y0 + 32 + this.rng.next() * (b.y1 - b.y0 - 64) };
      }
    }
    // keep goals on solid ground
    this.goalAt.x = Math.max(b.x0 + 12, Math.min(b.x1 - 12, this.goalAt.x));
    this.goalAt.y = Math.max(b.y0 + 12, Math.min(b.y1 - 12, this.goalAt.y));
  }

  goalPoint() { return this.goalAt || null; }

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
}
