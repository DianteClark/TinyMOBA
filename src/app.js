// App shell: owns the canvas loop, controls, profile, menus and matches.

import { View } from './core/view.js';
import { Controls } from './core/input.js';
import { initAudio, setSound, sfx, playMusic, ambience } from './core/audio.js';
import { Assets } from './core/assets.js';
import { buildWeaponCatalog } from './data/weapons.js';
import { RANGER_IDS } from './data/rangers.js';
import { loadProfile, saveProfile } from './core/storage.js';
import { Match } from './match.js';
import { pickBotLoadout, PERSONALITIES } from './game/bot.js';
import { RNG } from './game/rng.js';
import { Menus } from './ui/menus.js';
import { Shop } from './ui/shop.js';
import { OnlineUI } from './ui/online.js';

export class App {
  constructor() {
    this.weapons = buildWeaponCatalog(Assets.keys);
    this.profile = loadProfile(this.weapons.starters);
    this.controls = new Controls(View.canvas);
    this.controls.onButton = (id) => this.onButton(id);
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
      } else if (this.match) this.keepAwake(true);
    });
    requestAnimationFrame((t) => this.loop(t));
  }

  save() { saveProfile(this.profile); }

  loop(t) {
    const dt = Math.max(0, Math.min(0.1, (t - this.last) / 1000));
    this.last = t;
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

  showError(e) {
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
    const diff = opts.difficulty || p.settings.difficulty;
    const players = [];
    const used = new Set([p.name]);
    const myLane = p.loadout.lane;
    const lanes = ['top', 'bot', 'jungle'];
    const otherLanes = lanes.filter((l) => l !== myLane);
    players.push({ slot: 0, team: 'blue', human: true, ranger: p.loadout.ranger, loadout: [p.loadout.primary, p.loadout.sidearm], squad: p.loadout.squad, lane: myLane, name: p.name || 'You' });
    const persForLane = (lane) => lane === 'jungle' ? rng.pick(['hunter', 'roamer', 'brawler']) : rng.pick(['pusher', 'poke', 'anchor', 'brawler']);
    const allyCount = (opts.size || 3) - 1;
    for (let i = 0; i < allyCount; i++) {
      const lane = otherLanes[i % otherLanes.length];
      const pers = persForLane(lane);
      players.push({ slot: players.length, team: 'blue', name: this.botName(rng, used), ranger: rng.pick(RANGER_IDS), bot: { difficulty: opts.allyDifficulty || diff, personality: pers }, lane, personality: pers, squad: rng.pick(['basic', 'pups', 'goblins', 'vikings']) });
    }
    for (let i = 0; i < (opts.size || 3); i++) {
      const lane = lanes[i % 3];
      const pers = persForLane(lane);
      players.push({ slot: players.length, team: 'red', name: this.botName(rng, used), ranger: rng.pick(RANGER_IDS), bot: { difficulty: diff, personality: pers }, lane, personality: pers, squad: rng.pick(['basic', 'bones', 'finches', 'pumpkin', 'goblins']) });
    }
    const seed = (Math.random() * 1e9) | 0;
    const cfg = { seed, weapons: this.weapons, players, baseBiome: rng.pick(['forest', 'autumn', 'snow', 'jungle']) };
    // bots pick loadouts that fit their personality
    const tmp = { weapons: this.weapons };
    for (const pl of players) if (pl.bot) pl.loadout = pickBotLoadout(tmp, pl.bot.personality, rng);
    return cfg;
  }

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
    if (!this.profile.seenTutorial && !cfg.noTips) this.menus.showTips();
    return this.match;
  }

  onMatchEnd(match) {
    this.keepAwake(false);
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
      stars = (won ? 4 : 2) + Math.min(3, Math.floor(me.stats.kills / 3)) + Math.min(2, Math.floor(me.stats.cs / 25)) + (me.stats.bodies > 0 ? 1 : 0);
      if (match.cfg.online) stars += 1;
      p.stars += stars;
      p.stats.matches++;
      if (won) p.stats.wins++;
      p.stats.kills += me.stats.kills;
      p.stats.bodies += me.stats.bodies;
      this.save();
    }
    this.menus.results(game, me, won, stars, !!match.cfg.online);
    if (match.cfg.net) { match.cfg.net.close(); this.onlineUI.net = null; }
    this.match = null;
  }

  quitMatch() {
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
    cfg.players[0].bot = { difficulty: 'veteran', personality: 'pusher' };
    cfg.players[0].loadout = pickBotLoadout({ weapons: this.weapons }, 'pusher', new RNG(5));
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
      // slow camera drift between rooms
      const rooms = g.map.rooms;
      const idx = Math.floor(t / 9) % rooms.length;
      const r = rooms[[5, 6, 1, 2, 7, 11, 12][idx % 7]];
      const focus = { x: (r.x0 + 11) * 16, y: (r.y0 + 7) * 16 };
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
