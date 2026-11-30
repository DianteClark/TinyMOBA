// The simulation. Runs at a fixed 30 ticks/s on the host (or locally vs bots).
// Everything in here is plain data so the host can snapshot it for guests.

import { GameMap, T } from './map.js';
import { Nav } from './nav.js';
import { RNG } from './rng.js';
import { CREATURES, SKILLS } from '../data/creatures.js';
import { RANGERS, ACTIVES, STAGES, RANGER_BASE_HP, RANGER_SPEED } from '../data/rangers.js';
import { SUMMONS, POINTS } from '../data/loadout.js';
import { moveUnit, onFallTile, safeGround, unstick, tileAt, collides } from './physics.js';
import { setCombatMods, newWeapon, updateGuns, updateProjectiles, updateStatus, updateKnock, speedMul, canAct, damage, healUnit, blast, knock, wstats, startReload, hitUnit } from './combat.js';
import { updateCreature, useSkill, updateSkillState } from './creature_ai.js';

export const TICK = 1 / 30;
export const MATCH_LEN = 8 * 60;
export const SCORE_LIMIT = 30;
const RESPAWN = 4;
const REGEN_DELAY = 4;

export class Game {
  constructor(cfg) {
    this.cfg = cfg;
    this.seed = cfg.seed || 1;
    this.mode = cfg.mode || 'tdm';
    this.mods = new Set(cfg.mutators || []);
    this.matchLen = cfg.matchLen || MATCH_LEN;
    this.scoreLimit = cfg.scoreLimit || SCORE_LIMIT;
    setCombatMods(this.mods);
    this.rng = new RNG(this.seed ^ 0x9e3779b9);
    this.weapons = cfg.weapons;
    this.map = new GameMap(this.seed, cfg.arena);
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
    this.scout = { blue: 0, red: 0 };  // seconds of enemy reveal left (Scout Finch)
    this.camps = [];
    this.feed = [];
    for (const b of this.map.room0.bushes) this.spawn({ type: 'item', kind: 'bush', x: b.x, y: b.y + 4, ready: true, fruit: 'health', regrow: 0 });
    for (const p of cfg.players) this.addRanger(p);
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

  pickFruit() { return 'health'; }

  addRanger(p) {
    const kit = p.kit || {};
    const sp = this.pickSpawn(p.team, true);
    const mkWeapon = (id) => {
      const w = newWeapon(this.weapons.byId[id]);
      w.upgrades.element = kit.element || null;
      w.upgrades.behavior = kit.behavior || null;
      w.upgrades.attach = (kit.attach || []).slice(0, 2);
      return w;
    };
    const r = this.spawn(this.unitBase({
      type: 'ranger', team: p.team, slot: p.slot, name: p.name || RANGERS[p.ranger].name, ranger: p.ranger, bot: p.bot || null, human: !!p.human,
      x: sp.x, y: sp.y, r: 6,
      level: 1, xp: 0, gold: 0, stage: 0, hp: 1, maxHp: 1,
      weapons: [mkWeapon(p.loadout[0]), mkWeapon(p.loadout[1])],
      active: 0, swapT: 0, aimX: p.team === 'blue' ? 1 : -1, aimY: 0, facing: p.team === 'blue' ? 1 : -1,
      body: null, dead: false, respawnT: 0, dodgeT: 0, dodgeCd: 0, actCd: 2, guard: 0, guardT: 0, ultCd: 0, ultT: 0, recallT: 0,
      capture: null, elementBuff: null, aggressedT: -99, assist: {}, hurtAt: -99,
      kit: { body: kit.body || null, summons: (kit.summons || []).slice(0, 3), element: kit.element || null, behavior: kit.behavior || null, attach: (kit.attach || []).slice(0, 2) },
      points: 0, earned: [], banked: [], streak: 0,
      input: blankInput(), cmds: [], netPeer: p.netPeer || null, rival: !!p.rival, skin: p.skin || 'classic',
      stats: { kills: 0, deaths: 0, assists: 0, dmg: 0, summons: 0, summonKills: 0, actives: 0, maxStreak: 0, bigHit: 0, finishers: 0, points: 0 },
      hitH: 9,
    }));
    this.recalcHp(r, true);
    r.safeX = r.x; r.safeY = r.y;
    r.invulnT = 1.5;
    return r;
  }

  recalcHp(r, fill) {
    let max = 200;
    if (r.ranger === 'grey') max *= 1.2;
    if (r.kit && r.kit.body === 'tough') max *= 1.15;
    max = Math.round(max);
    const ratio = r.maxHp > 1 ? r.hp / r.maxHp : 1;
    r.maxHp = max;
    r.hp = fill ? max : Math.max(1, Math.round(max * ratio));
  }

  // Spawn on a point far from living enemies (and, at the start, on your own side).
  pickSpawn(team, start) {
    const pts = this.map.room0.spawns;
    const mid = (this.map.bounds.x0 + this.map.bounds.x1) / 2;
    let best = pts[0], bs = -Infinity;
    for (const p of pts) {
      let s = 0;
      if (start) s = (team === 'blue') === (p.x < mid) ? 1000 : -1000;
      let near = Infinity, mate = Infinity;
      for (const r of this.rangers || []) {
        if (r.dead) continue;
        const d = Math.hypot(r.x - p.x, r.y - p.y);
        if (r.team !== team) near = Math.min(near, d); else mate = Math.min(mate, d);
      }
      for (const c of this.creatures || []) if (c.team !== team && c.state !== 'dead') near = Math.min(near, Math.hypot(c.x - p.x, c.y - p.y) + 40);
      s += Math.min(near, 400) + (mate < 200 ? 40 : 0) + this.rng.next() * 30;
      if (s > bs) { bs = s; best = p; }
    }
    return { x: best.x + (this.rng.next() - 0.5) * 10, y: best.y + (this.rng.next() - 0.5) * 8 };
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
    this.scout.blue = Math.max(0, this.scout.blue - dt);
    this.scout.red = Math.max(0, this.scout.red - dt);
    for (const r of this.rangers) this.updateRanger(r, dt);
    for (const c of this.creatures) if (!c.rider) updateCreature(this, c, dt);
    this.updateSummons(dt);
    updateProjectiles(this, dt);
    this.updateZones(dt);
    this.updateHazards(dt);
    this.updateItems(dt);
    this.cleanup();
    this.updateClock();
    this.checkEnd();
  }

  updateClock() {
    if (this.over) return;
    const b = this.score.blue, rd = this.score.red;
    if (b >= this.scoreLimit || rd >= this.scoreLimit) { this.finish(b > rd ? 'blue' : 'red'); return; }
    if (this.time >= this.matchLen) {
      if (b !== rd) this.finish(b > rd ? 'blue' : 'red');
      else if (!this.overtime) { this.overtime = true; this.emit({ t: 'overtime' }); this.addFeed('SUDDEN DEATH: next takedown wins!', 'none'); }
    }
  }

  finish(winner) {
    this.over = true;
    this.winner = winner;
    this.emit({ t: 'matchend', team: winner });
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
    if (r.elementBuff) { r.elementBuff.t -= dt; if (r.elementBuff.t <= 0) r.elementBuff = null; }
    r.dodgeCd = Math.max(0, r.dodgeCd - dt);
    r.ultCd = Math.max(0, r.ultCd - dt);
    r.actCd = Math.max(0, r.actCd - dt);
    if (r.guardT > 0) { r.guardT -= dt; if (r.guardT <= 0) r.guard = 0; }
    r.ultT = Math.max(0, r.ultT - dt);
    const u = this.rangerUnit(r);
    if (u !== r) { r.x = u.x; r.y = u.y; }
    if (u.fallT > 0) { r.input = consumeEdges(input); return; }

    // health comes back after a few seconds out of harm's way
    if (!r.body && r.hp < r.maxHp) {
      const delay = REGEN_DELAY - (r.kit.body === 'medic' ? 2 : 0) - (r.ranger === 'green' ? 1 : 0);
      if (this.time - r.hurtAt > delay) healUnit(this, r, r.maxHp * (r.ranger === 'green' ? 0.32 : 0.25) * dt, true);
    }
    // ride summon: the mount wears off
    if (r.body && r.rideT > 0) { r.rideT -= dt; if (r.rideT <= 0) this.eject(r, true); }
    // call in a banked summon
    if (input.summon != null && r.banked.length) {
      const id = r.banked.includes(input.summon) ? input.summon : r.banked[0];
      this.callSummon(r, id);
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
      speed = RANGER_SPEED * 1.12 * (r.kit.body === 'swift' ? 1.1 : 1);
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
        r.dodgeT = 0.24; r.dodgeCd = 3 * (r.kit.body === 'dodger' ? 0.65 : 1) * (r.ranger === 'purple' ? 0.7 : 1);
        this.emit({ t: 'dodge', id: r.id, x: r.x, y: r.y });
      }
    }
    if (input.ability && act && !r.body && r.actCd <= 0) this.rangerActive(r, input);
    if (input.eject && r.body) this.eject(r, true);

    if (r.body) updateSkillState(this, u, dt);
    if (act) updateGuns(this, r, input, dt);
    else updateGunsPassive(this, r, dt);

    r.input = consumeEdges(input);
  }

  applyCommand(r, c) {
    if (c.t === 'summon') this.callSummon(r, c.id);
  }

  possess(r, c) {
    if (r.body) this.eject(r, false, true);
    const def = CREATURES[c.kind];
    c.rider = r.id;
    c.team = r.team;
    c.state = 'ridden';
    c.aggro = null;
    c.tele = null;
    c.downT = 0;
    c.kbx = c.kby = 0;
    r.body = c.id;
    r.x = c.x; r.y = c.y;
    r.capture = null;
    r.recallT = 0;
    c.skillCd = 0;
    this.emit({ t: 'possess', id: r.id, body: c.id, x: c.x, y: c.y, name: def.name });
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

  respawn(r) {
    const sp = this.pickSpawn(r.team, false);
    r.dead = false;
    r.x = sp.x; r.y = sp.y;
    r.safeX = r.x; r.safeY = r.y;
    this.recalcHp(r, true);
    r.invulnT = 1.5;
    r.burnT = r.poisonT = r.poison = r.wetT = r.chillT = r.frozenT = r.shockT = 0;
    r.kbx = r.kby = 0; r.fallT = 0;
    r.points = 0; r.earned = []; r.streak = 0;
    r.actCd = Math.min(r.actCd, 2);
    for (const w of r.weapons) { const s = wstats(this, r, w); w.ammo = s.mag; w.reloading = 0; w.energy = s.energyMax; w.overheat = 0; w.boomerangOut = false; }
    this.emit({ t: 'respawn', id: r.id, x: r.x, y: r.y });
  }

  // ------------------------------------------------------------ zero HP
  onZero(u, killerId) {
    const killer = this.ents.get(killerId);
    const kr = killer ? (killer.type === 'ranger' ? killer : killer.rider ? this.ents.get(killer.rider) : killer.owner ? this.ents.get(killer.owner) : null) : null;
    if (u.type === 'ranger') return this.killRanger(u, kr, killer);
    if (u.type === 'creature') {
      if (u.rider) {
        const r = this.ents.get(u.rider);
        u.hp = 0;
        this.eject(r, false);
        if (kr && kr.team !== r.team) this.addPoints(kr, POINTS.summonKill, 'summon', u);
        return;
      }
      if (u.state === 'dead') return;
      u.hp = 0;
      u.state = 'dead';
      if (kr && kr.team !== u.team && u.summon) { this.addPoints(kr, POINTS.summonKill, 'summon', u); kr.stats.summonKills++; }
      this.emit({ t: 'pop', x: u.x, y: u.y, id: u.id, kind: u.kind });
    }
  }

  killRanger(r, kr, src) {
    if (r.dead) return;
    if (r.body) this.eject(r, false, true);
    r.dead = true;
    r.hp = 0;
    r.body = null;
    r.stats.deaths++;
    r.respawnT = RESPAWN;
    r.killedBy = kr ? kr.id : null;
    const viaSummon = !!(src && src.type === 'creature' && src.summon);
    const fin = !!r.finisherHit && this.time - r.finisherHit < 0.6;
    this.emit({ t: 'death', id: r.id, x: r.x, y: r.y, by: kr ? kr.id : null, fin, via: viaSummon ? 'summon' : src ? src.type : 'none' });
    const enemy = r.team === 'blue' ? 'red' : 'blue';
    this.score[enemy]++;
    if (kr && kr.team !== r.team) {
      kr.stats.kills++;
      kr.streak = (kr.streak || 0) + 1;
      kr.stats.maxStreak = Math.max(kr.stats.maxStreak, kr.streak);
      if (fin) kr.stats.finishers++;
      // summon kills feed score, not your own streak (like killstreak kills)
      this.addPoints(kr, viaSummon ? POINTS.summonKill : POINTS.kill, viaSummon ? 'summonkill' : 'kill', r);
      const how = viaSummon ? `'s ${CREATURES[src.kind].name}` : '';
      this.addFeed(`${kr.name}${how} took down ${r.name}${r.streak >= 5 ? ` (ended a ${r.streak} streak)` : ''}`, kr.team, { killer: kr.ranger, victim: r.ranger });
      if (kr.streak === 5 || kr.streak === 10 || kr.streak === 15) { this.emit({ t: 'streak', id: kr.id, n: kr.streak }); this.addFeed(`${kr.name} is on a ${kr.streak} takedown streak!`, kr.team); }
    } else {
      let how = 'was knocked out';
      if (r.fellLast) how = 'fell into the void';
      else if (src && src.type === 'creature') how = `was mauled by a ${CREATURES[src.kind].name}`;
      this.addFeed(`${r.name} ${how}`, enemy, { victim: r.ranger });
    }
    r.fellLast = false;
    r.finisherHit = 0;
    for (const id in r.assist) {
      const a = this.ents.get(+id);
      if (!a || a === kr || a.type !== 'ranger' || a.team === r.team) continue;
      if (this.time - r.assist[id] < 6) { a.stats.assists++; this.addPoints(a, POINTS.assist, 'assist', r); }
    }
    r.assist = {};
    r.streak = 0;
    if (this.overtime && !this.over) this.finish(enemy);
  }

  // Streak points: crossing a summon's cost banks it (once per life).
  addPoints(r, n, why, from) {
    if (!r || r.type !== 'ranger') return;
    r.stats.points += n;
    if (why === 'summonkill') { this.emit({ t: 'points', id: r.id, n, why, x: from ? from.x : r.x, y: from ? from.y - 14 : r.y }); return; }
    if (r.dead) return;
    r.points += n;
    this.emit({ t: 'points', id: r.id, n, why, x: from ? from.x : r.x, y: from ? from.y - 14 : r.y });
    for (const id of r.kit.summons) {
      const S = SUMMONS[id];
      if (!S || r.earned.includes(id)) continue;
      const cost = Math.round(S.cost * (r.kit.body === 'summoner' ? 0.85 : 1));
      if (r.points >= cost) { r.earned.push(id); r.banked.push(id); this.emit({ t: 'summonready', id: r.id, summon: id }); }
    }
  }

  // ------------------------------------------------------------ summons
  callSummon(r, id) {
    const i = r.banked.indexOf(id);
    if (i < 0 || r.dead) return;
    const S = SUMMONS[id];
    if (S.ai === 'ride' && r.body) return;
    r.banked.splice(i, 1);
    r.stats.summons++;
    r.called = r.called || []; r.called.push(id);
    const life = S.life * (r.ranger === 'yellow' ? 1.25 : 1);
    const ax = Math.hypot(r.aimX, r.aimY) > 0.1 ? r.aimX : r.facing, ay = r.aimY || 0;
    const l = Math.hypot(ax, ay) || 1;
    this.emit({ t: 'summon', id: r.id, summon: id, x: r.x, y: r.y, team: r.team });
    this.addFeed(`${r.name} called in ${S.name}!`, r.team);
    if (S.ai === 'scout') this.scout[r.team] = Math.max(this.scout[r.team], life);
    for (let k = 0; k < S.n; k++) {
      let x = r.x, y = r.y;
      if (S.ai === 'stampede') {
        // line up behind you, side by side, facing the aim
        const px = -ay / l, py = ax / l;
        x = r.x - (ax / l) * 10 + px * (k - (S.n - 1) / 2) * 18;
        y = r.y - (ay / l) * 10 + py * (k - (S.n - 1) / 2) * 18;
      } else {
        const a = (k / Math.max(1, S.n)) * Math.PI * 2 + 0.6;
        x = r.x + Math.cos(a) * 14; y = r.y + Math.sin(a) * 10;
      }
      if (!safeGround(this.map, x, y) || collides(this.map, x, y, 5, r.team, {})) { x = r.x; y = r.y; }
      const c = this.makeCreature(S.kind, r.team, x, y, 'summon');
      c.summon = id; c.owner = r.id; c.ai = S.ai; c.lifeT = life; c.maxHp = c.hp = S.hp; c.dmg = S.dmg;
      c.home = { x, y };
      if (S.ai === 'stampede') { c.dirX = ax / l; c.dirY = ay / l; c.hitSet = []; c.speed *= 2.4; }
      if (S.ai === 'scout') { c.fly = true; c.orbit = this.rng.next() * 6; }
      this.emit({ t: 'summonin', x: c.x, y: c.y, team: r.team, id: c.id });
      if (S.ai === 'ride') { c.lifeT = life + 1; this.possess(r, c); r.rideT = life; }
    }
  }

  updateSummons(dt) {
    for (const c of this.creatures) {
      if (!c.summon || c.state === 'dead') continue;
      c.lifeT -= dt;
      const owner = this.ents.get(c.owner);
      if (c.lifeT <= 0 || (!owner && !c.rider)) {
        if (c.rider) continue; // the ride ends via rideT
        c.state = 'dead'; c.hp = 0;
        this.emit({ t: 'poof', x: c.x, y: c.y, kind: c.kind, id: c.id });
      }
    }
  }

  addFeed(text, team, extra) {
    this.feed.push({ text, team, t: this.time, ...extra });
    if (this.feed.length > 6) this.feed.shift();
    this.emit({ t: 'feed', text, team, ...extra });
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
          if (Math.hypot(u.x - it.x, u.y - it.y) < u.r + 10) { this.eatFruit(r, it.fruit, it); it.ready = false; it.regrow = 20; break; }
        }
      }
    }
  }

  eatFruit(r, fruit, at) {
    const u = this.rangerUnit(r);
    const boost = r.ranger === 'green' ? 1.5 : 1;
    if (fruit === 'health') healUnit(this, u, u.maxHp * 0.5 * boost);
    else if (fruit === 'energy') {
      for (const w of r.weapons) { const s = wstats(this, r, w); w.energy = s.energyMax; w.overheat = 0; if (s.mag) { w.ammo = s.mag; w.reloading = 0; } }
      healUnit(this, u, u.maxHp * 0.1 * boost);
    } else {
      const el = { heat: 'fire', cill: 'frost', poison: 'poison', paralys: 'electric' }[fruit];
      r.elementBuff = { el, t: 15 };
    }
    this.emit({ t: 'fruit', id: r.id, x: at.x, y: at.y, fruit });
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
  return { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false, summon: null };
}

function consumeEdges(i) {
  return { ...i, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false, summon: null };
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
