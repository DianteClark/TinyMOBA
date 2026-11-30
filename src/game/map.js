// World map: a 5x3 grid of rooms floating over the void, joined by bridges.
//
//   (0,0) corner   (1,0) outer   (2,0) middle   (3,0) outer   (4,0) corner     <- top lane
//   (0,1) BLUE base (1,1) jungle (2,1) boss     (3,1) jungle  (4,1) RED base
//   (0,2) corner   (1,2) outer   (2,2) middle   (3,2) outer   (4,2) corner     <- bottom lane

import { BIOMES, BIOME_IDS, LIQUIDS } from '../data/biomes.js';
import { TEMPLATES, mirrorX, mirrorY } from './rooms.js';
import { RNG } from './rng.js';

export const T = 16;
export const RW = 22;
export const RH = 14;
export const GAP = 4;
export const GX = 5;
export const GY = 3;
export const MAP_W = GX * RW + (GX - 1) * GAP;
export const MAP_H = GY * RH + (GY - 1) * GAP;

export const VOID = 0, FLOOR = 1, WALL = 2, RIM = 3, PIT = 4, LIQUID = 5, BRIDGE = 6, GATE = 7;

// Which rooms connect (door pairs). 'gate' doors only let their team through.
const LINKS = [
  // top lane
  [[0, 1], [0, 0]], [[0, 0], [1, 0]], [[1, 0], [2, 0]], [[2, 0], [3, 0]], [[3, 0], [4, 0]], [[4, 0], [4, 1]],
  // bottom lane
  [[0, 1], [0, 2]], [[0, 2], [1, 2]], [[1, 2], [2, 2]], [[2, 2], [3, 2]], [[3, 2], [4, 2]], [[4, 2], [4, 1]],
  // jungle
  [[1, 1], [1, 0]], [[1, 1], [1, 2]], [[3, 1], [3, 0]], [[3, 1], [3, 2]],
  [[1, 1], [2, 1]], [[2, 1], [3, 1]], [[2, 1], [2, 0]], [[2, 1], [2, 2]],
  // team gates base <-> own jungle
  [[0, 1], [1, 1], 'blue'], [[4, 1], [3, 1], 'red'],
];

export const LANE_ROOMS = {
  top: [[0, 1], [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1]],
  bot: [[0, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [4, 1]],
};

export function roomRole(gx, gy) {
  if (gy === 1) return gx === 0 || gx === 4 ? 'base' : gx === 2 ? 'boss' : 'jungle';
  if (gx === 0 || gx === 4) return 'corner';
  if (gx === 2) return 'middle';
  return 'outer';
}

export class GameMap {
  constructor(seed, biomeChoice) {
    this.rng = new RNG(seed);
    this.w = MAP_W;
    this.h = MAP_H;
    this.tiles = new Uint8Array(this.w * this.h);
    this.var = new Uint8Array(this.w * this.h);
    this.roomOf = new Int16Array(this.w * this.h).fill(-1);
    this.gateTeam = new Uint8Array(this.w * this.h); // 1 blue, 2 red
    this.trap = new Uint8Array(this.w * this.h);     // 0 none, else trap index+1
    this.rooms = [];
    this.bridges = [];
    this.props = [];
    this.traps = [];
    this.version = 0;
    this.biomeChoice = biomeChoice || null;
    this.build();
  }

  idx(x, y) { return y * this.w + x; }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? VOID : this.tiles[y * this.w + x]; }
  roomAtTile(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const r = this.roomOf[y * this.w + x];
    return r >= 0 ? this.rooms[r] : null;
  }
  roomAt(px, py) { return this.roomAtTile(Math.floor(px / T), Math.floor(py / T)); }
  room(gx, gy) { return this.rooms[gy * GX + gx]; }

  pickBiomes() {
    // mirrored pairs share a biome so both sides are equal
    const ids = this.rng.shuffle(BIOME_IDS.slice());
    const b = {};
    let i = 0;
    const take = () => ids[i++ % ids.length];
    const base = this.biomeChoice || 'forest';
    b['0,1'] = b['4,1'] = base;
    for (const [a, c] of [[[0, 0], [4, 0]], [[1, 0], [3, 0]], [[0, 2], [4, 2]], [[1, 2], [3, 2]], [[1, 1], [3, 1]]]) {
      const id = take();
      b[a.join()] = b[c.join()] = id;
    }
    b['2,0'] = take(); b['2,2'] = take(); b['2,1'] = take();
    return b;
  }

  build() {
    const biomes = this.pickBiomes();
    for (let gy = 0; gy < GY; gy++) {
      for (let gx = 0; gx < GX; gx++) {
        const room = {
          id: gy * GX + gx, gx, gy,
          x0: gx * (RW + GAP), y0: gy * (RH + GAP), w: RW, h: RH,
          role: roomRole(gx, gy),
          biome: biomes[gx + ',' + gy],
          team: gx < 2 ? 'blue' : gx > 2 ? 'red' : null,
          lane: gy === 0 ? 'top' : gy === 2 ? 'bot' : null,
          doors: {}, marks: [], layoutSeed: this.rng.int(1e9), templateIndex: 0,
        };
        if (room.role === 'base' || room.role === 'jungle' || room.role === 'boss') room.lane = null;
        this.rooms.push(room);
      }
    }
    for (const [a, b, gate] of LINKS) {
      const ra = this.room(a[0], a[1]);
      const rb = this.room(b[0], b[1]);
      const dir = b[0] > a[0] ? 'e' : b[0] < a[0] ? 'w' : b[1] > a[1] ? 's' : 'n';
      const opp = { e: 'w', w: 'e', n: 's', s: 'n' }[dir];
      ra.doors[dir] = { to: rb.id, gate: gate || null };
      rb.doors[opp] = { to: ra.id, gate: gate || null };
    }
    // choose templates (mirrored pairs share a choice)
    const choice = {};
    for (const r of this.rooms) {
      const key = [Math.min(r.gx, 4 - r.gx), r.gy === 1 ? 1 : 0, r.role].join();
      if (choice[key] === undefined) choice[key] = this.rng.int(TEMPLATES[r.role].length);
      r.templateIndex = choice[key];
    }
    for (const r of this.rooms) this.carveRoom(r);
    for (const [a, b, gate] of LINKS) this.carveBridge(this.room(a[0], a[1]), this.room(b[0], b[1]), gate);
    this.version++;
  }

  templateFor(r) {
    let rows = TEMPLATES[r.role][r.templateIndex % TEMPLATES[r.role].length];
    if (r.gx > 2) rows = mirrorX(rows);
    if (r.gy === 2) rows = mirrorY(rows);
    return rows;
  }

  // (Re)build one room's tiles, marks and props from its template + biome.
  carveRoom(r) {
    const rng = new RNG(r.layoutSeed);
    const biome = BIOMES[r.biome];
    r.liquid = biome.liquid;
    r.marks = [];
    this.props = this.props.filter((p) => p.room !== r.id);
    this.traps = this.traps.filter((t) => t.room !== r.id);
    const rows = this.templateFor(r);
    for (let y = 0; y < RH; y++) {
      for (let x = 0; x < RW; x++) {
        const tx = r.x0 + x, ty = r.y0 + y;
        const i = this.idx(tx, ty);
        this.roomOf[i] = r.id;
        this.gateTeam[i] = 0;
        this.trap[i] = 0;
        this.var[i] = rng.int(256);
        const edge = x === 0 || y === 0 || x === RW - 1 || y === RH - 1;
        if (edge) {
          const corner = (x === 0 || x === RW - 1) && (y === 0 || y === RH - 1);
          this.tiles[i] = corner ? RIM : WALL;
          continue;
        }
        const ch = rows[y - 1][x - 1];
        let t = FLOOR;
        if (ch === '#') t = WALL;
        else if (ch === 'P') t = PIT;
        else if (ch === '~') t = LIQUID;
        else if (ch === 'r') t = RIM;
        this.tiles[i] = t;
        const cx = tx * T + T / 2, cy = ty * T + T / 2;
        if (ch === 'T') { this.trap[i] = 1; this.traps.push({ room: r.id, x: tx, y: ty, kind: this.trapKind(r), phase: (x + y) % 3 }); }
        if ('KXSMcB*Co'.includes(ch)) r.marks.push({ ch, x: cx, y: cy, tx, ty });
      }
    }
    // doors: carve openings in the ring and clear a landing inside
    for (const d of ['n', 's', 'e', 'w']) {
      const door = r.doors[d];
      if (!door) continue;
      const cells = d === 'n' ? [[10, 0], [11, 0]] : d === 's' ? [[10, RH - 1], [11, RH - 1]]
        : d === 'w' ? [[0, 6], [0, 7]] : [[RW - 1, 6], [RW - 1, 7]];
      for (const [x, y] of cells) {
        const i = this.idx(r.x0 + x, r.y0 + y);
        this.tiles[i] = door.gate ? GATE : RIM;
        if (door.gate) this.gateTeam[i] = door.gate === 'blue' ? 1 : 2;
        // landing
        for (let k = 1; k <= 2; k++) {
          for (const off of [-1, 0, 1]) {
            let lx = x, ly = y;
            if (d === 'n') { ly = y + k; lx = x + (off > 0 ? 0 : off); }
            if (d === 's') { ly = y - k; lx = x + (off > 0 ? 0 : off); }
            if (d === 'w') { lx = x + k; ly = y + (off > 0 ? 0 : off); }
            if (d === 'e') { lx = x - k; ly = y + (off > 0 ? 0 : off); }
            const li = this.idx(r.x0 + lx, r.y0 + ly);
            if (lx > 0 && ly > 0 && lx < RW - 1 && ly < RH - 1) { this.tiles[li] = FLOOR; this.trap[li] = 0; }
          }
        }
      }
      // neighbours of the door in the ring become rim so the opening reads clearly
      const rimCells = d === 'n' ? [[9, 0], [12, 0]] : d === 's' ? [[9, RH - 1], [12, RH - 1]]
        : d === 'w' ? [[0, 5], [0, 8]] : [[RW - 1, 5], [RW - 1, 8]];
      for (const [x, y] of rimCells) this.tiles[this.idx(r.x0 + x, r.y0 + y)] = RIM;
    }
    // sprinkle rim stones along the ring like the kit's sample rooms
    for (let x = 2; x < RW - 2; x += 1) {
      for (const y of [0, RH - 1]) {
        const i = this.idx(r.x0 + x, r.y0 + y);
        if (this.tiles[i] === WALL && rng.next() < 0.18) this.tiles[i] = RIM;
      }
    }
    for (let y = 2; y < RH - 2; y++) {
      for (const x of [0, RW - 1]) {
        const i = this.idx(r.x0 + x, r.y0 + y);
        if (this.tiles[i] === WALL && rng.next() < 0.18) this.tiles[i] = RIM;
      }
    }
    // props from 'o' marks
    for (const m of r.marks) {
      if (m.ch !== 'o') continue;
      const p = biome.props[rng.int(biome.props.length)];
      const [, , w, h] = p.r;
      this.props.push({ room: r.id, x: m.x, y: m.y + 6, rect: p.r, r: Math.max(5, Math.min(14, w * 0.32)), tall: h });
    }
    r.marks = r.marks.filter((m) => m.ch !== 'o');
    // remember the room-local anchors the sim needs
    r.tower = r.marks.find((m) => m.ch === 'K') || null;
    const xs = r.marks.filter((m) => m.ch === 'X');
    r.core = xs.length ? { x: xs.reduce((s, m) => s + m.x, 0) / xs.length, y: xs.reduce((s, m) => s + m.y, 0) / xs.length } : null;
    const ss = r.marks.filter((m) => m.ch === 'S');
    r.spawn = ss.length ? { x: ss.reduce((s, m) => s + m.x, 0) / ss.length, y: ss.reduce((s, m) => s + m.y, 0) / ss.length, r: 22 } : null;
    r.machine = r.marks.find((m) => m.ch === 'M') || null;
    r.camps = r.marks.filter((m) => m.ch === 'c');
    const bs = r.marks.filter((m) => m.ch === 'B');
    r.bossSpawn = bs.length ? { x: bs.reduce((s, m) => s + m.x, 0) / bs.length, y: bs.reduce((s, m) => s + m.y, 0) / bs.length } : null;
    r.bushes = r.marks.filter((m) => m.ch === '*');
    r.chests = r.marks.filter((m) => m.ch === 'C');
    if (r.core) { // the core and tower footprints are solid
      for (const m of xs) this.tiles[this.idx(m.tx, m.ty)] = WALL;
    }
    this.version++;
  }

  trapKind(r) {
    const hz = BIOMES[r.biome].hazards;
    const vents = hz.filter((h) => h.endsWith('vent'));
    if (hz.includes('spikes') && (!vents.length || (r.layoutSeed & 1))) return 'spikes';
    return vents[0] || 'spikes';
  }

  carveBridge(a, b, gate) {
    const horiz = a.gy === b.gy;
    if (horiz) {
      const left = a.gx < b.gx ? a : b;
      const x0 = left.x0 + RW, x1 = x0 + GAP - 1;
      for (let x = x0; x <= x1; x++) {
        for (const y of [left.y0 + 6, left.y0 + 7]) {
          const i = this.idx(x, y);
          this.tiles[i] = gate ? GATE : BRIDGE;
          if (gate) this.gateTeam[i] = gate === 'blue' ? 1 : 2;
        }
      }
      this.bridges.push({ horiz: true, x0, x1, y: left.y0 + 6, gate });
    } else {
      const top = a.gy < b.gy ? a : b;
      const y0 = top.y0 + RH, y1 = y0 + GAP - 1;
      for (let y = y0; y <= y1; y++) {
        for (const x of [top.x0 + 10, top.x0 + 11]) {
          const i = this.idx(x, y);
          this.tiles[i] = gate ? GATE : BRIDGE;
          if (gate) this.gateTeam[i] = gate === 'blue' ? 1 : 2;
        }
      }
      this.bridges.push({ horiz: false, x: top.x0 + 10, y0, y1, gate });
    }
  }

  // Swap a room to a new biome + layout (used by biome shifts).
  reshapeRoom(r, biome, seed) {
    r.biome = biome;
    r.layoutSeed = seed;
    r.templateIndex = seed % TEMPLATES[r.role].length;
    this.carveRoom(r);
    for (const [a, b, gate] of LINKS) {
      const ra = this.room(a[0], a[1]), rb = this.room(b[0], b[1]);
      if (ra === r || rb === r) this.carveBridge(ra, rb, gate);
    }
    this.bridges = dedupeBridges(this.bridges);
    this.version++;
  }

  // ---------- queries ----------
  isSolidFor(tx, ty, team, opts) {
    const t = this.get(tx, ty);
    if (t === WALL) return true;
    if (t === GATE) {
      const g = this.gateTeam[this.idx(tx, ty)];
      return !opts?.ghost && g !== (team === 'blue' ? 1 : team === 'red' ? 2 : 0);
    }
    if (t === VOID || t === PIT) return !(opts && (opts.fly || opts.knock));
    return false;
  }

  isFallTile(tx, ty) {
    const t = this.get(tx, ty);
    return t === VOID || t === PIT;
  }

  liquidAt(px, py) {
    const tx = Math.floor(px / T), ty = Math.floor(py / T);
    if (this.get(tx, ty) !== LIQUID) return null;
    const r = this.roomAtTile(tx, ty);
    return r ? r.liquid : null;
  }

  // Line of sight across tiles (walls block; void doesn't).
  los(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 6);
    for (let i = 1; i < steps; i++) {
      const x = x0 + (dx * i) / steps, y = y0 + (dy * i) / steps;
      if (this.get(Math.floor(x / T), Math.floor(y / T)) === WALL) return false;
    }
    return true;
  }

  liquidInfo(kind) { return LIQUIDS[kind]; }
}

function dedupeBridges(list) {
  const seen = new Set();
  return list.filter((b) => {
    const k = b.horiz ? `h${b.x0},${b.y}` : `v${b.x},${b.y0}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
