// App shell: owns the canvas loop, controls, profile, menus and matches.

import { View } from './core/view.js';
import { Controls } from './core/input.js';
import { initAudio, setSound, sfx, playMusic, ambience } from './core/audio.js';
import { Assets } from './core/assets.js';
import { buildWeaponCatalog } from './data/weapons.js';
import { RANGER_IDS, RANGERS } from './data/rangers.js';
import { ARENAS, ARENA_IDS } from './game/arenas.js';
import { loadProfile, saveProfile } from './core/storage.js';
import { Match } from './match.js';
import { pickBotLoadout, pickBotKit, PERSONALITIES } from './game/bot.js';
import { RNG } from './game/rng.js';
import { Menus } from './ui/menus.js';
import { Shop } from './ui/shop.js';
import { setTeamPalette } from './ui/palette.js';
import { applyMatch, checkAchievements } from './core/progress.js';
import { OnlineUI } from './ui/online.js';

export class App {
  constructor() {
    this.weapons = buildWeaponCatalog(Assets.keys);
    this.profile = loadProfile(this.weapons.starters);
    this.controls = new Controls(View.canvas);
    this.controls.onButton = (id) => this.onButton(id);
    this.controls.leftHanded = !!this.profile.settings.leftHanded;
    this.controls.relayout();
    setTeamPalette(this.profile.settings.palette || 'standard');
    initAudio();
    setSound(this.profile.settings.sound, this.profile.settings.volume, this.profile.settings.music, this.profile.settings.voice);
    this.match = null;
    this.last = performance.now();
    this.menus = new Menus(this);
    this.shop = new Shop(this);
    this.onlineUI = new OnlineUI(this);
    this.onlineMenu = () => this.onlineUI.menu();
    this.bgMatch = null;
    this.wakeLock = null;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        // auto-pause offline matches when the app is backgrounded
        if (this.match && !this.match.cfg.net && !this.match.paused) this.menus.pause();
      } else if (this.match) { this.keepAwake(true); if (this.match.cfg.remote && this.match.cfg.net.checkAlive) this.match.cfg.net.checkAlive(); }
    });
    requestAnimationFrame((t) => this.loop(t));
  }

  save() { saveProfile(this.profile); }

  loop(t) {
    const raw = Math.max(0, (t - this.last) / 1000);
    const dt = Math.min(0.1, raw);
    this.last = t;
    this.trackPerf(raw);
    try {
      if (this.match) this.match.frame(dt);
      else if (this.bgMatch) this.bgMatch.frame(dt);
      if (this.shop.open) this.shop.refresh();
    } catch (e) {
      console.error(e);
      this.showError(e);
    }
    requestAnimationFrame((tt) => this.loop(tt));
  }

  // Frame-time tracking: FPS readout, auto graphics, and the playtest report.
  trackPerf(dt) {
    const P = this.perf || (this.perf = { buf: new Float32Array(240), i: 0, n: 0, slow: 0, forcedLow: false, err: null });
    if (!this.match || dt <= 0 || dt > 0.5) return;
    P.buf[P.i] = dt; P.i = (P.i + 1) % P.buf.length; P.n = Math.min(P.n + 1, P.buf.length);
    const mode = this.profile.settings.graphics || 'auto';
    if (mode === 'auto' && !P.forcedLow) {
      P.slow = dt > 1 / 42 ? P.slow + dt : Math.max(0, P.slow - dt * 0.5);
      if (P.slow > 3) { P.forcedLow = true; this.menus.toast('Graphics set to LOW for smoother play'); }
    }
  }

  get lowGfx() {
    const mode = this.profile.settings.graphics || 'auto';
    return mode === 'low' || (mode === 'auto' && this.perf && this.perf.forcedLow);
  }

  fpsStats() {
    const P = this.perf;
    if (!P || !P.n) return { avg: 0, low: 0 };
    const a = Array.from(P.buf.slice(0, P.n)).sort((x, y) => x - y);
    const med = a[Math.floor(a.length / 2)];
    return { avg: Math.round(1 / med), low: Math.round(1 / a[Math.min(a.length - 1, Math.floor(a.length * 0.95))]) };
  }

  debugReport() {
    const f = this.fpsStats();
    const st = this.profile.stats;
    return JSON.stringify({
      v: window.TM_VERSION, ua: navigator.userAgent, screen: [View.cssW, View.cssH, View.dpr], safe: View.safe,
      standalone: !!(window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches),
      fps: f, graphics: this.profile.settings.graphics || 'auto', autoLow: !!(this.perf && this.perf.forcedLow),
      matches: st.matches, wins: st.wins, lastError: this.perf && this.perf.err, time: new Date().toISOString(),
    });
  }

  showError(e) {
    if (this.perf) this.perf.err = String(e && e.stack ? e.stack.slice(0, 400) : e);
    if (this.errShown) return;
    this.errShown = true;
    const d = document.createElement('div');
    d.className = 'err';
    d.textContent = 'Something broke: ' + (e && e.message ? e.message : e);
    document.getElementById('ui').appendChild(d);
  }

  onButton(id) {
    if (!this.match) return;
    if (id === 'shop') this.shop.toggle();
  }

  // Build a full player list for a vs-bots match.
  botName(rng, used) {
    const names = ['Pip', 'Mossy', 'Bolt', 'Cinder', 'Juno', 'Rook', 'Tango', 'Skip', 'Nibs', 'Dusty', 'Kiwi', 'Hex', 'Pebble', 'Moxie', 'Zap', 'Fern', 'Rusty', 'Echo', 'Biscuit', 'Nova', 'Sprocket', 'Tiko', 'Gus', 'Lumen'];
    let n;
    do { n = rng.pick(names); } while (used.has(n));
    used.add(n);
    return n;
  }

  buildBotMatch(opts = {}) {
    const rng = new RNG((Math.random() * 1e9) | 0);
    const p = this.profile;
    const L = p.loadout;
    const diff = opts.difficulty || p.settings.difficulty;
    const size = opts.size || p.settings.teamSize || 4;
    const players = [];
    const used = new Set([p.name]);
    players.push({ slot: 0, team: 'blue', human: true, skin: (p.skins || {})[L.ranger] || 'classic', ranger: L.ranger, loadout: [L.primary, L.secondary], kit: { attach: L.attach, element: L.element, behavior: L.behavior, body: L.body, summons: L.summons }, name: p.name || 'You' });
    const persList = Object.keys(PERSONALITIES);
    const tmp = { weapons: this.weapons };
    const addBot = (team, d) => {
      const pers = rng.pick(persList);
      players.push({ slot: players.length, team, name: this.botName(rng, used), ranger: rng.pick(RANGER_IDS), bot: { difficulty: d, personality: pers }, personality: pers, loadout: pickBotLoadout(tmp, pers, rng), kit: pickBotKit(pers, rng) });
    };
    for (let i = 0; i < size - 1; i++) addBot('blue', opts.allyDifficulty || diff);
    for (let i = 0; i < size; i++) addBot('red', diff);
    let arena = opts.arena || p.settings.arena;
    if (!arena || arena === 'random') arena = rng.pick(ARENA_IDS);
    const seed = (Math.random() * 1e9) | 0;
    return { seed, weapons: this.weapons, players, arena, scoreLimit: size >= 4 ? 50 : size === 3 ? 40 : size === 2 ? 25 : 15 };
  }

  buildModeMatch() { return this.buildBotMatch({}); }

  // Keep the screen on during matches (Screen Wake Lock, iOS 16.4+).
  async keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => { this.wakeLock = null; });
      } else if (!on && this.wakeLock) { await this.wakeLock.release(); this.wakeLock = null; }
    } catch (e) { this.wakeLock = null; }
  }

  startMatch(cfg) {
    this.keepAwake(true);
    playMusic('music_match');
    setTimeout(() => sfx('vo', { line: 'fight' }), 600);
    this.stopBackground();
    this.controls.enabled = true;
    this.controls.releaseAll();
    this.match = new Match(this, cfg);
    this.menus.hide();
    if (!this.profile.seenTutorial && !cfg.noTips && !cfg.tutorial) this.menus.showTips();
    if (cfg.tutorial) { this.profile.seenTutorial = true; this.save(); }
    return this.match;
  }

  onMatchEnd(match) {
    this.keepAwake(false);
    if (match.tutDown) View.canvas.removeEventListener('pointerdown', match.tutDown, true);
    const game = match.game;
    const me = match.me();
    this.controls.enabled = false;
    this.shop.close();
    const won = me && game.winner === me.team;
    playMusic(null);
    ambience(null);
    sfx(won ? 'win' : 'lose');
    const p = this.profile;
    let stars = 0;
    if (me) {
      stars = (won ? 4 : 2) + Math.min(4, Math.floor(me.stats.kills / 4)) + Math.min(2, me.stats.summons);
      if (match.cfg.online) stars += 1;
      p.stars += stars;
      p.stats.matches++;
      if (won) p.stats.wins++;
      p.stats.kills += me.stats.kills;
      p.stats.deaths += me.stats.deaths;
      p.stats.summons += me.stats.summons;
    }
    const summary = applyMatch(p, me, won, game, !!match.cfg.online);
    if (me) {
      if (won) { p.winsBy = p.winsBy || {}; p.winsBy[me.ranger] = (p.winsBy[me.ranger] || 0) + 1; p.winsOn = p.winsOn || {}; p.winsOn[game.map.arena.id] = (p.winsOn[game.map.arena.id] || 0) + 1; }
      const myScore = game.score[me.team], theirScore = game.score[me.team === 'blue' ? 'red' : 'blue'];
      summary.ach = checkAchievements(p, { st: me.stats, won, game, mode: game.mode, online: !!match.cfg.online, allDaily: summary.allDaily, myScore, theirScore, called: me.called || [], comeback: !!match.comeback });
      for (const x of summary.ach) stars += x.stars;
    }
    if (me) { stars += summary.dailyStars; p.stars += summary.dailyStars; }
    this.save();
    this.menus.results(game, me, won, stars, !!match.cfg.online, summary);
    if (match.cfg.net) { match.cfg.net.close(); this.onlineUI.net = null; }
    this.match = null;
  }

  // the first match is a guided one against easy bots
  startTutorial() {
    const cfg = this.buildBotMatch({ difficulty: 'rookie', allyDifficulty: 'ranger' });
    cfg.tutorial = true; cfg.noTips = true;
    return this.startMatch(cfg);
  }

  quitMatch() {
    if (this.match && this.match.tutDown) View.canvas.removeEventListener('pointerdown', this.match.tutDown, true);
    ambience(null);
    this.keepAwake(false);
    if (this.match && this.match.cfg.net) this.match.cfg.net.close();
    this.match = null;
    this.controls.enabled = false;
    this.shop.close();
    this.menus.title();
  }

  // A bot-only match runs behind the title screen as a living backdrop.
  startBackground() {
    if (this.bgMatch) return;
    const cfg = this.buildBotMatch({ difficulty: 'veteran' });
    cfg.players[0].human = false;
    cfg.players[0].bot = { difficulty: 'veteran', personality: 'slayer' };
    cfg.players[0].loadout = pickBotLoadout({ weapons: this.weapons }, 'slayer', new RNG(5));
    cfg.players[0].kit = pickBotKit('slayer', new RNG(5));
    this.bgMatch = new Match(this, cfg);
    this.bgMatch.meId = null;
    this.bgMatch.hud.announce = [];
    this.bgMatch.hud.draw = () => {};
    this.bgMatch.speed = 1;
    // fast-forward a little so the backdrop has action in it
    for (let i = 0; i < 30 * 35; i++) { for (const e of this.bgMatch.game.ents.values()) { e.ox = e.x; e.oy = e.y; } for (const b of this.bgMatch.brains) b.update(1 / 30); this.bgMatch.game.step(1 / 30); this.bgMatch.game.events.length = 0; }
    const g = this.bgMatch.game;
    let t = 0;
    const origFrame = this.bgMatch.frame.bind(this.bgMatch);
    this.bgMatch.frame = (dt) => {
      t += dt;
      // slow camera drift around the arena
      const b = g.map.bounds;
      const focus = { x: (b.x0 + b.x1) / 2 + Math.cos(t * 0.12) * (b.x1 - b.x0) * 0.28, y: (b.y0 + b.y1) / 2 + Math.sin(t * 0.09) * (b.y1 - b.y0) * 0.25 };
      g.rangers[0].human = false;
      this.bgMatch.meId = null;
      const save = this.bgMatch.world.follow.bind(this.bgMatch.world);
      this.bgMatch.world.follow = (d) => save(d * 0.25, focus);
      origFrame(dt);
      this.bgMatch.world.follow = save;
    };
  }

  stopBackground() { this.bgMatch = null; }
}

export { PERSONALITIES };
