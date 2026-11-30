// Tiny Ranger: one arena island floating over the void.

import { BIOMES, LIQUIDS, DECOR } from '../data/biomes.js';
import { DECO } from '../data/deco_frames.js';
import { ARENAS, arenaRows } from './arenas.js';
import { RNG } from './rng.js';

export const T = 16;
export const PAD = 3; // void margin around the island (room for its hanging underside)

export const VOID = 0, FLOOR = 1, WALL = 2, RIM = 3, PIT = 4, LIQUID = 5, BRIDGE = 6, GATE = 7;

export class GameMap {
  constructor(seed, arenaId) {
    this.rng = new RNG(seed);
    this.arena = ARENAS.find((a) => a.id === arenaId) || ARENAS[0];
    this.rows = arenaRows(this.arena);
    const rw = this.rows[0].length + 2, rh = this.rows.length + 2;
    this.w = rw + PAD * 2;
    this.h = rh + PAD * 2 + 3;
    this.tiles = new Uint8Array(this.w * this.h);
    this.var = new Uint8Array(this.w * this.h);
    this.roomOf = new Int16Array(this.w * this.h).fill(-1);
    this.gateTeam = new Uint8Array(this.w * this.h);
    this.trap = new Uint8Array(this.w * this.h);     // 0 none, else trap index+1
    this.block = new Uint8Array(this.w * this.h);    // 1 tile holds a solid prop (nav avoids it)
    this.propAt = new Map();                         // tile index -> blocking prop
    this.rooms = [{
      id: 0, gx: 0, gy: 0, x0: PAD, y0: PAD, w: rw, h: rh, role: 'arena', biome: this.arena.biome,
      team: null, lane: null, doors: {}, marks: [], layoutSeed: this.rng.int(1e9), templateIndex: 0,
    }];
    this.bridges = [];
    this.props = [];
    this.traps = [];
    this.version = 0;
    this.carveRoom(this.rooms[0]);
    this.version++;
  }

  idx(x, y) { return y * this.w + x; }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? VOID : this.tiles[y * this.w + x]; }
  roomAtTile(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const r = this.roomOf[y * this.w + x];
    return r >= 0 ? this.rooms[r] : null;
  }
  roomAt(px, py) { return this.roomAtTile(Math.floor(px / T), Math.floor(py / T)); }
  get room0() { return this.rooms[0]; }
  room() { return this.rooms[0]; } // single-arena map: every grid lookup is the arena
  // world-space bounds of the playable floor
  get bounds() { const r = this.rooms[0]; return { x0: (r.x0 + 1) * T, y0: (r.y0 + 1) * T, x1: (r.x0 + r.w - 1) * T, y1: (r.y0 + r.h - 1) * T }; }

  templateFor() { return this.rows; }

  // (Re)build one room's tiles, marks and props from its template + biome.
  carveRoom(r) {
    const rng = new RNG(r.layoutSeed);
    const biome = BIOMES[r.biome];
    r.liquid = biome.liquid;
    r.marks = [];
    this.props = this.props.filter((p) => p.room !== r.id);
    for (const [k, p] of this.propAt) if (p.room === r.id) this.propAt.delete(k);
    this.traps = this.traps.filter((t) => t.room !== r.id);
    const rows = this.templateFor(r);
    const RW = r.w, RH = r.h;
    for (let y = 0; y < RH; y++) {
      for (let x = 0; x < RW; x++) {
        const tx = r.x0 + x, ty = r.y0 + y;
        const i = this.idx(tx, ty);
        this.roomOf[i] = r.id;
        this.gateTeam[i] = 0;
        this.trap[i] = 0;
        this.block[i] = 0;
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
        if ('S*oLF'.includes(ch)) r.marks.push({ ch, x: cx, y: cy, tx, ty });
      }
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
    // props from 'o' marks: half from the tile sheet, half from the biome's deco set
    const dec = DECOR[r.biome];
    for (const m of r.marks) {
      if (m.ch === 'o') {
        const pool = dec ? dec.props.filter((g) => DECO.groups[g]) : [];
        if (pool.length && rng.next() < 0.55) {
          const list = DECO.groups[pool[rng.int(pool.length)]];
          const key = list[rng.int(list.length)];
          const [, , w, h] = DECO.frames[key];
          this.addProp(r, { x: m.x, y: m.y + 6, deco: key, w, tall: h, r: Math.max(5, Math.min(13, w * 0.3)), flip: rng.next() < 0.5, sway: /^(palm|kelp|pine|snowpine|coral|bluebush)/.test(key) });
        } else {
          const p = biome.props[rng.int(biome.props.length)];
          const [, , w, h] = p.r;
          this.addProp(r, { x: m.x, y: m.y + 6, rect: p.r, w, tall: h, r: Math.max(5, Math.min(14, w * 0.32)) });
        }
      } else if (m.ch === 'L' && dec) {
        const fr = DECO.anims[dec.light];
        const [, , w, h] = DECO.frames[fr[0]];
        this.addProp(r, { x: m.x, y: m.y + 6, anim: dec.light, w, tall: h, r: 5, glow: dec.glow, phase: rng.next() * 3 });
      } else if (m.ch === 'F') {
        const fr = DECO.anims.campfire;
        const [, , w, h] = DECO.frames[fr[0]];
        this.addProp(r, { x: m.x, y: m.y + 4, anim: 'campfire', w, tall: h, r: 8, glow: '255,170,80', phase: rng.next() * 3, big: true });
      }
    }
    // break up the perimeter: the odd tree / rock / crystal rising out of the wall line
    if (dec) {
      const tall = dec.props.flatMap((gname) => DECO.groups[gname] || []).filter((k) => DECO.frames[k][2] <= 34 && DECO.frames[k][3] >= 20);
      if (tall.length) {
        let last = -9;
        for (let x = 2; x < RW - 2; x++) {
          const tx = r.x0 + x, ty = r.y0;
          if (this.get(tx, ty) !== WALL || x - last < 4 || rng.next() > 0.22) continue;
          const key = tall[rng.int(tall.length)];
          const [, , w, h] = DECO.frames[key];
          this.addProp(r, { x: tx * T + T / 2, y: ty * T + T + 2, deco: key, w, tall: h, r: 0, solid: false, flip: rng.next() < 0.5, sway: /^(palm|kelp|pine|snowpine|coral|bluebush)/.test(key) });
          last = x;
        }
        for (const x of [0, RW - 1]) {
          let lastY = -9;
          for (let y = 2; y < RH - 2; y++) {
            const tx = r.x0 + x, ty = r.y0 + y;
            if (this.get(tx, ty) !== WALL || y - lastY < 4 || rng.next() > 0.18) continue;
            const key = tall[rng.int(tall.length)];
            const [, , w, h] = DECO.frames[key];
            this.addProp(r, { x: tx * T + T / 2, y: ty * T + T + 2, deco: key, w, tall: h, r: 0, solid: false, flip: rng.next() < 0.5 });
            lastY = y;
          }
        }
      }
    }
    r.marks = r.marks.filter((m) => m.ch !== 'o' && m.ch !== 'L' && m.ch !== 'F');
    // spawn points and health bushes the sim needs
    r.spawns = r.marks.filter((m) => m.ch === 'S').map((m) => ({ x: m.x, y: m.y }));
    r.bushes = r.marks.filter((m) => m.ch === '*');
    r.chests = [];
    r.camps = [];
    this.version++;
  }

  addProp(r, p) {
    p.room = r.id;
    p.solid = p.solid !== false;
    this.props.push(p);
    if (p.solid && p.r >= 5) {
      const tx = Math.floor(p.x / T), ty = Math.floor((p.y - 2) / T);
      if (this.get(tx, ty) === FLOOR) { this.block[this.idx(tx, ty)] = 1; this.propAt.set(this.idx(tx, ty), p); }
    }
  }

  trapKind(r) {
    const hz = BIOMES[r.biome].hazards;
    const vents = hz.filter((h) => h.endsWith('vent'));
    if (hz.includes('spikes') && (!vents.length || (r.layoutSeed & 1))) return 'spikes';
    return vents[0] || 'spikes';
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
