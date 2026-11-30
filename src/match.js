// A running match: fixed-step simulation, rendering with interpolation,
// local input, bots, effects, sound and the HUD.

import { Game, TICK } from './game/game.js';
import { BotBrain } from './game/bot.js';
import { WorldView } from './ui/world.js';
import { FX } from './ui/fx.js';
import { HUD } from './ui/hud.js';
import { View, viewArt } from './core/view.js';
import { sfx, playMusic, ambience } from './core/audio.js';

export class Match {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.game = cfg.game || new Game(cfg);
    this.fx = new FX();
    this.world = new WorldView(this.game, this.fx);
    this.hud = new HUD(app.controls);
    if (cfg.remote) this.hud.netGuest = cfg.net;
    this.meId = cfg.meId ?? this.game.rangers.find((r) => r.human)?.id ?? null;
    this.brains = [];
    if (!cfg.remote) {
      for (const r of this.game.rangers) if (r.bot) this.brains.push(new BotBrain(this.game, r, r.bot.difficulty, r.bot.personality));
    }
    this.acc = 0;
    this.paused = false;
    this.ended = false;
    this.speed = cfg.speed || 1;
    const me = this.me();
    if (me) this.world.follow(0, me, true);
    this.hud.say('DEFEND YOUR TINY HOUSE', '#ffc83a', 3, 'Destroy the enemy core to win');
  }

  me() { return this.meId ? this.game.ents.get(this.meId) : null; }

  // screen point -> unit aim vector from my unit
  worldAim = (cx, cy) => {
    const me = this.me();
    if (!me) return { x: 1, y: 0 };
    const v = viewArt();
    const wx = this.world.cam.x - v.w / 2 + cx / View.scale;
    const wy = this.world.cam.y - v.h / 2 + cy / View.scale;
    const u = this.game.rangerUnit(me);
    const dx = wx - u.x, dy = wy - (u.y - 8), d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  };

  frame(dt) {
    const game = this.game;
    const me = this.me();
    // gather local input once per frame
    if (me && !this.paused) {
      const inp = this.app.controls.read(this.worldAim);
      if (this.cfg.remote) this.cfg.net.sendInput(inp);
      else {
        // keep edge presses until a sim step consumes them
        const prev = me.input || {};
        me.input = { ...inp, tap: inp.tap || prev.tap, skill: inp.skill || prev.skill, swap: inp.swap || prev.swap, reload: inp.reload || prev.reload, ult: inp.ult || prev.ult, eject: inp.eject || prev.eject, recall: inp.recall || prev.recall, ability: inp.ability || prev.ability };
      }
    } else this.app.controls.read();

    if (!this.cfg.remote && !this.paused) {
      if (this.fx.hitstop > 0 && !this.cfg.net) { this.fx.hitstop -= dt; } else { this.fx.hitstop = 0; this.acc += Math.min(0.1, dt) * this.speed; }
      while (this.acc >= TICK) {
        this.acc -= TICK;
        for (const e of game.ents.values()) { e.ox = e.x; e.oy = e.y; }
        for (const b of this.brains) b.update(TICK);
        game.step(TICK);
        if (this.cfg.net) this.cfg.net.afterStep(game);
        this.drainEvents();
        if (game.over) break;
      }
      this.world.alpha = this.acc / TICK;
    } else if (this.cfg.remote) {
      this.cfg.net.interpolate(this.world);
      this.drainEvents();
    }
    this.ambT = (this.ambT || 0) - dt;
    if (this.ambT <= 0 && me && this.app.match === this) {
      this.ambT = 0.25;
      const u = game.rangerUnit(me);
      const room = game.map.roomAt(u.x, u.y);
      const b = room ? room.biome : null;
      const bed = !b ? 'wind' : b === 'volcano' ? 'rumble' : b === 'reef' ? 'surf' : ['snow', 'crystal', 'dunes', 'canyon'].includes(b) ? 'wind' : 'air';
      let fire = 0;
      for (const p of game.map.props) {
        if (!p.glow) continue;
        const d = Math.hypot(p.x - u.x, p.y - u.y);
        if (d < 110) fire = Math.max(fire, (1 - d / 110) * (p.big ? 1 : 0.6));
      }
      ambience(game.over ? null : bed, game.over ? 0 : fire);
    }
    if (!this.lateMusic && game.time > 600) { this.lateMusic = true; if (this.app.match === this) playMusic('music_late'); }
    this.fx.update(dt);
    this.world.me = me;
    const focus = me ? game.rangerUnit(me) : game.rangers[0];
    if (focus) this.world.follow(dt, me && me.dead ? { x: me.x, y: me.y } : this.lerped(focus));
    this.world.render(dt);
    this.hud.draw(game, me, this.world, dt);
    if (game.over && !this.ended) {
      this.ended = true;
      setTimeout(() => this.app.onMatchEnd(this), 2200);
    }
  }

  lerped(u) {
    const [x, y] = this.world.pos(u);
    return { x, y };
  }

  drainEvents() {
    const game = this.game;
    const me = this.me();
    const myId = me ? me.id : -1;
    const myBody = me ? me.body : -1;
    for (const ev of game.events) {
      this.fx.onEvent(ev, game, myId);
      this.hud.onEvent(ev, game, me);
      this.sound(ev, myId, myBody, me);
    }
    game.events.length = 0;
  }

  sound(ev, myId, myBody, me) {
    const near = (x, y) => {
      if (!me) return 1;
      const d = Math.hypot(x - me.x, y - me.y);
      return d > 260 ? 0 : 1 - d / 300;
    };
    switch (ev.t) {
      case 'overheat': if (ev.id === myId) sfx('overheat'); break;
      case 'eject': if (ev.id === myId) sfx('eject'); break;
      case 'respawn': if (ev.id === myId) sfx('respawn'); break;
      case 'recalled': if (ev.id === myId) sfx('respawn'); break;
      case 'towerdown': sfx('tower_down'); break;
      case 'shift': sfx('shift'); break;
      case 'bite': if (near(ev.x, ev.y) > 0.3) sfx('bite', { vol: near(ev.x, ev.y) }); break;
      case 'react': if (ev.txt === 'SHATTER' || ev.txt === 'FROZEN') sfx('shatter'); else if (ev.txt === 'ZAP') sfx('zap'); else if (ev.txt === 'BOOM') sfx('boom', { vol: 0.8 }); break;
      case 'coredown': sfx('tower_down'); break;
      case 'shot': { const v = ev.id === myId ? 1 : near(ev.x, ev.y) * 0.5; if (v > 0.05) sfx('shot', { cls: ev.cls, vol: v, mine: ev.id === myId }); break; }
      case 'dmg': if (ev.id === myId || ev.id === myBody) sfx('hurt'); else if (near(ev.x, ev.y) > 0.4) sfx('hit', { crit: ev.crit, vol: 0.6 }); break;
      case 'boom': { const v = near(ev.x, ev.y); if (v > 0.05) sfx('boom', { vol: v }); break; }
      case 'reload': if (ev.id === myId) sfx('reload'); break;
      case 'reloaded': if (ev.id === myId) sfx('reloaded'); break;
      case 'dry': if (ev.id === myId) sfx('dry'); break;
      case 'swap': if (ev.id === myId) sfx('swap'); break;
      case 'perfect': if (ev.id === myId) sfx('perfect'); break;
      case 'gold': if (ev.id === myId) sfx('coin'); break;
      case 'level': if (ev.id === myId) sfx('level'); break;
      case 'evolve': if (ev.id === myId) sfx('evolve'); break;
      case 'death':
        if (ev.id === myId) sfx('death');
        if (ev.by === myId) {
          const now = this.game.time;
          this.killTimes = (this.killTimes || []).filter((t) => now - t < 10);
          this.killTimes.push(now);
          if (this.killTimes.length >= 2) sfx('vo', { line: this.killTimes.length >= 3 ? 'multi' : 'combo' });
        }
        break;
      case 'possess': if (ev.id === myId) sfx('possess'); break;
      case 'active': { const v = ev.id === myId ? 1 : near(ev.x, ev.y) * 0.7; if (v > 0.05) sfx(ev.kind === 'purple' ? 'dodge' : ev.kind === 'grey' ? 'shatter' : ev.kind === 'green' ? 'fruit' : ev.kind === 'yellow' ? 'zap' : ev.kind === 'blu' ? 'skill' : 'lob', { vol: v }); break; }
      case 'tele': if (near(ev.x, ev.y) > 0.25) sfx('skill', { vol: 0.5, rate: 0.7 }); break;
      case 'breach': sfx('alarm'); break;
      case 'convert': if (ev.by === myId) sfx('convert'); break;
      case 'fall': if (near(ev.x, ev.y) > 0.2) sfx('fall'); break;
      case 'fruit': if (ev.id === myId) sfx('fruit'); break;
      case 'dodge': if (ev.id === myId) sfx('dodge'); break;
      case 'skill': if (near(ev.x, ev.y) > 0.3) sfx('skill'); break;
      case 'quake': if (near(ev.x, ev.y) > 0.1) sfx('quake'); break;
      case 'zap': sfx('zap'); break;
      case 'towershot': if (near(ev.x, ev.y) > 0.3) sfx('tower'); break;
      case 'shiftwarn': case 'bossup': sfx('alarm'); break;
      case 'overtime': sfx('alarm'); sfx('vo', { line: 'sudden' }); playMusic('music_late'); break;
      case 'bought': if (ev.id === myId) { sfx('buy'); this.app.shop.onBought(); } break;
      case 'chest': if (ev.id === myId) sfx('coin'); break;
      default: break;
    }
  }
}
