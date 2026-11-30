// Sound: Kenney sample library (MP3, since iOS Safari can't decode Ogg),
// with separate SFX / music / announcer buses. Handles the iPhone rules:
// audio only starts after a user gesture, and the context gets suspended
// after calls or app switches, so we resume whenever we can.

const SAMPLES = [
  'pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'heavy', 'bow', 'melee', 'lob', 'towershot',
  'hit1', 'hit2', 'crit', 'hurt', 'hurt2', 'boom', 'boom2', 'zap', 'quake', 'shatter', 'bite',
  'reload', 'reloaded', 'dry', 'swap', 'perfect', 'overheat',
  'dodge', 'skill', 'possess', 'convert', 'eject', 'fall', 'death', 'level', 'evolve', 'coin', 'fruit', 'chest', 'respawn', 'tower_down', 'alarm', 'shift',
  'ui_click', 'ui_select', 'ui_back', 'ui_buy', 'ui_error', 'ui_open', 'ui_close',
  'vo_fight', 'vo_begin', 'vo_win', 'vo_lose', 'vo_sudden', 'vo_multi', 'vo_combo', 'vo_flawless',
  'jingle_win', 'jingle_lose',
];
const MUSIC = ['music_menu', 'music_match', 'music_late'];

let ctx = null;
let master = null, sfxBus = null, musicBus = null, voiceBus = null;
const buffers = new Map();
const loading = new Map();
const last = new Map();
let settings = { sound: true, volume: 0.7, music: 0.45, voice: true };
let music = { name: null, src: null, gain: null };
let wantMusic = null;

export function initAudio() {
  const unlock = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.connect(master);
      voiceBus = ctx.createGain(); voiceBus.connect(master);
      applyVolumes();
      preload();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // a silent blip fully unlocks iOS output
    try {
      const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + 0.01);
    } catch (e) { /* ignore */ }
    if (wantMusic && music.name !== wantMusic) playMusic(wantMusic);
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });
  window.addEventListener('focus', () => { if (ctx) ctx.resume().catch(() => {}); });
}

function applyVolumes() {
  if (!master) return;
  master.gain.value = settings.sound ? 1 : 0;
  sfxBus.gain.value = settings.volume;
  musicBus.gain.value = settings.music;
  voiceBus.gain.value = settings.voice ? Math.min(1, settings.volume * 1.2) : 0;
}

export function setSound(on, vol, musicVol, voice) {
  settings.sound = on;
  if (vol !== undefined) settings.volume = vol;
  if (musicVol !== undefined) settings.music = musicVol;
  if (voice !== undefined) settings.voice = voice;
  applyVolumes();
}

function load(name) {
  if (buffers.has(name)) return Promise.resolve(buffers.get(name));
  if (loading.has(name)) return loading.get(name);
  const v = window.TM_VERSION || '';
  const p = fetch(`audio/${name}.mp3?${v}`).then((r) => r.arrayBuffer()).then((ab) => new Promise((res, rej) => {
    // callback form works on older iOS too
    ctx.decodeAudioData(ab, res, rej);
  })).then((buf) => { buffers.set(name, buf); return buf; }).catch(() => null);
  loading.set(name, p);
  return p;
}

function preload() {
  // sounds first (small), music after
  let i = 0;
  const next = () => {
    if (i >= SAMPLES.length) { for (const m of MUSIC) load(m); return; }
    const batch = SAMPLES.slice(i, i + 6);
    i += 6;
    Promise.all(batch.map(load)).then(next);
  };
  next();
}

function play(name, { vol = 1, rate = 1, bus = 'sfx', jitter = 0 } = {}) {
  if (!ctx || !settings.sound || ctx.state !== 'running') return;
  const buf = buffers.get(name);
  if (!buf) { load(name); return; }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate * (jitter ? 1 + (Math.random() - 0.5) * jitter : 1);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g);
  g.connect(bus === 'voice' ? voiceBus : bus === 'music' ? musicBus : sfxBus);
  src.start();
}

// Crossfade to a looping track (null stops music).
export function playMusic(name) {
  wantMusic = name;
  if (!ctx || ctx.state !== 'running') return;
  if (music.name === name) return;
  const old = music;
  if (old.src) {
    const t = ctx.currentTime;
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + 0.8);
    try { old.src.stop(t + 0.85); } catch (e) { /* ok */ }
  }
  music = { name, src: null, gain: null };
  if (!name) return;
  load(name).then((buf) => {
    if (!buf || wantMusic !== name || music.name !== name) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // trim MP3 encoder padding so the loop doesn't click
    src.loopStart = Math.min(0.03, buf.duration * 0.01);
    src.loopEnd = Math.max(src.loopStart + 0.5, buf.duration - 0.03);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    src.connect(g); g.connect(musicBus);
    src.start(0, src.loopStart);
    music.src = src; music.gain = g;
  });
}

// rate-limit so 30 SMG bullets don't become a wall of noise
function gate(key, ms) {
  const now = performance.now();
  if (now - (last.get(key) || 0) < ms) return false;
  last.set(key, now);
  return true;
}

const SHOT = { pistol: 'pistol', smg: 'smg', rifle: 'rifle', shotgun: 'shotgun', sniper: 'sniper', heavy: 'heavy', bow: 'bow', crossbow: 'bow', melee: 'melee', throw: 'lob', launcher: 'lob', harpoon: 'bow' };

export function sfx(name, opt = {}) {
  if (!ctx || !settings.sound) return;
  const v = opt.vol ?? 1;
  switch (name) {
    case 'shot': {
      const s = SHOT[opt.cls] || 'pistol';
      if (!gate('shot' + s + (opt.mine ? 'm' : ''), opt.mine ? (s === 'smg' || s === 'heavy' ? 55 : 30) : 90)) return;
      play(s, { vol: 0.55 * v, jitter: 0.12 });
      break;
    }
    case 'hit': if (gate('hit', 45)) play(opt.crit ? 'crit' : Math.random() < 0.5 ? 'hit1' : 'hit2', { vol: (opt.crit ? 0.5 : 0.45) * v, jitter: 0.2 }); break;
    case 'hurt': if (gate('hurt', 140)) play(Math.random() < 0.5 ? 'hurt' : 'hurt2', { vol: 0.6, jitter: 0.1 }); break;
    case 'boom': if (gate('boom', 70)) play(v > 0.6 ? 'boom2' : 'boom', { vol: 0.8 * v, jitter: 0.15 }); break;
    case 'reload': play('reload', { vol: 0.55 }); break;
    case 'reloaded': play('reloaded', { vol: 0.5 }); break;
    case 'dry': if (gate('dry', 250)) play('dry', { vol: 0.4 }); break;
    case 'swap': play('swap', { vol: 0.5 }); break;
    case 'perfect': play('perfect', { vol: 0.6 }); break;
    case 'overheat': play('overheat', { vol: 0.6 }); break;
    case 'coin': if (gate('coin', 70)) play('coin', { vol: 0.35, jitter: 0.08 }); break;
    case 'chest': play('chest', { vol: 0.6 }); break;
    case 'level': play('level', { vol: 0.6 }); break;
    case 'evolve': play('evolve', { vol: 0.7 }); break;
    case 'death': play('death', { vol: 0.7 }); break;
    case 'possess': play('possess', { vol: 0.7 }); break;
    case 'convert': play('convert', { vol: 0.5 }); break;
    case 'eject': play('eject', { vol: 0.5 }); break;
    case 'fall': if (gate('fall', 200)) play('fall', { vol: 0.6 * v }); break;
    case 'fruit': play('fruit', { vol: 0.6 }); break;
    case 'dodge': play('dodge', { vol: 0.5, jitter: 0.1 }); break;
    case 'skill': if (gate('skill', 120)) play('skill', { vol: 0.5 * v, jitter: 0.1 }); break;
    case 'quake': if (gate('quake', 150)) play('quake', { vol: 0.8 * v }); break;
    case 'zap': if (gate('zap', 90)) play('zap', { vol: 0.4, jitter: 0.15 }); break;
    case 'shatter': play('shatter', { vol: 0.5 }); break;
    case 'bite': if (gate('bite', 120)) play('bite', { vol: 0.35 * v, jitter: 0.2 }); break;
    case 'tower': if (gate('tower', 150)) play('towershot', { vol: 0.45 * v, rate: 0.8 }); break;
    case 'tower_down': play('tower_down', { vol: 0.9 }); break;
    case 'respawn': play('respawn', { vol: 0.5 }); break;
    case 'alarm': play('alarm', { vol: 0.6 }); break;
    case 'shift': play('shift', { vol: 0.7 }); break;
    case 'ui': play('ui_click', { vol: 0.5 }); break;
    case 'uiselect': play('ui_select', { vol: 0.5 }); break;
    case 'uiback': play('ui_back', { vol: 0.5 }); break;
    case 'buy': play('ui_buy', { vol: 0.6 }); break;
    case 'error': play('ui_error', { vol: 0.5 }); break;
    case 'open': play('ui_open', { vol: 0.5 }); break;
    case 'close': play('ui_close', { vol: 0.5 }); break;
    case 'win': play('jingle_win', { vol: 0.8, bus: 'music' }); setTimeout(() => play('vo_win', { bus: 'voice' }), 700); break;
    case 'lose': play('jingle_lose', { vol: 0.8, bus: 'music' }); setTimeout(() => play('vo_lose', { bus: 'voice' }), 700); break;
    case 'vo': play('vo_' + opt.line, { bus: 'voice' }); break;
    case 'lob': if (gate('lob', 80)) play('lob', { vol: 0.6 * v, jitter: 0.1 }); break;
    // each creature skill gets its own voice from the sample library
    case 'cskill': {
      if (!gate('cskill' + opt.k, 120)) return;
      const S = { charge: ['dodge', 0.6, 0.8], slam: ['quake', 1.1, 0.8], beam: ['zap', 0.55, 0.7], spit: ['lob', 0.8, 0.7], leap: ['dodge', 0.8, 0.7], volley: ['shotgun', 1.35, 0.5], shell: ['shatter', 1.6, 0.5], burrow: ['fall', 1.5, 0.6] }[opt.k] || ['skill', 1, 0.5];
      play(S[0], { vol: S[2] * v, rate: S[1], jitter: 0.05 });
      break;
    }
    case 'lockon': if (gate('lockon', 1500)) play('towershot', { vol: 0.5, rate: 1.9 }); break;
    case 'danger': if (gate('danger', 9000)) play('alarm', { vol: 0.7 }); break;
    default: break;
  }
}

// ---------------------------------------------------------------- ambience
// Two synthesized loops under the music: a biome bed (wind, rumble, surf)
// and a fire crackle that swells near torches, campfires and lava.
const BEDS = {
  wind: { type: 'lowpass', f: 520, q: 0.7, g: 0.09 },
  rumble: { type: 'lowpass', f: 140, q: 1.2, g: 0.22 },
  surf: { type: 'bandpass', f: 700, q: 0.6, g: 0.07 },
  air: { type: 'lowpass', f: 320, q: 0.7, g: 0.035 },
};
let amb = null;
function noiseBuffer(sparse) {
  const len = ctx.sampleRate * 2;
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    if (sparse) d[i] = Math.random() < 0.0022 ? (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6) : d[i - 1] * 0.6 || 0;
    else { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
  }
  return b;
}
function loopThrough(buf, filter) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(filter); filter.connect(g); g.connect(sfxBus);
  src.start();
  return g;
}
export function ambience(kind, fire = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (!amb) {
    const bedF = ctx.createBiquadFilter();
    const crF = ctx.createBiquadFilter(); crF.type = 'highpass'; crF.frequency.value = 1200;
    amb = { kind: null, bedF, bed: loopThrough(noiseBuffer(false), bedF), crackle: loopThrough(noiseBuffer(true), crF) };
  }
  const t = ctx.currentTime;
  const spec = BEDS[kind];
  if (kind !== amb.kind && spec) { amb.bedF.type = spec.type; amb.bedF.frequency.setTargetAtTime(spec.f, t, 0.5); amb.bedF.Q.value = spec.q; }
  amb.kind = kind;
  amb.bed.gain.setTargetAtTime(spec ? spec.g : 0, t, 0.8);
  amb.crackle.gain.setTargetAtTime(Math.max(0, Math.min(1, fire)) * 0.35, t, 0.3);
}
