// Guns, projectiles, damage, statuses and element reactions.

import { CLASSES, ELEMENT_INFO, bulletStrip } from '../data/weapons.js';
import { RANGERS } from '../data/rangers.js';
import { T, WALL } from './map.js';
import { moveUnit } from './physics.js';

const TAU = Math.PI * 2;
// Tiny Ranger pacing: rangers shrug off part of every hit so fights last long enough to outplay
const RANGER_ARMOR = 0.7;
// Arena class balance: pull every class's sustained damage toward the same band
// (heavies were ~4x crossbows), so picks are about range and feel, not raw output.
const CLASS_BAL = { heavy: 0.55, crossbow: 1.5, launcher: 1.35, harpoon: 1.6, throw: 1.4, sniper: 1.2, shotgun: 1.4, pistol: 1.2, melee: 1, smg: 1.15, rifle: 0.9 };

// ---------------------------------------------------------------- weapon state
export function newWeapon(def) {
  return {
    def: def.id,
    ammo: def.mag,
    reloading: 0, reloadTotal: 0, reloadTapped: false,
    cd: 0, burstLeft: 0, burstDir: 0,
    energy: 100, overheat: 0, idle: 0,
    spin: 0, shots: 0, charge: 0, dry: 0,
    quickdraw: true, buff: 0, frenzy: 0, prismIdx: 0,
    upgrades: { element: null, behavior: null, handling: null, stats: { damage: 0, rate: 0, range: 0, critup: 0 } },
    boomerangOut: false,
  };
}

// Effective numbers for a weapon in the hands of a ranger.
export function wstats(game, ranger, w) {
  const def = game.weapons.byId[w.def];
  const cls = CLASSES[def.cls];
  const u = w.upgrades;
  const at = u.attach || [];
  const s = {
    def, cls,
    dmg: def.dmg * (CLASS_BAL[def.cls] || 1) * (at.includes('barrel') ? 1.15 : 1) * (w.buff > 0 ? 1.25 : 1),
    cd: def.cd / (at.includes('trigger') ? 1.12 : 1) / (w.frenzy > 0 ? 1.3 : 1),
    range: def.range * (at.includes('scope') ? 1.2 : 1),
    mag: def.mag ? Math.round(def.mag * (at.includes('mag') ? 1.5 : 1)) : 0,
    energyMax: at.includes('mag') ? 150 : 100,
    reload: def.reload * (ranger.ranger === 'blu' ? 0.8 : 1) * (at.includes('speedload') ? 0.75 : 1),
    crit: 0.05 + (at.includes('sight') ? 0.1 : 0) + (def.trait === 'crit' ? 0.3 : 0),
    element: u.element || def.element || null,
    innate: !u.element && !!def.element,
    pierce: def.pierce + (u.behavior === 'pierce' ? 1 : 0) + (def.trait === 'pierce' ? 1 : 0),
    bounce: (u.behavior === 'bounce' ? 2 : 0) + (def.trait === 'ricochet' ? 1 : 0) + (def.trait === 'sling' ? 2 : 0),
    homing: u.behavior === 'homing' || def.trait === 'homing',
    extra: u.behavior === 'spread' ? 2 : 0,
    speed: def.speed || 300,
    kb: def.kb,
  };
  if (ranger.elementBuff && ranger.elementBuff.t > 0) { s.element = ranger.elementBuff.el; s.innate = true; }
  if (def.trait === 'prism') s.element = ['fire', 'frost', 'electric', 'poison', 'water'][w.prismIdx % 5];
  if (game.teamBuff[ranger.team] > 0) s.dmg *= 1.15;
  return s;
}

// Tiny Ranger: every bullet carries its element's light effect.
function elementChance() { return 1; }

// ---------------------------------------------------------------- per-tick gun logic
export function updateGuns(game, r, input, dt) {
  const owner = r.body ? game.ents.get(r.body) : r;
  if (!owner) return;
  // holstered weapon keeps reloading (half speed unless Quick Swap)
  for (let i = 0; i < r.weapons.length; i++) {
    const w = r.weapons[i];
    if (!w) continue;
    w.buff = Math.max(0, w.buff - dt);
    w.frenzy = Math.max(0, w.frenzy - dt);
    const active = i === r.active;
    const s = wstats(game, r, w);
    if (w.reloading > 0) {
      const rate = active ? 1 : ((w.upgrades.attach || []).includes('grip') ? 1 : 0.5);
      w.reloading -= dt * rate;
      if (w.reloading <= 0) { w.reloading = 0; w.ammo = s.mag; w.quickdraw = true; if (active) game.emit({ t: 'reloaded', id: r.id }); }
    }
    if (s.cls.energy) {
      if (w.overheat > 0) { w.overheat -= dt; if (w.overheat <= 0) { w.overheat = 0; w.energy = s.energyMax * 0.35; } }
      else if (w.idle > 0.35 || !active) w.energy = Math.min(s.energyMax, w.energy + dt * 38);
    }
    w.idle += dt;
    if (!active && w.upgrades.handling === 'autoreload' && w.ammo < s.mag && !w.reloading && s.mag) startReload(game, r, w, s);
  }
  if (r.swapT > 0) r.swapT -= dt;
  const w = r.weapons[r.active];
  const s = wstats(game, r, w);
  w.cd -= dt;

  if (input.swap && r.weapons[1] && r.swapT <= 0) {
    r.active ^= 1;
    const nw = r.weapons[r.active];
    r.swapT = (nw.upgrades.attach || []).includes('grip') ? 0.02 : 0.3;
    nw.quickdraw = true;
    nw.charge = 0;
    game.emit({ t: 'swap', id: r.id });
    return;
  }
  if (r.swapT > 0) return;
  if (r.stunT > 0 || r.frozenT > 0 || owner.burrowT > 0 || owner.skillLock > 0) { w.charge = 0; return; }

  if (input.reload) {
    if (w.reloading > 0 && w.upgrades.handling === 'activereload' && !w.reloadTapped) {
      const p = 1 - w.reloading / w.reloadTotal;
      w.reloadTapped = true;
      if (p > 0.45 && p < 0.7) {
        w.reloading = 0; w.ammo = s.mag; w.buff = 4; w.quickdraw = true;
        game.emit({ t: 'perfect', id: r.id, x: owner.x, y: owner.y });
      } else { w.reloading += 0.5; w.reloadTotal += 0.5; game.emit({ t: 'fumble', id: r.id }); }
    } else if (s.mag && w.ammo < s.mag && w.reloading <= 0) startReload(game, r, w, s);
  }

  // aim
  let ax = input.ax, ay = input.ay;
  const manual = ax * ax + ay * ay > 0.01;
  let target = null;
  if (!manual) {
    target = game.autoTarget(owner, s.range * 1.05, r.team);
    if (target) { ax = target.x - owner.x; ay = target.y - owner.y - 4; }
    else { ax = r.facing; ay = 0; }
  }
  const al = Math.hypot(ax, ay) || 1;
  ax /= al; ay /= al;
  if (input.fire || manual) { r.aimX = ax; r.aimY = ay; }
  if (Math.abs(ax) > 0.15 && (input.fire || manual)) r.facing = ax > 0 ? 1 : -1;

  let wants = input.fire;
  if (s.cls.manual && !manual) { wants = false; input = { ...input, tap: false }; } // snipers only fire when hand-aimed
  if (!wants) w.spin = Math.max(0, w.spin - dt * 2);

  // auto top-off
  if (!wants && w.upgrades.handling === 'autoreload' && s.mag && w.ammo < s.mag && w.reloading <= 0 && w.idle > 1.2) startReload(game, r, w, s);

  // burst continuation
  if (w.burstLeft > 0 && w.cd <= 0) {
    w.burstLeft--;
    w.cd = 0.07;
    shoot(game, r, owner, w, s, Math.cos(w.burstDir), Math.sin(w.burstDir), 1);
    return;
  }

  // bows charge while held and fire on release
  if (s.cls.charge) {
    if (wants && w.reloading <= 0 && w.ammo > 0) {
      w.charge = Math.min(1, w.charge + dt * 1.25);
      r.aimX = ax; r.aimY = ay;
      return;
    }
    if (w.charge > 0 || (input.tap && w.ammo > 0 && w.reloading <= 0 && w.cd <= 0)) {
      const c = Math.max(w.charge, input.tap ? 0.55 : 0);
      w.charge = 0;
      if (w.cd <= 0 && w.ammo > 0) {
        w.cd = s.cd;
        w.ammo--;
        shoot(game, r, owner, w, s, r.aimX, r.aimY, 0.45 + 0.75 * c, c >= 0.95);
        if (w.ammo <= 0) startReload(game, r, w, s);
      }
    }
    return;
  }

  if (!wants && !input.tap) return;
  if (w.cd > 0) return;

  if (s.cls.melee) {
    w.cd = s.cd;
    w.idle = 0;
    swing(game, r, owner, w, s, ax, ay);
    if (s.def.trait === 'gunblade' && !target && manual) shoot(game, r, owner, w, { ...s, range: 120, speed: 300 }, ax, ay, 0.4);
    return;
  }

  if (s.cls.energy) {
    if (w.overheat > 0) return;
    const cost = (s.def.energyCost || 2.6) * (s.def.trait === 'overheat' ? 0.6 : 1);
    if (w.energy < cost) { w.overheat = 2.2; w.energy = 0; game.emit({ t: 'overheat', id: r.id }); return; }
    w.energy -= cost;
    w.spin = Math.min(1, w.spin + dt * 1.2);
    const spinMul = s.def.trait === 'spinup' ? 0.45 + w.spin * 0.85 : 1;
    w.cd = s.cd / spinMul;
    w.idle = 0;
    shoot(game, r, owner, w, s, ax, ay, 1);
    return;
  }

  if (w.reloading > 0) return;
  if (s.def.trait === 'boomerang' && w.boomerangOut) return; // wait for the catch
  if (w.ammo <= 0) {
    w.dry += dt;
    if (w.upgrades.handling === 'autoreload' || w.dry > 0.45 || s.def.trait === 'boomerang') { w.dry = 0; startReload(game, r, w, s); }
    else if (w.dry < dt * 1.5) game.emit({ t: 'dry', id: r.id });
    return;
  }
  w.dry = 0;
  w.idle = 0;
  w.spin = Math.min(1, w.spin + dt * 0.9);
  const spinMul = s.def.trait === 'spinup' ? 0.5 + w.spin * 0.8 : 1;
  w.cd = s.cd / spinMul;
  w.ammo--;
  let mul = 1;
  if (w.quickdraw && s.def.trait === 'quickdraw') mul *= 1.7;
  w.quickdraw = false;
  if (w.ammo === 0 && s.def.trait === 'lastshot') mul *= 2.5;
  if (w.ammo === 0 && w.upgrades.handling === 'lastshot') mul *= 1.6;
  shoot(game, r, owner, w, s, ax, ay, mul);
  if (s.def.trait === 'burst3') { w.burstLeft = 2; w.burstDir = Math.atan2(ay, ax); }
  w.shots++;
  if (s.def.trait === 'ring' && w.shots % 5 === 0) {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; spawnBullet(game, r, owner, w, s, Math.cos(a), Math.sin(a), s.dmg * 0.6, 1); }
  }
  if (s.def.trait === 'prism') w.prismIdx++;
  if (w.ammo <= 0 && w.upgrades.handling === 'autoreload') startReload(game, r, w, s);
}

export function startReload(game, r, w, s) {
  if (!s.mag || w.reloading > 0 || w.ammo >= s.mag) return;
  w.reloading = w.reloadTotal = s.reload;
  w.reloadTapped = false;
  w.burstLeft = 0;
  game.emit({ t: 'reload', id: r.id });
  if (w.upgrades.handling === 'reloadburst') {
    const o = r.body ? game.ents.get(r.body) : r;
    blast(game, o.x, o.y - 4, 34, 22, r.team, r.id, s.element || null, 150);
  }
}

// ---------------------------------------------------------------- shooting
function muzzle(owner) {
  const h = owner.type === 'creature' ? Math.min(14, owner.r) : 9;
  return { x: owner.x, y: owner.y - h };
}

function shoot(game, r, owner, w, s, ax, ay, mul = 1, full = false) {
  const def = s.def;
  const base = Math.atan2(ay, ax);
  r.lastShotT = game.time;
  game.emit({ t: 'shot', id: r.id, cls: def.cls, x: owner.x, y: owner.y, a: Math.round(base * 100) / 100, el: s.element || null });
  if (def.trait === 'recoil') {
    owner.kbx -= ax * 95; owner.kby -= ay * 95; owner.kbT = Math.max(owner.kbT, 0.05);
  }
  if (CLASSES[def.cls].rocket) { owner.kbx -= ax * 60; owner.kby -= ay * 60; }
  const pellets = def.pellets + s.extra;
  const dmgEach = s.dmg * mul * (s.extra ? 0.75 : 1);
  for (let i = 0; i < pellets; i++) {
    let a = base;
    if (pellets > 1) a += ((i / (pellets - 1)) - 0.5) * (s.def.spread + s.extra * 8) * Math.PI / 180;
    a += (game.rng.next() - 0.5) * (pellets > 1 ? 4 : s.def.spread) * Math.PI / 180;
    if (def.trait === 'twin') {
      const px = -Math.sin(base) * 3, py = Math.cos(base) * 3;
      spawnBullet(game, r, owner, w, s, Math.cos(a), Math.sin(a), dmgEach, mul, px, py, full);
      spawnBullet(game, r, owner, w, s, Math.cos(a), Math.sin(a), dmgEach, mul, -px, -py, full);
    } else spawnBullet(game, r, owner, w, s, Math.cos(a), Math.sin(a), dmgEach, mul, 0, 0, full);
  }
}

function spawnBullet(game, r, owner, w, s, dx, dy, dmg, mul, ox = 0, oy = 0, full = false) {
  const def = s.def;
  const m = muzzle(owner);
  const cls = CLASSES[def.cls];
  const p = {
    type: 'proj', team: r.team, owner: r.id, ownerUnit: owner.id,
    x: m.x + dx * 8 + ox, y: m.y + dy * 8 + oy, vx: dx * s.speed, vy: dy * s.speed,
    dmg, el: s.element, elChance: elementChance(s), kb: s.kb * (mul > 1.5 ? 1.3 : 1),
    life: s.range / s.speed, pierce: s.pierce + (full && cls.charge ? 1 : 0), bounce: s.bounce, homing: s.homing,
    crit: s.crit, trait: def.trait, strip: def.proj || bulletStrip(def, s.element), stripSize: 16, fin: !!(s.element && w.ammo === 0 && s.mag > 1),
    hit: [], kind: 'bullet', aoe: s.def.aoe || 0, weaponCls: def.cls, big: mul >= 2,
  };
  if (def.proj && !def.proj.includes('/bullets/')) { p.sprite = def.proj; p.strip = null; }
  if (cls.lob || def.trait === 'ramen') {
    // lobbed: travel to the aimed point (or max range)
    const dist = s.range;
    p.kind = 'lob';
    p.tx = m.x + dx * dist; p.ty = m.y + dy * dist;
    const target = game.autoTarget(owner, s.range, r.team, dx, dy);
    if (target) {
      const d = Math.hypot(target.x - m.x, target.y - m.y);
      if (d < dist) { p.tx = target.x; p.ty = target.y; }
    }
    p.T = Math.max(0.25, Math.hypot(p.tx - p.x, p.ty - p.y) / s.speed);
    p.t = 0; p.sx = p.x; p.sy = p.y; p.life = p.T + 0.05;
    p.aoe = def.aoe || 28;
  }
  if (cls.rocket) { p.kind = 'rocket'; p.aoe = def.aoe || 32; }
  if (def.trait === 'boomerang') { p.kind = 'boom'; p.out = s.range / s.speed; p.life = 4; w.boomerangOut = true; p.weaponRef = r.active; p.pierce = 99; }
  if (cls.hook) { p.kind = 'hook'; }
  if (def.cls === 'bow' || def.cls === 'crossbow') { p.kind = 'arrow'; if (!p.sprite) p.sprite = def.cls === 'crossbow' ? 'peak/weapons/crossbow/arrow' : 'wood/enemies/enemy_9/arrow'; p.strip = null; }
  if (def.trait === 'flame') { p.kind = 'flame'; p.pierce = 3; }
  game.spawn(p);
}

function swing(game, r, owner, w, s, ax, ay) {
  game.emit({ t: 'swing', id: r.id, x: owner.x, y: owner.y, a: Math.atan2(ay, ax) });
  const reach = s.range + (owner.r || 6);
  const a0 = Math.atan2(ay, ax);
  for (const u of game.units) {
    if (u.team === r.team || !game.targetable(u)) continue;
    const dx = u.x - owner.x, dy = (u.y - 4) - (owner.y - 6);
    const d = Math.hypot(dx, dy) - (u.r || 6);
    if (d > reach) continue;
    let da = Math.atan2(dy, dx) - a0;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    if (Math.abs(da) > 1.0 && d > 6) continue;
    hitUnit(game, u, { dmg: s.dmg, owner: r.id, team: r.team, el: s.element, elChance: elementChance(s), kb: s.kb, dx: Math.cos(a0), dy: Math.sin(a0), crit: s.crit, trait: s.def.trait });
  }
  if (s.def.trait === 'deflect') {
    for (const p of game.projs) {
      if (p.team === r.team || p.dead) continue;
      if (Math.hypot(p.x - owner.x, p.y - owner.y + 6) < reach + 6) { p.dead = true; game.emit({ t: 'deflect', x: p.x, y: p.y }); }
    }
  }
  if (s.def.trait === 'wave') {
    game.spawn({ type: 'proj', team: r.team, owner: r.id, ownerUnit: owner.id, x: owner.x + ax * 10, y: owner.y - 6 + ay * 10, vx: ax * 200, vy: ay * 200, dmg: s.dmg * 0.5, el: s.element, elChance: 0.5, kb: 60, life: 0.45, pierce: 9, bounce: 0, hit: [], kind: 'wave', strip: null, sprite: null });
  }
}

// ---------------------------------------------------------------- projectiles
export function updateProjectiles(game, dt) {
  const map = game.map;
  for (const p of game.projs) {
    if (p.dead) continue;
    p.life -= dt;
    p.age = (p.age || 0) + dt;
    if (p.kind === 'lob') {
      p.t += dt;
      const k = Math.min(1, p.t / p.T);
      p.x = p.sx + (p.tx - p.sx) * k;
      p.y = p.sy + (p.ty - p.sy) * k;
      p.z = Math.sin(k * Math.PI) * Math.min(40, p.T * 60);
      if (k >= 1) { explodeProj(game, p); p.dead = true; }
      continue;
    }
    if (p.kind === 'boom') {
      const owner = game.ents.get(p.ownerUnit);
      if (p.age > p.out && owner) {
        const dx = owner.x - p.x, dy = owner.y - 6 - p.y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.hypot(p.vx, p.vy);
        p.vx += ((dx / d) * sp - p.vx) * Math.min(1, dt * 6);
        p.vy += ((dy / d) * sp - p.vy) * Math.min(1, dt * 6);
        if (d < 10) { p.dead = true; catchBoomerang(game, p); continue; }
        if (!p.returning) { p.returning = true; p.hit = []; }
      }
      if (p.life <= 0) { p.dead = true; catchBoomerang(game, p); continue; }
    }
    if (p.homing && !p.returning) {
      const t = game.nearestEnemy(p.x, p.y, 70, p.team);
      if (t) {
        const sp = Math.hypot(p.vx, p.vy);
        const dx = t.x - p.x, dy = t.y - 6 - p.y, d = Math.hypot(dx, dy) || 1;
        p.vx += ((dx / d) * sp - p.vx) * Math.min(1, dt * 5);
        p.vy += ((dy / d) * sp - p.vy) * Math.min(1, dt * 5);
        const n = Math.hypot(p.vx, p.vy) || 1;
        p.vx = (p.vx / n) * sp; p.vy = (p.vy / n) * sp;
      }
    }
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    // walls (projectile y is drawn at gun height; collide using the ground point below it)
    const gy = ny + 6;
    if (p.trait !== 'phase' && p.kind !== 'tower' && (map.get(Math.floor(nx / T), Math.floor(gy / T)) === WALL || propBlocks(map, nx, gy))) {
      if (p.bounce > 0 && p.kind !== 'rocket') {
        p.bounce--;
        const hitX = map.get(Math.floor(nx / T), Math.floor((p.y + 6) / T)) === WALL;
        const hitY = map.get(Math.floor(p.x / T), Math.floor(gy / T)) === WALL;
        if (hitX || !hitY) p.vx = -p.vx;
        if (hitY || !hitX) p.vy = -p.vy;
        p.hit = [];
        game.emit({ t: 'ricochet', x: p.x, y: p.y });
        continue;
      }
      p.dead = true;
      if (p.kind === 'rocket' || (p.aoe && p.kind !== 'boom')) explodeProj(game, p);
      else game.emit({ t: 'impact', x: p.x, y: p.y, strip: p.strip, el: p.el });
      if (p.kind === 'boom') catchBoomerang(game, p);
      continue;
    }
    p.x = nx; p.y = ny;
    // units
    for (const u of game.units) {
      if (u.team === p.team || !game.targetable(u) || p.hit.includes(u.id)) continue;
      if (u.fly && p.kind === 'flame') continue;
      const rr = (u.r || 6) + 3;
      const dx = u.x - p.x, dy = (u.y - (u.hitH || 8)) - p.y;
      if (dx * dx + dy * dy > rr * rr) {
        // also check the feet circle for big units
        const fy = u.y - p.y;
        if (dx * dx + fy * fy > rr * rr) continue;
      }
      if (p.kind === 'tower' && u.id !== p.target) continue;
      p.hit.push(u.id);
      if (p.kind === 'rocket') { explodeProj(game, p); p.dead = true; break; }
      const sp = Math.hypot(p.vx, p.vy) || 1;
      hitUnit(game, u, { dmg: p.dmg, owner: p.owner, team: p.team, el: p.el, elChance: p.elChance, kb: p.kb, dx: p.vx / sp, dy: p.vy / sp, crit: p.crit, trait: p.trait, kind: p.kind, fin: p.fin });
      if (p.kind === 'hook') pullTo(game, u, p);
      if (p.pierce > 0) { p.pierce--; continue; }
      p.dead = true;
      game.emit({ t: 'impact', x: p.x, y: p.y, strip: p.strip, el: p.el });
      break;
    }
    if (!p.dead && p.life <= 0) {
      p.dead = true;
      if (p.kind === 'rocket') explodeProj(game, p);
      else if (p.kind === 'bullet' || p.kind === 'arrow') game.emit({ t: 'fizzle', x: p.x, y: p.y, strip: p.strip });
    }
  }
}

function catchBoomerang(game, p) {
  const r = game.ents.get(p.owner);
  if (!r || r.type !== 'ranger') return;
  for (const w of r.weapons) if (w && game.weapons.byId[w.def].trait === 'boomerang') { w.boomerangOut = false; w.ammo = Math.max(w.ammo, 1); w.reloading = 0; }
}

function pullTo(game, u, p) {
  const o = game.ents.get(p.ownerUnit);
  if (!o) return;
  const dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy) || 1;
  knock(u, (dx / d) * Math.min(260, d * 3.2), (dy / d) * Math.min(260, d * 3.2));
}

function explodeProj(game, p) {
  if (p.trait === 'ramen') {
    game.spawn({ type: 'zone', kind: 'ramen', team: p.team, owner: p.owner, x: p.x, y: p.y + (p.z ? 0 : 6), r: 26, life: 4, tick: 0 });
    game.emit({ t: 'splash', x: p.x, y: p.y, el: 'fire' });
    return;
  }
  const n = p.trait === 'cluster' ? 3 : 0;
  blast(game, p.x, p.y, p.aoe || 28, p.dmg, p.team, p.owner, p.el, p.kb, p.crit);
  if (p.puddle) game.spawn({ type: 'zone', kind: p.puddle === 'electric' ? 'water' : p.puddle, team: p.team, owner: p.owner, x: p.x, y: p.y, r: 24, life: 4, tick: 0 });
  for (let i = 0; i < n; i++) {
    const a = game.rng.next() * TAU;
    const d = 18 + game.rng.next() * 14;
    blast(game, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 18, p.dmg * 0.35, p.team, p.owner, p.el, 60, 0, 0.12 + i * 0.08);
  }
}

export function blast(game, x, y, rad, dmg, team, ownerId, el, kb, crit = 0, delay = 0) {
  if (delay > 0) { game.later(delay, () => blast(game, x, y, rad, dmg, team, ownerId, el, kb, crit, 0)); return; }
  game.emit({ t: 'boom', x, y, r: rad, el });
  for (const u of game.units) {
    if (u.team === team || !game.targetable(u)) continue;
    const dx = u.x - x, dy = u.y - y, d = Math.hypot(dx, dy);
    if (d > rad + (u.r || 6)) continue;
    const f = 1 - Math.min(0.6, d / (rad * 2));
    hitUnit(game, u, { dmg: dmg * f, owner: ownerId, team, el, elChance: 1, kb, dx: dx / (d || 1), dy: dy / (d || 1), crit, kind: 'blast' });
  }
}

// ---------------------------------------------------------------- hits, damage, statuses
// active mutators for the current match (set by Game)
let MODS = new Set();
export function setCombatMods(m) { MODS = m || new Set(); }

export function knock(u, vx, vy) {
  if (u.type === 'tower' || u.type === 'core') return;
  let m = MODS.has('knockback') ? 1.6 : 1;
  if (u.passive === 'heavy') m = 0.3;
  if (u.shellT > 0) m = 0;
  if (u.type === 'creature' && u.tier === 'boss') m *= 0.4;
  u.kbx += vx * m;
  u.kby += vy * m;
  if (Math.hypot(u.kbx, u.kby) > 55) u.kbT = Math.max(u.kbT, 0.22);
}

export function hitUnit(game, u, h) {
  let dmg = h.dmg;
  let crit = false;
  if (h.crit && game.rng.next() < h.crit) { dmg *= 1.6; crit = true; }
  if (h.trait === 'execute' && u.hp < u.maxHp * 0.3) dmg *= 1.6;
  if (h.trait === 'mark') u.markT = 3;
  if (h.trait === 'slow') u.slowT = Math.max(u.slowT || 0, 1.5);
  // element
  if (h.el && h.fin) dmg = finisher(game, u, h.el, dmg, h);
  else if (h.el && game.rng.next() < (h.elChance ?? 1)) dmg = applyElement(game, u, h.el, dmg, h);
  const dealt = damage(game, u, dmg, h.owner, h.team, { crit, kind: h.kind });
  if (h.kb && u.hp > 0) knock(u, h.dx * h.kb, h.dy * h.kb);
  const shooter = game.ents.get(h.owner);
  if (shooter && shooter.type === 'ranger') {
    if (h.trait === 'vamp') healUnit(game, shooter.body ? game.ents.get(shooter.body) : shooter, dealt * 0.1);
    if (h.trait === 'frenzy') { const w = shooter.weapons[shooter.active]; if (w) w.frenzy = 2; }
    if (h.trait === 'chain') chainHit(game, u, h, 0.5, 1);
  }
  return dealt;
}

function chainHit(game, from, h, mul, count) {
  let n = 0;
  for (const v of game.units) {
    if (n >= count) break;
    if (v === from || v.team === h.team || !game.targetable(v)) continue;
    if (Math.hypot(v.x - from.x, v.y - from.y) > 56) continue;
    game.emit({ t: 'zap', x0: from.x, y0: from.y - 8, x1: v.x, y1: v.y - 8 });
    damage(game, v, h.dmg * mul, h.owner, h.team, {});
    n++;
  }
}

// The last bullet of a magazine: each element's big payoff. Hard crowd
// control (freeze, paralyze) grants a short immunity so it can't chain-lock.
function finisher(game, u, el, dmg, h) {
  const ranger = u.type === 'ranger' ? u : null;
  const cc = !(u.ccImmune > game.time) && !(u.tier === 'boss');
  if (ranger) ranger.finisherHit = game.time;
  const shooter = game.ents.get(h.owner);
  if (el === 'fire') {
    game.emit({ t: 'finisher', el, x: u.x, y: u.y - 8 });
    blast(game, u.x, u.y - 2, 26, dmg * 0.6, h.team, h.owner, 'fire', 120);
    if (u.passive !== 'fireproof') { u.burnT = 4 * (shooter && shooter.ranger === 'red' ? 1.5 : 1); u.burnDps = 9; }
    return dmg * 1.2;
  }
  if (el === 'frost') {
    if (u.passive === 'frostproof') return dmg;
    game.emit({ t: 'finisher', el, x: u.x, y: u.y - 8 });
    if (cc) { u.frozenT = 1.1; u.ccImmune = game.time + 3; game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'FROZEN', c: '#bfe9ff' }); }
    else u.chillT = 2.5;
    return dmg * 1.1;
  }
  if (el === 'electric') {
    game.emit({ t: 'finisher', el, x: u.x, y: u.y - 8 });
    if (cc) { u.shockT = 0.8; u.ccImmune = game.time + 3; game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'PARALYZED', c: '#ffe23a' }); }
    chainHit(game, u, { ...h, dmg }, 0.5, u.wetT > 0 ? 4 : 2);
    return dmg * 1.1;
  }
  if (el === 'poison') {
    game.emit({ t: 'finisher', el, x: u.x, y: u.y - 8 });
    u.poison = 4; u.poisonT = 5;
    game.spawn({ type: 'zone', kind: 'poison', team: h.team, owner: h.owner, x: u.x, y: u.y, r: 30, life: 3, tick: 0 });
    return dmg * 1.1;
  }
  if (el === 'water') {
    game.emit({ t: 'finisher', el, x: u.x, y: u.y - 8 });
    for (const v of game.units) if (v.team !== h.team && game.targetable(v) && Math.hypot(v.x - u.x, v.y - u.y) < 40) { v.wetT = 5; if (v.burnT > 0) v.burnT = 0; }
    game.spawn({ type: 'zone', kind: 'water', team: h.team, owner: h.owner, x: u.x, y: u.y, r: 28, life: 4, tick: 0 });
    knock(u, h.dx * 120, h.dy * 120);
    return dmg * 1.1;
  }
  return applyElement(game, u, el, dmg, h);
}

function applyElement(game, u, el, dmg, h) {
  const st = u;
  const immuneFire = u.passive === 'fireproof';
  const immuneFrost = u.passive === 'frostproof';
  if (el === 'fire') {
    if (st.frozenT > 0) {
      st.frozenT = 0;
      game.spawn({ type: 'zone', kind: 'steam', team: 'none', x: u.x, y: u.y, r: 30, life: 3 });
      game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'STEAM', c: '#e8f4ff' });
      return dmg * 1.5;
    }
    if (st.wetT > 0) { st.wetT = 0; game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'FIZZ', c: '#9ad' }); return dmg; }
    if (st.poison > 0) {
      const stacks = st.poison;
      st.poison = 0; st.poisonT = 0;
      game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'BOOM', c: '#c6ff4a' });
      blast(game, u.x, u.y, 30, 20 + stacks * 9, h.team, h.owner, null, 130);
      return dmg;
    }
    if (!immuneFire) { const own = game.ents.get(h.owner); st.burnT = Math.max(st.burnT, 2 * (own && own.ranger === 'red' ? 1.5 : 1)); st.burnDps = Math.max(st.burnDps || 0, 3 + Math.min(6, dmg * 0.1)); }
  } else if (el === 'frost') {
    if (immuneFrost) return dmg;
    if (st.wetT > 0) {
      st.wetT = 0;
      if (!(u.tier === 'boss' || u.ccImmune > game.time)) {
        st.frozenT = 1.0; st.ccImmune = game.time + 3;
        game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'FROZEN', c: '#bfe9ff' });
      }
      return dmg * 1.1;
    }
    st.chillT = Math.max(st.chillT || 0, 1.2);
  } else if (el === 'electric') {
    if (st.wetT > 0) {
      game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'ZAP', c: '#ffe23a' });
      chainHit(game, u, { ...h, dmg }, 0.6, 3);
      if (!(u.ccImmune > game.time)) { st.shockT = 0.35; st.ccImmune = game.time + 1.5; }
      return dmg * 1.15;
    }
    if (st.frozenT > 0) { st.frozenT = 0; game.emit({ t: 'react', x: u.x, y: u.y - 10, txt: 'SHATTER', c: '#bfe9ff' }); return dmg * 1.8; }
    return dmg * 1.08; // small zap
  } else if (el === 'poison') {
    st.poison = Math.min(4, (st.poison || 0) + (game.rng.next() < 0.5 ? 1 : 0));
    st.poisonT = 4;
  } else if (el === 'water') {
    st.wetT = 4;
    if (st.burnT > 0) st.burnT = 0;
  }
  return dmg;
}

export function healUnit(game, u, amt, quiet) {
  if (!u || u.hp <= 0) return 0;
  if (u.poison > 0) amt *= 0.6;
  const before = u.hp;
  u.hp = Math.min(u.maxHp, u.hp + amt);
  const d = u.hp - before;
  if (d > 1 && !quiet) game.emit({ t: 'heal', id: u.id, x: u.x, y: u.y, n: Math.round(d) });
  return d;
}

// Core damage function. Riding rangers have their body take the hit.
export function damage(game, u, amt, ownerId, team, opt = {}) {
  if (!u || u.hp <= 0) return 0;
  if (u.type === 'ranger') {
    if (u.dead || u.invulnT > 0) return 0;
    if (u.body) { const b = game.ents.get(u.body); if (b) return damage(game, b, amt, ownerId, team, opt); }
    if (u.dodgeT > 0) return 0;
    if (u.guard > 0) { const soak = Math.min(u.guard, amt); u.guard -= soak; amt -= soak; game.emit({ t: 'guard', x: u.x, y: u.y - 12 }); if (amt <= 0) return 0; }
  }
  if ((u.type === 'core' || u.type === 'tower') && u.shielded) { if (!game.lastShieldFx || game.time - game.lastShieldFx > 0.25) { game.lastShieldFx = game.time; game.emit({ t: 'shielded', x: u.x, y: u.y - (u.type === 'tower' ? 30 : 20) }); } return 0; }
  if (u.type === 'creature') {
    if (u.state === 'downed' || u.burrowT > 0) return 0;
    if (u.shellT > 0) amt *= 0.3;
    if (u.passive === 'tough') amt *= 0.88;
    if (u.role === 'jungle' && !u.rider) { u.aggro = ownerId; u.calm = 0; u.lastHurtAt = game.time; }
  }
  if (u.markT > 0) amt *= 1.15;
  if (u.type === 'ranger' && opt.kind !== 'fall') amt *= RANGER_ARMOR;
  if (u.type === 'tower' || u.type === 'core') amt *= game.overtime ? 2 : game.time > 720 ? 1.3 : 1;
  if (MODS.has('glass')) amt *= 1.4;
  // bodies soak tower hits worse (towers hit bodies 1.5x)
  if (opt.kind === 'tower' && u.type === 'creature' && u.rider) amt *= 1.5;
  amt = Math.max(1, amt);
  u.hp -= amt;
  if (u.type === 'ranger') u.hurtAt = game.time;
  u.hurtT = 0.12;
  const src = game.ents.get(ownerId);
  // attribution for kills/assists and tower aggro
  if (src) {
    const credit = src.type === 'ranger' ? src.id : src.rider || src.id;
    u.lastHit = credit;
    u.lastHitT = game.time;
    const victimRanger = u.type === 'ranger' ? u : (u.rider ? game.ents.get(u.rider) : null);
    if (victimRanger) {
      victimRanger.assist = victimRanger.assist || {};
      victimRanger.assist[credit] = game.time;
      const atk = game.ents.get(credit);
      if (atk && atk.type === 'ranger') atk.aggressedT = game.time;
    }
    const sr = game.ents.get(credit);
    if (sr && sr.type === 'ranger') { sr.stats.dmg += amt; if (amt > sr.stats.bigHit) sr.stats.bigHit = amt; }
  }
  game.emit({ t: 'dmg', id: u.id, x: u.x, y: u.y - (u.hitH || 8) * 2, n: Math.round(amt), crit: !!opt.crit, team: u.team, by: u.lastHit || null });
  if (u.hp <= 0) game.onZero(u, ownerId);
  return amt;
}

// Tick statuses and hazards for a unit.
export function updateStatus(game, u, dt) {
  if (u.burnT > 0) { u.burnT -= dt; u.burnTick = (u.burnTick || 0) + dt; if (u.burnTick >= 0.5) { u.burnTick = 0; damage(game, u, u.burnDps * 0.5, u.lastHit, 'none', { kind: 'dot' }); } }
  if (u.poisonT > 0) { u.poisonT -= dt; u.poisTick = (u.poisTick || 0) + dt; if (u.poisTick >= 0.5) { u.poisTick = 0; damage(game, u, 1.6 * u.poison, u.lastHit, 'none', { kind: 'dot' }); } if (u.poisonT <= 0) u.poison = 0; }
  for (const k of ['wetT', 'chillT', 'frozenT', 'shockT', 'markT', 'slowT', 'stunT', 'invulnT', 'hurtT']) if (u[k] > 0) u[k] = Math.max(0, u[k] - dt);
}

export function speedMul(u) {
  let m = 1;
  if (u.chillT > 0) m *= 0.65;
  if (u.slowT > 0) m *= 0.75;
  if (u.inLiquid === 'water' && u.passive !== 'hover' && !u.fly) m *= 0.72;
  return m;
}

export function canAct(u) {
  return !(u.frozenT > 0 || u.stunT > 0 || u.shockT > 0.2);
}

export function updateKnock(game, u, dt) {
  if (u.kbx || u.kby) {
    moveUnit(game, u, u.kbx * dt, u.kby * dt);
    const f = Math.exp(-dt * 9);
    u.kbx *= f; u.kby *= f;
    if (Math.abs(u.kbx) < 2 && Math.abs(u.kby) < 2) { u.kbx = 0; u.kby = 0; }
  }
  if (u.kbT > 0) u.kbT -= dt;
}

export { ELEMENT_INFO, RANGERS };

// Tall solid scenery (trees, boulders, statues) stops bullets like a wall.
function propBlocks(map, x, y) {
  const i = map.idx(Math.floor(x / T), Math.floor(y / T));
  if (!map.block[i]) return false;
  const p = map.propAt.get(i);
  return !!p && p.tall >= 18 && Math.hypot(x - p.x, y - p.y) < p.r + 2;
}
