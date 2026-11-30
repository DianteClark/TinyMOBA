import { Tutorial } from './ui/tutorial.js';
// A running match: fixed-step simulation, rendering with interpolation,
// local input, bots, effects, sound and the HUD.

import { Game, TICK } from './game/game.js';
import { BotBrain } from './game/bot.js';
import { WorldView } from './ui/world.js';
import { FX } from './ui/fx.js';
import { HUD } from './ui/hud.js';
import { View, viewArt } from './core/view.js';
import { collides } from './game/physics.js';
import { sfx, playMusic, ambience } from './core/audio.js';
import { TEAM_C } from './ui/palette.js';

export class Match {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.game = cfg.game || new Game(cfg);
    this.fx = new FX();
    this.world = new WorldView(this.game, this.fx);
    this.hud = new HUD(app.controls);
    if (cfg.remote) this.hud.netGuest = cfg.net;
    if (cfg.tutorial) {
      this.tutorial = new Tutorial(this);
      const cv = View.canvas;
      this.tutDown = (e) => { const r = cv.getBoundingClientRect(); if (this.tutorial) this.tutorial.tapAt(e.clientX - r.left, e.clientY - r.top); };
      cv.addEventListener('pointerdown', this.tutDown, true);
    }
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
    this.hud.say('TEAM DEATHMATCH', '#ffc83a', 3, `First to ${this.game.scoreLimit} takedowns · ${this.game.map.arena.name}`);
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
      this.lastInput = inp;
      if (this.cfg.remote) this.cfg.net.sendInput(inp);
      else {
        // keep edge presses until a sim step consumes them
        const prev = me.input || {};
        me.input = { ...inp, tap: inp.tap || prev.tap, skill: inp.skill || prev.skill, swap: inp.swap || prev.swap, reload: inp.reload || prev.reload, ult: inp.ult || prev.ult, eject: inp.eject || prev.eject, recall: inp.recall || prev.recall, ability: inp.ability || prev.ability, summon: inp.summon != null ? inp.summon : prev.summon };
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
      this.cfg.net.tick(dt);
      this.cfg.net.interpolate(this.world);
      this.predict(dt, me);
      this.drainEvents();
    }
    if (this.inDanger) {
      this.dangerT -= dt;
      if (this.dangerT <= 0) { this.inDanger = false; if (this.app.match === this && !game.over) playMusic(this.lateMusic ? 'music_late' : 'music_match'); }
    }
    // comeback tracking (for the achievement)
    if (me) { const d = game.score[me.team === 'blue' ? 'red' : 'blue'] - game.score[me.team]; if (d >= 10) this.comeback = true; }
    this.chatCd = Math.max(0, (this.chatCd || 0) - dt);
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
    if (!this.lateMusic && (game.time > game.matchLen - 90 || Math.max(game.score.blue, game.score.red) >= game.scoreLimit - 5)) { this.lateMusic = true; if (this.app.match === this) playMusic('music_late'); }
    if (this.finale) {
      const F = this.finale;
      F.t += dt;
      // a rolling chain of blasts across the house
      if (F.booms < 9 && F.t > F.booms * 0.28) {
        F.booms++;
        this.fx.onEvent({ t: 'boom', x: F.x + (Math.random() - 0.5) * 50, y: F.y + 10 - Math.random() * 40, r: 30 + Math.random() * 20 }, game, -1);
        if (F.booms % 3 === 1) sfx('boom', { vol: 0.8 });
      }
    }
    this.fx.update(this.finale ? dt * 0.45 : dt);
    this.world.me = me;
    const focus = me ? game.rangerUnit(me) : game.rangers[0];
    if (this.finale) this.world.follow(dt * 0.6, { x: this.finale.x, y: this.finale.y + 8 });
    else if (focus) this.world.follow(dt, me && me.dead ? this.deathCamTarget(game, me, dt) : this.lerped(focus));
    if (me && !me.dead) this.hud.deathCam = null;
    this.world.low = this.app.lowGfx;
    this.fpsT = (this.fpsT || 0) - dt;
    if (this.fpsT <= 0) { this.fpsT = 0.5; this.hud.fps = this.app.profile.settings.fps ? this.app.fpsStats() : null; }
    this.world.render(dt);
    this.hud.annOffset = this.tutorial && !this.tutorial.doneAll ? 60 : 0;
    this.hud.draw(game, me, this.world, dt);
    if (this.tutorial && !game.over) { this.tutorial.update(dt); this.tutorial.draw(); }
    if (game.over && !this.ended) {
      this.ended = true;
      // finale: slow-mo on the winning takedown, then the results
      const meNow = this.me();
      const won = meNow && game.winner === meNow.team;
      const last = this.lastKill;
      if (last) this.finale = { t: 0, x: last.x, y: last.y, booms: 99 };
      this.hud.announce = [];
      this.hud.say(won ? 'VICTORY' : 'DEFEAT', won ? '#8ee23a' : '#ff5a6e', 3, `${game.score.blue} - ${game.score.red}`);
      const fallen = !!last;
      setTimeout(() => this.app.onMatchEnd(this), fallen ? 3400 : 2200);
    }
  }

  // death cam: linger on your body, then follow whoever got you (or a teammate)
  deathCamTarget(game, me, dt) {
    const c = this.hud.deathCam || (this.hud.deathCam = { t: 0, by: me.killedBy || null });
    c.t += dt;
    if (c.t < 1.4) { c.name = null; return { x: me.x, y: me.y }; }
    let r = c.by ? game.ents.get(c.by) : null;
    if (!r || r.dead || r.type !== 'ranger') {
      r = game.rangers.find((a) => a.team === me.team && !a.dead && a !== me) || null;
      c.by = r ? r.id : null;
    }
    if (!r) { c.name = null; return { x: me.x, y: me.y }; }
    c.name = r.name; c.color = r.team === 'blue' ? TEAM_C.blue : TEAM_C.red;
    return this.lerped(game.rangerUnit(r));
  }

  lerped(u) {
    const [x, y] = this.world.pos(u); // includes guest prediction for your own unit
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
      if (this.tutorial) this.tutorial.onEvent(ev, myId);
    }
    game.events.length = 0;
  }

  // Guest-side prediction for your own unit: respond to the stick instantly and
  // ease toward the host's position, so movement doesn't feel laggy online.
  predict(dt, me) {
    if (!me || me.dead) { this.world.pred = null; return; }
    const u = this.game.rangerUnit(me);
    const inp = this.lastInput || { mx: 0, my: 0 };
    if (!this.pred || this.pred.id !== u.id) this.pred = { id: u.id, x: u.x, y: u.y };
    const p = this.pred;
    const speed = u === me ? 58 * 1.08 : (u.speed || 50);
    const l = Math.hypot(inp.mx, inp.my);
    if (l > 0.05) {
      const k = Math.min(1, l);
      const nx = p.x + (inp.mx / (l || 1)) * k * speed * dt, ny = p.y + (inp.my / (l || 1)) * k * speed * dt;
      if (!collides(this.game.map, nx, p.y, 5, me.team, {})) p.x = nx;
      if (!collides(this.game.map, p.x, ny, 5, me.team, {})) p.y = ny;
    }
    // pull toward the authoritative position (harder when idle so we settle exactly)
    const ex = u.x - p.x, ey = u.y - p.y, err = Math.hypot(ex, ey);
    if (err > 48) { p.x = u.x; p.y = u.y; }
    else { const k = 1 - Math.exp(-dt * (l > 0.05 ? 2.5 : 8)); p.x += ex * k; p.y += ey * k; }
    this.world.pred = p;
  }

  showChat(id, k) {
    const r = this.game.ents.get(id);
    const MSG = { attack: 'PUSH!', defend: 'HOLD HERE!', crab: 'SUMMON IN!', omw: 'ON MY WAY', help: 'HELP!', nice: 'NICE!' };
    const name = r ? (r.id === this.meId ? 'You' : r.name) : 'Someone';
    this.hud.onEvent({ t: 'feed', text: `${name}: ${MSG[k] || k}`, team: r ? r.team : 'none' }, this.game, this.me());
    if (r) this.fx.ring(r.x, r.y, 26, r.team === 'blue' ? '#4fc3ff' : '#ff5a6e', 0.8);
    sfx('ui');
  }

  sendChat(k) {
    const me = this.me();
    if (!me || !this.cfg.net) return;
    if (this.chatCd > 0) return;
    this.chatCd = 1.5;
    if (this.cfg.remote) this.cfg.net.sendChat(k);
    else { this.cfg.net.sendChat(me.id, k); this.showChat(me.id, k); }
  }

  // base under attack: alarm, banner and the tense track until things calm down
  markDanger(u) {
    this.dangerT = 9;
    if (this.inDanger) return;
    this.inDanger = true;
    if (this.app.match === this) playMusic('music_late');
    sfx('danger');
    this.hud.say(u.type === 'core' ? 'TINY HOUSE UNDER ATTACK' : 'INNER TOWER UNDER ATTACK', '#ff5a6e', 2.2, 'Defend!');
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
      case 'dmg': {
        if (ev.id === myId || ev.id === myBody) sfx('hurt'); else if (near(ev.x, ev.y) > 0.4) sfx('hit', { crit: ev.crit, vol: 0.6 });
        const u = this.game.ents.get(ev.id);
        if (me && u && u.team === me.team && (u.type === 'core' || (u.type === 'tower' && u.inner)) && ev.n > 0) this.markDanger(u);
        break;
      }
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
        this.lastKill = { x: ev.x, y: ev.y };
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
      case 'summonready': if (ev.id === myId) { sfx('evolve'); } break;
      case 'summon': sfx(ev.id === myId ? 'possess' : 'alarm', { vol: ev.id === myId ? 1 : 0.6 }); break;
      case 'streak': if (ev.id === myId) sfx('vo', { line: 'multi' }); break;
      case 'finisher': { const v = near(ev.x, ev.y); if (v > 0.1) sfx(ev.el === 'fire' || ev.el === 'poison' ? 'boom' : ev.el === 'electric' ? 'zap' : 'shatter', { vol: v }); break; }
      case 'points': if (ev.id === myId && ev.why !== 'kill') sfx('coin', { vol: 0.5 }); break;
      case 'matchend': break;
      case 'lategame': sfx('alarm'); this.hud.say('LATE GAME', '#ff9a3a', 2.4, 'Towers take extra damage. Push!'); break;
      case 'dropwarn': sfx('alarm'); this.hud.say('SUPPLY DROP INCOMING', '#ffc83a', 2.4, 'Check the map. Fight for it!'); break;
      case 'droplanded': { const v = near(ev.x, ev.y); sfx('boom', { vol: Math.max(0.3, v) }); break; }
      case 'dropopen': sfx('chest'); if (ev.id === myId) sfx('evolve'); break;
      case 'convert': if (ev.by === myId) sfx('convert'); break;
      case 'fall': if (near(ev.x, ev.y) > 0.2) sfx('fall'); break;
      case 'fruit': if (ev.id === myId) sfx('fruit'); break;
      case 'dodge': if (ev.id === myId) sfx('dodge'); break;
      case 'skill': { const v = near(ev.x, ev.y); if (v > 0.2) sfx('cskill', { k: ev.skill, vol: v }); break; }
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
