// Online play over WebRTC (PeerJS), host-authoritative.
//
//   host  : runs the real simulation (with bots filling empty slots), reads
//           guests' inputs, and broadcasts compact snapshots ~12x a second.
//   guest : sends its input, renders snapshots with interpolation, and plays
//           the host's event stream for effects and sound.
//
// Invite codes are 5 characters; the PeerJS public broker introduces peers,
// then traffic goes phone-to-phone.

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PREFIX = 'tinymoba-v1-';
const SNAP_EVERY = 3; // ticks (30/3 = 10 snapshots/s) plus events every tick batch

let peerLib = null;
export async function loadPeer() {
  if (window.Peer) return window.Peer;
  if (!peerLib) {
    peerLib = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/peerjs.min.js';
      s.onload = () => res(window.Peer);
      s.onerror = () => { peerLib = null; rej(new Error('Could not reach the matchmaking service. Check your connection.')); };
      document.head.appendChild(s);
    });
  }
  return peerLib;
}

export function makeCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

const R1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- snapshot encoding
const CREATURE_KEYS = ['kind', 'team', 'role', 'tier', 'r', 'hp', 'maxHp', 'state', 'facing', 'moving', 'rider', 'downT', 'z', 'burrowT', 'shellT', 'frozenT', 'burnT', 'poison', 'wetT', 'chillT', 'shockT', 'hurtT', 'windT', 'skillCd', 'fallT', 'leapT', 'siege', 'converted', 'speed', 'passive', 'fly', 'element', 'hitH', 'invulnT', 'tele', 'pending', 'skillDir', 'breach'];
const PROJ_KEYS = ['team', 'vx', 'vy', 'kind', 'strip', 'sprite', 'z', 'age', 'minion', 'big', 'owner', 'ownerUnit'];
const ZONE_KEYS = ['kind', 'team', 'r', 'life'];
const ITEM_KEYS = ['kind', 'ready', 'fruit', 'open', 'progress', 'respawn', 'rare', 'room'];
const STRUCT_KEYS = ['team', 'hp', 'maxHp', 'dead', 'frame', 'target', 'shielded', 'hurtT', 'room', 'inner', 'r', 'lane', 'hitH'];
const RANGER_SKIP = new Set(['input', 'cmds', 'assist', 'bot', 'ox', 'oy']);

function pick(e, keys) {
  const o = { id: e.id, type: e.type, x: R1(e.x), y: R1(e.y) };
  for (const k of keys) {
    const v = e[k];
    if (v === undefined || v === null || v === 0 || v === false) continue;
    o[k] = typeof v === 'number' ? R1(v) : v;
  }
  return o;
}

export function encodeSnapshot(game, events) {
  const ents = [];
  for (const e of game.ents.values()) {
    if (e.type === 'ranger') {
      const o = {};
      for (const k in e) if (!RANGER_SKIP.has(k)) o[k] = typeof e[k] === 'number' ? R1(e[k]) : e[k];
      ents.push(o);
    } else if (e.type === 'creature') ents.push(pick(e, CREATURE_KEYS));
    else if (e.type === 'proj') ents.push(pick(e, PROJ_KEYS));
    else if (e.type === 'zone') ents.push(pick(e, ZONE_KEYS));
    else if (e.type === 'item') ents.push(pick(e, ITEM_KEYS));
    else if (e.type === 'tower' || e.type === 'core') ents.push(pick(e, STRUCT_KEYS));
  }
  return {
    t: 'snap', time: R1(game.time), score: game.score, overtime: game.overtime, shiftWarn: game.shiftWarn, teamBuff: game.teamBuff,
    over: game.over, winner: game.winner, ents, ev: events,
  };
}

export function applySnapshot(game, s) {
  game.time = s.time;
  game.score = s.score;
  game.overtime = s.overtime;
  game.shiftWarn = s.shiftWarn;
  game.teamBuff = s.teamBuff;
  const seen = new Set();
  for (const o of s.ents) {
    seen.add(o.id);
    let e = game.ents.get(o.id);
    if (!e) {
      e = { ...o, ox: o.x, oy: o.y };
      game.ents.set(o.id, e);
      if (e.type === 'proj') game.projs.push(e);
      else if (e.type === 'zone') game.zones.push(e);
      else if (e.type === 'item') game.items.push(e);
      else { game.units.push(e); if (e.type === 'creature') game.creatures.push(e); if (e.type === 'ranger') game.rangers.push(e); }
      continue;
    }
    e.ox = e.x; e.oy = e.y;
    // clear transient flags the host omitted (zeros are omitted to save bytes)
    if (e.type !== 'ranger') for (const k in e) if (!(k in o) && k !== 'ox' && k !== 'oy' && typeof e[k] !== 'object') e[k] = typeof e[k] === 'number' ? 0 : typeof e[k] === 'boolean' ? false : e[k];
    Object.assign(e, o);
  }
  for (const id of [...game.ents.keys()]) if (!seen.has(id)) game.ents.delete(id);
  game.units = game.units.filter((e) => game.ents.has(e.id));
  game.creatures = game.creatures.filter((e) => game.ents.has(e.id));
  game.rangers = game.rangers.filter((e) => game.ents.has(e.id));
  game.projs = game.projs.filter((e) => game.ents.has(e.id));
  game.zones = game.zones.filter((e) => game.ents.has(e.id));
  game.items = game.items.filter((e) => game.ents.has(e.id));
  for (const ev of s.ev || []) {
    // keep the guest's map in step with the host's
    if (ev.t === 'shift' && ev.rooms) {
      for (const r of ev.rooms) game.map.reshapeRoom(game.map.rooms[r.id], r.biome, r.seed);
    }
    if (ev.t === 'towerdown') {
      const T = 16;
      const tx = Math.floor(ev.x / T), ty = Math.floor((ev.y - 8) / T);
      game.map.tiles[game.map.idx(tx, ty)] = 1;
      game.map.version++;
    }
    game.events.push(ev);
  }
  if (s.over && !game.over) { game.over = true; game.winner = s.winner; }
}

// ---------------------------------------------------------------- host
export class NetHost {
  constructor(Peer, code, handlers) {
    this.code = code;
    this.handlers = handlers;
    this.conns = new Map(); // peerId -> { conn, info, slot }
    this.peer = new Peer(PREFIX + code, { debug: 0 });
    this.peer.on('open', () => handlers.onOpen && handlers.onOpen());
    this.peer.on('error', (e) => handlers.onError && handlers.onError(e));
    this.peer.on('connection', (conn) => this.accept(conn));
    this.tick = 0;
    this.evBuf = [];
    this.game = null;
  }

  accept(conn) {
    conn.on('open', () => {
      if (this.conns.size >= 5 || this.game) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      this.conns.set(conn.peer, { conn, info: null, slot: null });
    });
    conn.on('data', (m) => this.onData(conn, m));
    conn.on('close', () => this.drop(conn.peer));
    conn.on('error', () => this.drop(conn.peer));
  }

  drop(id) {
    const c = this.conns.get(id);
    if (!c) return;
    this.conns.delete(id);
    this.handlers.onLeave && this.handlers.onLeave(c);
    if (this.game && c.rangerId) {
      // a bot takes over a dropped player's ranger
      const r = this.game.ents.get(c.rangerId);
      if (r) {
        r.human = false; r.netPeer = null;
        r.input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
        r.bot = { difficulty: 'veteran', personality: r.lane === 'jungle' ? 'roamer' : 'pusher' };
        this.handlers.onBotTakeover && this.handlers.onBotTakeover(r);
      }
    }
  }

  onData(conn, m) {
    const c = this.conns.get(conn.peer);
    if (!c) return;
    if (m.t === 'hello') { c.info = m.info; this.handlers.onJoin && this.handlers.onJoin(c); return; }
    if (!this.game) return;
    const r = c.rangerId ? this.game.ents.get(c.rangerId) : null;
    if (!r) return;
    if (m.t === 'in') {
      const prev = r.input || {};
      const i = m.i;
      r.input = { ...i, tap: i.tap || prev.tap, skill: i.skill || prev.skill, swap: i.swap || prev.swap, reload: i.reload || prev.reload, ult: i.ult || prev.ult, eject: i.eject || prev.eject, recall: i.recall || prev.recall, ability: i.ability || prev.ability };
    }
    if (m.t === 'cmd') r.cmds.push(m.cmd);
  }

  broadcast(msg) { for (const c of this.conns.values()) if (c.conn.open) c.conn.send(msg); }

  lobby(state) { this.broadcast({ t: 'lobby', state }); }

  start(cfgWire, game) {
    this.game = game;
    for (const c of this.conns.values()) {
      const r = game.rangers.find((x) => x.netPeer === c.conn.peer);
      c.rangerId = r ? r.id : null;
      c.conn.send({ t: 'start', cfg: cfgWire, me: c.rangerId });
    }
  }

  // called by Match after every simulation step
  afterStep(game) {
    for (const ev of game.events) this.evBuf.push(ev);
    this.tick++;
    if (this.tick % SNAP_EVERY === 0 || game.over) {
      const snap = encodeSnapshot(game, this.evBuf);
      this.evBuf = [];
      this.broadcast(snap);
    }
  }

  close() { try { this.peer.destroy(); } catch (e) { /* ok */ } }
}

// ---------------------------------------------------------------- guest
export class NetGuest {
  constructor(Peer, code, info, handlers) {
    this.handlers = handlers;
    this.info = info;
    this.peer = new Peer(undefined, { debug: 0 });
    this.game = null;
    this.lastSnapAt = 0;
    this.snapGap = 100;
    this.sendAcc = 0;
    this.pending = null;
    this.peer.on('open', () => {
      this.conn = this.peer.connect(PREFIX + code, { reliable: true });
      const timer = setTimeout(() => handlers.onError && handlers.onError(new Error('No game found with that code')), 9000);
      this.conn.on('open', () => { clearTimeout(timer); this.conn.send({ t: 'hello', info }); handlers.onConnected && handlers.onConnected(); });
      this.conn.on('data', (m) => this.onData(m));
      this.conn.on('close', () => handlers.onClose && handlers.onClose());
      this.conn.on('error', (e) => handlers.onError && handlers.onError(e));
    });
    this.peer.on('error', (e) => handlers.onError && handlers.onError(e));
  }

  onData(m) {
    if (m.t === 'full') { this.handlers.onError && this.handlers.onError(new Error('That game is full or already started')); return; }
    if (m.t === 'lobby') { this.handlers.onLobby && this.handlers.onLobby(m.state); return; }
    if (m.t === 'start') { this.handlers.onStart && this.handlers.onStart(m.cfg, m.me); return; }
    if (m.t === 'snap' && this.game) {
      const now = performance.now();
      if (this.lastSnapAt) this.snapGap = this.snapGap * 0.8 + (now - this.lastSnapAt) * 0.2;
      this.lastSnapAt = now;
      applySnapshot(this.game, m);
    }
  }

  sendInput(i) {
    if (!this.conn || !this.conn.open) return;
    const edge = i.tap || i.skill || i.swap || i.reload || i.ult || i.eject || i.recall || i.ability;
    const now = performance.now();
    const sig = [Math.round(i.mx * 20), Math.round(i.my * 20), Math.round(i.ax * 20), Math.round(i.ay * 20), i.fire ? 1 : 0].join();
    // send on change, on any button edge, or as a 4Hz keep-alive
    if (edge || sig !== this.lastSig || now - (this.lastSend || 0) > 250) {
      this.lastSig = sig;
      this.lastSend = now;
      this.conn.send({ t: 'in', i: { mx: R1(i.mx), my: R1(i.my), ax: R1(i.ax), ay: R1(i.ay), fire: i.fire, tap: i.tap, skill: i.skill, swap: i.swap, reload: i.reload, ult: i.ult, eject: i.eject, recall: i.recall, ability: i.ability } });
    }
  }

  sendCommand(cmd) { if (this.conn && this.conn.open) this.conn.send({ t: 'cmd', cmd }); }

  // render-time smoothing between snapshots
  interpolate(world) {
    const a = this.lastSnapAt ? Math.min(1.25, (performance.now() - this.lastSnapAt) / Math.max(40, this.snapGap)) : 1;
    world.alpha = Math.min(1, a);
  }

  close() { try { this.peer.destroy(); } catch (e) { /* ok */ } }
}
