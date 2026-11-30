// Pre-renders the static ground of every room into one big canvas and
// produces the y-sorted wall sprites the main renderer interleaves with units.

import { BIOMES, LIQUIDS, BRIDGE, DECOR, HANG } from '../data/biomes.js';
import { Assets, drawTile, drawDeco } from '../core/assets.js';
import { DECO } from '../data/deco_frames.js';
import { RNG } from './rng.js';
import { T, VOID, FLOOR, WALL, RIM, PIT, LIQUID, BRIDGE as BR, GATE } from './map.js';

export class MapRenderer {
  constructor(map) {
    this.map = map;
    this.canvas = document.createElement('canvas');
    this.canvas.width = map.w * T;
    this.canvas.height = map.h * T + T;
    this.g = this.canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.walls = [];
    this.builtVersion = -1;
    this.rebuild();
  }

  rebuild() {
    const g = this.g;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const r of this.map.rooms) this.drawRoom(r);
    for (const r of this.map.rooms) this.drawUnderside(r);
    this.drawBridges();
    this.collectWalls();
    this.builtVersion = this.map.version;
  }

  ensure() { if (this.builtVersion !== this.map.version) this.rebuild(); }

  drawRoom(r) {
    const g = this.g, m = this.map;
    const b = BIOMES[r.biome];
    const RW = r.w, RH = r.h;
    g.clearRect(r.x0 * T, r.y0 * T, RW * T, RH * T + T);
    for (let y = 0; y < RH; y++) {
      for (let x = 0; x < RW; x++) {
        const tx = r.x0 + x, ty = r.y0 + y;
        const i = m.idx(tx, ty);
        const t = m.tiles[i];
        const v = m.var[i];
        const px = tx * T, py = ty * T;
        if (t === VOID) continue;
        // ground under everything that isn't a hole
        const above = m.get(tx, ty - 1);
        const ft = (above === WALL && y > 0) ? b.floorTop[v % b.floorTop.length] : (v < 150 ? b.floor[0] : b.floor[v % b.floor.length]);
        if (t === RIM || t === GATE) {
          const rt = b.rim[v % b.rim.length];
          drawTile(g, rt[0], rt[1], px, py);
        } else if (t !== PIT) {
          drawTile(g, ft[0], ft[1], px, py);
        }
        if (t === LIQUID) this.autotile(LIQUIDS[r.liquid], tx, ty, LIQUID, px, py);
        if (t === PIT) {
          g.fillStyle = Assets.voidColor;
          g.fillRect(px, py, T, T);
          this.autotile({ x: b.pit[0], y: b.pit[1] }, tx, ty, PIT, px, py, true);
        }
        // cliff faces on the room's bottom edge
        if (y === RH - 1) {
          if (t === WALL) { const c = b.wallCliff[v % b.wallCliff.length]; drawTile(g, c[0], c[1], px, py + T); }
          else if (t === RIM || t === GATE) drawTile(g, b.rimCliff[0], b.rimCliff[1], px, py + T);
        }
      }
    }
    this.shadeRoom(r);
    this.decorateRoom(r);
  }

  // Soft contact shadows: floor darkens where it meets walls, props sit in the
  // ground instead of floating on it.
  shadeRoom(r) {
    const RW = r.w, RH = r.h;
    const g = this.g, m = this.map;
    // broad light/dark patches break up the tiling
    const rng = new RNG((r.layoutSeed ^ 0x13579bdf) >>> 0);
    g.save();
    g.beginPath(); g.rect((r.x0 + 1) * T, (r.y0 + 1) * T, (RW - 2) * T, (RH - 2) * T); g.clip();
    for (let i = 0; i < 7; i++) {
      const x = (r.x0 + 1 + rng.next() * (RW - 2)) * T, y = (r.y0 + 1 + rng.next() * (RH - 2)) * T, rad = 30 + rng.next() * 50;
      const dark = rng.next() < 0.6;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, dark ? 'rgba(20,10,40,0.10)' : 'rgba(255,250,220,0.07)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.restore();
    for (let y = 1; y < RH - 1; y++) {
      for (let x = 1; x < RW - 1; x++) {
        const tx = r.x0 + x, ty = r.y0 + y;
        const t = m.get(tx, ty);
        if (t !== FLOOR && t !== RIM) continue;
        const px = tx * T, py = ty * T;
        g.fillStyle = 'rgba(16,8,32,0.16)';
        if (m.get(tx - 1, ty) === WALL) g.fillRect(px, py, 3, T);
        if (m.get(tx + 1, ty) === WALL) g.fillRect(px + T - 3, py, 3, T);
        if (m.get(tx, ty - 1) === WALL) { g.fillStyle = 'rgba(16,8,32,0.12)'; g.fillRect(px, py, T, 5); }
        // light lip where the floor drops into a pit
        if (m.get(tx, ty + 1) === PIT) { g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(px, py + T - 2, T, 1); }
      }
    }
  }

  // Flat detail scattered in clumps: flowers, tufts, cracks, pebbles, bones...
  decorateRoom(r) {
    const RW = r.w, RH = r.h;
    const dec = DECOR[r.biome];
    if (!dec) return;
    const g = this.g, m = this.map;
    const rng = new RNG((r.layoutSeed ^ 0x5bd1e995) >>> 0);
    const groups = dec.decals.map((k) => DECO.groups[k]).filter(Boolean);
    if (!groups.length) return;
    const ok = (x, y) => {
      const tx = Math.floor(x / T), ty = Math.floor(y / T);
      if (m.get(tx, ty) !== FLOOR || m.block[m.idx(tx, ty)] || m.trap[m.idx(tx, ty)]) return false;
      const lx = tx - r.x0, ly = ty - r.y0;
      return lx > 0 && ly > 1 && lx < RW - 1 && ly < RH - 1;
    };
    const near = (x, y) => r.marks.some((k) => (k.ch === 'X' || k.ch === 'S' || k.ch === 'M' || k.ch === 'K') && Math.abs(k.x - x) < 20 && Math.abs(k.y - y) < 20);
    const clumps = 5 + rng.int(4);
    for (let c = 0; c < clumps; c++) {
      const cx = (r.x0 + 2 + rng.next() * (RW - 4)) * T, cy = (r.y0 + 2 + rng.next() * (RH - 4)) * T;
      const list = groups[rng.int(groups.length)];
      const n = 3 + rng.int(5);
      for (let i = 0; i < n; i++) {
        const x = cx + (rng.next() + rng.next() - 1) * 26, y = cy + (rng.next() + rng.next() - 1) * 18;
        if (!ok(x, y) || near(x, y)) continue;
        const key = list[rng.int(list.length)];
        const f = DECO.frames[key];
        if (!f || f[2] > 40 || f[3] > 34) continue;
        const hw = f[2] / 2 - 1;
        if (!ok(x - hw, y - 1) || !ok(x + hw, y - 1) || !ok(x - hw, y - f[3] + 2) || !ok(x + hw, y - f[3] + 2)) continue;
        drawDeco(g, key, Math.round(x), Math.round(y), rng.next() < 0.5);
      }
    }
    // a light sprinkle everywhere so no stretch of floor is bare
    for (let i = 0; i < 14; i++) {
      const x = (r.x0 + 1.5 + rng.next() * (RW - 3)) * T, y = (r.y0 + 2 + rng.next() * (RH - 3)) * T;
      if (!ok(x, y) || near(x, y)) continue;
      const list = groups[rng.int(groups.length)];
      const key = list[rng.int(list.length)];
      const f = DECO.frames[key];
      if (!f || f[2] > 20 || f[3] > 20) continue;
      drawDeco(g, key, Math.round(x), Math.round(y), rng.next() < 0.5);
    }
  }

  // Islands hang in the void: an earthy underside fading out below each room,
  // with roots/vines dangling from the cliff.
  drawUnderside(r) {
    const RW = r.w, RH = r.h;
    const g = this.g, m = this.map;
    const b = BIOMES[r.biome];
    const y0 = (r.y0 + RH + 1) * T;
    if (y0 + 2 >= this.canvas.height) return;
    const grad = g.createLinearGradient(0, y0, 0, y0 + 22);
    grad.addColorStop(0, 'rgba(14,8,28,0.5)');
    grad.addColorStop(1, 'rgba(14,8,28,0)');
    g.fillStyle = grad;
    let run = -1;
    const flush = (end) => { if (run >= 0) { g.fillRect((r.x0 + run) * T + 2, y0, (end - run) * T - 4, 22); run = -1; } };
    for (let x = 0; x < RW; x++) {
      const tx = r.x0 + x;
      const below = m.get(tx, r.y0 + RH);
      const open = m.get(tx, r.y0 + RH - 1) !== VOID && below !== BR && below !== GATE;
      if (open && run < 0) run = x;
      if (!open) flush(x);
    }
    flush(RW);
    // vines / roots / icicles hanging off the cliff
    const cells = HANG[r.biome] || [];
    if (!cells.length) return;
    const rng = new RNG((r.layoutSeed ^ 0x2c1b3c6d) >>> 0);
    for (let x = 1; x < RW - 1; x++) {
      if (rng.next() > 0.3) continue;
      const tx = r.x0 + x;
      const below = m.get(tx, r.y0 + RH);
      if (below === BR || below === GATE) continue;
      const c = cells[rng.int(cells.length)];
      g.drawImage(hangCell(c), tx * T, y0 - 3);
    }
  }

  autotile(origin, tx, ty, kind, px, py, isPit) {
    const m = this.map;
    const same = (x, y) => m.get(x, y) === kind;
    const col = !same(tx - 1, ty) ? 0 : !same(tx + 1, ty) ? 2 : 1;
    const row = !same(tx, ty - 1) ? 0 : !same(tx, ty + 1) ? 2 : 1;
    if (isPit && col === 1 && row === 1) return; // centre cell is transparent: void fill shows
    drawTile(this.g, origin.x + col, origin.y + row, px, py);
  }

  drawBridges() {
    const g = this.g;
    for (const b of this.map.bridges) {
      if (b.horiz) {
        for (let x = b.x0; x <= b.x1; x++) {
          drawTile(g, BRIDGE.horizontal[0], BRIDGE.horizontal[1], x * T, b.y * T);
          drawTile(g, BRIDGE.horizontal[0], BRIDGE.horizontal[1], x * T, (b.y + 1) * T);
          const under = (x - b.x0) % 3 === 1 ? BRIDGE.post : BRIDGE.lip;
          drawTile(g, under[0], under[1], x * T, (b.y + 2) * T);
        }
      } else {
        for (let y = b.y0; y <= b.y1; y++) {
          drawTile(g, BRIDGE.vertical[0], BRIDGE.vertical[1], b.x * T, y * T);
          drawTile(g, BRIDGE.vertical[0], BRIDGE.vertical[1], (b.x + 1) * T, y * T);
        }
      }
    }
  }

  collectWalls() {
    const m = this.map;
    const walls = [];
    for (const r of m.rooms) {
      const b = BIOMES[r.biome];
      const skip = new Set();
      const RW = r.w, RH = r.h;
      for (let y = 0; y < RH; y++) {
        for (let x = 0; x < RW; x++) {
          const tx = r.x0 + x, ty = r.y0 + y;
          const i = m.idx(tx, ty);
          if (m.tiles[i] !== WALL) continue;
          // the core's and towers' footprints are drawn by those entities
          if (skip.has(tx + ',' + ty)) continue;
          const w = b.walls[m.var[i] % b.walls.length];
          walls.push({ x: tx * T, y: ty * T, sx: w[0] * T, sy: w[1] * T, sort: ty * T + T });
        }
      }
    }
    this.walls = walls;
  }
}

// Tile-sheet hang cells with the baked-in void colour keyed out.
const hangCache = new Map();
function hangCell(c) {
  const k = c[0] + ',' + c[1];
  let cv = hangCache.get(k);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = 16; cv.height = 32;
  const g = cv.getContext('2d');
  g.drawImage(Assets.tiles, c[0] * 16, c[1] * 16, 16, 32, 0, 0, 16, 32);
  try {
    const d = g.getImageData(0, 0, 16, 32);
    const p = d.data;
    const vr = p[0], vg = p[1], vb = p[2];
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - vr) + Math.abs(p[i + 1] - vg) + Math.abs(p[i + 2] - vb) < 30) p[i + 3] = 0;
    g.putImageData(d, 0, 0);
  } catch (e) { /* tainted canvas: draw as is */ }
  hangCache.set(k, cv);
  return cv;
}
