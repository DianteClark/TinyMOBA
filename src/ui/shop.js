// The weapon upgrade machine, as a slide-in panel. Purchases are sent as
// commands so they work the same locally, for bots and over the network.

import { UPGRADES, CLASSES, TRAITS, ELEMENT_INFO } from '../data/weapons.js';
import { wstats } from '../game/combat.js';
import { sfx } from '../core/audio.js';
import { el, sprite } from './menus.js';

export class Shop {
  constructor(app) {
    this.app = app;
    this.open = false;
    this.node = null;
    this.slot = 0;
    this.sig = '';
    this.tip = null;
  }

  toggle() { if (this.open) this.close(); else this.show(); }

  close() {
    this.open = false;
    if (this.node) this.node.remove();
    this.node = null;
  }

  show() {
    const match = this.app.match;
    if (!match) return;
    const me = match.me();
    if (!me || !match.game.canShop(me)) return;
    this.open = true;
    sfx('open');
    this.sig = '';
    this.node = el('div', 'shop px-panel');
    document.getElementById('ui').appendChild(this.node);
    this.refresh(true);
  }

  buy(cat, opt) {
    const match = this.app.match;
    const me = match.me();
    const cmd = { t: 'buy', slot: this.slot, cat, opt };
    if (match.cfg.remote) match.cfg.net.sendCommand(cmd);
    else me.cmds.push(cmd);
    sfx('ui');
  }

  refresh(force) {
    const match = this.app.match;
    if (!match || !this.node) { if (this.open) this.close(); return; }
    const game = match.game;
    const me = match.me();
    if (!me) return;
    if (!game.canShop(me)) { this.close(); return; }
    const w = me.weapons[this.slot];
    const sig = JSON.stringify([Math.floor(me.gold), this.slot, w.upgrades, me.stage, this.tip]);
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const n = this.node;
    n.innerHTML = '';
    // header
    const head = el('div', 'row');
    head.appendChild(el('div', 't24 gold-t grow', 'UPGRADE MACHINE'));
    head.appendChild(el('div', 't24 gold-t', `${Math.floor(me.gold)}g`));
    const x = el('button', 'px-btn small', 'X');
    x.addEventListener('click', () => { sfx('close'); this.close(); });
    head.appendChild(x);
    n.appendChild(head);
    // weapon tabs
    const tabs = el('div', 'row');
    for (let i = 0; i < 2; i++) {
      const ww = me.weapons[i];
      const def = game.weapons.byId[ww.def];
      const locked = i === 1 && me.stage < 1;
      const b = el('button', 'px-btn small' + (i === this.slot ? ' sel' : '') + (locked ? ' locked' : ''));
      b.style.display = 'flex'; b.style.alignItems = 'center'; b.style.gap = '6px'; b.style.flex = '1';
      b.appendChild(sprite(def.sprite, 1, { box: [40, 20], maxScale: 2 }));
      b.appendChild(el('span', 'clip', (i === 0 ? '' : 'SIDE: ') + def.name + (locked ? ' (SUPER)' : '')));
      b.addEventListener('click', () => { if (locked) return; sfx('ui'); this.slot = i; this.tip = null; this.refresh(true); });
      tabs.appendChild(b);
    }
    n.appendChild(tabs);
    const def = game.weapons.byId[w.def];
    const s = wstats(game, me, w);
    const body = el('div', 'col scroll grow');
    for (const cat of ['element', 'behavior', 'handling', 'stats']) {
      const U = UPGRADES[cat];
      const row = el('div', 'cat');
      row.appendChild(el('div', 'cat-name', U.name.toUpperCase()));
      const chips = el('div', 'chips');
      for (const o of U.options) {
        let owned, cost, label = o.name;
        if (cat === 'stats') {
          const tier = w.upgrades.stats[o.id];
          owned = tier >= 3;
          cost = owned ? 0 : game.upgradeCost(me, cat, o.id, w);
          label = `${o.name} ${'■'.repeat(tier)}${'□'.repeat(3 - tier)}`;
        } else {
          owned = w.upgrades[cat] === o.id;
          cost = game.upgradeCost(me, cat, o.id, w);
        }
        if (cat === 'element' && def.element === o.id && !w.upgrades.element) { owned = true; }
        const poor = !owned && me.gold < cost;
        const chip = el('button', 'chip' + (owned ? ' own' : '') + (poor ? ' poor' : '') + (this.tip === cat + o.id ? ' tip-on' : ''));
        chip.appendChild(el('span', 'clip', label));
        chip.appendChild(el('span', 'pr', owned ? (cat === 'stats' ? 'MAX' : 'OWNED') : `${cost}g`));
        if (cat === 'element') chip.style.borderLeft = `4px solid ${ELEMENT_INFO[o.id].color}`;
        chip.addEventListener('click', () => {
          if (this.tip !== cat + o.id) { sfx('uiselect'); this.tip = cat + o.id; this.refresh(true); return; }
          if (owned || poor) { sfx('error'); return; }
          this.buy(cat, o.id);
        });
        chips.appendChild(chip);
      }
      row.appendChild(chips);
      body.appendChild(row);
    }
    n.appendChild(body);
    // tip line
    let tipText = `${def.name}: ${TRAITS[def.trait] ? TRAITS[def.trait].name + ' — ' : ''}${def.desc}`;
    if (this.tip) {
      for (const cat of ['element', 'behavior', 'handling', 'stats']) for (const o of UPGRADES[cat].options) if (this.tip === cat + o.id) tipText = `<span class="gold-t">${o.name}</span> — ${o.desc} <span class="dim">(tap again to buy)</span>`;
    }
    const statsLine = s.cls.energy ? 'Energy weapon' : s.cls.melee ? 'Melee' : `Mag ${s.mag} · Reload ${s.reload.toFixed(1)}s`;
    n.appendChild(el('div', 'shop-tip', tipText + `<br><span class="dim">${CLASSES[def.cls].name} · DMG ${Math.round(s.dmg)} · ${statsLine}${s.element ? ' · ' + ELEMENT_INFO[s.element].name : ''}</span>`));
  }
}
