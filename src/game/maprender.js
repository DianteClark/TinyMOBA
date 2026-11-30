// Pre-renders the static ground of every room into one big canvas and
// produces the y-sorted wall sprites the main renderer interleaves with units.

import { BIOMES, LIQUIDS, BRIDGE } from '../data/biomes.js';
import { Assets, drawTile } from '../core/assets.js';
import { T, RW, RH, VOID, FLOOR, WALL, RIM, PIT, LIQUID, BRIDGE as BR, GATE } from './map.js';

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
    this.drawBridges();
    this.collectWalls();
    this.builtVersion = this.map.version;
  }

  ensure() { if (this.builtVersion !== this.map.version) this.rebuild(); }

  drawRoom(r) {
    const g = this.g, m = this.map;
    const b = BIOMES[r.biome];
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
      const skip = new Set(r.marks.filter((k) => k.ch === 'X' || k.ch === 'K').map((k) => k.tx + ',' + k.ty));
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
