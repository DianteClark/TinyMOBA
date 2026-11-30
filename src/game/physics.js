// Movement, collision and the void. Walking can never take you off an edge;
// only knockback (or flying) lets a unit cross into a pit or the void, where
// it falls.

import { T, LIQUID, WALL, VOID, PIT } from './map.js';

export function collides(map, x, y, r, team, opts) {
  const x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T);
  const y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!map.isSolidFor(tx, ty, team, opts)) continue;
      // circle vs tile rect
      const cx = Math.max(tx * T, Math.min(x, tx * T + T));
      const cy = Math.max(ty * T, Math.min(y, ty * T + T));
      const dx = x - cx, dy = y - cy;
      // void edges use the unit's centre (feet) so units can stand right at the edge
      const t = map.get(tx, ty);
      const rr = (t === VOID || t === PIT) ? r * 0.35 : r;
      if (dx * dx + dy * dy < rr * rr) return true;
    }
  }
  return false;
}

// Move a unit by (dx, dy) with wall sliding. Returns true if blocked.
export function moveUnit(game, u, dx, dy) {
  const map = game.map;
  const opts = { fly: u.fly || u.leapT > 0, knock: u.kbT > 0, ghost: u.burrowT > 0 };
  // big sprites keep a modest footprint so they fit through 2-tile doors and bridges
  const r = Math.min(u.r * 0.8, 8);
  const dist = Math.max(Math.abs(dx), Math.abs(dy));
  const steps = Math.max(1, Math.ceil(dist / 3));
  const sx = dx / steps, sy = dy / steps;
  let blocked = false;
  for (let i = 0; i < steps; i++) {
    if (sx) {
      if (!collides(map, u.x + sx, u.y, r, u.team, opts)) u.x += sx;
      else blocked = true;
    }
    if (sy) {
      if (!collides(map, u.x, u.y + sy, r, u.team, opts)) u.y += sy;
      else blocked = true;
    }
  }
  // props are round obstacles
  if (!opts.fly) {
    for (const p of map.props) {
      const ddx = u.x - p.x, ddy = u.y - p.y;
      const min = p.r + r;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const nx = u.x + (ddx / d) * (min - d), ny = u.y + (ddy / d) * (min - d);
        if (!collides(map, nx, ny, r, u.team, opts)) { u.x = nx; u.y = ny; }
      }
    }
  }
  return blocked;
}

export function tileAt(map, x, y) {
  return map.get(Math.floor(x / T), Math.floor(y / T));
}

export function onFallTile(map, x, y) {
  return map.isFallTile(Math.floor(x / T), Math.floor(y / T));
}

export function safeGround(map, x, y) {
  const t = tileAt(map, x, y);
  return t !== VOID && t !== PIT && t !== WALL && t !== LIQUID && !map.trap[map.idx(Math.floor(x / T), Math.floor(y / T))];
}

// Nudge a unit to the nearest walkable spot (used after a room reshapes).
export function unstick(game, u) {
  const map = game.map;
  if (!collides(map, u.x, u.y, Math.min(u.r * 0.8, 8), u.team, {}) && !onFallTile(map, u.x, u.y)) return;
  for (let rad = 8; rad < 160; rad += 6) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const x = u.x + Math.cos(ang) * rad, y = u.y + Math.sin(ang) * rad;
      if (!collides(map, x, y, Math.min(u.r * 0.8, 8), u.team, {}) && !onFallTile(map, x, y)) { u.x = x; u.y = y; return; }
    }
  }
}
