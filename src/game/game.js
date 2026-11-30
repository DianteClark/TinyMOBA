// The simulation. Runs at a fixed 30 ticks/s on the host (or locally vs bots).
// Everything in here is plain data so the host can snapshot it for guests.

import { GameMap, T, RW, RH, LANE_ROOMS, GATE, TOWER_RANGE } from './map.js';
import { Nav } from './nav.js';
import { RNG } from './rng.js';
import { CREATURES, SQUADS, TIER_INFO, SKILLS } from '../data/creatures.js';
import { BIOMES, BIOME_IDS } from '../data/biomes.js';
import { RANGERS, ACTIVES, STAGES, LEVEL_XP, MAX_LEVEL, RANGER_BASE_HP, RANGER_HP_PER_LEVEL, RANGER_SPEED } from '../data/rangers.js';
import { UPGRADES } from '../data/weapons.js';
import { moveUnit, onFallTile, safeGround, unstick, tileAt, collides } from './physics.js';
import { setCombatMods, newWeapon, updateGuns, updateProjectiles, updateStatus, updateKnock, speedMul, canAct, damage, healUnit, blast, knock, wstats, startReload, hitUnit } from './combat.js';
import { updateCreature, useSkill, updateSkillState } from './creature_ai.js';

export const TICK = 1 / 30;
export const MATCH_LEN = 15 * 60;
const WAVE_EVERY = 30;
const FIRST_WAVE = 15;
const SHIFT_EVERY = 240;

export class Game {
  constructor(cfg) {
    this.cfg = cfg;
    this.seed = cfg.seed || 1;
    // modes and mutators (Rush, Ladder rungs)
    this.mode = cfg.mode || 'classic';
    this.mods = new Set(cfg.mutators || []);
    if (this.mode === 'rush') this.mods.add('rush');
    this.matchLen = this.mods.has('rush') ? 8 * 60 : MATCH_LEN;
    setCombatMods(this.mods);
    this.rng = new RNG(this.seed ^ 0x9e3779b9);
    this.weapons = cfg.weapons;
    this.map = new GameMap(this.seed, cfg.baseBiome || 'forest');
    this.nav = new Nav(this.map);
    this.time = 0;
    this.tick = 0;
    this.nextId = 1;
    this.ents = new Map();
    this.units = [];
    this.rangers = [];
    this.creatures = [];
    this.projs = [];
    this.zones = [];
    this.items = [];
    this.events = [];
    this.timers = [];
    this.over = false;
    this.winner = null;
    this.overtime = false;
    this.teamBuff = { blue: 0, red: 0 };
    this.score = { blue: 0, red: 0 };
    this.waveNo = 0;
    this.nextWave = FIRST_WAVE;
    this.nextShift = SHIFT_EVERY;
    this.shiftWarn = null;
    this.nextDrop = 210; // first supply drop at 3:30
    this.dropWarn = null;
    this.shiftLane = this.rng.next() < 0.5 ? 'top' : 'bot';
    this.feed = [];
    this.lanePaths = {};
    this.setupStructures();
    this.computeLanePaths();
    this.setupJungle();
    for (const p of cfg.players) this.addRanger(p);
    if (this.mods.has('rush')) {
      for (const r of this.rangers) { r.gold = 700; while (r.level < 5) this.giveXp(r, LEVEL_XP(r.level), true); r.hp = r.maxHp; }
      for (const u of this.units) if (u.type === 'tower' || u.type === 'core') { u.maxHp = Math.round(u.maxHp * 0.75); u.hp = u.maxHp; }
    }
    if (this.mods.has('crabfest')) for (const c of this.camps) if (c.boss) c.respawn = 60;
  }

  // ------------------------------------------------------------ entity plumbing
  spawn(e) {
    e.id = this.nextId++;
    this.ents.set(e.id, e);
    if (e.type === 'proj') this.projs.push(e);
    else if (e.type === 'zone') this.zones.push(e);
    else if (e.type === 'item') this.items.push(e);
    else {
      this.units.push(e);
      if (e.type === 'ranger') this.rangers.push(e);
      if (e.type === 'creature') this.creatures.push(e);
    }
    return e;
  }

  emit(ev) { this.events.push(ev); }
  later(dt, fn) { this.timers.push({ t: this.time + dt, fn }); }

  unitBase(o) {
    return Object.assign({
      x: 0, y: 0, r: 6, hp: 100, maxHp: 100, team: 'neutral', facing: 1,
      kbx: 0, kby: 0, kbT: 0, fallT: 0, safeX: 0, safeY: 0,
      burnT: 0, burnDps: 0, poison: 0, poisonT: 0, wetT: 0, chillT: 0, frozenT: 0, shockT: 0, markT: 0, slowT: 0, stunT: 0, invulnT: 0, hurtT: 0,
      moving: false, animT: 0, passive: 'none', fly: false, leapT: 0, burrowT: 0, shellT: 0, skillLock: 0, inLiquid: null,
      hitH: 8,
    }, o);
  }

  // ------------------------------------------------------------ setup
  setupStructures() {
    for (const room of this.map.rooms) {
      if (room.tower) {
        const inner = room.role === 'corner';
        this.spawn(this.unitBase({
          type: 'tower', team: room.team, x: room.tower.x, y: room.tower.y + 8, r: 9, hp: inner ? 2100 : 2000, maxHp: inner ? 2100 : 2000,
          room: room.id, lane: room.lane, inner, cd: 0, target: null, ramp: 0, hitH: 20, frame: 0,
        }));
        // tower footprint blocks movement
        const tx = Math.floor(room.tower.x / T), ty = Math.floor(room.tower.y / T);
        this.map.tiles[this.map.idx(tx, ty)] = 2;
      }
      if (room.core) {
        this.spawn(this.unitBase({ type: 'core', team: room.team, x: room.core.x, y: room.core.y + 10, r: 16, hp: 3400, maxHp: 3400, room: room.id, shielded: true, cd: 0, hitH: 18 }));
      }
    }
    this.map.version++;
  }

  computeLanePaths() {
    for (const lane of ['top', 'bot']) {
      const rooms = LANE_ROOMS[lane].map(([x, y]) => this.map.room(x, y));
      const pts = [];
      for (let i = 0; i < rooms.length - 1; i++) {
        const a = rooms[i], b = rooms[i + 1];
        pts.push(this.doorPoint(a, b));
      }
      for (const team of ['blue', 'red']) {
        const own = team === 'blue' ? rooms[0] : rooms[rooms.length - 1];
        const enemy = team === 'blue' ? rooms[rooms.length - 1] : rooms[0];
        const doorPts = team === 'blue' ? pts : pts.slice().reverse();
        const start = this.laneStart(own, lane);
        const end = enemy.core ? { x: enemy.core.x, y: enemy.core.y + 26 } : { x: enemy.x0 * T, y: enemy.y0 * T };
        const way = [start, ...doorPts, end];
        let path = [];
        for (let i = 0; i < way.length - 1; i++) {
          const seg = this.nav.find(way[i].x, way[i].y, way[i + 1].x, way[i + 1].y, team) || [way[i], way[i + 1]];
          if (path.length) seg.shift();
          path = path.concat(seg);
        }
        this.lanePaths[team + lane] = path;
      }
    }
  }

  doorPoint(a, b) {
    if (a.gy === b.gy) {
      const left = a.gx < b.gx ? a : b;
      return { x: (left.x0 + RW + 2) * T, y: (left.y0 + 7) * T };
    }
    const top = a.gy < b.gy ? a : b;
    return { x: (top.x0 + 11) * T, y: (top.y0 + RH + 2) * T };
  }

  laneStart(baseRoom, lane) {
    const cx = (baseRoom.x0 + 11) * T;
    return lane === 'top' ? { x: cx, y: (baseRoom.y0 + 3) * T } : { x: cx, y: (baseRoom.y0 + RH - 3) * T };
  }

  setupJungle() {
    this.camps = [];
    for (const room of this.map.rooms) {
      for (const c of room.camps || []) this.camps.push({ room: room.id, x: c.x, y: c.y, ent: null, respawn: 30 + this.rng.next() * 6, boss: false });
      if (room.bossSpawn) this.camps.push({ room: room.id, x: room.bossSpawn.x, y: room.bossSpawn.y, ent: null, respawn: 150, boss: true });
      for (const b of room.bushes || []) this.spawn({ type: 'item', kind: 'bush', x: b.x, y: b.y, room: room.id, ready: true, regrow: 0, fruit: this.pickFruit() });
      for (const c of room.chests || []) this.spawn({ type: 'item', kind: 'chest', x: c.x, y: c.y, room: room.id, open: false, respawn: 0, progress: 0, rare: room.role === 'boss' });
    }
  }

  pickFruit() {
    const r = this.rng.next();
    return r < 0.45 ? 'health' : r < 0.6 ? 'energy' : ['heat', 'cill', 'poison', 'paralys'][this.rng.int(4)];
  }

  addRanger(p) {
    const base = this.map.rooms.find((r) => r.role === 'base' && r.team === p.team);
    const sp = base.spawn;
    const r = this.spawn(this.unitBase({
      type: 'ranger', team: p.team, slot: p.slot, name: p.name || RANGERS[p.ranger].name, ranger: p.ranger, bot: p.bot || null, human: !!p.human, lane: p.lane || 'top',
      x: sp.x + (this.rng.next() - 0.5) * 20, y: sp.y + (this.rng.next() - 0.5) * 16, r: 6,
      level: 1, xp: 0, gold: 300, stage: 0, hp: 1, maxHp: 1,
      weapons: [newWeapon(this.weapons.byId[p.loadout[0]]), newWeapon(this.weapons.byId[p.loadout[1]])],
      active: 0, swapT: 0, aimX: 1, aimY: 0,
      body: null, dead: false, respawnT: 0, dodgeT: 0, dodgeCd: 0, actCd: 2, guard: 0, guardT: 0, ultCd: 0, ultT: 0, recallT: 0,
      capture: null, elementBuff: null, aggressedT: -99, assist: {},
      squad: p.squad || 'basic', input: blankInput(), cmds: [], netPeer: p.netPeer || null, rival: !!p.rival, skin: p.skin || 'classic',
      stats: { kills: 0, deaths: 0, assists: 0, cs: 0, dmg: 0, captures: 0, bodies: 0, actives: 0, maxStreak: 0, bigHit: 0, towers: 0, crabs: 0, drops: 0 },
      hitH: 9,
    }));
    this.recalcHp(r, true);
    r.safeX = r.x; r.safeY = r.y;
    return r;
  }

  recalcHp(r, fill) {
    const st = STAGES[r.stage];
    const mul = r.ranger === 'grey' ? 1.35 : 1;
    const max = Math.round((RANGER_BASE_HP + RANGER_HP_PER_LEVEL * (r.level - 1)) * st.hpMul * mul);
    const ratio = r.maxHp > 1 ? r.hp / r.maxHp : 1;
    r.maxHp = max;
    r.hp = fill ? max : Math.max(1, Math.round(max * ratio));
  }

  // ------------------------------------------------------------ queries
  targetable(u) {
    if (u.hp <= 0) return false;
    if (u.type === 'ranger') return !u.dead && !u.body && u.fallT <= 0;
    if (u.type === 'creature') return u.state !== 'downed' && u.state !== 'dead' && u.burrowT <= 0 && u.fallT <= 0;
    return true;
  }

  isEnemy(a, b) { return a !== b && a !== 'none' && b !== 'none' && a !== b; }

  nearestEnemy(x, y, range, team, filter) {
    let best = null, bd = range * range;
    for (const u of this.units) {
      if (u.team === team || !this.targetable(u)) continue;
      if (filter && !filter(u)) continue;
      const dx = u.x - x, dy = u.y - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  // Auto-aim: prefer rangers/bodies, then creatures, then structures; must be visible.
  autoTarget(owner, range, team, dirx = 0, diry = 0) {
    let best = null, bs = Infinity;
    for (const u of this.units) {
      if (u.team === team || !this.targetable(u)) continue;
      if (u.team === 'neutral' && u.type === 'creature' && !u.aggro && u.role === 'jungle') {
        // neutral camps are fine targets, but rank them lower
      }
      const dx = u.x - owner.x, dy = u.y - owner.y;
      const d = Math.hypot(dx, dy) - (u.r || 6);
      if (d > range) continue;
      if (!this.map.los(owner.x, owner.y - 6, u.x, u.y - 6)) continue;
      let score = d;
      if (u.type === 'ranger' || (u.type === 'creature' && u.rider)) score -= 40;
      if (u.type === 'tower' || u.type === 'core') score += 50;
      if (u.team === 'neutral') score += 30;
      if (dirx || diry) { const dot = (dx * dirx + dy * diry) / (Math.hypot(dx, dy) || 1); score -= dot * 30; }
      if (score < bs) { bs = score; best = u; }
    }
    return best;
  }

  rangerUnit(r) { return r.body ? this.ents.get(r.body) || r : r; }

  // ------------------------------------------------------------ step
  step(dt = TICK) {
    if (this.over) return;
    setCombatMods(this.mods);
    this.time += dt;
    this.tick++;
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.t <= this.time);
      this.timers = this.timers.filter((t) => t.t > this.time);
      for (const t of due) t.fn();
    }
    this.teamBuff.blue = Math.max(0, this.teamBuff.blue - dt);
    this.teamBuff.red = Math.max(0, this.teamBuff.red - dt);

    for (const r of this.rangers) this.updateRanger(r, dt);
    for (const c of this.creatures) if (!c.rider) updateCreature(this, c, dt);
    for (const u of this.units) {
      if (u.type === 'tower') this.updateTower(u, dt);
      if (u.type === 'core') this.updateCore(u, dt);
    }
    updateProjectiles(this, dt);
    this.updateZones(dt);
    this.updateHazards(dt);
    this.updateItems(dt);
    this.updateDrops(dt);
    this.updateSpawns(dt);
    this.cleanup();
    this.checkEnd();
  }

  // ------------------------------------------------------------ rangers
  updateRanger(r, dt) {
    const input = r.input;
    for (const c of r.cmds.splice(0)) this.applyCommand(r, c);
    if (r.dead) {
      r.respawnT -= dt;
      if (r.respawnT <= 0) this.respawn(r);
      r.input = consumeEdges(input);
      return;
    }
    // passive income
    r.gold += dt * 2.6;
    this.giveXp(r, dt * 1.1, true);
    if (r.elementBuff) { r.elementBuff.t -= dt; if (r.elementBuff.t <= 0) r.elementBuff = null; }
    if (r.overT > 0) r.overT -= dt;
    r.dodgeCd = Math.max(0, r.dodgeCd - dt);
    r.ultCd = Math.max(0, r.ultCd - dt);
    r.actCd = Math.max(0, r.actCd - dt);
    if (r.guardT > 0) { r.guardT -= dt; if (r.guardT <= 0) r.guard = 0; }
    r.ultT = Math.max(0, r.ultT - dt);
    const u = this.rangerUnit(r);
    if (u !== r) { r.x = u.x; r.y = u.y; }
    if (u.fallT > 0) { r.input = consumeEdges(input); return; }

    // recall home
    if (input.recall && !r.recallT && !r.body) { r.recallT = 0.001; this.emit({ t: 'recall', id: r.id }); }
    if (r.recallT > 0) {
      if (Math.hypot(input.mx, input.my) > 0.2 || input.fire || r.hurtT > 0 || r.body) { r.recallT = 0; this.emit({ t: 'recallcancel', id: r.id }); }
      else {
        r.recallT += dt;
        if (r.recallT >= 3) {
          r.recallT = 0;
          const base = this.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
          r.x = base.spawn.x; r.y = base.spawn.y; r.safeX = r.x; r.safeY = r.y;
          this.emit({ t: 'recalled', id: r.id, x: r.x, y: r.y });
        }
      }
    }

    // movement
    let mx = input.mx, my = input.my;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const act = canAct(u);
    let speed;
    if (r.body) {
      const b = u;
      speed = b.speed * (b.passive === 'swift' ? 1.15 : 1);
      if (b.burrowT > 0) speed *= 1.6;
    } else {
      speed = RANGER_SPEED * 1.08 * (r.overT > 0 ? 1.12 : 1);
      if (r.ultT > 0 && r.ranger === 'yellow') speed *= 1.4;
    }
    speed *= speedMul(u);
    const w = r.weapons[r.active];
    const wdef = this.weapons.byId[w.def];
    if (wdef.cls === 'heavy' && input.fire) speed *= wdef.trait === 'flame' ? 0.85 : 0.7;
    if (w.charge > 0) speed *= 0.6;
    if (r.dodgeT > 0) {
      r.dodgeT -= dt;
      moveUnit(this, r, r.dodgeX * 230 * dt, r.dodgeY * 230 * dt);
    } else if (act && u.skillLock <= 0 && ml > 0.05) {
      moveUnit(this, u, mx * speed * dt, my * speed * dt);
      u.moving = true;
      if (Math.abs(mx) > 0.1 && !input.fire && !(input.ax || input.ay)) r.facing = mx > 0 ? 1 : -1;
    } else u.moving = false;
    if (u !== r) { u.facing = r.facing; r.x = u.x; r.y = u.y; }
    u.animT += dt;

    // dodge / body skill / ult
    if (input.skill && act) {
      if (r.body) useSkill(this, u, r, input);
      else if (r.dodgeCd <= 0) {
        let dx = mx, dy = my;
        if (Math.hypot(dx, dy) < 0.1) { dx = r.facing; dy = 0; }
        const l = Math.hypot(dx, dy); r.dodgeX = dx / l; r.dodgeY = dy / l;
        r.dodgeT = 0.24; r.dodgeCd = this.mods.has('frenzy') ? 1.9 : 3.2;
        this.emit({ t: 'dodge', id: r.id, x: r.x, y: r.y });
      }
    }
    if (input.ult && act && !r.body && r.stage >= 2 && r.ultCd <= 0) this.rangerUlt(r);
    if (input.ability && act && !r.body && r.actCd <= 0) this.rangerActive(r, input);
    if (input.eject && r.body) this.eject(r, true);

    if (r.body) updateSkillState(this, u, dt);
    if (act) updateGuns(this, r, input, dt);
    else updateGunsPassive(this, r, dt);

    // body passives
    if (r.body) {
      if (r.ranger === 'red') u.hp -= u.maxHp * 0.008 * dt;
      if (r.ranger === 'green') healUnit(this, u, u.maxHp * 0.012 * dt);
      if (u.hp <= 0) this.onZero(u, u.lastHit);
    }
    this.updateCapture(r, dt);
    r.input = consumeEdges(input);
  }

  applyCommand(r, c) {
    if (c.t === 'buy') this.buy(r, c);
  }

  canShop(r) {
    if (r.dead) return true;
    const room = this.map.roomAt(r.x, r.y);
    return !!(room && room.role === 'base' && room.team === r.team);
  }

  upgradeCost(r, cat, opt, w) {
    let cost;
    if (cat === 'stats') cost = UPGRADES.stats.tiers[w.upgrades.stats[opt]] ?? Infinity;
    else cost = UPGRADES[cat].cost;
    if (r.ranger === 'yellow') cost = Math.round(cost * 0.8);
    return cost;
  }

  buy(r, c) {
    const w = r.weapons[c.slot];
    if (!w || !this.canShop(r)) return;
    if (c.slot === 1 && r.stage < 1) return;
    const cost = this.upgradeCost(r, c.cat, c.opt, w);
    if (!isFinite(cost) || r.gold < cost) return;
    if (c.cat === 'stats') {
      if (w.upgrades.stats[c.opt] >= 3) return;
      w.upgrades.stats[c.opt]++;
    } else {
      if (w.upgrades[c.cat] === c.opt) return;
      w.upgrades[c.cat] = c.opt;
    }
    r.gold -= cost;
    const s = wstats(this, r, w);
    if (s.mag && w.ammo > s.mag) w.ammo = s.mag;
    if (c.cat === 'handling' && c.opt === 'extmag') w.ammo = s.mag;
    this.emit({ t: 'bought', id: r.id, cat: c.cat, opt: c.opt });
  }

  updateCapture(r, dt) {
    const u = this.rangerUnit(r);
    let target = null;
    for (const c of this.creatures) {
      if (c.state !== 'downed' || c.rider || c.converted) continue;
      if (Math.hypot(c.x - u.x, c.y - u.y) > c.r + u.r + 6) continue;
      const isMinion = c.role === 'minion';
      if (isMinion && c.team === r.team) continue;
      if (!isMinion && TIER_INFO[c.tier].stage > r.stage) { c.tooBig = r.id; continue; }
      if (!isMinion && r.body === c.id) continue;
      target = c; break;
    }
    if (!target) { r.capture = null; return; }
    if (!r.capture || r.capture.id !== target.id) r.capture = { id: target.id, t: 0 };
    if (r.hurtT > 0 || (r.body && this.ents.get(r.body)?.hurtT > 0)) r.capture.t = Math.max(0, r.capture.t - dt * 2);
    else r.capture.t += dt;
    const need = TIER_INFO[target.tier].captureTime * (r.ranger === 'blu' ? 0.6 : 1);
    r.capture.need = need;
    target.downT = Math.max(target.downT, 0.5); // hold the body while channelling
    if (r.capture.t >= need) {
      r.capture = null;
      if (target.role === 'minion') this.convertMinion(target, r);
      else this.possess(r, target);
    }
  }

  convertMinion(c, r) {
    if (c.converted || c.state === 'dead') return;
    const cap = this.creatures.filter((m) => m.converted && m.team === r.team && m.state !== 'dead').length;
    c.team = r.team;
    c.state = 'walk';
    c.hp = c.maxHp * 0.6;
    c.converted = true;
    c.lane = c.lane || r.lane;
    c.path = this.lanePaths[r.team + c.lane];
    c.pathI = nearestIndex(c.path, c.x, c.y);
    c.target = null;
    r.stats.captures++;
    this.emit({ t: 'convert', id: c.id, x: c.x, y: c.y, team: r.team, by: r.id });
    if (cap >= 6) { // cap converted minions: oldest one pops
      const old = this.creatures.find((m) => m.converted && m.team === r.team && m !== c && m.state !== 'dead');
      if (old) { old.hp = 0; old.state = 'dead'; this.emit({ t: 'pop', x: old.x, y: old.y, id: old.id }); }
    }
  }

  possess(r, c) {
    if (r.body) this.eject(r, false, true);
    const def = CREATURES[c.kind];
    c.rider = r.id;
    c.team = r.team;
    c.state = 'ridden';
    c.hp = c.maxHp * 0.75;
    c.aggro = null;
    c.tele = null;
    c.downT = 0;
    c.kbx = c.kby = 0;
    r.body = c.id;
    r.x = c.x; r.y = c.y;
    r.capture = null;
    r.recallT = 0;
    r.stats.bodies++;
    c.skillCd = 0;
    this.emit({ t: 'possess', id: r.id, body: c.id, x: c.x, y: c.y, name: def.name });
    const camp = this.camps.find((k) => k.ent === c.id);
    if (camp) { camp.ent = null; camp.respawn = camp.boss ? 150 : 55; }
  }

  eject(r, voluntary, silent) {
    const b = this.ents.get(r.body);
    r.body = null;
    if (b) {
      r.x = b.x; r.y = b.y;
      b.rider = null;
      b.state = 'dead';
      b.hp = 0;
      b.deadT = 0;
      this.emit({ t: 'poof', x: b.x, y: b.y, kind: b.kind, id: b.id });
    }
    if (silent) return;
    r.invulnT = 1;
    let dx = -r.facing, dy = 0.3;
    r.kbx = dx * 140; r.kby = dy * 140;
    r.kbT = 0;
    this.emit({ t: 'eject', id: r.id, x: r.x, y: r.y });
    if (r.ranger === 'purple' && !voluntary) blast(this, r.x, r.y, 44, 45, r.team, r.id, null, 170);
    if (!safeGround(this.map, r.x, r.y)) { r.x = r.safeX; r.y = r.safeY; }
    unstick(this, r);
  }

  rangerActive(r, input) {
    const A = ACTIVES[r.ranger];
    if (!A) return;
    r.actCd = A.cd * (r.stage >= 2 ? 0.85 : 1) * (this.mods.has('frenzy') ? 0.5 : 1);
    let ax = input.ax, ay = input.ay;
    if (Math.hypot(ax, ay) < 0.1) { ax = r.aimX; ay = r.aimY; }
    let l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
    const lv = r.level;
    r.stats.actives++;
    this.emit({ t: 'active', id: r.id, x: r.x, y: r.y, kind: r.ranger, ax, ay });
    switch (r.ranger) {
      case 'red': {
        const tgt = this.autoTarget(r, 120, r.team, ax, ay);
        const tx = tgt ? tgt.x : r.x + ax * 90, ty = tgt ? tgt.y : r.y + ay * 90;
        this.spawn({ type: 'proj', kind: 'lob', team: r.team, owner: r.id, ownerUnit: r.id, x: r.x, y: r.y - 10, sx: r.x, sy: r.y - 10, tx, ty, T: 0.42, t: 0, life: 0.5, puddle: 'fire', dmg: 38 + lv * 4, el: 'fire', elChance: 1, kb: 90, aoe: 30, hit: [], strip: 'forest/weapons/bullets/fire_bullets/heavy_bullet', spit: 'fire' });
        break;
      }
      case 'blu': {
        for (const u of this.units) {
          if (u.team === r.team || !this.targetable(u) || u.type === 'tower' || u.type === 'core') continue;
          const dx = u.x - r.x, dy = u.y - r.y, d = Math.hypot(dx, dy) || 1;
          if (d > 80 || (dx * ax + dy * ay) / d < 0.35) continue;
          hitUnit(this, u, { dmg: 18 + lv * 2, owner: r.id, team: r.team, el: 'water', elChance: 1, kb: 300, dx: ax, dy: ay, kind: 'wave' });
        }
        break;
      }
      case 'green':
        this.spawn({ type: 'zone', kind: 'bloom', team: r.team, owner: r.id, x: r.x, y: r.y, r: 42, life: 4.5, tick: 0 });
        break;
      case 'yellow':
        this.spawn({ type: 'zone', kind: 'tesla', team: r.team, owner: r.id, x: r.x + ax * 24, y: r.y + ay * 24, r: 28, life: 10, tick: 0, dmg: 42 + lv * 4 });
        break;
      case 'purple': {
        let mx = input.mx, my = input.my;
        if (Math.hypot(mx, my) < 0.2) { mx = ax; my = ay; }
        l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
        const u = r;
        for (let d = 72; d > 8; d -= 6) {
          const nx = u.x + mx * d, ny = u.y + my * d;
          if (safeGround(this.map, nx, ny) && !collides(this.map, nx, ny, 5, r.team, {})) { this.emit({ t: 'poof', x: u.x, y: u.y }); u.x = nx; u.y = ny; u.ox = nx; u.oy = ny; u.safeX = nx; u.safeY = ny; break; }
        }
        r.invulnT = Math.max(r.invulnT || 0, 0.2);
        break;
      }
      case 'grey':
        r.guard = 60 + lv * 7; r.guardT = 3;
        for (const u of this.units) if (u.team !== r.team && this.targetable(u) && u.type !== 'tower' && u.type !== 'core' && Math.hypot(u.x - r.x, u.y - r.y) < 56) { u.chillT = Math.max(u.chillT || 0, 2); }
        break;
      default: break;
    }
  }

  rangerUlt(r) {
    r.ultCd = 28;
    r.ultT = 4;
    const x = r.x, y = r.y;
    this.emit({ t: 'ult', id: r.id, x, y, kind: r.ranger });
    switch (r.ranger) {
      case 'red': blast(this, x, y, 56, 70, r.team, r.id, 'fire', 220); break;
      case 'blu': blast(this, x, y, 64, 40, r.team, r.id, 'water', 330); break;
      case 'green': this.spawn({ type: 'zone', kind: 'poison', team: r.team, owner: r.id, x, y, r: 48, life: 5, tick: 0 }); break;
      case 'yellow': {
        for (const u of this.units) {
          if (u.team === r.team || !this.targetable(u)) continue;
          if (Math.hypot(u.x - x, u.y - y) < 110) { this.emit({ t: 'zap', x0: x, y0: y - 30, x1: u.x, y1: u.y - 6 }); hitUnit(this, u, { dmg: 55, owner: r.id, team: r.team, el: 'electric', elChance: 1, kb: 0, dx: 0, dy: 0 }); }
        }
        break;
      }
      case 'purple': {
        const dx = r.aimX, dy = r.aimY;
        blast(this, x, y, 34, 30, r.team, r.id, null, 140);
        for (let d = 110; d > 10; d -= 8) {
          const nx = x + dx * d, ny = y + dy * d;
          if (safeGround(this.map, nx, ny)) { r.x = nx; r.y = ny; break; }
        }
        blast(this, r.x, r.y, 40, 50, r.team, r.id, null, 200);
        break;
      }
      case 'grey': r.invulnT = 2.5; blast(this, x, y, 50, 35, r.team, r.id, 'frost', 160); break;
      default: break;
    }
  }

  respawn(r) {
    const base = this.map.rooms.find((b) => b.role === 'base' && b.team === r.team);
    r.dead = false;
    r.x = base.spawn.x + (this.rng.next() - 0.5) * 16;
    r.y = base.spawn.y + (this.rng.next() - 0.5) * 12;
    r.safeX = r.x; r.safeY = r.y;
    this.recalcHp(r, true);
    r.invulnT = 2;
    r.burnT = r.poisonT = r.poison = r.wetT = r.chillT = r.frozenT = r.shockT = 0;
    r.kbx = r.kby = 0; r.fallT = 0;
    for (const w of r.weapons) { const s = wstats(this, r, w); w.ammo = s.mag; w.reloading = 0; w.energy = s.energyMax; w.overheat = 0; w.boomerangOut = false; }
    this.emit({ t: 'respawn', id: r.id, x: r.x, y: r.y });
  }

  giveXp(r, n, quiet) {
    if (r.level >= MAX_LEVEL) return;
    r.xp += n;
    while (r.level < MAX_LEVEL && r.xp >= LEVEL_XP(r.level)) {
      r.xp -= LEVEL_XP(r.level);
      r.level++;
      const newStage = r.level >= STAGES[2].level ? 2 : r.level >= STAGES[1].level ? 1 : 0;
      const evolved = newStage !== r.stage;
      r.stage = newStage;
      this.recalcHp(r, false);
      r.hp = Math.min(r.maxHp, r.hp + r.maxHp * 0.2);
      this.emit({ t: evolved ? 'evolve' : 'level', id: r.id, x: r.x, y: r.y, level: r.level, stage: r.stage });
    }
  }

  // ------------------------------------------------------------ zero HP
  onZero(u, killerId) {
    const killer = this.ents.get(killerId);
    const kr = killer ? (killer.type === 'ranger' ? killer : killer.rider ? this.ents.get(killer.rider) : null) : null;
    if (u.type === 'ranger') return this.killRanger(u, kr, killer);
    if (u.type === 'creature') {
      if (u.rider) {
        const r = this.ents.get(u.rider);
        u.hp = 0;
        this.eject(r, false);
        if (kr && kr.team !== r.team) { this.giveGold(kr, 60, u); this.giveXp(kr, 50); }
        return;
      }
      if (u.state === 'downed' || u.state === 'dead') return;
      u.hp = 0;
      // rewards to last hitter
      if (u.role === 'minion') {
        if (kr && kr.team !== u.team) { this.giveGold(kr, 22, u); kr.stats.cs++; }
        this.shareXp(u, u.team, 26);
      } else {
        const tierGold = { small: 50, mid: 85, boss: 260 }[u.tier] || 40;
        const tierXp = { small: 70, mid: 115, boss: 260 }[u.tier] || 40;
        if (kr) {
          if (u.tier === 'boss') {
            for (const r of this.rangers) if (r.team === kr.team) { this.giveGold(r, tierGold * 0.6, u); this.giveXp(r, tierXp * 0.8); }
            this.teamBuff[kr.team] = 90;
            kr.stats.crabs++;
            this.emit({ t: 'bossdown', team: kr.team, x: u.x, y: u.y });
            this.addFeed(`${kr.name} felled the ${CREATURES[u.kind].name}!`, kr.team);
          } else { this.giveGold(kr, tierGold, u); this.giveXp(kr, tierXp); }
        }
        const camp = this.camps.find((k) => k.ent === u.id);
        if (camp) { camp.ent = null; camp.respawn = camp.boss ? 150 : 55; }
      }
      // fall victims or bodies with no capture window just die
      if (u.fellIn) { u.state = 'dead'; return; }
      // converted minions are spent: they never go down again, so nobody can flip them back
      if (u.converted) { u.state = 'dead'; this.emit({ t: 'pop', x: u.x, y: u.y, id: u.id }); return; }
      u.state = 'downed';
      u.downT = u.role === 'minion' ? 2.5 : 3.5;
      u.kbx *= 0.3; u.kby *= 0.3;
      this.emit({ t: 'downed', id: u.id, x: u.x, y: u.y });
      return;
    }
    if (u.type === 'tower') {
      u.hp = 0; u.dead = true;
      this.emit({ t: 'towerdown', id: u.id, x: u.x, y: u.y, team: u.team });
      const enemy = u.team === 'blue' ? 'red' : 'blue';
      for (const r of this.rangers) if (r.team === enemy) { this.giveGold(r, 150, u); this.giveXp(r, 90); if (Math.hypot(r.x - u.x, r.y - u.y) < 260) r.stats.towers++; }
      this.addFeed(`${u.team === 'blue' ? 'Blue' : 'Red'} ${u.lane === 'top' ? 'top ' : u.lane === 'bot' ? 'bottom ' : ''}${u.inner ? 'inner' : 'outer'} tower down`, enemy);
      const tx = Math.floor(u.x / T), ty = Math.floor((u.y - 8) / T);
      this.map.tiles[this.map.idx(tx, ty)] = 1;
      this.map.version++;
      this.updateShields();
      if (u.inner) { this.addFeed(`${enemy === 'blue' ? 'Blue' : 'Red'} breached the ${u.lane === 'top' ? 'top' : 'bottom'} lane! Siege waves incoming`, enemy); this.emit({ t: 'breach', team: enemy, lane: u.lane }); }
      return;
    }
    if (u.type === 'core') {
      u.hp = 0;
      this.over = true;
      this.winner = u.team === 'blue' ? 'red' : 'blue';
      this.emit({ t: 'coredown', team: u.team, x: u.x, y: u.y });
    }
  }

  // late game (last 3 minutes) softens structures so close games resolve before overtime
  structureMul() { return this.overtime ? 2 : this.lateGame ? 1.4 : 1; }

  // Structures must fall in order: outer tower -> inner tower (same lane) -> core.
  // The core's shield drops once either inner tower is down.
  updateShields() {
    for (const s of this.units) {
      if (s.type === 'core') {
        const inner = this.units.filter((t) => t.type === 'tower' && t.team === s.team && t.inner && !t.dead);
        s.shielded = !this.overtime && inner.length >= 2;
      } else if (s.type === 'tower' && s.inner && !s.dead) {
        const outer = this.units.find((t) => t.type === 'tower' && t.team === s.team && !t.inner && t.lane === s.lane && !t.dead);
        s.shielded = !this.overtime && !!outer;
      } else if (s.type === 'tower') s.shielded = false;
    }
  }

  killRanger(r, kr, src) {
    if (r.dead) return;
    r.dead = true;
    r.hp = 0;
    r.body = null;
    r.capture = null;
    r.recallT = 0;
    r.stats.deaths++;
    // deaths cost more as the match goes on, so late fights decide games
    const base = 5 + r.level * 1.25 + (this.time / 60) * 1.1;
    r.respawnT = Math.min(38, base) * (r.ranger === 'purple' ? 0.7 : 1) * (this.mods.has('rush') ? 0.7 : 1);
    r.killedBy = kr ? kr.id : null;
    this.emit({ t: 'death', id: r.id, x: r.x, y: r.y, by: kr ? kr.id : null });
    const enemy = r.team === 'blue' ? 'red' : 'blue';
    this.score[enemy]++;
    if (kr && kr.team !== r.team) {
      kr.stats.kills++;
      // shutdown bounty: rangers on a streak are worth more
      const bounty = Math.min(300, (r.streak || 0) * 60);
      this.giveGold(kr, 140 + r.level * 10 + bounty, r);
      if (bounty >= 120) this.addFeed(`${kr.name} ended ${r.name}'s streak (+${bounty}g)`, kr.team);
      kr.streak = (kr.streak || 0) + 1;
      kr.stats.maxStreak = Math.max(kr.stats.maxStreak, kr.streak);
      this.giveXp(kr, 110 + r.level * 18);
      this.addFeed(`${kr.name} took down ${r.name}`, kr.team, { killer: kr.ranger, victim: r.ranger });
    } else {
      let how = 'was knocked out';
      if (r.fellLast) how = 'was lost to the void';
      else if (src && src.type === 'tower') how = 'was taken down by a tower';
      else if (src && src.type === 'core') how = 'was zapped by a Tiny House';
      else if (src && src.type === 'creature' && src.role === 'minion') how = 'was swarmed by minions';
      else if (src && src.type === 'creature') how = `was mauled by a ${CREATURES[src.kind].name}`;
      this.addFeed(`${r.name} ${how}`, enemy, { victim: r.ranger });
    }
    r.fellLast = false;
    for (const id in r.assist) {
      const a = this.ents.get(+id);
      if (!a || a === kr || a.type !== 'ranger' || a.team === r.team) continue;
      if (this.time - r.assist[id] < 8) { a.stats.assists++; this.giveGold(a, 55, r); this.giveXp(a, 55); }
    }
    r.assist = {};
  }

  giveGold(r, n, from) {
    if (!r || r.type !== 'ranger') return;
    r.gold += n;
    if (from) this.emit({ t: 'gold', id: r.id, x: from.x, y: from.y - 14, n: Math.round(n) });
  }

  shareXp(u, victimTeam, n) {
    for (const r of this.rangers) {
      if (r.dead || r.team === victimTeam) continue;
      if (Math.hypot(r.x - u.x, r.y - u.y) < 150) this.giveXp(r, n);
    }
  }

  addFeed(text, team, extra) {
    this.feed.push({ text, team, t: this.time, ...extra });
    if (this.feed.length > 6) this.feed.shift();
    this.emit({ t: 'feed', text, team, ...extra });
  }

  // ------------------------------------------------------------ towers & cores
  updateTower(t, dt) {
    if (t.dead) return;
    t.frame += dt * 6;
    t.cd -= dt;
    const range = TOWER_RANGE;
    const room = t.room;
    const inRange = (u) => u.team !== t.team && u.team !== 'neutral' && this.targetable(u)
      && this.map.roomAt(u.x, u.y)?.id === room && Math.hypot(u.x - t.x, u.y - t.y) < range + (u.r || 6);
    // a ranger who hurts an ally ranger under this tower draws aggro
    let cur = this.ents.get(t.target);
    if (cur && cur.type === 'ranger' && cur.body) cur = this.ents.get(cur.body);
    if (!cur || !inRange(cur)) { cur = null; t.ramp = 0; }
    for (const r of this.rangers) {
      if (r.team === t.team || r.dead) continue;
      const ru = this.rangerUnit(r);
      if (this.time - r.aggressedT < 1.5 && inRange(ru)) {
        const victimNear = this.rangers.some((a) => a.team === t.team && !a.dead && this.map.roomAt(a.x, a.y)?.id === room);
        if (victimNear && (!cur || cur.type === 'creature' && !cur.rider)) { cur = ru; t.ramp = 0; }
      }
    }
    if (!cur) {
      let best = null, bd = Infinity;
      for (const u of this.units) {
        if (!inRange(u)) continue;
        const isMinion = u.type === 'creature' && !u.rider;
        const d = Math.hypot(u.x - t.x, u.y - t.y) + (isMinion ? 0 : 1000);
        if (d < bd) { bd = d; best = u; }
      }
      cur = best;
    }
    t.target = cur ? cur.id : null;
    if (cur && t.cd <= 0) {
      t.cd = 1.05;
      const dmg = 58 * (1 + Math.min(1.5, t.ramp * 0.3)) * (this.overtime ? 1.3 : 1) * (cur.type === 'creature' && !cur.rider ? (cur.siege ? 0.45 : 0.6) : 1);
      t.ramp++;
      const sx = t.x, sy = t.y - 46;
      const dx = cur.x - sx, dy = cur.y - 8 - sy, d = Math.hypot(dx, dy) || 1;
      this.spawn({ type: 'proj', kind: 'tower', team: t.team, owner: t.id, ownerUnit: t.id, target: cur.id, x: sx, y: sy, vx: (dx / d) * 280, vy: (dy / d) * 280, dmg, el: null, elChance: 0, kb: 30, life: 1.2, pierce: 0, bounce: 0, homing: true, hit: [], strip: `forest/weapons/bullets/${t.team === 'blue' ? 'water_bullets' : 'fire_bullets'}/heavy_bullet` });
      this.emit({ t: 'towershot', id: t.id, x: sx, y: sy });
    }
  }

  updateCore(c, dt) {
    c.cd -= dt;
    const room = c.room;
    if (c.cd > 0) return;
    const t = this.nearestEnemy(c.x, c.y, 80, c.team, (u) => u.team !== 'neutral' && this.map.roomAt(u.x, u.y)?.id === room);
    if (t) {
      c.cd = 0.9;
      const sx = c.x, sy = c.y - 30;
      const dx = t.x - sx, dy = t.y - 8 - sy, d = Math.hypot(dx, dy) || 1;
      this.spawn({ type: 'proj', kind: 'tower', team: c.team, owner: c.id, ownerUnit: c.id, target: t.id, x: sx, y: sy, vx: (dx / d) * 260, vy: (dy / d) * 260, dmg: 32, el: null, elChance: 0, kb: 20, life: 1.2, pierce: 0, bounce: 0, homing: true, hit: [], strip: 'forest/weapons/bullets/elettric_bullets/heavy_bullet' });
    }
  }

  // ------------------------------------------------------------ zones, hazards, items
  updateZones(dt) {
    for (const z of this.zones) {
      z.life -= dt;
      z.tick = (z.tick || 0) + dt;
      if (z.life <= 0) { z.dead = true; continue; }
      if (z.tick < 0.4) continue;
      z.tick = 0;
      for (const u of this.units) {
        if (!this.targetable(u) || u.type === 'tower' || u.type === 'core') continue;
        if (Math.hypot(u.x - z.x, u.y - z.y) > z.r) continue;
        const enemy = u.team !== z.team;
        if (z.kind === 'bloom') {
          if (!enemy && (u.type === 'ranger' || u.rider)) { healUnit(this, u, u.maxHp * 0.045); u.burnT = 0; u.poison = 0; u.poisonT = 0; }
          continue;
        }
        if (z.kind === 'tesla') {
          if (!enemy || z.fired) continue;
          z.fired = true; z.life = Math.min(z.life, 0.3);
          this.emit({ t: 'boom', x: z.x, y: z.y, r: 22, el: 'electric' });
          for (const v of this.units) {
            if (v.team === z.team || !this.targetable(v) || v.type === 'tower' || v.type === 'core' || Math.hypot(v.x - z.x, v.y - z.y) > 52) continue;
            this.emit({ t: 'zap', x0: z.x, y0: z.y - 6, x1: v.x, y1: v.y - 6 });
            hitUnit(this, v, { dmg: z.dmg || 45, owner: z.owner, team: z.team, el: 'electric', elChance: 1, kb: 40, dx: 0, dy: 0 });
            v.shockT = Math.max(v.shockT || 0, 1.2);
          }
          break;
        }
        if (z.kind === 'ramen') {
          if (enemy) { u.burnT = 2; u.burnDps = 8; damage(this, u, 4, z.owner, z.team, { kind: 'dot' }); }
          else if (u.type === 'ranger' || u.rider) healUnit(this, u, 6);
        } else if (z.kind === 'poison' && enemy) { u.poison = Math.min(4, (u.poison || 0) + 1); u.poisonT = 3; damage(this, u, 3, z.owner, z.team, { kind: 'dot' }); }
        else if (z.kind === 'fire' && enemy && u.passive !== 'fireproof') { u.burnT = 2; u.burnDps = 8; }
        else if (z.kind === 'frost' && enemy && u.passive !== 'frostproof') u.chillT = 1;
        else if (z.kind === 'water' && enemy) u.wetT = 3;
      }
    }
    // spawn pads: heal allies, punish invaders
    for (const room of this.map.rooms) {
      if (!room.spawn) continue;
      for (const u of this.units) {
        if (u.type !== 'ranger' && !(u.type === 'creature' && u.rider)) continue;
        if (!this.targetable(u) && !(u.type === 'creature' && u.rider)) continue;
        if (Math.hypot(u.x - room.spawn.x, u.y - room.spawn.y) > 30) continue;
        if (u.team === room.team) healUnit(this, u, u.maxHp * 0.14 * dt);
        else damage(this, u, 220 * dt, null, room.team, { kind: 'dot' });
        if (u.team === room.team && u.type === 'ranger') for (const w of u.weapons) { const s = wstats(this, u, w); if (s.mag && w.ammo < s.mag && !w.reloading) w.ammo = s.mag; }
      }
    }
  }

  updateHazards(dt) {
    const map = this.map;
    for (const tr of map.traps) tr.cycle = ((this.time + tr.phase * 1.1) % 3.3);
    for (const u of this.units) {
      if (u.type === 'tower' || u.type === 'core') continue;
      if (u.type === 'ranger' && (u.dead || u.body)) continue;
      if (u.type === 'creature' && (u.state === 'dead')) continue;
      updateStatus(this, u, dt);
      if (u.state !== 'downed' || u.kbx || u.kby) updateKnock(this, u, dt);
      if (u.leapT > 0 || u.fly) { u.inLiquid = null; continue; }
      // falling
      if (u.fallT > 0) {
        u.fallT -= dt;
        if (u.fallT <= 0) this.finishFall(u);
        continue;
      }
      if (onFallTile(map, u.x, u.y)) {
        u.fallT = 0.55;
        u.kbx = u.kby = 0;
        this.emit({ t: 'fall', id: u.id, x: u.x, y: u.y });
        continue;
      }
      if (safeGround(map, u.x, u.y) && u.kbT <= 0) { u.safeX = u.x; u.safeY = u.y; }
      // liquids
      const liq = map.liquidAt(u.x, u.y);
      u.inLiquid = liq;
      if (liq && u.passive !== 'hover' && u.burrowT <= 0) {
        u.liqTick = (u.liqTick || 0) + dt;
        if (liq === 'water') { u.wetT = Math.max(u.wetT, 2); if (u.burnT > 0) u.burnT = 0; }
        if (liq === 'lava' && u.passive !== 'fireproof') { u.burnT = 2.5; u.burnDps = 10; if (u.liqTick > 0.25) { u.liqTick = 0; damage(this, u, 7, u.lastHit, 'none', { kind: 'dot' }); } }
        if (liq === 'acid' && u.liqTick > 0.5) { u.liqTick = 0; u.poison = Math.min(4, (u.poison || 0) + 1); u.poisonT = 3; damage(this, u, 4, u.lastHit, 'none', { kind: 'dot' }); }
      }
      // traps
      const ti = map.idx(Math.floor(u.x / T), Math.floor(u.y / T));
      if (map.trap[ti] && u.passive !== 'hover' && u.burrowT <= 0) {
        const tr = map.traps.find((t) => map.idx(t.x, t.y) === ti);
        if (tr && tr.cycle < 1.0) {
          u.trapTick = (u.trapTick || 0) + dt;
          if (u.trapTick > 0.35) {
            u.trapTick = 0;
            const el = tr.kind === 'firevent' ? 'fire' : tr.kind === 'frostvent' ? 'frost' : tr.kind === 'poisonvent' ? 'poison' : null;
            if (el === 'fire' && u.passive !== 'fireproof') { u.burnT = 2; u.burnDps = 8; }
            if (el === 'frost' && u.passive !== 'frostproof') u.chillT = 1.5;
            if (el === 'poison') { u.poison = Math.min(4, (u.poison || 0) + 1); u.poisonT = 3; }
            damage(this, u, tr.kind === 'spikes' ? 14 : 8, u.lastHit, 'none', { kind: 'dot' });
          }
        }
      }
    }
  }

  finishFall(u) {
    this.emit({ t: 'fallen', id: u.id, x: u.x, y: u.y });
    if (u.type === 'ranger') {
      u.x = u.safeX; u.y = u.safeY;
      u.stunT = 0.5;
      u.invulnT = 0.6;
      u.fellLast = true;
      damage(this, u, u.maxHp * 0.25, u.lastHit && this.time - u.lastHitT < 5 ? u.lastHit : null, 'none', { kind: 'fall' });
      u.fellLast = false;
      unstick(this, u);
      return;
    }
    if (u.type === 'creature') {
      if (u.rider) {
        const r = this.ents.get(u.rider);
        u.x = u.safeX; u.y = u.safeY;
        u.hp = 0;
        this.eject(r, false);
        r.x = u.safeX; r.y = u.safeY;
        damage(this, r, r.maxHp * 0.15, u.lastHit, 'none', { kind: 'fall' });
        return;
      }
      u.fellIn = true;
      const killer = this.time - (u.lastHitT || -99) < 5 ? u.lastHit : null;
      this.onZero(u, killer);
      u.state = 'dead';
    }
  }

  updateItems(dt) {
    for (const it of this.items) {
      if (it.kind === 'bush') {
        if (!it.ready) { it.regrow -= dt; if (it.regrow <= 0) { it.ready = true; it.fruit = this.pickFruit(); } continue; }
        for (const r of this.rangers) {
          if (r.dead) continue;
          const u = this.rangerUnit(r);
          if (Math.hypot(u.x - it.x, u.y - it.y) < u.r + 10) { this.eatFruit(r, it.fruit, it); it.ready = false; it.regrow = 28; break; }
        }
      } else if (it.kind === 'chest') {
        if (it.open) { it.respawn -= dt; if (it.respawn <= 0) { it.open = false; it.progress = 0; } continue; }
        let opener = null;
        for (const r of this.rangers) {
          if (r.dead) continue;
          const u = this.rangerUnit(r);
          if (Math.hypot(u.x - it.x, u.y - it.y) < u.r + 14) { opener = r; break; }
        }
        if (opener) {
          it.progress += dt;
          it.by = opener.id;
          if (it.progress >= 1) {
            it.open = true; it.respawn = 75;
            const g = it.rare ? 260 : 120;
            this.giveGold(opener, g, it);
            this.eatFruit(opener, this.pickFruit(), it);
            this.emit({ t: 'chest', x: it.x, y: it.y, id: opener.id, rare: it.rare });
          }
        } else it.progress = Math.max(0, it.progress - dt);
      }
    }
  }

  // ------------------------------------------------------------ supply drops
  // Every few minutes a crate parachutes into a neutral room. Stand on it to
  // crack it open (contested if both teams are on it): the opener's team gets
  // gold and the opener is OVERCHARGED (faster fire and movement) for 60s.
  updateDrops(dt) {
    const every = this.mods.has('rush') ? 150 : 210;
    if (!this.dropWarn && this.time >= this.nextDrop - 12 && !this.over) {
      const rooms = this.map.rooms.filter((r) => r.role === 'middle' || r.role === 'boss' || r.role === 'jungle');
      const room = rooms[this.rng.int(rooms.length)];
      // a clear spot near the room's middle
      let spot = null;
      for (let rad = 0; rad < 6 && !spot; rad++) {
        for (let k = 0; k < 12 && !spot; k++) {
          const a = (k / 12) * Math.PI * 2;
          const x = (room.x0 + RW / 2 + Math.cos(a) * rad) * T, y = (room.y0 + RH / 2 + Math.sin(a) * rad * 0.7) * T;
          const tx = Math.floor(x / T), ty = Math.floor(y / T);
          if (this.map.get(tx, ty) === 1 && !this.map.block[this.map.idx(tx, ty)] && !this.map.trap[this.map.idx(tx, ty)]) spot = { x: tx * T + T / 2, y: ty * T + T / 2 };
        }
      }
      if (!spot) { this.nextDrop += 30; return; }
      this.dropWarn = { x: spot.x, y: spot.y, room: room.id, at: this.nextDrop };
      this.emit({ t: 'dropwarn', x: spot.x, y: spot.y, room: room.id });
      this.addFeed('Supply drop incoming!', 'none');
    }
    if (this.dropWarn && this.time >= this.dropWarn.at) {
      const w = this.dropWarn;
      this.dropWarn = null;
      this.nextDrop += every;
      for (const it of this.items) if (it.kind === 'drop') it.gone = true; // an unopened old one fades
      this.items = this.items.filter((it) => { if (it.gone) this.ents.delete(it.id); return !it.gone; });
      this.spawn({ type: 'item', kind: 'drop', x: w.x, y: w.y, room: w.room, open: false, progress: 0, contest: false, life: 90 });
      blast(this, w.x, w.y, 26, 25, 'neutral', null, null, 220);
      this.emit({ t: 'droplanded', x: w.x, y: w.y });
    }
    for (const it of this.items) {
      if (it.kind !== 'drop' || it.open) continue;
      it.life -= dt;
      if (it.life <= 0) { it.gone = true; continue; }
      const near = { blue: [], red: [] };
      for (const r of this.rangers) {
        if (r.dead) continue;
        const u = this.rangerUnit(r);
        if (Math.hypot(u.x - it.x, u.y - it.y) < u.r + 16) near[r.team].push(r);
      }
      const teams = ['blue', 'red'].filter((t) => near[t].length);
      it.contest = teams.length > 1;
      if (teams.length === 1) {
        const team = teams[0];
        if (it.team !== team) { it.team = team; it.progress = Math.max(0, it.progress - 0.6); }
        const hurt = near[team].some((r) => r.hurtT > 0 || (r.body && this.ents.get(r.body)?.hurtT > 0));
        it.progress += dt * (hurt ? 0.4 : 1) * (1 + (near[team].length - 1) * 0.35);
        if (it.progress >= 3) {
          const opener = near[team][0];
          it.open = true; it.gone = true;
          for (const r of this.rangers) if (r.team === team) this.giveGold(r, 150, it);
          opener.overT = 60;
          opener.stats.drops = (opener.stats.drops || 0) + 1;
          this.emit({ t: 'dropopen', x: it.x, y: it.y, id: opener.id, team });
          this.addFeed(`${opener.name} cracked the supply drop!`, team);
        }
      } else if (!teams.length) it.progress = Math.max(0, it.progress - dt * 0.5);
    }
    if (this.items.some((it) => it.gone)) this.items = this.items.filter((it) => { if (it.gone) this.ents.delete(it.id); return !it.gone; });
  }

  eatFruit(r, fruit, at) {
    const u = this.rangerUnit(r);
    const boost = r.ranger === 'green' ? 1.5 : 1;
    if (fruit === 'health') healUnit(this, u, u.maxHp * 0.35 * boost);
    else if (fruit === 'energy') {
      for (const w of r.weapons) { const s = wstats(this, r, w); w.energy = s.energyMax; w.overheat = 0; if (s.mag) { w.ammo = s.mag; w.reloading = 0; } }
      healUnit(this, u, u.maxHp * 0.1 * boost);
    } else {
      const el = { heat: 'fire', cill: 'frost', poison: 'poison', paralys: 'electric' }[fruit];
      r.elementBuff = { el, t: 15 };
    }
    this.emit({ t: 'fruit', id: r.id, x: at.x, y: at.y, fruit });
  }

  // ------------------------------------------------------------ waves, camps, shifts
  updateSpawns(dt) {
    if (this.time >= this.nextWave) {
      this.nextWave += this.overtime ? 20 : WAVE_EVERY * (this.mods.has('rush') ? 0.75 : 1);
      this.waveNo++;
      for (const team of ['blue', 'red']) for (const lane of ['top', 'bot']) this.spawnWave(team, lane);
    }
    for (const c of this.camps) {
      if (c.ent) { const e = this.ents.get(c.ent); if (!e || e.state === 'dead' || e.rider || e.state === 'downed') { if (e && e.state === 'downed') continue; c.ent = null; c.respawn = c.boss ? (this.mods.has('crabfest') ? 75 : 150) : 55; } continue; }
      c.respawn -= dt;
      if (c.respawn <= 0) this.spawnCamp(c);
    }
    // biome shifts
    if (!this.shiftWarn && this.time >= this.nextShift - 10) {
      this.shiftWarn = { lane: this.shiftLane, at: this.nextShift };
      this.emit({ t: 'shiftwarn', lane: this.shiftLane });
    }
    if (this.shiftWarn && this.time >= this.shiftWarn.at) {
      this.biomeShift(this.shiftWarn.lane);
      this.shiftLane = this.shiftLane === 'top' ? 'bot' : 'top';
      this.shiftWarn = null;
      this.nextShift += SHIFT_EVERY;
    }
    if (!this.lateGame && this.time >= this.matchLen - 180) {
      this.lateGame = true;
      this.emit({ t: 'lategame' });
      this.addFeed('LATE GAME: towers are weakening!', 'none');
    }
    if (!this.overtime && this.time >= this.matchLen) {
      this.overtime = true;
      this.updateShields();
      this.emit({ t: 'overtime' });
      this.addFeed('OVERTIME: Tiny Houses are crumbling!', 'none');
    }
    // late game: an exposed Tiny House starts to crumble, so mutual breaches don't stalemate
    if (this.lateGame && !this.overtime && !this.over) {
      for (const c of this.units) {
        if (c.type !== 'core' || c.hp <= 1 || c.shielded) continue;
        c.hp = Math.max(1, c.hp - 0.0025 * c.maxHp * dt);
      }
    }
    // overtime: the Tiny Houses crumble, faster for the side that has lost more towers
    if (this.overtime && !this.over) {
      for (const c of this.units) {
        if (c.type !== 'core' || c.hp <= 0) continue;
        const lost = this.units.filter((t) => t.type === 'tower' && t.team === c.team && t.dead).length;
        const rate = (0.004 + lost * 0.0015) * c.maxHp;
        c.hp -= rate * dt;
        if (c.hp <= 0) { c.hp = 1; damage(this, c, 5, null, c.team === 'blue' ? 'red' : 'blue', { kind: 'dot' }); }
      }
    }
    if (this.time >= this.matchLen + (this.mods.has('rush') ? 180 : 300)) {
      const cores = this.units.filter((u) => u.type === 'core');
      const b = cores.find((c) => c.team === 'blue'), r = cores.find((c) => c.team === 'red');
      const towers = (team) => this.units.filter((u) => u.type === 'tower' && u.team === team && !u.dead).length;
      const sb = towers('blue') * 1000 + (b.hp / b.maxHp) * 900 + this.score.blue;
      const sr = towers('red') * 1000 + (r.hp / r.maxHp) * 900 + this.score.red;
      this.over = true;
      this.winner = sb >= sr ? 'blue' : 'red';
      this.addFeed('Time! Decided by towers, core HP and kills', 'none');
    }
  }

  spawnWave(team, lane) {
    const path = this.lanePaths[team + lane];
    if (!path) return;
    const laner = this.rangers.find((r) => r.team === team && r.lane === lane);
    let units = SQUADS.basic.units.slice();
    if (laner && laner.squad && laner.squad !== 'basic' && SQUADS[laner.squad]) units = units.slice(0, 2).concat(SQUADS[laner.squad].units);
    const minute = this.time / 60;
    for (let k = 0; k < Math.floor(minute / 4); k++) units.push(k % 2 ? 'archer' : 'slime');
    const siege = (minute >= 5 && this.waveNo % 2 === 0) || this.overtime;
    if (siege) units.push('boulder');
    // breach: once the enemy's inner tower in this lane falls, every wave brings extra siege
    const enemy = team === 'blue' ? 'red' : 'blue';
    const breached = this.units.some((u) => u.type === 'tower' && u.team === enemy && u.inner && u.lane === lane && u.dead);
    if (breached) units.push('boulder', minute >= 9 ? 'boulder' : 'archer');
    if (this.mods.has('swarm')) units.push('slime', 'archer', 'slime');
    units.forEach((kind, i) => {
      const p0 = path[0];
      const c = this.makeCreature(kind, team, p0.x + ((i % 3) - 1) * 10, p0.y + Math.floor(i / 3) * 10 * (lane === 'top' ? 1 : -1), 'minion');
      c.lane = lane;
      c.path = path;
      c.pathI = 1;
      const buff = (this.teamBuff[team] > 0 ? 1.4 : 1) * (breached ? 1.5 : 1);
      c.maxHp = c.hp = Math.round(c.hp * (1 + minute * 0.09) * buff);
      c.dmg *= (1 + minute * 0.07 + (this.overtime ? 0.5 : 0)) * buff;
      if (breached) c.breach = true;
      if (kind === 'boulder') c.siege = true;
    });
  }

  makeCreature(kind, team, x, y, role) {
    const d = CREATURES[kind];
    const giant = role === 'jungle' && this.mods.has('giants');
    return this.spawn(this.unitBase({
      type: 'creature', kind, team, role, tier: d.tier, x, y, r: d.r, hp: d.hp, maxHp: d.hp, speed: d.speed, dmg: d.dmg,
      passive: d.passive || 'none', fly: !!d.fly, state: 'walk', downT: 0, deadT: 0, rider: null,
      atkCd: 0, skillCd: 2, aggro: null, calm: 0, path: null, pathI: 0, target: null, repath: 0,
      hitH: Math.min(14, d.r + 2), element: d.element || null, safeX: x, safeY: y,
      ...(giant ? { hp: Math.round(d.hp * 1.6), maxHp: Math.round(d.hp * 1.6), dmg: d.dmg * 1.25 } : {}),
    }));
  }

  spawnCamp(c) {
    const room = this.map.rooms[c.room];
    const biome = BIOMES[room.biome];
    let kind;
    if (c.boss) kind = 'mechcrab';
    else {
      const opts = biome.bodies.filter((k) => CREATURES[k] && CREATURES[k].tier !== 'boss');
      const minute = this.time / 60;
      const mids = opts.filter((k) => CREATURES[k].tier === 'mid');
      const smalls = opts.filter((k) => CREATURES[k].tier === 'small');
      kind = (minute > 4 && mids.length && this.rng.next() < 0.6) || !smalls.length ? this.rng.pick(mids.length ? mids : opts) : this.rng.pick(smalls);
      // the far camp of a jungle sometimes hosts the biome's big beast later on
      const bosses = biome.bodies.filter((k) => CREATURES[k] && CREATURES[k].tier === 'boss');
      if (minute > 7 && bosses.length && this.rng.next() < 0.3) kind = this.rng.pick(bosses);
    }
    const e = this.makeCreature(kind, 'neutral', c.x, c.y, 'jungle');
    e.camp = { x: c.x, y: c.y };
    e.state = 'idle';
    c.ent = e.id;
    if (c.boss) { e.maxHp = e.hp = Math.round(e.hp * (1 + this.time / 600)); this.emit({ t: 'bossup', x: c.x, y: c.y }); this.addFeed('The Void Crab has surfaced!', 'none'); }
  }

  biomeShift(lane) {
    const roomsXY = LANE_ROOMS[lane].slice(1, -1);
    const pairs = {};
    const changed = [];
    for (const [gx, gy] of roomsXY) {
      const room = this.map.room(gx, gy);
      const k = Math.min(gx, 4 - gx);
      if (!pairs[k]) {
        let b;
        do { b = this.rng.pick(BIOME_IDS); } while (b === room.biome);
        pairs[k] = { biome: b, seed: this.rng.int(1e9) };
      }
      const towerEnt = this.units.find((u) => u.type === 'tower' && u.room === room.id);
      this.map.reshapeRoom(room, pairs[k].biome, pairs[k].seed);
      changed.push({ id: room.id, biome: pairs[k].biome, seed: pairs[k].seed });
      if (towerEnt && room.tower) {
        towerEnt.x = room.tower.x; towerEnt.y = room.tower.y + 8;
        if (!towerEnt.dead) this.map.tiles[this.map.idx(Math.floor(room.tower.x / T), Math.floor(room.tower.y / T))] = 2;
      }
    }
    this.map.version++;
    this.computeLanePaths();
    for (const c of this.creatures) if (c.path && c.lane === lane) { c.path = this.lanePaths[c.team + c.lane]; c.pathI = nearestIndex(c.path, c.x, c.y); }
    for (const u of this.units) if (u.type === 'ranger' || u.type === 'creature') unstick(this, u);
    this.emit({ t: 'shift', lane, rooms: changed });
    this.addFeed(`The ${lane === 'top' ? 'top' : 'bottom'} lane shifted biomes!`, 'none');
  }

  cleanup() {
    for (const c of this.creatures) {
      if (c.state === 'downed') {
        c.downT -= TICK;
        if (c.downT <= 0) { c.state = 'dead'; this.emit({ t: 'pop', x: c.x, y: c.y, id: c.id }); }
      }
    }
    const dead = (e) => e.dead || (e.type === 'creature' && e.state === 'dead');
    let any = false;
    for (const e of this.projs) if (e.dead) { this.ents.delete(e.id); any = true; }
    if (any) this.projs = this.projs.filter((e) => !e.dead);
    if (this.zones.some((z) => z.dead)) { for (const z of this.zones) if (z.dead) this.ents.delete(z.id); this.zones = this.zones.filter((z) => !z.dead); }
    if (this.creatures.some(dead)) {
      for (const c of this.creatures) if (dead(c)) this.ents.delete(c.id);
      this.creatures = this.creatures.filter((c) => !dead(c));
      this.units = this.units.filter((u) => u.type !== 'creature' || !dead(u));
    }
  }

  checkEnd() {
    if (this.over && !this.ended) {
      this.ended = true;
      this.emit({ t: 'end', winner: this.winner });
    }
  }
}

export function blankInput() {
  return { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
}

function consumeEdges(i) {
  return { ...i, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
}

function updateGunsPassive(game, r, dt) {
  for (const w of r.weapons) {
    if (w.reloading > 0) { w.reloading -= dt; if (w.reloading <= 0) { w.reloading = 0; w.ammo = wstats(game, r, w).mag; } }
  }
}

export function nearestIndex(path, x, y) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].x - x, path[i].y - y);
    if (d < bd) { bd = d; bi = i; }
  }
  return Math.min(path.length - 1, bi + 1);
}

export { knock, SKILLS };
