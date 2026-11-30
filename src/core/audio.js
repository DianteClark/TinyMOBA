// Tiny synthesized sound effects (no audio files). Handles the iPhone rules:
// audio only starts after a user gesture, and the context gets suspended
// after calls/app switches, so we resume it whenever we can.

let ctx = null;
let master = null;
let noiseBuf = null;
let enabled = true;
let volume = 0.6;
const last = new Map();

export function initAudio() {
  const unlock = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // a silent blip fully unlocks iOS output
    try {
      const o = ctx.createOscillator(); const gg = ctx.createGain(); gg.gain.value = 0;
      o.connect(gg); gg.connect(master); o.start(); o.stop(ctx.currentTime + 0.01);
    } catch (e) { /* ignore */ }
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) ctx.resume().catch(() => {}); });
  window.addEventListener('focus', () => { if (ctx) ctx.resume().catch(() => {}); });
}

export function setSound(on, vol) {
  enabled = on;
  if (vol !== undefined) volume = vol;
  if (master) master.gain.value = enabled ? volume : 0;
}

function tone(freq, dur, type = 'square', vol = 0.15, slide = 0, delay = 0) {
  if (!ctx || !enabled || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.2, freq = 1200, q = 1, delay = 0) {
  if (!ctx || !enabled || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t); s.stop(t + dur + 0.02);
}

// rate-limit so 30 SMG bullets don't become a wall of noise
function gate(key, ms) {
  const now = performance.now();
  if (now - (last.get(key) || 0) < ms) return false;
  last.set(key, now);
  return true;
}

export function sfx(name, opt = {}) {
  if (!ctx || !enabled) return;
  const v = opt.vol ?? 1;
  switch (name) {
    case 'shot': {
      const cls = opt.cls;
      if (!gate('shot' + (opt.mine ? 'm' : ''), opt.mine ? 40 : 90)) return;
      if (cls === 'sniper') { noise(0.25, 0.35 * v, 700, 0.7); tone(180, 0.2, 'sawtooth', 0.08 * v, -120); }
      else if (cls === 'shotgun') { noise(0.2, 0.4 * v, 500, 0.6); }
      else if (cls === 'heavy') { noise(0.06, 0.18 * v, 900, 1); }
      else if (cls === 'melee') { noise(0.1, 0.15 * v, 2400, 2); }
      else if (cls === 'bow' || cls === 'crossbow') { tone(520, 0.08, 'triangle', 0.1 * v, -300); }
      else if (cls === 'throw' || cls === 'launcher') { tone(220, 0.15, 'square', 0.08 * v, -100); noise(0.1, 0.12 * v, 600); }
      else { noise(0.07, 0.22 * v, 1500, 1); tone(300, 0.05, 'square', 0.05 * v, -150); }
      break;
    }
    case 'hit': if (gate('hit', 50)) { tone(opt.crit ? 900 : 600, 0.05, 'square', 0.06 * v, -200); } break;
    case 'hurt': if (gate('hurt', 120)) { tone(200, 0.12, 'sawtooth', 0.1 * v, -80); } break;
    case 'boom': if (gate('boom', 60)) { noise(0.45, 0.45 * v, 220, 0.5); tone(90, 0.35, 'sine', 0.25 * v, -40); } break;
    case 'reload': tone(700, 0.04, 'square', 0.05, 0); tone(900, 0.05, 'square', 0.05, 0, 0.12); break;
    case 'reloaded': tone(1200, 0.05, 'square', 0.05); break;
    case 'dry': if (gate('dry', 200)) tone(1600, 0.03, 'square', 0.04); break;
    case 'swap': tone(500, 0.05, 'triangle', 0.08, 300); break;
    case 'perfect': tone(880, 0.08, 'square', 0.08); tone(1320, 0.12, 'square', 0.08, 0, 0.08); break;
    case 'coin': if (gate('coin', 60)) { tone(1320, 0.05, 'square', 0.05); tone(1760, 0.08, 'square', 0.05, 0, 0.05); } break;
    case 'level': [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'square', 0.07, 0, i * 0.08)); break;
    case 'evolve': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'square', 0.08, 0, i * 0.07)); break;
    case 'death': tone(400, 0.5, 'sawtooth', 0.12, -300); break;
    case 'possess': tone(300, 0.3, 'triangle', 0.12, 500); noise(0.2, 0.1, 3000, 2); break;
    case 'convert': tone(600, 0.12, 'triangle', 0.08, 200); break;
    case 'fall': tone(600, 0.6, 'sine', 0.12, -520); break;
    case 'fruit': tone(800, 0.06, 'triangle', 0.08, 400); break;
    case 'dodge': noise(0.12, 0.12, 3000, 1.5); break;
    case 'skill': tone(240, 0.15, 'sawtooth', 0.1, 120); break;
    case 'quake': noise(0.5, 0.4, 120, 0.5); break;
    case 'zap': if (gate('zap', 80)) { noise(0.12, 0.15, 4000, 3); } break;
    case 'tower': if (gate('tower', 150)) { tone(160, 0.2, 'square', 0.08, -60); } break;
    case 'alarm': tone(660, 0.12, 'square', 0.07); tone(660, 0.12, 'square', 0.07, 0, 0.2); break;
    case 'ui': tone(880, 0.04, 'square', 0.05); break;
    case 'uiback': tone(500, 0.05, 'square', 0.05); break;
    case 'buy': tone(988, 0.06, 'square', 0.06); tone(1318, 0.1, 'square', 0.06, 0, 0.06); break;
    case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'square', 0.08, 0, i * 0.12)); break;
    case 'lose': [392, 349, 311, 261].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, 0, i * 0.16)); break;
    default: break;
  }
}
