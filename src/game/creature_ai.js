// Lane minions, jungle camps, and the body skills creatures share with riders.

import { CREATURES, SKILLS } from '../data/creatures.js';
import { moveUnit, safeGround } from './physics.js';
import { hitUnit, blast, canAct, speedMul, knock } from './combat.js';
import { T } from './map.js';

const LEASH = 120;

export function updateCreature(game, c, dt) {
  if (c.state === 'dead' || c.state === 'downed') return;
  c.animT += dt;
  c.atkCd -= dt;
  c.skillCd -= dt;
  updateSkillState(game, c, dt);
  if (c.fallT > 0 || !canAct(c) || c.skillLock > 0 || c.leapT > 0) return;
  if (c.role === 'summon') summonAI(game, c, dt);
  else if (c.role === 'minion') minionAI(game, c, dt);
  else jungleAI(game, c, dt);
}

function steer(game, c, tx, ty, dt, mul = 1) {
  const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy);
  if (d < 1) { c.moving = false; return d; }
  const sp = c.speed * speedMul(c) * mul;
  const step = Math.min(d, sp * dt);
  const blocked = moveUnit(game, c, (dx / d) * step, (dy / d) * step);
  c.moving = true;
  if (Math.abs(dx) > 2) c.facing = dx > 0 ? 1 : -1;
  if (blocked) c.blocked = (c.blocked || 0) + dt; else c.blocked = 0;
  return d;
}

function separate(game, c, dt) {
  for (const o of game.creatures) {
    if (o === c || o.state !== 'walk' && o.state !== 'attack' || o.team !== c.team) continue;
    const dx = c.x - o.x, dy = c.y - o.y, d2 = dx * dx + dy * dy;
    const min = c.r + o.r;
    if (d2 < min * min && d2 > 0.01) {
      const d = Math.sqrt(d2), push = (min - d) * 0.5;
      moveUnit(game, c, (dx / d) * push * Math.min(1, dt * 8), (dy / d) * push * Math.min(1, dt * 8));
    }
  }
}

function minionAI(game, c, dt) {
  const def = CREATURES[c.kind];
  c.retarget = (c.retarget || 0) - dt;
  let t = c.target ? game.ents.get(c.target) : null;
  if (t && t.type === 'ranger' && t.body) t = game.ents.get(t.body);
  if (!t || !game.targetable(t) || t.team === c.team || Math.hypot(t.x - c.x, t.y - c.y) > 110) t = null;
  if (c.retarget <= 0) {
    c.retarget = 0.3;
    let best = null, bs = Infinity;
    const myRoom = game.map.roomAt(c.x, c.y);
    for (const u of game.units) {
      if (u.team === c.team || u.team === 'neutral' || !game.targetable(u)) continue;
      const d = Math.hypot(u.x - c.x, u.y - c.y) - (u.r || 6);
      if (d > 70) continue;
      if (game.map.roomAt(u.x, u.y) !== myRoom && d > 24) continue;
      let s = d;
      if (u.type === 'creature' && !u.rider) s -= 20;     // fight minions first
      if (u.type === 'tower' || u.type === 'core') s += 15;
      if (s < bs) { bs = s; best = u; }
    }
    if (best) t = best;
  }
  c.target = t ? t.id : null;
  if (t) {
    const d = Math.hypot(t.x - c.x, t.y - c.y) - (t.r || 6) - c.r;
    const range = def.range;
    if (d <= range) {
      c.moving = false;
      c.state = 'attack';
      c.facing = t.x > c.x ? 1 : -1;
      if (c.atkCd <= 0) {
        c.atkCd = def.rate;
        attack(game, c, t, def);
      }
    } else {
      c.state = 'walk';
      steer(game, c, t.x, t.y, dt);
    }
  } else {
    c.state = 'walk';
    const path = c.path;
    if (path && c.pathI < path.length) {
      const p = path[c.pathI];
      const d = steer(game, c, p.x, p.y, dt);
      if (d < 10 || (c.blocked > 0.6 && d < 26)) { c.pathI++; c.blocked = 0; }
      if (c.blocked > 1.5) {
        // fell off the path somehow: rejoin at nearest point
        let bi = c.pathI, bd = Infinity;
        for (let i = 0; i < path.length; i++) { const dd = Math.hypot(path[i].x - c.x, path[i].y - c.y); if (dd < bd) { bd = dd; bi = i; } }
        c.pathI = bi; c.blocked = 0;
      }
    } else c.moving = false;
  }
  separate(game, c, dt);
}

// ---------------------------------------------------------------- summons
// Walk toward (x, y) along a nav path, re-planning every so often.
function travel(game, c, x, y, dt, mul = 1) {
  c.repath -= dt;
  if (!c.path || c.repath <= 0 || !c.goal || Math.hypot(c.goal.x - x, c.goal.y - y) > 24) {
    c.repath = 0.8;
    c.goal = { x, y };
    c.path = c.fly ? [{ x, y }] : (game.nav.find(c.x, c.y, x, y, c.team, {}) || [{ x, y }]);
    c.pathI = 0;
  }
  const p = c.path[Math.min(c.pathI, c.path.length - 1)];
  const d = steer(game, c, p.x, p.y, dt, mul);
  if (d < 8 && c.pathI < c.path.length - 1) c.pathI++;
  if (c.blocked > 0.8) { c.path = null; c.blocked = 0; }
}

function summonTarget(game, c, range, from) {
  let best = null, bs = Infinity;
  const o = from || c;
  for (const u of game.units) {
    if (u.team === c.team || u.team === 'neutral' || !game.targetable(u)) continue;
    const d = Math.hypot(u.x - o.x, u.y - o.y);
    if (d > range) continue;
    const s = d - (u.type === 'ranger' || u.rider ? 30 : 0);
    if (s < bs) { bs = s; best = u; }
  }
  return best;
}

function summonAI(game, c, dt) {
  const def = CREATURES[c.kind];
  const owner = game.ents.get(c.owner);
  if (c.ai === 'stampede') {
    // charge straight across the arena, trampling everything once
    c.state = 'walk';
    const blocked = moveUnit(game, c, c.dirX * c.speed * dt, c.dirY * c.speed * dt);
    c.moving = true; c.facing = c.dirX >= 0 ? 1 : -1;
    for (const u of game.units) {
      if (u.team === c.team || !game.targetable(u) || c.hitSet.includes(u.id)) continue;
      if (Math.hypot(u.x - c.x, u.y - c.y) > c.r + (u.r || 6) + 4) continue;
      c.hitSet.push(u.id);
      hitUnit(game, u, { dmg: c.dmg, owner: c.id, team: c.team, kb: 220, dx: c.dirX, dy: c.dirY, kind: 'melee' });
      game.emit({ t: 'bite', x: u.x, y: u.y - 6 });
    }
    if (blocked) { c.lifeT = Math.min(c.lifeT, 0.15); }
    return;
  }
  if (c.ai === 'scout') {
    // circle the middle of the arena, pecking at whoever is below
    const b = game.map.bounds;
    c.orbit += dt * 0.35;
    const cx = (b.x0 + b.x1) / 2 + Math.cos(c.orbit) * (b.x1 - b.x0) * 0.3;
    const cy = (b.y0 + b.y1) / 2 + Math.sin(c.orbit) * (b.y1 - b.y0) * 0.3;
    steer(game, c, cx, cy, dt, 1.4);
    const t = summonTarget(game, c, 70);
    if (t && c.atkCd <= 0) { c.atkCd = def.rate * 1.5; attack(game, c, t, def); }
    return;
  }
  // pick a target
  c.retarget = (c.retarget || 0) - dt;
  let t = c.target ? game.ents.get(c.target) : null;
  if (t && t.type === 'ranger' && t.body) t = game.ents.get(t.body);
  if (t && (!game.targetable(t) || t.team === c.team)) t = null;
  if (c.retarget <= 0 || !t) {
    c.retarget = 0.4;
    if (c.ai === 'guard') t = owner && !owner.dead ? summonTarget(game, c, 90, owner) : summonTarget(game, c, 90);
    else if (c.ai === 'sentry') t = summonTarget(game, c, def.range + 40);
    else t = summonTarget(game, c, 2000);
  }
  c.target = t ? t.id : null;
  const range = def.atk === 'ranged' ? def.range : (def.range || 14);
  if (t) {
    const d = Math.hypot(t.x - c.x, t.y - c.y) - (t.r || 6) - c.r;
    c.facing = t.x > c.x ? 1 : -1;
    // big summons use their signature move
    if (def.skill && c.skillCd <= 0 && d < 60 && game.rng.next() < dt * 2) {
      useSkill(game, c, null, { ax: t.x - c.x, ay: t.y - c.y, tx: t.x, ty: t.y });
      return;
    }
    const canSee = d < range + 2 && (def.atk !== 'ranged' || game.map.los(c.x, c.y - 6, t.x, t.y - 6));
    if (canSee) {
      c.state = 'attack'; c.moving = false;
      if (c.atkCd <= 0) {
        c.atkCd = def.rate || 1;
        if (def.atk === 'ranged') attack(game, c, t, def);
        else {
          const dx = t.x - c.x, dy = t.y - c.y, dd = Math.hypot(dx, dy) || 1;
          hitUnit(game, t, { dmg: c.dmg, owner: c.id, team: c.team, el: c.element, elChance: 0.6, kb: 60, dx: dx / dd, dy: dy / dd, kind: 'melee' });
          game.emit({ t: 'bite', x: (c.x + t.x) / 2, y: (c.y + t.y) / 2 - 6 });
        }
      }
    } else if (c.ai !== 'sentry') { c.state = 'walk'; travel(game, c, t.x, t.y, dt, 1.1); }
    else c.moving = false;
  } else if (c.ai === 'guard' && owner && !owner.dead) {
    const d = Math.hypot(owner.x - c.x, owner.y - c.y);
    if (d > 26) { c.state = 'walk'; travel(game, c, owner.x - owner.facing * 14, owner.y + 6, dt, 1.2); } else { c.moving = false; c.state = 'idle'; }
  } else if (c.ai === 'sentry') {
    if (Math.hypot(c.home.x - c.x, c.home.y - c.y) > 8) travel(game, c, c.home.x, c.home.y, dt); else { c.moving = false; c.state = 'idle'; }
  } else { c.moving = false; c.state = 'idle'; }
  separate(game, c, dt);
}

function attack(game, c, t, def) {
  if (def.atk === 'melee') {
    const dx = t.x - c.x, dy = t.y - c.y, d = Math.hypot(dx, dy) || 1;
    const siege = t.type === 'tower' || t.type === 'core' ? (c.siege ? 3.5 : 2.2) : 1;
    hitUnit(game, t, { dmg: c.dmg * siege, owner: c.id, team: c.team, el: c.element, elChance: 0.5, kb: 40, dx: dx / d, dy: dy / d, kind: 'melee' });
    game.emit({ t: 'bite', x: (c.x + t.x) / 2, y: (c.y + t.y) / 2 - 6 });
  } else {
    const sx = c.x, sy = c.y - Math.min(12, c.r + 3);
    const dx = t.x - sx, dy = t.y - 7 - sy, d = Math.hypot(dx, dy) || 1;
    const sp = 200;
    game.spawn({
      type: 'proj', kind: 'bullet', team: c.team, owner: c.id, ownerUnit: c.id, x: sx, y: sy, vx: (dx / d) * sp, vy: (dy / d) * sp,
      dmg: c.dmg * (t.type === 'tower' || t.type === 'core' ? (c.siege ? 3.5 : 2.2) : 1), el: c.element, elChance: 0.4, kb: 25, life: (def.range + 30) / sp, pierce: 0, bounce: 0, hit: [],
      sprite: def.proj || null, strip: def.proj ? null : 'forest/weapons/bullets/normal_bullets/pistol_&_smg_bullet', minion: true,
    });
  }
}

function jungleAI(game, c, dt) {
  const camp = c.camp || { x: c.x, y: c.y };
  let t = c.aggro ? game.ents.get(c.aggro) : null;
  if (t && t.type === 'ranger') { if (t.dead) t = null; else if (t.body) t = game.ents.get(t.body); }
  const home = Math.hypot(c.x - camp.x, c.y - camp.y);
  if (t && (!game.targetable(t) || Math.hypot(t.x - camp.x, t.y - camp.y) > LEASH + 30)) { t = null; c.aggro = null; }
  if (!t && c.state !== 'return') {
    // wake up if someone walks right into the camp
    const n = game.nearestEnemy(c.x, c.y, 26 + c.r, c.team, (u) => u.type === 'ranger' || u.rider);
    if (n) { c.aggro = n.rider || n.id; t = n; }
  }
  // telegraphed skill: hold still, show the danger zone, then fire it
  if (c.tele) {
    c.tele.t -= dt;
    c.moving = false;
    if (c.tele.t <= 0) { const k = c.tele; c.tele = null; useSkill(game, c, null, { ax: k.ax, ay: k.ay, tx: k.tx, ty: k.ty }); }
    return;
  }
  if (t) {
    c.state = 'chase';
    const d = Math.hypot(t.x - c.x, t.y - c.y) - (t.r || 6) - c.r;
    c.facing = t.x > c.x ? 1 : -1;
    if (c.skillCd <= 0 && d < 70 && game.rng.next() < dt * 1.5) {
      const sk = CREATURES[c.kind].skill;
      if (sk === 'shell' || sk === 'burrow') { useSkill(game, c, null, { ax: t.x - c.x, ay: t.y - c.y, tx: t.x, ty: t.y }); return; }
      // aim now, commit after a readable windup (longer for the boss)
      let ax = t.x - c.x, ay = t.y - c.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
      const dur = c.tier === 'boss' ? 0.8 : 0.55;
      c.tele = { k: sk, t: dur, max: dur, ax, ay, tx: t.x, ty: t.y };
      game.emit({ t: 'tele', id: c.id, x: c.x, y: c.y, k: sk });
      return;
    }
    if (d > 4) steer(game, c, t.x, t.y, dt, 1.05);
    else c.moving = false;
    if (d <= 6 && c.atkCd <= 0) {
      c.atkCd = 1.0;
      const dx = t.x - c.x, dy = t.y - c.y, dd = Math.hypot(dx, dy) || 1;
      hitUnit(game, t, { dmg: c.dmg, owner: c.id, team: c.team, el: c.element, elChance: 0.6, kb: 70, dx: dx / dd, dy: dy / dd, kind: 'melee' });
      game.emit({ t: 'bite', x: (c.x + t.x) / 2, y: (c.y + t.y) / 2 - 6 });
    }
    if (home > LEASH) { c.aggro = null; c.state = 'return'; }
  } else if (home > 4) {
    c.state = 'return';
    steer(game, c, camp.x, camp.y, dt, 1.2);
    // only regenerate once nobody has hurt it for a while (no infinite kiting stalemates)
    if (game.time - (c.lastHurtAt || -99) > 3) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.25 * dt);
    if (home < 6) c.state = 'idle';
  } else {
    c.state = 'idle';
    c.moving = false;
    if (game.time - (c.lastHurtAt || -99) > 3) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.1 * dt);
  }
}

// ---------------------------------------------------------------- skills
function bodyDmg(game, c, rider) {
  let d = c.dmg;
  if (rider) { d *= 1 + rider.level * 0.06; if (rider.ranger === 'red') d *= 1.2; }
  return d;
}

export function useSkill(game, c, rider, input) {
  if (c.skillCd > 0) return false;
  const def = CREATURES[c.kind];
  const skill = def.skill;
  if (!skill) return false;
  c.skillCd = SKILLS[skill].cd * (game.mods && game.mods.has('frenzy') ? 0.5 : 1);
  let ax = input.ax, ay = input.ay;
  if (rider) {
    if (Math.hypot(ax, ay) < 0.1) { ax = rider.aimX; ay = rider.aimY; }
    if (Math.hypot(input.mx || 0, input.my || 0) > 0.3 && Math.hypot(input.ax, input.ay) < 0.1) { ax = input.mx; ay = input.my; }
  }
  const l = Math.hypot(ax, ay) || 1;
  ax /= l; ay /= l;
  // riders: aimed skills snap to the best target in the aimed direction
  if (rider && input.tx === undefined && (skill === 'leap' || skill === 'spit')) {
    const t = game.autoTarget(c, 125, c.team, ax, ay);
    if (t) {
      const dx = t.x - c.x, dy = t.y - c.y, d = Math.hypot(dx, dy) || 1;
      if ((dx * ax + dy * ay) / d > 0.5) input = { ...input, tx: t.x, ty: t.y };
    }
  }
  const team = c.team;
  const owner = rider ? rider.id : c.id;
  c.skillDir = { x: ax, y: ay };
  c.skillHit = [];
  game.emit({ t: 'skill', id: c.id, skill, x: c.x, y: c.y });
  switch (skill) {
    case 'charge': c.chargeT = 0.38; c.skillLock = 0.38; break;
    case 'slam': c.windT = 0.35; c.skillLock = 0.5; c.pending = 'slam'; break;
    case 'beam': c.windT = 0.4; c.skillLock = 0.55; c.pending = 'beam'; break;
    case 'shell': c.shellT = 2.5; break;
    case 'burrow': c.burrowT = 1.4; break;
    case 'spit': {
      const dist = 96;
      const tx = input.tx !== undefined ? input.tx : c.x + ax * dist;
      const ty = input.ty !== undefined ? input.ty : c.y + ay * dist;
      const el = c.element || def.element || 'poison';
      game.spawn({ type: 'proj', kind: 'lob', team, owner, ownerUnit: c.id, x: c.x, y: c.y - 10, sx: c.x, sy: c.y - 10, tx, ty, T: 0.45, t: 0, life: 0.5, puddle: el, dmg: bodyDmg(game, c, rider) * 0.8, el, elChance: 1, kb: 40, aoe: 22, hit: [], strip: `forest/weapons/bullets/${{ fire: 'fire_bullets', poison: 'poison_bullets', water: 'water_bullets', frost: 'frost_bullets', electric: 'elettric_bullets' }[el]}/heavy_bullet`, spit: el });
      break;
    }
    case 'volley': {
      const el = c.element || def.element || null;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        game.spawn({ type: 'proj', kind: 'bullet', team, owner, ownerUnit: c.id, x: c.x, y: c.y - 8, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, dmg: bodyDmg(game, c, rider) * 0.6, el, elChance: 0.6, kb: 50, life: 0.5, pierce: 0, bounce: 0, hit: [], strip: `forest/weapons/bullets/${el === 'frost' ? 'frost_bullets' : 'normal_bullets'}/shotgun_bullet` });
      }
      break;
    }
    case 'leap': {
      let dist = 110;
      let tx = c.x + ax * dist, ty = c.y + ay * dist;
      if (input.tx !== undefined) { tx = input.tx; ty = input.ty; }
      // land on the furthest safe spot along the line
      const sx = c.x, sy = c.y;
      let ok = null;
      for (let k = 1; k >= 0.15; k -= 0.05) {
        const px = sx + (tx - sx) * k, py = sy + (ty - sy) * k;
        if (safeGround(game.map, px, py) || game.map.liquidAt(px, py)) { ok = { x: px, y: py }; break; }
      }
      if (!ok) { c.skillCd = 0.5; return false; }
      c.leap = { sx, sy, tx: ok.x, ty: ok.y };
      c.leapT = 0.45; c.leapTotal = 0.45;
      break;
    }
    default: break;
  }
  return true;
}

export function updateSkillState(game, c, dt) {
  const rider = c.rider ? game.ents.get(c.rider) : null;
  const owner = rider ? rider.id : c.id;
  if (c.skillCd > 0 && rider) c.skillCd -= dt;
  if (c.skillLock > 0) c.skillLock -= dt;
  if (c.shellT > 0) c.shellT -= dt;
  if (c.burrowT > 0) {
    c.burrowT -= dt;
    if (c.burrowT <= 0) blast(game, c.x, c.y, 30, bodyDmg(game, c, rider), c.team, owner, null, 160);
  }
  if (c.chargeT > 0) {
    c.chargeT -= dt;
    const d = c.skillDir;
    moveUnit(game, c, d.x * 240 * dt, d.y * 240 * dt);
    c.facing = d.x >= 0 ? 1 : -1;
    for (const u of game.units) {
      if (u.team === c.team || !game.targetable(u) || c.skillHit.includes(u.id)) continue;
      if (Math.hypot(u.x - c.x, u.y - c.y) > c.r + (u.r || 6) + 4) continue;
      c.skillHit.push(u.id);
      hitUnit(game, u, { dmg: bodyDmg(game, c, rider) * 1.5, owner, team: c.team, el: c.element, elChance: 1, kb: 260, dx: d.x, dy: d.y, kind: 'charge' });
    }
  }
  if (c.windT > 0) {
    c.windT -= dt;
    if (c.windT <= 0) {
      if (c.pending === 'slam') {
        blast(game, c.x, c.y, 46, bodyDmg(game, c, rider) * 1.7, c.team, owner, c.element, 250);
        game.emit({ t: 'quake', x: c.x, y: c.y });
      } else if (c.pending === 'beam') {
        const d = c.skillDir;
        game.emit({ t: 'beam', x0: c.x, y0: c.y - 10, x1: c.x + d.x * 150, y1: c.y - 10 + d.y * 150, el: c.element });
        for (const u of game.units) {
          if (u.team === c.team || !game.targetable(u)) continue;
          const px = u.x - c.x, py = u.y - c.y;
          const along = px * d.x + py * d.y;
          if (along < 0 || along > 150) continue;
          const perp = Math.abs(px * d.y - py * d.x);
          if (perp > (u.r || 6) + 6) continue;
          hitUnit(game, u, { dmg: bodyDmg(game, c, rider) * 1.9, owner, team: c.team, el: c.element, elChance: 1, kb: 120, dx: d.x, dy: d.y, kind: 'beam' });
        }
      }
      c.pending = null;
    }
  }
  if (c.leapT > 0) {
    c.leapT -= dt;
    const k = 1 - Math.max(0, c.leapT) / c.leapTotal;
    c.x = c.leap.sx + (c.leap.tx - c.leap.sx) * k;
    c.y = c.leap.sy + (c.leap.ty - c.leap.sy) * k;
    c.z = Math.sin(k * Math.PI) * 26;
    if (c.leapT <= 0) {
      c.z = 0;
      blast(game, c.x, c.y, 30, bodyDmg(game, c, rider) * 1.2, c.team, owner, c.element, 160);
      game.emit({ t: 'land', x: c.x, y: c.y });
    }
  }
}

export { knock, T };
