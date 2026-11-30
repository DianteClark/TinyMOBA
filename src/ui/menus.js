// DOM menus: title, loadout, armory, how-to, settings, results, pause.

import { Assets, anim, frameSize, skinFrame } from '../core/assets.js';
import { View } from '../core/view.js';
import { sfx, setSound, playMusic } from '../core/audio.js';
import { RANGERS, RANGER_IDS, STAGES, ACTIVES, SKINS } from '../data/rangers.js';
import { CLASSES, TRAITS, RARITY, ELEMENT_INFO, FAMILIES } from '../data/weapons.js';
import { CREATURES, SKILLS } from '../data/creatures.js';
import { DIFFICULTY } from '../game/bot.js';
import { SUMMONS, SUMMON_IDS, ATTACHMENTS, ATTACH_IDS, ELEMENT_PERKS, ELEMENT_IDS, BEHAVIORS, BEHAVIOR_IDS, BODY_PERKS, BODY_IDS, RANGER_PASSIVES } from '../data/loadout.js';
import { ARENAS } from '../game/arenas.js';
import { setTeamPalette } from './palette.js';
import { exportCode, importCode } from '../core/storage.js';
import { dailies, dailyText, masteryLevel, DAILY_REWARD, DAILY_BONUS, ACHIEVEMENTS } from '../core/progress.js';

// ---------------------------------------------------------------- helpers
const NEWS = {
  id: 'tr-1',
  title: 'WELCOME TO TINY RANGER',
  items: [
    ['Team Deathmatch.', 'Four arenas, 2v2 up to 4v4. First team to the score limit wins. Respawns are quick.'],
    ['Summon streaks.', 'Takedowns and assists earn streak points. Hit the marks on the bar and a summon is banked: tap CALL to bring in Pup Packs, a Guard Wolf, a Boar Stampede, a Rex, or ride a Polar Bear. Dying resets the bar, not your banked summons.'],
    ['Perks.', 'Pick an Element, a Behavior and a Body perk. Every bullet carries a light element effect, and the LAST bullet in your magazine is a finisher: freeze, paralyze, ignite, poison burst or a soaking splash.'],
    ['Attachments.', 'Two per loadout: Heavy Barrel, Hair Trigger, Long Barrel, Precision Sight, Extended Mag, Speed Loader or Quick Grip.'],
    ['Team combos.', 'Soak someone and a teammate\'s Shock rounds chain lightning through them. Frost on soaked foes freezes them.'],
    ['Your progress carries on.', 'Guns, stars, dailies, mastery, skins and achievements are all here, rebuilt for the arena.'],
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
    left.appendChild(el('div', 'logo', 'Tiny Ranger<small>Streaks summon beasts.</small>'));
    const menu = el('div', 'title-menu');
    menu.appendChild(button('PLAY VS BOTS', 'gold big', () => this.setup()));
    menu.appendChild(button('ONLINE', '', () => this.online()));
    menu.appendChild(button('ARMORY', '', () => this.armory()));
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
    info.appendChild(el('div', 't16 clip', `<span style="color:${RANGERS[lo.ranger].color}">${RANGERS[lo.ranger].name}</span> <span class="dim">${(lo.summons || []).map((id) => SUMMONS[id] ? SUMMONS[id].name.split(' ').pop() : '').join(' · ')}</span>`));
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
      row.appendChild(el('div', 't16 grow', `${h.k}/${h.d}/${h.a} <span class="dim">· ${h.pts || 0} pts · ${h.arena || ''} · ${Math.floor(h.t / 60)}:${String(h.t % 60).padStart(2, '0')}${h.online ? ' · online' : ''}</span>`));
      right.appendChild(row);
    }
    // achievements
    const got = this.p.ach || {};
    right.appendChild(el('div', 'section-label', `ACHIEVEMENTS ${Object.keys(got).length}/${ACHIEVEMENTS.length}`));
    const ag = el('div', 'ach-grid');
    for (const a of ACHIEVEMENTS) ag.appendChild(el('div', 'ach px-panel' + (got[a.id] ? ' got' : ''), `<div class="t16">${got[a.id] ? '★ ' : ''}${a.name}</div><div class="t8 dim">${a.desc}</div><div class="t8 gold-t">+${a.stars}★</div>`));
    right.appendChild(ag);
    const st = this.p.stats;
    right.appendChild(el('div', 't8 dim', `ALL TIME: ${st.wins}W / ${st.matches} · ${st.kills} takedowns · ${st.summons || 0} summons · best ${st.best || 0} in a match`));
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
    tb.appendChild(button('START ▶', 'gold', () => this.app.startMatch(this.app.buildBotMatch({}))));
    s.appendChild(tb);
    const grid = el('div', 'setup grow');
    const lo = this.p.loadout;
    const st = this.p.settings;
    // left: ranger, skin, match options
    const left = el('div', 'col scroll');
    left.appendChild(el('div', 'section-label', 'RANGER'));
    const rg = el('div', 'ranger-grid');
    const descBox = el('div', 'desc-box px-panel');
    const showR = (id) => { const A = ACTIVES[id], P = RANGER_PASSIVES[id]; descBox.innerHTML = `<span style="color:${RANGERS[id].color}">${RANGERS[id].name}</span> · <span class="gold-t">${P.name}</span> ${P.desc}<br><span style="color:${RANGERS[id].color}">${A.name}</span> <span class="dim">(${A.cd}s)</span> ${A.desc}`; };
    for (const id of RANGER_IDS) {
      const c = el('div', 'rcard px-panel' + (lo.ranger === id ? ' sel' : ''));
      c.appendChild(sprite(rangerFrames(id), 1.5));
      c.addEventListener('click', () => { sfx('uiselect'); lo.ranger = id; this.app.save(); rg.querySelectorAll('.rcard').forEach((n) => n.classList.remove('sel')); c.classList.add('sel'); showR(id); });
      rg.appendChild(c);
    }
    left.appendChild(rg);
    showR(lo.ranger);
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
    left.appendChild(el('div', 'section-label', 'MATCH'));
    const opts = el('div', 'row wrap');
    opts.appendChild(this.cycler('VS', Object.keys(DIFFICULTY).map((k) => [k, DIFFICULTY[k].name.toUpperCase()]), () => st.difficulty, (v) => { st.difficulty = v; this.app.save(); }));
    opts.appendChild(this.cycler('SIZE', [[2, '2v2'], [3, '3v3'], [4, '4v4']], () => st.teamSize || 4, (v) => { st.teamSize = v; this.app.save(); }));
    left.appendChild(opts);
    left.appendChild(this.cycler('ARENA', [['random', 'RANDOM']].concat(ARENAS.map((a) => [a.id, a.name.toUpperCase()])), () => st.arena || 'random', (v) => { st.arena = v; this.app.save(); }));
    grid.appendChild(left);
    // right: guns, attachments, perks, summons
    const right = el('div', 'col scroll');
    right.appendChild(el('div', 'section-label', 'GUNS'));
    right.appendChild(this.weaponSlot('PRIMARY', lo.primary, () => this.armory('primary')));
    right.appendChild(this.weaponSlot('SECONDARY', lo.secondary, () => this.armory('secondary')));
    const info = el('div', 'desc-box px-panel t8');
    const say = (html) => { info.innerHTML = html; };
    const chips = (label, ids, data, isOn, onTap, max) => {
      right.appendChild(el('div', 'section-label', label));
      const row = el('div', 'chips');
      const draw = () => {
        row.innerHTML = '';
        for (const id of ids) {
          const d = data[id];
          const c = el('div', 'chip' + (isOn(id) ? ' sel' : ''), d.name);
          c.addEventListener('click', () => { onTap(id); this.app.save(); sfx('uiselect'); draw(); say(`<span class="gold-t">${d.name}</span> ${d.desc || ''}${d.each ? `<br>Every bullet: ${d.each}<br><span class="gold-t">Last bullet:</span> ${d.finisher}` : ''}`); });
          row.appendChild(c);
        }
      };
      draw();
      right.appendChild(row);
    };
    lo.attach = lo.attach || [];
    chips('ATTACHMENTS (PICK 2)', ATTACH_IDS, ATTACHMENTS, (id) => lo.attach.includes(id), (id) => {
      if (lo.attach.includes(id)) lo.attach = lo.attach.filter((x) => x !== id);
      else { lo.attach.push(id); if (lo.attach.length > 2) lo.attach.shift(); }
    });
    chips('ELEMENT PERK', ELEMENT_IDS, ELEMENT_PERKS, (id) => lo.element === id, (id) => { lo.element = id; });
    chips('BEHAVIOR PERK', BEHAVIOR_IDS, BEHAVIORS, (id) => lo.behavior === id, (id) => { lo.behavior = id; });
    chips('BODY PERK', BODY_IDS, BODY_PERKS, (id) => lo.body === id, (id) => { lo.body = id; });
    right.appendChild(info);
    say(`<span class="gold-t">${ELEMENT_PERKS[lo.element].name}</span> every bullet: ${ELEMENT_PERKS[lo.element].each} <span class="gold-t">Last bullet:</span> ${ELEMENT_PERKS[lo.element].finisher}`);
    // summons
    right.appendChild(el('div', 'section-label', 'SUMMONS (PICK 3)'));
    lo.summons = lo.summons || [];
    const sg = el('div', 'summon-grid');
    const drawS = () => {
      sg.innerHTML = '';
      const ids = SUMMON_IDS.slice().sort((a, b) => SUMMONS[a].cost - SUMMONS[b].cost);
      for (const id of ids) {
        const S = SUMMONS[id], d = CREATURES[S.kind];
        const on = lo.summons.includes(id);
        const c = el('div', 'summon px-panel' + (on ? ' sel' : ''));
        c.appendChild(sprite(anim(d.dir, d.idle), 1, { box: [34, 30], maxScale: 2 }));
        const t = el('div', 'col grow'); t.style.gap = '1px';
        t.appendChild(el('div', 't8 clip', S.name));
        t.appendChild(el('div', 't8 gold-t', `${S.cost} pts`));
        c.appendChild(t);
        c.addEventListener('click', () => {
          sfx('uiselect');
          if (on) lo.summons = lo.summons.filter((x) => x !== id);
          else { lo.summons.push(id); if (lo.summons.length > 3) lo.summons.shift(); }
          this.app.save(); drawS();
          say(`<span class="gold-t">${S.name}</span> · ${S.cost} streak points<br>${S.desc}`);
        });
        sg.appendChild(c);
      }
    };
    drawS();
    right.appendChild(sg);
    right.appendChild(el('div', 't8 dim', 'Takedown 100 · assist 50 · summon down 50. Dying resets your streak points; banked summons stay.'));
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
    let cls = pickFor === 'secondary' ? 'pistol' : 'all';
    let selected = this.p.loadout[pickFor || 'primary'];
    const unlocked = new Set(this.p.unlocked.weapons);
    const render = () => {
      grid.innerHTML = '';
      const list = this.app.weapons.list.filter((w) => cls === 'all' || w.cls === cls)
        .filter((w) => pickFor !== 'secondary' || ['pistol', 'smg', 'melee', 'throw'].includes(w.cls))
        .sort((a, b) => (unlocked.has(b.id) - unlocked.has(a.id)) || (a.rarity - b.rarity) || a.cls.localeCompare(b.cls));
      for (const w of list) {
        const own = unlocked.has(w.id);
        const cell = el('div', 'wcell px-panel' + (own ? '' : ' locked') + (w.id === selected ? ' sel' : ''));
        cell.style.borderColor = w.id === selected ? '' : RARITY[w.rarity].color + '88';
        cell.appendChild(sprite(w.sprite, 2, { box: [64, 32], maxScale: 2 }));
        cell.appendChild(el('div', 'nm', w.name.split(' ').slice(-1)[0]));
        if (!own) cell.appendChild(el('div', 'lk', `★${RARITY[w.rarity].cost}`));
        if (w.id === this.p.loadout.primary) cell.appendChild(el('div', 'eq', 'P'));
        if (w.id === this.p.loadout.secondary) cell.appendChild(el('div', 'eq', 'S'));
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
        if (pickFor !== 'secondary') acts.appendChild(button('EQUIP PRIMARY', 'gold', () => { this.p.loadout.primary = w.id; if (this.p.loadout.secondary === w.id) this.p.loadout.secondary = this.app.weapons.starters[0]; this.app.save(); if (pickFor) this.setup(); else { render(); showDetail(w); } }));
        if (side && pickFor !== 'primary') acts.appendChild(button('EQUIP SECONDARY', '', () => { this.p.loadout.secondary = w.id; if (this.p.loadout.primary === w.id) this.p.loadout.primary = this.app.weapons.starters[2]; this.app.save(); if (pickFor) this.setup(); else { render(); showDetail(w); } }));
        if (!side && pickFor === 'secondary') acts.appendChild(el('div', 't16 dim', 'Secondaries: pistols, SMGs, melee, throwables.'));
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

  howto(inMatch) {
    const pages = [
      { art: rangerFrames('blu'), title: 'Move & shoot', text: ['Left thumb anywhere on the left half: move.', 'Right stick: drag to aim and fire. Tap it for a quick auto-aimed shot, or hold it still to auto-fire.', 'Snipers only fire when you drag to aim.'] },
      { art: anim('wood/players/blu', 'walk'), title: 'Team Deathmatch', text: ['Two teams, one arena. Every takedown scores a point for your team; first to the limit wins.', 'If time runs out level, it goes to sudden death: next takedown wins.', 'You respawn in a few seconds at the spot furthest from enemies.'] },
      { art: ['forest/weapons/bullets/elettric_bullets/rifle_bullet'], title: 'Perks and the last bullet', text: ['Your Element perk rides on every bullet: burns, slows, zaps, poison or soak.', 'The LAST bullet in each magazine is a finisher. Fire it at the right moment: freeze, paralyze, ignite, poison burst or splash. Reload early and you lose it.', 'Behavior perk: pierce, wall bounce, homing or split shot.'] },
      { art: anim('forest/enemies/enemy_23', 'enemy_23_run'), title: 'Summon streaks', text: ['Takedowns (100), assists (50) and downing enemy summons (50) fill your streak bar.', 'Reach a summon\'s mark and it\'s banked. Tap the gold CALL button to bring it in.', 'Dying resets the bar but keeps banked summons. Pick your three on the loadout screen.'] },
      { art: rangerFrames('purple'), title: 'Your ranger', text: ['Each ranger has a passive and a skill on the coloured button: Firebomb, Riptide, Bloom, Tesla Mine, Blink or Frost Guard.', 'DODGE makes you untouchable for a moment. Health comes back after a few seconds out of the fight.', 'Green bushes heal you.'] },
      { art: ['new_tileset/tileset/fire_trap_1'], title: 'Hazards', text: ['The arena floats in the void. Knockback can throw anyone over the edge or into a pit.', 'Lava burns, acid poisons, water soaks. Vents and spikes cycle on a timer.', 'Walls stop bullets. Rocks and trees only stop feet.'] },
      { art: ['forest/weapons/bullets/fire_bullets/rifle_bullet'], title: 'Elements', text: ['Water soaks → Electric chains, Frost freezes.', 'Poison + Fire explodes. Fire on frozen makes steam.', 'Freeze and paralyze can\'t be chained: a target gets a few seconds of immunity.'] },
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
    m.appendChild(el('p', '', 'Paste a Tiny Ranger backup code. This replaces your current progress.'));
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
    for (const [k, label] of [['attack', 'PUSH!'], ['defend', 'HOLD HERE!'], ['crab', 'SUMMON IN!'], ['omw', 'ON MY WAY'], ['help', 'HELP!'], ['nice', 'NICE!']]) {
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
    t.innerHTML = '<tr><th></th><th>RANGER</th><th>PTS</th><th>K/D/A</th><th>SUMMONS</th><th>BEST</th><th>DMG</th></tr>';
    for (const team of ['blue', 'red']) {
      for (const r of game.rangers.filter((x) => x.team === team).sort((a, b) => b.stats.points - a.stats.points)) {
        const tr = el('tr', r === me ? 'me' : '');
        const sp = el('td'); sp.appendChild(sprite(rangerFrames(r.ranger, r.stage)[0], 1, { box: [24, 24] }));
        tr.appendChild(sp);
        tr.appendChild(el('td', 'nm', `<span style="color:${team === 'blue' ? '#4fc3ff' : '#ff5a6e'}">■</span> ${r === me ? (this.p.name || 'You') : r.name}`));
        tr.appendChild(el('td', '', r.stats.points));
        tr.appendChild(el('td', '', `${r.stats.kills}/${r.stats.deaths}/${r.stats.assists}`));
        tr.appendChild(el('td', '', r.stats.summons));
        tr.appendChild(el('td', '', r.stats.maxStreak));
        tr.appendChild(el('td', '', Math.round(r.stats.dmg)));
        t.appendChild(tr);
      }
    }
    wrap.appendChild(t);
    s.appendChild(wrap);
    const r = el('div', 'row');
    r.style.justifyContent = 'center';
    r.appendChild(button('MENU', '', () => this.title()));
    r.appendChild(button('LOADOUT', '', () => this.setup()));
    r.appendChild(button(online ? 'ONLINE' : 'PLAY AGAIN', 'gold', () => (online ? this.online() : this.app.startMatch(this.app.buildBotMatch({})))));
    s.appendChild(r);
    this.mount(s);
  }
}
