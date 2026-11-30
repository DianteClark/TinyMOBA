// DOM menus: title, loadout, armory, squads, how-to, settings, results, pause.

import { Assets, anim, frameSize, skinFrame } from '../core/assets.js';
import { View } from '../core/view.js';
import { sfx, setSound, playMusic } from '../core/audio.js';
import { RANGERS, RANGER_IDS, STAGES, ACTIVES, SKINS } from '../data/rangers.js';
import { CLASSES, TRAITS, RARITY, ELEMENT_INFO, FAMILIES } from '../data/weapons.js';
import { CREATURES, SQUADS, SKILLS } from '../data/creatures.js';
import { DIFFICULTY } from '../game/bot.js';
import { LADDER, MUTATORS, ladderReward } from '../data/ladder.js';
import { setTeamPalette } from './palette.js';
import { exportCode, importCode } from '../core/storage.js';
import { dailies, dailyText, masteryLevel, DAILY_REWARD, DAILY_BONUS, ACHIEVEMENTS } from '../core/progress.js';

// ---------------------------------------------------------------- helpers
const NEWS = {
  id: '2.3',
  title: "WHAT'S NEW",
  items: [
    ['Supply Drops.', 'Every few minutes a crate falls into the middle of the map. Stand on it to crack it open: your team gets 150 gold each and you get OVERCHARGED (faster shots and feet for 60s). Enemies on the crate stop the clock.'],
    ['Achievements.', '25 of them, from First Win to King of the Ladder. Each pays stars. See them on your Profile.'],
    ['Death cam.', 'When you go down, the camera follows whoever got you.'],
    ['Late game.', 'In the last 3 minutes towers take extra damage and an open Tiny House starts to crumble, so close games end before overtime.'],
    ['Skins everywhere.', 'Your skin now shows on your HUD portrait and in the knockout tumble.'],
    ['Ladder.', 'Climb ten rungs of named rivals, each with a twist (Swarm, Bouncy, Giants, Frenzy, Glass Cannons, Rush, Crabfest). First clears pay stars. Pick LADDER on the loadout screen.'],
    ['Rush mode.', '8 minute matches. Everyone starts SUPER with 700 gold.'],
    ['Skins.', 'Frost, Shadow, Gold and Neon skins unlock with ranger mastery.'],
    ['New maps.', 'Twice as many room layouts, so every match plays differently.'],
    ['Finales.', 'When a Tiny House falls, the camera swings over and it comes down in slow motion.'],
    ['Options.', 'Left-handed controls and blue/orange team colours in Settings.'],
    ['Ranger skills.', 'Every ranger now has a skill on the coloured button: Firebomb, Riptide, Bloom, Tesla Mine, Blink or Frost Guard.'],
    ['Matches that end.', 'Respawns grow longer, streaks carry bounties, breached lanes send siege waves, and in overtime the Tiny Houses crumble.'],
    ['Read the fight.', 'Red zones show where creatures are about to hit, towers flash a laser when they lock on, and enemy shots glow red.'],
    ['Dailies and mastery.', 'Three daily challenges for stars, mastery for each ranger, match history and highlights. See PROFILE.'],
    ['Online.', 'Drop out (phone sleeps, bad signal) and you rejoin your own ranger automatically. Ping display and quick chat (the ! button).'],
    ['Training match.', 'New players get a guided first match. Replay it from GUIDE.'],
    ['Living rooms.', 'Every biome is dressed with its own plants, ruins, crystals and coral, lit by torches and campfires, with weather drifting through.'],
    ['Towers hold the lane.', 'Towers now stand on the path, so no route through their room avoids them. Outer, then inner, then the Tiny House.'],
    ['Captures stick.', 'Minions you convert fight for you until they drop. No more turncoats.'],
    ['New upgrade machine.', 'Tap an upgrade to read it, then BUY. Your gold ticking up no longer interrupts you.'],
    ['Feel.', 'Muzzle flashes, shell casings, hit sparks, freeze-frames on big hits, and towers that come down in a heap.'],
    ['Smoother.', 'Units no longer get wedged on walls, bots path around scenery, and big scenery blocks bullets.'],
  ],
};

export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

const animated = new Set();
setInterval(() => {
  for (const c of animated) {
    if (!c.isConnected) { animated.delete(c); continue; }
    c._i = (c._i + 1) % c._frames.length;
    paint(c, c._frames[c._i]);
  }
}, 140);

function paint(c, key) {
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, c.width, c.height);
  const f = Assets.frames[key];
  if (!f) return;
  const s = c._scale * c._dpr;
  const dx = Math.round((c.width - f[2] * s) / 2);
  const dy = c._bottom ? c.height - Math.round(f[3] * s) : Math.round((c.height - f[3] * s) / 2);
  g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], dx, dy, Math.round(f[2] * s), Math.round(f[3] * s));
}

// A crisp sprite canvas. Pass `frames` for an animation, `box` to fit a size.
export function sprite(keyOrFrames, scale = 2, opts = {}) {
  const frames = Array.isArray(keyOrFrames) ? keyOrFrames : [keyOrFrames];
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  let w = 0, h = 0;
  for (const k of frames) { const [fw, fh] = frameSize(k); w = Math.max(w, fw); h = Math.max(h, fh); }
  if (opts.box) { scale = Math.max(1, Math.min(opts.maxScale || 4, Math.floor(Math.min(opts.box[0] / w, opts.box[1] / h) * 2) / 2)); }
  const cw = opts.box ? opts.box[0] : w * scale, ch = opts.box ? opts.box[1] : h * scale;
  const c = el('canvas', 'spr');
  c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
  c.style.width = cw + 'px'; c.style.height = ch + 'px';
  c._scale = scale; c._dpr = dpr; c._frames = frames; c._i = 0; c._bottom = !!opts.bottom;
  paint(c, frames[0]);
  if (frames.length > 1) animated.add(c);
  return c;
}

function rangerFrames(id, stage = 0) { return anim(STAGES[stage].dir(RANGERS[id].folder), 'idle'); }

function button(label, cls, onClick) {
  const b = el('button', 'px-btn ' + (cls || ''), label);
  b.addEventListener('click', (e) => { e.stopPropagation(); sfx('ui'); onClick && onClick(e); });
  return b;
}

// ---------------------------------------------------------------- menus
export class Menus {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('ui');
    this.cur = null;
  }

  clear() {
    this.root.querySelectorAll('.screen, .modal-wrap, .pause-btn, .chat-menu').forEach((n) => n.remove());
    this.cur = null;
  }

  hide() { this.clear(); this.addPause(); }

  mount(node) {
    this.root.querySelectorAll('.screen').forEach((n) => n.remove());
    this.root.appendChild(node);
    this.cur = node;
    return node;
  }

  get p() { return this.app.profile; }

  starBadge() { return el('div', 'stars', `★ ${this.p.stars}`); }

  topbar(title, back) {
    const t = el('div', 'topbar');
    if (back) { const b = el('button', 'px-btn small', '◀ BACK'); b.addEventListener('click', (e) => { e.stopPropagation(); sfx('uiback'); back(); }); t.appendChild(b); }
    const h = el('h2', '', title);
    t.appendChild(h);
    t.appendChild(this.starBadge());
    return t;
  }

  // ------------------------------------------------------------ title
  title() {
    this.clear();
    playMusic('music_menu');
    this.app.startBackground();
    const s = el('div', 'screen title');
    const left = el('div', 'col');
    left.appendChild(el('div', 'logo', 'TinyMOBA<small>Ride the creatures. Keep your gun.</small>'));
    const menu = el('div', 'title-menu');
    menu.appendChild(button('PLAY VS BOTS', 'gold big', () => (!this.p.tutorialDone && !this.p.stats.matches ? this.app.startTutorial() : this.setup())));
    menu.appendChild(button('ONLINE', '', () => this.online()));
    menu.appendChild(button('ARMORY', '', () => this.armory()));
    menu.appendChild(button('SQUADS', '', () => this.squads()));
    menu.appendChild(button('GUIDE', '', () => this.howto()));
    menu.appendChild(button('SETTINGS', '', () => this.settings()));
    menu.appendChild(button('PROFILE', '', () => this.profile()));
    left.appendChild(menu);
    s.appendChild(left);
    // loadout card
    const card = el('div', 'title-card px-panel col');
    const lo = this.p.loadout;
    const top = el('div', 'row');
    top.appendChild(sprite(rangerFrames(lo.ranger), 2));
    const info = el('div', 'col grow');
    info.appendChild(el('div', 't16 clip', `<span style="color:${RANGERS[lo.ranger].color}">${RANGERS[lo.ranger].name}</span> <span class="dim">${lo.lane === 'jungle' ? 'Jungle' : lo.lane === 'top' ? 'Top' : 'Bottom'}</span>`));
    const w1 = this.app.weapons.byId[lo.primary];
    info.appendChild(el('div', 't16 dim clip', w1 ? w1.name.split(' ').slice(-1)[0] : ''));
    info.appendChild(this.starBadge());
    top.appendChild(info);
    card.appendChild(top);
    const st = this.p.stats;
    card.appendChild(el('div', 't16 dim', `${st.wins}W / ${st.matches} played`));
    const D = dailies(this.p);
    const done = D.list.filter((c) => c.done).length;
    const dl = el('div', 't16 daily-link', `<span class="gold-t">DAILIES</span> ${done}/3`);
    dl.addEventListener('click', () => { sfx('ui'); this.profile(); });
    card.appendChild(dl);
    this.app.save();
    s.appendChild(card);
    const foot = el('div', 'title-foot', this.installHint());
    s.appendChild(foot);
    this.mount(s);
    if (this.p.seenNews !== NEWS.id) {
      if ((this.p.stats && this.p.stats.matches > 0) || this.p.seenTutorial) setTimeout(() => this.whatsNew(), 400);
      else { this.p.seenNews = NEWS.id; this.app.save(); } // brand-new players don't need a changelog
    }
  }

  profile() {
    const s = el('div', 'screen solid');
    s.appendChild(this.topbar('PROFILE', () => this.title()));
    const body = el('div', 'row grow prof');
    // dailies
    const left = el('div', 'col scroll prof-col');
    left.appendChild(el('div', 'section-label', 'DAILY CHALLENGES'));
    const D = dailies(this.p);
    for (const c of D.list) {
      const row = el('div', 'daily px-panel' + (c.done ? ' done' : ''));
      row.appendChild(el('div', 't16', dailyText(c)));
      const bar = el('div', 'statbar'); const i = el('i'); i.style.width = Math.round((c.prog / c.n) * 100) + '%'; bar.appendChild(i);
      row.appendChild(bar);
      row.appendChild(el('div', 't8 dim', c.done ? 'DONE' : `${c.prog >= 1000 ? Math.round(c.prog) : c.prog} / ${c.n}  ·  +${DAILY_REWARD}★`));
      left.appendChild(row);
    }
    left.appendChild(el('div', 't8 dim', `Finish all three for +${DAILY_BONUS}★ more. New ones every day.`));
    // mastery
    left.appendChild(el('div', 'section-label', 'MASTERY'));
    const mg = el('div', 'mastery-grid');
    for (const id of RANGER_IDS) {
      const M = masteryLevel((this.p.mastery || {})[id] || 0);
      const cell = el('div', 'mcell px-panel');
      cell.appendChild(sprite(rangerFrames(id, M.lv >= 10 ? 2 : M.lv >= 5 ? 1 : 0), 1));
      cell.appendChild(el('div', 't8', `<span style="color:${RANGERS[id].color}">${RANGERS[id].name.toUpperCase()}</span> ${M.lv}`));
      const bar = el('div', 'statbar'); const i = el('i'); i.style.width = Math.round((M.into / M.need) * 100) + '%'; bar.appendChild(i); cell.appendChild(bar);
      mg.appendChild(cell);
    }
    left.appendChild(mg);
    left.appendChild(el('div', 't8 dim', 'Mastery 5 and 10 show your ranger in Super and Ultra form here.'));
    body.appendChild(left);
    // history
    const right = el('div', 'col scroll prof-col');
    right.appendChild(el('div', 'section-label', 'RECENT MATCHES'));
    const H = this.p.history || [];
    if (!H.length) right.appendChild(el('div', 't16 dim', 'No matches yet.'));
    for (const h of H) {
      const row = el('div', 'hist');
      row.appendChild(sprite(rangerFrames(h.r), 1, { box: [22, 22] }));
      row.appendChild(el('div', 't16 ' + (h.won ? 'win' : 'loss'), h.won ? 'WIN' : 'LOSS'));
      row.appendChild(el('div', 't16 grow', `${h.k}/${h.d}/${h.a} <span class="dim">· ${h.cs} cs · ${Math.floor(h.t / 60)}:${String(h.t % 60).padStart(2, '0')}${h.online ? ' · online' : ''}</span>`));
      right.appendChild(row);
    }
    // achievements
    const got = this.p.ach || {};
    right.appendChild(el('div', 'section-label', `ACHIEVEMENTS ${Object.keys(got).length}/${ACHIEVEMENTS.length}`));
    const ag = el('div', 'ach-grid');
    for (const a of ACHIEVEMENTS) ag.appendChild(el('div', 'ach px-panel' + (got[a.id] ? ' got' : ''), `<div class="t16">${got[a.id] ? '★ ' : ''}${a.name}</div><div class="t8 dim">${a.desc}</div><div class="t8 gold-t">+${a.stars}★</div>`));
    right.appendChild(ag);
    const st = this.p.stats;
    right.appendChild(el('div', 't8 dim', `ALL TIME: ${st.wins}W / ${st.matches} · ${st.kills} takedowns · ${st.bodies} rides · best ${st.best || 0} in a match`));
    body.appendChild(right);
    s.appendChild(body);
    this.mount(s);
  }

  whatsNew() {
    if (!this.root.querySelector('.title')) return;
    sfx('open');
    const wrap = el('div', 'modal-wrap');
    const m = el('div', 'modal px-panel news');
    m.appendChild(el('h3', '', NEWS.title));
    const list = el('div', 'col scroll news-list');
    for (const [head, body] of NEWS.items) list.appendChild(el('div', 'news-item', `<span class="gold-t">${head}</span> ${body}`));
    m.appendChild(list);
    m.appendChild(button('LET\'S GO', 'gold', () => { sfx('close'); wrap.remove(); this.p.seenNews = NEWS.id; this.app.save(); }));
    wrap.appendChild(m);
    this.root.appendChild(wrap);
  }

  installHint() {
    const standalone = window.navigator.standalone || window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    if (ios && !standalone) return 'Tip: Share → Add to Home Screen for full-screen play';
    return 'Art: Tiny Rangers kit';
  }

  // ------------------------------------------------------------ setup / loadout
  setup() {
    const s = el('div', 'screen');
    const tb = this.topbar('LOADOUT', () => this.title());
    const mode = this.p.settings.mode || 'classic';
    const rungI = Math.min(LADDER.length - 1, this.p.ladder || 0);
    tb.appendChild(button(mode === 'ladder' ? 'FIGHT ▶' : 'START ▶', 'gold', () => this.app.startMatch(this.app.buildModeMatch(mode, rungI))));
    s.appendChild(tb);
    const grid = el('div', 'setup grow');
    // left: rangers + lane + difficulty
    const left = el('div', 'col scroll');
    left.appendChild(this.segmented([['classic', 'CLASSIC'], ['rush', 'RUSH'], ['ladder', 'LADDER']], mode, (v) => { this.p.settings.mode = v; this.app.save(); sfx('uiselect'); this.setup(); }));
    left.appendChild(el('div', 'section-label', 'RANGER'));
    const rg = el('div', 'ranger-grid');
    const lo = this.p.loadout;
    const descBox = el('div', 'desc-box px-panel');
    const showR = (id) => { const A = ACTIVES[id]; descBox.innerHTML = `<span style="color:${RANGERS[id].color}">${RANGERS[id].name}</span> · <span class="gold-t">${RANGERS[id].passive}</span><br>${RANGERS[id].desc}<br><span style="color:${RANGERS[id].color}">${A.name}</span> <span class="dim">(${A.cd}s)</span> ${A.desc}`; };
    for (const id of RANGER_IDS) {
      const c = el('div', 'rcard px-panel' + (lo.ranger === id ? ' sel' : ''));
      c.appendChild(sprite(rangerFrames(id), 1.5));
      c.addEventListener('click', () => { sfx('uiselect'); lo.ranger = id; this.app.save(); rg.querySelectorAll('.rcard').forEach((n) => n.classList.remove('sel')); c.classList.add('sel'); showR(id); });
      rg.appendChild(c);
    }
    left.appendChild(rg);
    showR(lo.ranger);
    // skins unlocked by mastery
    const skinRow = el('div', 'skin-row');
    const drawSkins = () => {
      skinRow.innerHTML = '';
      const lv = masteryLevel((this.p.mastery || {})[lo.ranger] || 0).lv;
      this.p.skins = this.p.skins || {};
      const cur = this.p.skins[lo.ranger] || 'classic';
      for (const sk of SKINS) {
        const locked = lv < sk.mastery;
        const b = el('div', 'skin px-panel' + (cur === sk.id ? ' sel' : '') + (locked ? ' locked' : ''));
        const key = rangerFrames(lo.ranger)[0];
        const cv = sk.id === 'classic' ? null : skinFrame(key, sk.id);
        if (cv) { const c2 = document.createElement('canvas'); c2.width = cv.width * 1.5; c2.height = cv.height * 1.5; const g2 = c2.getContext('2d'); g2.imageSmoothingEnabled = false; g2.drawImage(cv, 0, 0, c2.width, c2.height); b.appendChild(c2); }
        else b.appendChild(sprite(rangerFrames(lo.ranger), 1.5));
        b.appendChild(el('div', 't8', locked ? `M${sk.mastery}` : sk.name.toUpperCase()));
        b.addEventListener('click', () => {
          if (locked) { sfx('error'); this.toast(`Reach ${RANGERS[lo.ranger].name} mastery ${sk.mastery} (PROFILE)`); return; }
          sfx('uiselect'); this.p.skins[lo.ranger] = sk.id; this.app.save(); drawSkins();
        });
        skinRow.appendChild(b);
      }
    };
    drawSkins();
    rg.addEventListener('click', () => setTimeout(drawSkins, 0));
    left.appendChild(skinRow);
    left.appendChild(descBox);
    const opts = el('div', 'row');
    opts.style.marginTop = '4px';
    opts.appendChild(this.cycler('LANE', [['top', 'TOP'], ['bot', 'BOTTOM'], ['jungle', 'JUNGLE']], () => lo.lane, (v) => { lo.lane = v; this.app.save(); }));
    opts.appendChild(this.cycler('VS', Object.keys(DIFFICULTY).map((k) => [k, DIFFICULTY[k].name.toUpperCase()]), () => this.p.settings.difficulty, (v) => { this.p.settings.difficulty = v; this.app.save(); }));
    left.appendChild(opts);
    grid.appendChild(left);
    // right: weapons + squad + start
    const right = el('div', 'col scroll');
    if (mode === 'ladder') {
      const R = LADDER[rungI];
      const card = el('div', 'ladder-card px-panel');
      const top = el('div', 'row');
      top.appendChild(sprite(rangerFrames(R.ranger, rungI >= 7 ? 2 : rungI >= 4 ? 1 : 0), 2));
      const info = el('div', 'col grow');
      info.appendChild(el('div', 't8 dim', `RUNG ${rungI + 1} / ${LADDER.length}${(this.p.ladder || 0) > rungI ? ' · CLEARED' : ''}`));
      info.appendChild(el('div', 't16', `<span style="color:${RANGERS[R.ranger].color}">${R.rival}</span> <span class="dim">· ${DIFFICULTY[R.diff].name}</span>`));
      info.appendChild(el('div', 't8 dim', `"${R.line}"`));
      top.appendChild(info);
      card.appendChild(top);
      for (const k of R.mut) card.appendChild(el('div', 't8', `<span class="gold-t">${MUTATORS[k].name.toUpperCase()}</span> ${MUTATORS[k].desc}`));
      card.appendChild(el('div', 't8 gold-t', (this.p.ladder || 0) > rungI ? 'Replay for fun' : `First clear: +${ladderReward(rungI)}★`));
      // ladder track
      const track = el('div', 'ladder-track');
      for (let i = 0; i < LADDER.length; i++) track.appendChild(el('i', i < (this.p.ladder || 0) ? 'done' : i === rungI ? 'cur' : ''));
      card.appendChild(track);
      right.appendChild(card);
    } else if (mode === 'rush') {
      right.appendChild(el('div', 'ladder-card px-panel t8', `<span class="gold-t">RUSH</span> 8 minute match. Everyone starts SUPER with 700 gold, waves come faster and towers are weaker.`));
    }
    right.appendChild(el('div', 'section-label', 'GUNS'));
    right.appendChild(this.weaponSlot('PRIMARY', lo.primary, () => this.armory('primary')));
    right.appendChild(this.weaponSlot('SIDEARM', lo.sidearm, () => this.armory('sidearm')));
    right.appendChild(el('div', 'section-label', 'LANE SQUAD'));
    const sq = SQUADS[lo.squad] || SQUADS.basic;
    const sqBtn = el('div', 'wslot px-panel');
    const units = el('div', 'row');
    units.style.gap = '0';
    for (const u of sq.units.slice(0, 3)) { const d = CREATURES[u]; units.appendChild(sprite(anim(d.dir, d.idle), 1, { box: [30, 30] })); }
    sqBtn.appendChild(units);
    const sqt = el('div', 'col grow'); sqt.style.gap = '2px';
    sqt.appendChild(el('div', 'wn clip', sq.name));
    sqt.appendChild(el('div', 'wt clip', lo.lane === 'jungle' ? 'Junglers don\'t send a squad' : sq.weight.toUpperCase()));
    sqBtn.appendChild(sqt);
    sqBtn.addEventListener('click', () => { sfx('ui'); this.squads(true); });
    right.appendChild(sqBtn);
    grid.appendChild(right);
    s.appendChild(grid);
    this.mount(s);
  }

  segmented(opts, value, onChange) {
    const seg = el('div', 'seg');
    for (const [v, label] of opts) {
      const b = button(label, value === v ? 'sel' : '', () => {
        seg.querySelectorAll('.px-btn').forEach((n) => n.classList.remove('sel'));
        b.classList.add('sel');
        onChange(v);
      });
      seg.appendChild(b);
    }
    return seg;
  }

  // A button that cycles through options: "LANE  TOP ▶"
  cycler(label, options, get, set) {
    const b = el('button', 'px-btn grow');
    const draw = () => { const cur = options.find((o) => o[0] === get()) || options[0]; b.innerHTML = `<span class="dim">${label}</span> ${cur[1]}`; };
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      sfx('uiselect');
      const i = options.findIndex((o) => o[0] === get());
      set(options[(i + 1) % options.length][0]);
      draw();
    });
    draw();
    return b;
  }

  weaponSlot(label, id, onClick) {
    const w = this.app.weapons.byId[id];
    const box = el('div', 'wslot px-panel');
    box.appendChild(sprite(w.sprite, 2, { box: [64, 30], maxScale: 2 }));
    const t = el('div', 'col grow'); t.style.gap = '2px';
    t.appendChild(el('div', 'wl', label));
    t.appendChild(el('div', 'wn clip', w.name));
    t.appendChild(el('div', 'wt clip', `${CLASSES[w.cls].name} · ${TRAITS[w.trait] ? TRAITS[w.trait].name : 'Special'}${w.element ? ' · ' + ELEMENT_INFO[w.element].name : ''}`));
    box.appendChild(t);
    box.addEventListener('click', () => { sfx('ui'); onClick(); });
    return box;
  }

  // ------------------------------------------------------------ armory
  armory(pickFor) {
    const s = el('div', 'screen solid');
    s.appendChild(this.topbar(pickFor ? `PICK ${pickFor.toUpperCase()}` : 'ARMORY', () => (pickFor ? this.setup() : this.title())));
    const body = el('div', 'armory');
    const leftCol = el('div', 'col grow');
    leftCol.style.minHeight = '0';
    const tabs = el('div', 'tabs scroll-x');
    const classes = ['all', ...Object.keys(CLASSES)];
    const gridWrap = el('div', 'scroll grow');
    const grid = el('div', 'wgrid');
    gridWrap.appendChild(grid);
    const detail = el('div', 'detail px-panel scroll');
    let cls = pickFor === 'sidearm' ? 'pistol' : 'all';
    let selected = this.p.loadout[pickFor || 'primary'];
    const unlocked = new Set(this.p.unlocked.weapons);
    const render = () => {
      grid.innerHTML = '';
      const list = this.app.weapons.list.filter((w) => cls === 'all' || w.cls === cls)
        .filter((w) => pickFor !== 'sidearm' || ['pistol', 'smg', 'melee', 'throw'].includes(w.cls))
        .sort((a, b) => (unlocked.has(b.id) - unlocked.has(a.id)) || (a.rarity - b.rarity) || a.cls.localeCompare(b.cls));
      for (const w of list) {
        const own = unlocked.has(w.id);
        const cell = el('div', 'wcell px-panel' + (own ? '' : ' locked') + (w.id === selected ? ' sel' : ''));
        cell.style.borderColor = w.id === selected ? '' : RARITY[w.rarity].color + '88';
        cell.appendChild(sprite(w.sprite, 2, { box: [64, 32], maxScale: 2 }));
        cell.appendChild(el('div', 'nm', w.name.split(' ').slice(-1)[0]));
        if (!own) cell.appendChild(el('div', 'lk', `★${RARITY[w.rarity].cost}`));
        if (w.id === this.p.loadout.primary) cell.appendChild(el('div', 'eq', 'P'));
        if (w.id === this.p.loadout.sidearm) cell.appendChild(el('div', 'eq', 'S'));
        cell.addEventListener('click', () => { sfx('ui'); selected = w.id; render(); showDetail(w); });
        grid.appendChild(cell);
      }
    };
    const showDetail = (w) => {
      detail.innerHTML = '';
      const own = unlocked.has(w.id);
      const head = el('div', 'col dhead');
      head.appendChild(sprite(w.sprite, 3, { box: [96, 48], maxScale: 3 }));
      const ht = el('div', 'col'); ht.style.gap = '2px';
      ht.appendChild(el('div', 't16', `<span style="color:${RARITY[w.rarity].color}">${w.name}</span>`));
      ht.appendChild(el('div', 't8 dim', `${RARITY[w.rarity].name.toUpperCase()} ${CLASSES[w.cls].name.toUpperCase()} · ${((FAMILIES[w.family] || { name: '' }).name).toUpperCase()}`));
      head.appendChild(ht);
      detail.appendChild(head);
      const tr = TRAITS[w.trait];
      detail.appendChild(el('div', 'trait', `<span class="gold-t">${tr ? tr.name : 'Signature'}</span><br>${w.desc}`));
      if (w.element) detail.appendChild(el('div', 't16', `Built-in element: <span style="color:${ELEMENT_INFO[w.element].color}">${ELEMENT_INFO[w.element].name}</span>`));
      const c = CLASSES[w.cls];
      const dps = (w.dmg * w.pellets * (w.trait === 'twin' ? 2 : 1)) / w.cd;
      const stat = (label, v, max, txt) => {
        const r = el('div', 'statrow');
        r.appendChild(el('span', 'dim', label));
        const b = el('div', 'statbar'); const i = el('i'); i.style.width = Math.max(4, Math.min(100, (v / max) * 100)) + '%'; b.appendChild(i);
        r.appendChild(b);
        r.appendChild(el('span', '', txt));
        detail.appendChild(r);
      };
      stat('DAMAGE', w.dmg * w.pellets, 90, Math.round(w.dmg * w.pellets));
      stat('DPS', dps, 160, Math.round(dps));
      stat('RANGE', w.range, 240, Math.round(w.range / 16) + 't');
      if (c.energy) stat('ENERGY', 100, 100, 'heat');
      else if (c.melee) stat('AMMO', 100, 100, '∞');
      else stat('MAG', w.mag, 40, w.mag);
      if (w.reload) stat('RELOAD', 3 - w.reload, 3, w.reload.toFixed(1) + 's');
      detail.appendChild(el('div', 't16 dim', c.blurb));
      const acts = el('div', 'col');
      if (!own) {
        const cost = RARITY[w.rarity].cost;
        const b = button(`UNLOCK ★${cost}`, this.p.stars >= cost ? 'gold' : 'locked', () => {
          if (this.p.stars < cost) { sfx('error'); this.toast('Win matches to earn ★'); return; }
          this.p.stars -= cost;
          this.p.unlocked.weapons.push(w.id);
          unlocked.add(w.id);
          this.app.save();
          sfx('buy');
          render(); showDetail(w);
          s.querySelector('.stars').textContent = `★ ${this.p.stars}`;
        });
        acts.appendChild(b);
      } else {
        const side = ['pistol', 'smg', 'melee', 'throw'].includes(w.cls);
        if (pickFor !== 'sidearm') acts.appendChild(button('EQUIP PRIMARY', 'gold', () => { this.p.loadout.primary = w.id; if (this.p.loadout.sidearm === w.id) this.p.loadout.sidearm = this.app.weapons.starters[0]; this.app.save(); if (pickFor) this.setup(); else { render(); showDetail(w); } }));
        if (side && pickFor !== 'primary') acts.appendChild(button('EQUIP SIDEARM', '', () => { this.p.loadout.sidearm = w.id; if (this.p.loadout.primary === w.id) this.p.loadout.primary = this.app.weapons.starters[2]; this.app.save(); if (pickFor) this.setup(); else { render(); showDetail(w); } }));
        if (!side && pickFor === 'sidearm') acts.appendChild(el('div', 't16 dim', 'Sidearms: pistols, SMGs, melee, throwables.'));
      }
      detail.appendChild(acts);
    };
    for (const k of classes) {
      const b = button(k === 'all' ? 'ALL' : CLASSES[k].name.toUpperCase(), k === cls ? 'sel' : '', () => {
        cls = k; tabs.querySelectorAll('.px-btn').forEach((n) => n.classList.remove('sel')); b.classList.add('sel'); render();
      });
      tabs.appendChild(b);
    }
    leftCol.appendChild(tabs);
    leftCol.appendChild(gridWrap);
    body.appendChild(leftCol);
    body.appendChild(detail);
    s.appendChild(body);
    this.mount(s);
    render();
    showDetail(this.app.weapons.byId[selected]);
  }

  // ------------------------------------------------------------ squads
  squads(fromSetup) {
    const s = el('div', 'screen solid');
    s.appendChild(this.topbar('LANE SQUADS', () => (fromSetup ? this.setup() : this.title())));
    s.appendChild(el('div', 't16 dim', 'Your squad joins every wave in your lane. Every squad costs the same budget: they trade, they don\'t outscale.'));
    const list = el('div', 'col scroll grow');
    list.style.marginTop = '8px';
    for (const [id, sq] of Object.entries(SQUADS)) {
      const own = this.p.unlocked.squads.includes(id);
      const row = el('div', 'wslot px-panel' + (this.p.loadout.squad === id ? ' sel' : ''));
      if (this.p.loadout.squad === id) row.style.borderColor = 'var(--gold)';
      const units = el('div', 'row'); units.style.gap = '2px'; units.style.minWidth = '170px';
      for (const u of sq.units) { const d = CREATURES[u]; units.appendChild(sprite(anim(d.dir, d.move), 1, { box: [32, 32] })); }
      row.appendChild(units);
      const t = el('div', 'col grow'); t.style.gap = '2px';
      t.appendChild(el('div', 'wn clip', `${sq.name} <span class="dim">· ${sq.weight}</span>`));
      t.appendChild(el('div', 'wt', sq.desc));
      row.appendChild(t);
      if (own) row.appendChild(button(this.p.loadout.squad === id ? 'EQUIPPED' : 'EQUIP', this.p.loadout.squad === id ? 'small sel' : 'small', () => { this.p.loadout.squad = id; this.app.save(); this.squads(fromSetup); }));
      else row.appendChild(button(`★${sq.cost}`, this.p.stars >= sq.cost ? 'small gold' : 'small locked', () => {
        if (this.p.stars < sq.cost) { sfx('error'); this.toast('Win matches to earn ★'); return; }
        this.p.stars -= sq.cost; this.p.unlocked.squads.push(id); this.app.save(); sfx('buy'); this.squads(fromSetup);
      }));
      list.appendChild(row);
    }
    s.appendChild(list);
    this.mount(s);
  }

  // ------------------------------------------------------------ how to play
  howto(inMatch) {
    const pages = [
      { art: rangerFrames('blu'), title: 'Move & shoot', text: ['Left thumb anywhere on the left half: move.', 'Right stick: drag to aim and fire. Tap it for a quick auto-aimed shot, or hold it still to auto-fire.', 'Snipers only fire when you drag to aim.'] },
      { art: anim('wood/players/blu', 'walk'), title: 'Your gun is your build', text: ['Every gun has a magazine and a reload. Empty it and you\'re exposed: back off, or SWAP to your sidearm.', 'Spend gold at the upgrade machine in your base (tap SHOP): elements, behaviours, handling and tuning.', 'Hitting SUPER (level 5) lets you upgrade your sidearm too.'] },
      { art: rangerFrames('purple'), title: 'Your ranger', text: ['Each ranger has a passive and a skill (the coloured button above DODGE): Firebomb, Riptide, Bloom, Tesla Mine, Blink or Frost Guard.', 'At ULTRA (level 10) you also get an ULT.', 'Red zones on the ground mean a creature is about to hit there. A red laser from a tower means it has locked on to you.'] },
      { art: anim('forest/enemies/enemy_24', 'enemy_24_run'), title: 'Ride creatures', text: ['Knock out a jungle creature and stand on it to climb on. Its HP becomes your armor; your gun still does the shooting.', 'The big button becomes the creature\'s skill. EXIT hops off.', 'Mid creatures need SUPER, bosses need ULTRA.'] },
      { art: anim('cave/enemies/enemy_18', 'enemy_18'), title: 'Convert minions', text: ['Knocked-out enemy minions can be converted: stand on one for a second and it joins your wave.', 'Your lane squad marches with every wave in your lane.'] },
      { art: ['new_tileset/tileset/fire_trap_1'], title: 'Hazards', text: ['Pits and the void are deadly: big knockback can shove anyone over the edge.', 'Lava burns, acid poisons, water slows and soaks. Vents and spikes cycle on a timer.', 'Every few minutes a lane shifts biome and its rooms reshape. Doors flash first.'] },
      { art: ['forest/weapons/bullets/elettric_bullets/rifle_bullet'], title: 'Elements', text: ['Water soaks → Electric chains, Frost freezes.', 'Poison + Fire explodes. Fire on frozen makes steam.', 'Fruit in the jungle heals or charges your bullets with an element for 15s.'] },
      { art: anim('tiny_house/tiny_house', 'tiny_house'), title: 'Win', text: ['Destroy the enemy Tiny House. Towers fall in order: outer, then that lane\'s inner (shielded until then), then the house once an inner tower is down.', 'Every route through a tower room passes inside its range. Towers hit minions first, but turn on anyone who attacks a ranger under them.', 'HOME (hold still 3s) takes you back to base.'] },
    ];
    let i = 0;
    const wrap = el('div', 'modal-wrap');
    const m = el('div', 'modal px-panel');
    wrap.appendChild(m);
    sfx('open');
    const draw = () => {
      m.innerHTML = '';
      const pg = pages[i];
      const page = el('div', 'howto-page');
      const art = el('div', 'row'); art.style.justifyContent = 'center';
      art.appendChild(sprite(pg.art, 3, { box: [130, 110], maxScale: 4 }));
      page.appendChild(art);
      const txt = el('div', 'col');
      txt.appendChild(el('h4', '', pg.title));
      for (const t of pg.text) txt.appendChild(el('p', '', t));
      page.appendChild(txt);
      m.appendChild(page);
      const dots = el('div', 'dots');
      pages.forEach((_, k) => dots.appendChild(el('i', k === i ? 'on' : '')));
      m.appendChild(dots);
      const nav = el('div', 'row');
      nav.appendChild(button('◀', 'small', () => { i = (i + pages.length - 1) % pages.length; draw(); }));
      if (!inMatch) nav.appendChild(button('TRAINING MATCH', 'small', () => { wrap.remove(); this.app.startTutorial(); }));
      nav.appendChild(el('div', 'grow'));
      nav.appendChild(button(i === pages.length - 1 ? 'GOT IT' : 'NEXT ▶', i === pages.length - 1 ? 'gold small' : 'small', () => {
        if (i === pages.length - 1) { wrap.remove(); if (inMatch) this.app.match && (this.app.match.paused = false); return; }
        i++; draw();
      }));
      m.appendChild(nav);
    };
    draw();
    this.root.appendChild(wrap);
  }

  showTips() {
    if (!this.app.match) return;
    this.app.match.paused = true;
    this.p.seenTutorial = true;
    this.app.save();
    this.howto(true);
  }

  // ------------------------------------------------------------ settings
  settings() {
    const s = el('div', 'screen solid');
    s.appendChild(this.topbar('SETTINGS', () => this.title()));
    const col = el('div', 'col scroll grow');
    const st = this.p.settings;
    const nameRow = el('div', 'row');
    nameRow.appendChild(el('div', 't16 dim', 'NAME'));
    const nm = el('input', 'px-in');
    nm.maxLength = 12; nm.value = this.p.name;
    nm.addEventListener('change', () => { this.p.name = nm.value.trim().slice(0, 12) || 'Ranger'; this.app.save(); });
    nameRow.appendChild(nm);
    col.appendChild(nameRow);
    const apply = () => { setSound(st.sound, st.volume, st.music, st.voice); this.app.save(); };
    const grid = el('div', 'settings-grid');
    const row = (label, node) => { grid.appendChild(el('div', 'section-label', label)); grid.appendChild(node); };
    row('SOUND', this.segmented([[true, 'ON'], [false, 'OFF']], st.sound, (v) => { st.sound = v; apply(); }));
    row('SOUND FX', this.segmented([[0.35, 'LOW'], [0.7, 'MID'], [1, 'HIGH']], st.volume, (v) => { st.volume = v; apply(); sfx('ui'); }));
    row('MUSIC', this.segmented([[0, 'OFF'], [0.25, 'LOW'], [0.45, 'MID'], [0.7, 'HIGH']], st.music, (v) => { st.music = v; apply(); }));
    row('ANNOUNCER', this.segmented([[true, 'ON'], [false, 'OFF']], st.voice, (v) => { st.voice = v; apply(); if (v) sfx('vo', { line: 'fight' }); }));
    row('GRAPHICS', this.segmented([['auto', 'AUTO'], ['high', 'HIGH'], ['low', 'LOW']], st.graphics || 'auto', (v) => { st.graphics = v; this.app.perf.forcedLow = false; this.app.save(); }));
    row('CONTROLS', this.segmented([[false, 'RIGHT AIM'], [true, 'LEFT AIM']], !!st.leftHanded, (v) => { st.leftHanded = v; this.app.controls.leftHanded = v; this.app.controls.relayout(); this.app.save(); }));
    row('TEAM COLOURS', this.segmented([['standard', 'BLUE/RED'], ['cb', 'BLUE/ORANGE']], st.palette || 'standard', (v) => { st.palette = v; setTeamPalette(v); this.app.save(); }));
    row('SHOW FPS', this.segmented([[true, 'ON'], [false, 'OFF']], !!st.fps, (v) => { st.fps = v; this.app.save(); }));
    col.appendChild(grid);
    col.appendChild(el('div', 'section-label', 'PLAYTEST'));
    const pr = el('div', 'row');
    pr.appendChild(button('COPY DEBUG REPORT', '', async () => {
      const rep = this.app.debugReport();
      try { await navigator.clipboard.writeText(rep); this.toast('Report copied. Paste it to the developer.'); } catch (e) { this.modalText('Debug report', rep); }
    }));
    col.appendChild(pr);
    col.appendChild(el('div', 'section-label', 'SAVE BACKUP (iPhone can clear web app data, so keep a copy)'));
    const r = el('div', 'row');
    r.appendChild(button('COPY BACKUP CODE', '', async () => {
      const code = exportCode(this.p);
      try { await navigator.clipboard.writeText(code); this.toast('Backup code copied'); } catch (e) { this.modalText('Your backup code', code); }
    }));
    r.appendChild(button('RESTORE FROM CODE', '', () => this.restore()));
    col.appendChild(r);
    col.appendChild(el('div', 'section-label', 'CREDITS'));
    col.appendChild(el('div', 'desc-box px-panel t16', 'Art: <span class="gold-t">Tiny Rangers</span> asset packs.<br>Sound, music, UI and icons: <span class="gold-t">Kenney</span> (kenney.nl, CC0).<br>Font: <span class="gold-t">BoldPixels by YukiPixels</span>, CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0). Unmodified.<br>Networking: PeerJS (MIT).'));
    col.appendChild(el('div', 'section-label', 'TUTORIAL'));
    col.appendChild(button('SHOW TIPS NEXT MATCH', 'small', () => { this.p.seenTutorial = false; this.app.save(); this.toast('Tips will show next match'); }));
    s.appendChild(col);
    this.mount(s);
  }

  restore() {
    const wrap = el('div', 'modal-wrap');
    const m = el('div', 'modal px-panel');
    m.appendChild(el('h3', '', 'Restore save'));
    m.appendChild(el('p', '', 'Paste a TinyMOBA backup code. This replaces your current progress.'));
    const ta = el('textarea', 'px-in');
    m.appendChild(ta);
    const r = el('div', 'row');
    r.appendChild(button('CANCEL', 'small', () => wrap.remove()));
    r.appendChild(el('div', 'grow'));
    r.appendChild(button('RESTORE', 'small gold', () => {
      try {
        this.app.profile = importCode(ta.value, this.app.weapons.starters);
        this.app.save(); wrap.remove(); this.toast('Save restored'); this.settings();
      } catch (e) { this.toast('That code didn\'t work'); }
    }));
    m.appendChild(r);
    wrap.appendChild(m);
    this.root.appendChild(wrap);
  }

  modalText(title, text) {
    const wrap = el('div', 'modal-wrap');
    const m = el('div', 'modal px-panel');
    m.appendChild(el('h3', '', title));
    const ta = el('textarea', 'px-in'); ta.value = text; m.appendChild(ta);
    m.appendChild(button('CLOSE', 'small', () => wrap.remove()));
    wrap.appendChild(m);
    this.root.appendChild(wrap);
    setTimeout(() => { ta.focus(); ta.select(); }, 50);
  }

  toast(msg) {
    const t = el('div', 'err', msg);
    t.style.background = '#241c3d'; t.style.borderColor = '#ffc83a';
    this.root.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  // ------------------------------------------------------------ online (filled in by net module)
  online() {
    if (this.app.onlineMenu) return this.app.onlineMenu();
    this.toast('Online play is coming next');
  }

  // ------------------------------------------------------------ in-match pause
  addPause() {
    if (!this.app.match) return;
    const b = button('', 'pause-btn small', () => this.pause());
    b.innerHTML = '<i></i><i></i>';
    b.setAttribute('aria-label', 'Pause');
    b.style.top = `calc(var(--sat) + 14px)`;
    b.style.left = `calc(50% - 122px)`;
    this.root.appendChild(b);
    // quick chat, online only
    if (this.app.match.cfg.online) {
      const c = button('!', 'pause-btn small chat-btn', () => this.quickChat());
      c.style.top = `calc(var(--sat) + 14px)`;
      c.style.left = `calc(50% - 164px)`;
      c.setAttribute('aria-label', 'Quick chat');
      this.root.appendChild(c);
    }
  }

  quickChat() {
    const old = this.root.querySelector('.chat-menu');
    if (old) { old.remove(); return; }
    const box = el('div', 'chat-menu px-panel');
    for (const [k, label] of [['attack', 'ATTACK!'], ['defend', 'DEFEND!'], ['crab', 'GO CRAB!'], ['omw', 'ON MY WAY'], ['help', 'HELP!'], ['nice', 'NICE!']]) {
      box.appendChild(button(label, 'small', () => { box.remove(); this.app.match && this.app.match.sendChat(k); }));
    }
    this.root.appendChild(box);
    setTimeout(() => box.remove(), 5000);
  }

  pause() {
    const match = this.app.match;
    if (!match) return;
    const online = !!match.cfg.net;
    if (!online) match.paused = true;
    const wrap = el('div', 'modal-wrap');
    const m = el('div', 'modal px-panel');
    m.style.minWidth = '260px';
    m.appendChild(el('h3', '', online ? 'MENU' : 'PAUSED'));
    m.appendChild(button('RESUME', 'gold', () => { wrap.remove(); match.paused = false; }));
    m.appendChild(button('HOW TO PLAY', '', () => { wrap.remove(); this.howto(true); }));
    m.appendChild(button('QUIT MATCH', '', () => { wrap.remove(); this.app.quitMatch(); }));
    wrap.appendChild(m);
    this.root.appendChild(wrap);
  }

  // ------------------------------------------------------------ results
  results(game, me, won, stars, online, summary) {
    this.clear();
    const s = el('div', 'screen');
    s.style.background = 'rgba(20,14,36,.88)';
    const head = el('div', 'results-head');
    head.appendChild(el('div', 'big', `<span style="color:${won ? '#8ee23a' : '#ff5a6e'}">${won ? 'VICTORY' : 'DEFEAT'}</span>`));
    const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
    head.appendChild(el('div', 't16 dim', `${mins}:${String(secs).padStart(2, '0')} · Blue ${game.score.blue} - ${game.score.red} Red · <span class="gold-t">+${stars} ★</span>`));
    s.appendChild(head);
    const wrap = el('div', 'scroll grow');
    if (summary && summary.ladder) {
      const L = summary.ladder;
      head.appendChild(el('div', 't16 ' + (L.won ? 'gold-t' : 'dim'), L.won ? (L.first ? (L.last ? `LADDER CONQUERED! +${L.reward}★` : `Rung ${L.i + 1} cleared: ${L.rival} is beaten. +${L.reward}★`) : `${L.rival} beaten again.`) : `${L.rival} holds rung ${L.i + 1}. Run it back.`));
    }
    if (summary && (summary.highlights.length || summary.daily.length || summary.mastery || (summary.ach && summary.ach.length))) {
      const box = el('div', 'res-sum');
      if (summary.highlights.length) {
        const hl = el('div', 'hl-row');
        for (const [k, v] of summary.highlights) hl.appendChild(el('div', 'hl px-panel', `<span class="t8 dim">${k}</span><span class="gold-t">${v}</span>`));
        box.appendChild(hl);
      }
      const side = el('div', 'res-side');
      if (summary.mastery) {
        const M = summary.mastery;
        side.appendChild(el('div', 't16', `<span style="color:${RANGERS[M.ranger].color}">${RANGERS[M.ranger].name}</span> mastery ${M.lv}${M.up ? ' <span class="gold-t">LEVEL UP!</span>' : ''} <span class="dim">+${M.gain} xp</span>`));
        const bar = el('div', 'statbar'); const i = el('i'); i.style.width = Math.round((M.into / M.need) * 100) + '%'; bar.appendChild(i); side.appendChild(bar);
      }
      for (const d of summary.daily) side.appendChild(el('div', 't8', `${d.done ? '<span class="gold-t">DONE +3★</span>' : '<span class="dim">DAILY</span>'} ${d.text} <span class="dim">${Math.min(d.after, d.n)}/${d.n}</span>`));
      if (summary.allDaily) side.appendChild(el('div', 't8 gold-t', 'ALL DAILIES DONE +5★'));
      for (const a of summary.ach || []) side.appendChild(el('div', 't8 ach-new', `<span class="gold-t">ACHIEVEMENT</span> ${a.name} <span class="dim">${a.desc}</span> <span class="gold-t">+${a.stars}★</span>`));
      box.appendChild(side);
      wrap.appendChild(box);
    }
    const t = el('table', 'table');
    t.innerHTML = '<tr><th></th><th>RANGER</th><th>LV</th><th>K/D/A</th><th>CS</th><th>BODIES</th><th>DMG</th></tr>';
    for (const team of ['blue', 'red']) {
      for (const r of game.rangers.filter((x) => x.team === team)) {
        const tr = el('tr', r === me ? 'me' : '');
        const sp = el('td'); sp.appendChild(sprite(rangerFrames(r.ranger, r.stage)[0], 1, { box: [24, 24] }));
        tr.appendChild(sp);
        tr.appendChild(el('td', 'nm', `<span style="color:${team === 'blue' ? '#4fc3ff' : '#ff5a6e'}">■</span> ${r === me ? (this.p.name || 'You') : r.name}`));
        tr.appendChild(el('td', '', r.level));
        tr.appendChild(el('td', '', `${r.stats.kills}/${r.stats.deaths}/${r.stats.assists}`));
        tr.appendChild(el('td', '', r.stats.cs));
        tr.appendChild(el('td', '', r.stats.bodies));
        tr.appendChild(el('td', '', Math.round(r.stats.dmg)));
        t.appendChild(tr);
      }
    }
    wrap.appendChild(t);
    s.appendChild(wrap);
    const r = el('div', 'row');
    r.style.justifyContent = 'center';
    r.appendChild(button('MENU', '', () => this.title()));
    const again = summary && summary.ladder ? (summary.ladder.won && !summary.ladder.last ? 'NEXT RUNG' : 'REMATCH') : 'PLAY AGAIN';
    r.appendChild(button(online ? 'ONLINE' : again, 'gold', () => (online ? this.online() : this.app.startMatch(this.app.buildModeMatch(this.p.settings.mode || 'classic', Math.min(LADDER.length - 1, this.p.ladder || 0))))));
    s.appendChild(r);
    this.mount(s);
  }
}
