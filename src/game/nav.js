// Grid A* over the tile map with hazard-aware costs. Used by minion lanes,
// jungle creatures and bots. Paths are smoothed with line checks so units
// don't zig-zag tile to tile.

import { T, FLOOR, RIM, BRIDGE, LIQUID, GATE, WALL, VOID, PIT } from './map.js';

class Heap {
  constructor() { this.a = []; }
  push(n, f) { const a = this.a; a.push([f, n]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top[1];
  }
  get size() { return this.a.length; }
}

export class Nav {
  constructor(map) {
    this.map = map;
    this.n = map.w * map.h;
    this.g = new Float32Array(this.n);
    this.came = new Int32Array(this.n);
    this.stamp = new Uint32Array(this.n);
    this.closed = new Uint32Array(this.n);
    this.cur = 1;
    this.cache = new Map();
    this.version = map.version;
  }

  cost(i, team, opts) {
    const m = this.map;
    const t = m.tiles[i];
    if (t === WALL || m.block[i]) return -1;
    if (t === VOID || t === PIT) return opts.fly ? 1.2 : -1;
    if (t === GATE) { const gt = m.gateTeam[i]; if (gt !== (team === 'blue' ? 1 : team === 'red' ? 2 : 0)) return -1; return 1; }
    let c = 1;
    if (t === LIQUID && !opts.fly && !opts.hover) {
      const r = m.rooms[m.roomOf[i]];
      c += r && r.liquid === 'water' ? 2.5 : 14;
    }
    if (m.trap[i] && !opts.fly && !opts.hover) c += 7;
    // stay off edges: tiles next to void cost a little more
    const x = i % m.w, y = (i / m.w) | 0;
    if (!opts.fly) {
      const e = m.get(x + 1, y), w = m.get(x - 1, y), s = m.get(x, y + 1), nn = m.get(x, y - 1);
      if (e === VOID || e === PIT || w === VOID || w === PIT || s === VOID || s === PIT || nn === VOID || nn === PIT) c += t === BRIDGE ? 0 : 1.5;
      if (e === WALL || w === WALL || s === WALL || nn === WALL || m.block[i + 1] || m.block[i - 1] || m.block[i + m.w] || m.block[i - m.w]) c += 0.9;
    }
    return c;
  }

  // Returns an array of {x, y} pixel waypoints (tile centres), smoothed.
  find(sx, sy, ex, ey, team, opts = {}) {
    if (this.version !== this.map.version) { this.cache.clear(); this.version = this.map.version; }
    const m = this.map;
    let s = this.nearestOpen(Math.floor(sx / T), Math.floor(sy / T), team, opts);
    let e = this.nearestOpen(Math.floor(ex / T), Math.floor(ey / T), team, opts);
    if (s < 0 || e < 0) return null;
    const key = `${s},${e},${team},${opts.fly ? 1 : 0}${opts.hover ? 1 : 0}`;
    const hit = this.cache.get(key);
    if (hit) return hit.map((p) => ({ x: p.x, y: p.y }));
    this.cur++;
    if (this.cur > 4e9) { this.cur = 1; this.stamp.fill(0); this.closed.fill(0); }
    const W = m.w;
    const ex0 = e % W, ey0 = (e / W) | 0;
    const h = (i) => { const x = i % W, y = (i / W) | 0; const dx = Math.abs(x - ex0), dy = Math.abs(y - ey0); return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    const open = new Heap();
    this.g[s] = 0; this.stamp[s] = this.cur; this.came[s] = -1;
    open.push(s, h(s));
    let found = false, iters = 0;
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (open.size && iters++ < 20000) {
      const i = open.pop();
      if (this.closed[i] === this.cur) continue;
      this.closed[i] = this.cur;
      if (i === e) { found = true; break; }
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy, dc] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= m.h) continue;
        const ni = ny * W + nx;
        if (this.closed[ni] === this.cur) continue;
        const c = this.cost(ni, team, opts);
        if (c < 0) continue;
        if (dx && dy) { // no corner cutting
          if (this.cost(y * W + nx, team, opts) < 0 || this.cost(ny * W + x, team, opts) < 0) continue;
        }
        const ng = this.g[i] + c * dc;
        if (this.stamp[ni] !== this.cur || ng < this.g[ni]) {
          this.stamp[ni] = this.cur;
          this.g[ni] = ng;
          this.came[ni] = i;
          open.push(ni, ng + h(ni));
        }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let i = e; i !== -1; i = this.came[i]) cells.push(i);
    cells.reverse();
    const pts = this.smooth(cells, team, opts);
    if (this.cache.size > 400) this.cache.clear();
    this.cache.set(key, pts);
    return pts.map((p) => ({ x: p.x, y: p.y }));
  }

  nearestOpen(tx, ty, team, opts) {
    const m = this.map;
    for (let r = 0; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = tx + dx, y = ty + dy;
          if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
          const i = y * m.w + x;
          const c = this.cost(i, team, opts);
          // skip isolated pockets (e.g. rim stones in a room's corner) that nothing connects to
          if (c >= 0 && c < 5 && (this.cost(i + 1, team, opts) >= 0 || this.cost(i - 1, team, opts) >= 0 || this.cost(i + m.w, team, opts) >= 0 || this.cost(i - m.w, team, opts) >= 0)) return i;
        }
      }
    }
    return -1;
  }

  // Keep only the cells where a straight walk would hit something.
  smooth(cells, team, opts) {
    const m = this.map, W = m.w;
    const pt = (i) => ({ x: (i % W) * T + T / 2, y: ((i / W) | 0) * T + T / 2 });
    if (cells.length <= 2) return cells.map(pt);
    const out = [pt(cells[0])];
    let anchor = 0;
    for (let k = 2; k < cells.length; k++) {
      if (!this.clearLine(cells[anchor], cells[k], team, opts)) {
        out.push(pt(cells[k - 1]));
        anchor = k - 1;
      }
    }
    out.push(pt(cells[cells.length - 1]));
    return out;
  }

  clearLine(a, b, team, opts) {
    const W = this.map.w;
    const ax = (a % W) + 0.5, ay = ((a / W) | 0) + 0.5, bx = (b % W) + 0.5, by = ((b / W) | 0) + 0.5;
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(d * 3);
    for (let i = 1; i < steps; i++) {
      const x = ax + ((bx - ax) * i) / steps, y = ay + ((by - ay) * i) / steps;
      // check a small box around the line so wide units fit
      for (const [ox, oy] of [[0, 0], [0.45, 0.45], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const ci = Math.floor(y + oy) * W + Math.floor(x + ox);
        const c = this.cost(ci, team, opts);
        if (c < 0 || c > 3.2) return false;
      }
    }
    return true;
  }
}
