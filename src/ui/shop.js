// The weapon upgrade machine, as a slide-in panel. Purchases are sent as
// commands so they work the same locally, for bots and over the network.
//
// The panel is built once per "shape" (weapon slot, owned upgrades, stage) and
// then patched in place every frame: gold ticking up never rebuilds the DOM, so
// taps are never swallowed and the list keeps its scroll position.

import { UPGRADES, CLASSES, TRAITS, ELEMENT_INFO } from '../data/weapons.js';
import { wstats } from '../game/combat.js';
import { sfx } from '../core/audio.js';
import { el, sprite } from './menus.js';

const CATS = ['element', 'behavior', 'handling', 'stats'];

export class Shop {
  constructor(app) {
    this.app = app;
    this.open = false;
    this.node = null;
    this.slot = 0;
    this.shape = '';
    this.sel = null; // { cat, id }
    this.pending = null; // purchase sent, waiting for the sim to apply it
  }

  toggle() { if (this.open) this.close(); else this.show(); }

  close() {
    if (this.open) sfx('close');
    this.open = false;
    if (this.node) this.node.remove();
    this.node = null;
    this.pending = null;
  }

  show() {
    const match = this.app.match;
    if (!match) return;
    const me = match.me();
    if (!me || !match.game.canShop(me)) { sfx('error'); return; }
    this.open = true;
    sfx('open');
    this.shape = '';
    if (this.slot === 1 && me.stage < 1) this.slot = 0;
    this.node = el('div', 'shop px-panel');
    // swallow touches so nothing leaks through to the game canvas
    for (const ev of ['pointerdown', 'touchstart']) this.node.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    document.getElementById('ui').appendChild(this.node);
    this.refresh();
  }

  // ---------------------------------------------------------------- state helpers
  ctx() {
    const match = this.app.match;
    if (!match) return null;
    const me = match.me();
    if (!me) return null;
    return { match, game: match.game, me, w: me.weapons[this.slot] };
  }

  info(c, cat, o) {
    const { game, me, w } = c;
    const def = game.weapons.byId[w.def];
    let owned, cost, maxed = false, tier = 0;
    if (cat === 'stats') {
      tier = w.upgrades.stats[o.id];
      maxed = tier >= 3;
      owned = maxed;
      cost = maxed ? 0 : game.upgradeCost(me, cat, o.id, w);
    } else {
      owned = w.upgrades[cat] === o.id || (cat === 'element' && def.element === o.id && !w.upgrades.element);
      cost = game.upgradeCost(me, cat, o.id, w);
    }
    return { owned, maxed, tier, cost, poor: !owned && me.gold < cost };
  }

  buy(cat, opt) {
    const c = this.ctx();
    if (!c) return;
    const cmd = { t: 'buy', slot: this.slot, cat, opt };
    if (c.match.cfg.remote) c.match.cfg.net.sendCommand(cmd);
    else c.me.cmds.push(cmd);
    this.pending = { cat, opt, t: performance.now() };
    sfx('ui');
  }

  // ---------------------------------------------------------------- per-frame
  refresh() {
    const c = this.ctx();
    if (!c || !this.node) { if (this.open) this.close(); return; }
    if (!c.game.canShop(c.me)) { this.close(); return; }
    const shape = JSON.stringify([this.slot, c.w.def, c.w.upgrades, c.me.stage]);
    if (shape !== this.shape) {
      const keepScroll = this.list ? this.list.scrollTop : 0;
      this.shape = shape;
      this.pending = null;
      this.build(c);
      this.list.scrollTop = keepScroll;
    }
    if (this.pending && performance.now() - this.pending.t > 1500) this.pending = null;
    this.patch(c);
  }

  build(c) {
    const { game, me, w } = c;
    const n = this.node;
    n.innerHTML = '';
    // header
    const head = el('div', 'row shop-head');
    head.appendChild(el('div', 't24 gold-t grow', 'UPGRADE MACHINE'));
    this.goldEl = el('div', 'shop-gold', '');
    head.appendChild(this.goldEl);
    const x = el('button', 'px-btn small shop-x', 'X');
    x.addEventListener('click', () => this.close());
    head.appendChild(x);
    n.appendChild(head);

    const cols = el('div', 'shop-cols');
    const left = el('div', 'col shop-left');
    // weapon tabs
    const tabs = el('div', 'row shop-tabs');
    for (let i = 0; i < 2; i++) {
      const ww = me.weapons[i];
      const def = game.weapons.byId[ww.def];
      const locked = i === 1 && me.stage < 1;
      const b = el('button', 'px-btn small shop-tab' + (i === this.slot ? ' sel' : '') + (locked ? ' locked' : ''));
      b.appendChild(sprite(def.sprite, 1, { box: [40, 20], maxScale: 2 }));
      b.appendChild(el('span', 'clip', locked ? 'AT SUPER' : def.name.split(' ').slice(-1)[0]));
      b.addEventListener('click', () => {
        if (locked) { sfx('error'); return; }
        if (this.slot === i) return;
        sfx('uiselect'); this.slot = i; this.sel = null; this.list = null; this.refresh();
      });
      tabs.appendChild(b);
    }
    left.appendChild(tabs);
    // categories
    const list = el('div', 'col scroll grow shop-list');
    this.list = list;
    this.chips = [];
    for (const cat of CATS) {
      const U = UPGRADES[cat];
      const row = el('div', 'cat');
      row.appendChild(el('div', 'cat-name', U.name.toUpperCase()));
      const chips = el('div', 'chips');
      for (const o of U.options) {
        const chip = el('button', 'chip');
        const lab = el('span', 'clip', o.name);
        const pr = el('span', 'pr', '');
        chip.appendChild(lab); chip.appendChild(pr);
        if (cat === 'element') chip.style.borderLeft = `4px solid ${ELEMENT_INFO[o.id].color}`;
        chip.addEventListener('click', () => {
          const same = this.sel && this.sel.cat === cat && this.sel.id === o.id;
          if (same) { this.tryBuy(); return; } // second tap buys, like before
          sfx('uiselect');
          this.sel = { cat, id: o.id };
          this.detailKey = '';
          this.patch(this.ctx());
        });
        chips.appendChild(chip);
        this.chips.push({ chip, lab, pr, cat, o });
      }
      row.appendChild(chips);
      list.appendChild(row);
    }
    left.appendChild(list);
    cols.appendChild(left);

    // detail card
    const det = el('div', 'col shop-detail');
    this.detTitle = el('div', 'shop-dt', '');
    this.detCat = el('div', 't8 dim', '');
    this.detDesc = el('div', 'shop-dd grow', '');
    this.detStats = el('div', 'shop-ds', '');
    this.buyBtn = el('button', 'px-btn gold shop-buy', 'BUY');
    this.buyBtn.addEventListener('click', () => this.tryBuy());
    det.appendChild(this.detTitle);
    det.appendChild(this.detCat);
    det.appendChild(this.detDesc);
    det.appendChild(this.detStats);
    det.appendChild(this.buyBtn);
    cols.appendChild(det);
    n.appendChild(cols);
    this.goldShown = -1;
    this.detailKey = '';
  }

  tryBuy() {
    const c = this.ctx();
    if (!c || !this.sel || this.pending) return;
    const o = UPGRADES[this.sel.cat].options.find((x) => x.id === this.sel.id);
    const st = this.info(c, this.sel.cat, o);
    if (st.owned) { sfx('error'); return; }
    if (st.poor) { sfx('error'); this.buyBtn.classList.remove('shake'); void this.buyBtn.offsetWidth; this.buyBtn.classList.add('shake'); return; }
    this.buy(this.sel.cat, this.sel.id);
    this.patch(c);
  }

  patch(c) {
    if (!c || !this.node) return;
    const { game, me, w } = c;
    const gold = Math.floor(me.gold);
    if (gold !== this.goldShown) { this.goldShown = gold; this.goldEl.textContent = `${gold}g`; }
    for (const ch of this.chips) {
      const st = this.info(c, ch.cat, ch.o);
      const selected = this.sel && this.sel.cat === ch.cat && this.sel.id === ch.o.id;
      const cls = 'chip' + (st.owned ? ' own' : '') + (st.poor ? ' poor' : '') + (selected ? ' tip-on' : '');
      if (ch.chip.className !== cls) ch.chip.className = cls;
      const label = ch.cat === 'stats' ? `${ch.o.name} ${'■'.repeat(st.tier)}${'□'.repeat(3 - st.tier)}` : ch.o.name;
      if (ch.lab.textContent !== label) ch.lab.textContent = label;
      const pr = st.owned ? (ch.cat === 'stats' ? 'MAX' : 'OWNED') : `${st.cost}g`;
      if (ch.pr.textContent !== pr) ch.pr.textContent = pr;
    }
    // detail
    const def = game.weapons.byId[w.def];
    const s = wstats(game, me, w);
    let key, title, cat, desc, btn, btnCls;
    if (!this.sel) {
      title = def.name;
      cat = `${CLASSES[def.cls].name.toUpperCase()} · ${TRAITS[def.trait] ? TRAITS[def.trait].name.toUpperCase() : 'SIGNATURE'}`;
      desc = def.desc + '<br><span class="dim">Tap an upgrade to see what it does.</span>';
      btn = 'PICK AN UPGRADE'; btnCls = 'px-btn shop-buy locked';
    } else {
      const U = UPGRADES[this.sel.cat];
      const o = U.options.find((x) => x.id === this.sel.id);
      const st = this.info(c, this.sel.cat, o);
      title = o.name;
      cat = U.name.toUpperCase() + (this.sel.cat === 'stats' ? ` · TIER ${Math.min(3, st.tier + (st.maxed ? 0 : 1))}/3` : '');
      desc = o.desc;
      if (this.sel.cat !== 'stats' && w.upgrades[this.sel.cat] && !st.owned) {
        const cur = U.options.find((x) => x.id === w.upgrades[this.sel.cat]);
        if (cur) desc += `<br><span class="dim">Replaces ${cur.name}.</span>`;
      }
      if (this.sel.cat === 'element' && def.element && def.element !== o.id && !st.owned) desc += `<br><span class="dim">Overrides the built-in ${ELEMENT_INFO[def.element].name}.</span>`;
      if (this.pending) { btn = 'BUYING…'; btnCls = 'px-btn shop-buy locked'; }
      else if (st.owned) { btn = st.maxed ? 'MAXED' : 'EQUIPPED'; btnCls = 'px-btn shop-buy own'; }
      else if (st.poor) { btn = `NEED ${st.cost - gold}g MORE`; btnCls = 'px-btn shop-buy poor'; }
      else { btn = `BUY · ${st.cost}g`; btnCls = 'px-btn gold shop-buy'; }
    }
    const statsLine = s.cls.energy ? 'Energy weapon' : s.cls.melee ? 'Melee' : `Mag ${s.mag} · Reload ${s.reload.toFixed(1)}s`;
    const stats = `DMG ${Math.round(s.dmg)} · ${statsLine}${s.element ? ' · ' + ELEMENT_INFO[s.element].name : ''}`;
    key = [title, cat, desc, stats].join('|');
    if (key !== this.detailKey) {
      this.detailKey = key;
      this.detTitle.textContent = title;
      this.detCat.textContent = cat;
      this.detDesc.innerHTML = desc;
      this.detStats.textContent = stats;
    }
    if (this.buyBtn.textContent !== btn) this.buyBtn.textContent = btn;
    const keepShake = this.buyBtn.classList.contains('shake') ? ' shake' : '';
    if (this.buyBtn.className !== btnCls + keepShake) this.buyBtn.className = btnCls + keepShake;
  }

  // a purchase landed (from the sim's 'bought' event)
  onBought() {
    this.pending = null;
    if (this.buyBtn) { this.buyBtn.classList.remove('pop'); void this.buyBtn.offsetWidth; this.buyBtn.classList.add('pop'); }
  }
}
