// Online lobby: host a game with an invite code, or join one.

import { el, sprite } from './menus.js';
import { anim } from '../core/assets.js';
import { sfx } from '../core/audio.js';
import { RANGERS, RANGER_IDS, STAGES } from '../data/rangers.js';
import { BotBrain, DIFFICULTY, PERSONALITIES, pickBotLoadout, pickBotKit } from '../game/bot.js';
import { ATTACH_IDS, ELEMENT_IDS, BEHAVIOR_IDS, BODY_IDS, SUMMON_IDS } from '../data/loadout.js';
import { ARENA_IDS } from '../game/arenas.js';
import { RNG } from '../game/rng.js';
import { loadPeer, makeCode, NetHost, NetGuest } from '../net/net.js';

function btn(label, cls, fn) {
  const b = el('button', 'px-btn ' + (cls || ''), label);
  b.addEventListener('click', (e) => { e.stopPropagation(); sfx('ui'); fn(); });
  return b;
}

export class OnlineUI {
  constructor(app) {
    this.app = app;
    this.menus = app.menus;
    this.net = null;
  }

  get p() { return this.app.profile; }

  myInfo() {
    const lo = this.p.loadout;
    return { name: this.p.name || 'Ranger', ranger: lo.ranger, skin: (this.p.skins || {})[lo.ranger] || 'classic', loadout: [lo.primary, lo.secondary], kit: { attach: lo.attach, element: lo.element, behavior: lo.behavior, body: lo.body, summons: lo.summons } };
  }

  menu() {
    this.leave();
    const s = el('div', 'screen solid');
    s.appendChild(this.menus.topbar('PLAY ONLINE', () => this.menus.title()));
    const body = el('div', 'row grow');
    body.style.alignItems = 'stretch';
    const host = el('div', 'px-panel col grow');
    host.style.padding = '14px';
    host.appendChild(el('div', 't24 gold-t', 'HOST'));
    host.appendChild(el('div', 't16', 'Get a 5-letter code and send it to friends. Empty seats are filled with bots.'));
    host.appendChild(el('div', 'grow'));
    host.appendChild(btn('HOST A GAME', 'gold', () => this.host()));
    body.appendChild(host);
    const join = el('div', 'px-panel col grow');
    join.style.padding = '14px';
    join.appendChild(el('div', 't24 gold-t', 'JOIN'));
    join.appendChild(el('div', 't16', 'Type the code your friend sees on their screen.'));
    const inp = el('input', 'px-in');
    inp.maxLength = 5;
    inp.autocapitalize = 'characters';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.placeholder = 'CODE';
    inp.style.fontSize = '32px'; inp.style.textAlign = 'center'; inp.style.letterSpacing = '6px';
    inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    join.appendChild(inp);
    join.appendChild(el('div', 'grow'));
    join.appendChild(btn('JOIN', 'gold', () => { if (inp.value.length === 5) this.join(inp.value); else this.menus.toast('Codes are 5 characters'); }));
    body.appendChild(join);
    s.appendChild(body);
    s.appendChild(el('div', 't16 dim', 'Online play needs an internet connection. Keep the app open: if the host leaves, the match ends.'));
    this.menus.mount(s);
  }

  leave() {
    if (this.net) { this.net.close(); this.net = null; }
  }

  status(title, text, back) {
    const s = el('div', 'screen solid');
    s.appendChild(this.menus.topbar(title, back || (() => this.menu())));
    const box = el('div', 'col grow');
    box.style.alignItems = 'center'; box.style.justifyContent = 'center';
    box.appendChild(el('div', 't24', text));
    this.menus.mount(s.appendChild(box) && s);
  }

  // ------------------------------------------------------------ host
  async host() {
    this.status('HOSTING', 'Opening a room…');
    let Peer;
    try { Peer = await loadPeer(); } catch (e) { this.status('OFFLINE', e.message); return; }
    const code = makeCode();
    this.difficulty = this.p.settings.difficulty;
    this.slots = [{ kind: 'host', team: 'blue', info: this.myInfo() }];
    this.net = new NetHost(Peer, code, {
      onOpen: () => this.hostLobby(),
      onError: (e) => this.status('ERROR', e.type === 'unavailable-id' ? 'Code clash, try again' : (e.message || 'Connection problem')),
      onJoin: (c) => {
        const blue = this.slots.filter((s) => s.team === 'blue').length;
        const red = this.slots.filter((s) => s.team === 'red').length;
        this.slots.push({ kind: 'guest', team: red < blue ? 'red' : blue < 4 ? 'blue' : 'red', info: c.info, peer: c.conn.peer });
        sfx('convert');
        this.hostLobby();
      },
      onLeave: (c) => {
        this.slots = this.slots.filter((s) => s.peer !== c.conn.peer);
        if (!this.app.match) this.hostLobby();
        else this.app.match.hud.say(`${c.info ? c.info.name : 'A player'} left`, '#ff8a8a', 2, 'A bot took over');
      },
      onBotTakeover: (r) => {
        const m = this.app.match;
        if (!m || m.game !== this.net.game) return;
        m.brains.push(new BotBrain(m.game, r, r.bot.difficulty, r.bot.personality));
        m.game.addFeed(`${r.name} disconnected. A bot took over`, 'none');
      },
      onRejoin: (r) => {
        const m = this.app.match;
        if (!m) return;
        m.brains = m.brains.filter((b) => b.r !== r);
        r.input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, tap: false, skill: false, swap: false, reload: false, ult: false, eject: false, recall: false, ability: false };
        m.game.addFeed(`${r.name} is back`, 'none');
      },
      onChat: (id, k) => { if (this.app.match) this.app.match.showChat(id, k); },
    });
    this.code = code;
  }

  hostLobby() {
    if (this.app.match) return;
    const s = el('div', 'screen solid');
    s.appendChild(this.menus.topbar('YOUR ROOM', () => { this.leave(); this.menu(); }));
    const body = el('div', 'row grow');
    body.style.alignItems = 'stretch';
    const left = el('div', 'col');
    left.style.width = '230px';
    left.appendChild(el('div', 't16 dim', 'INVITE CODE'));
    left.appendChild(el('div', 'lobby-code', this.code));
    const link = `${location.origin}${location.pathname}?join=${this.code}`;
    left.appendChild(btn('SHARE INVITE', '', async () => {
      try {
        if (navigator.share) await navigator.share({ title: 'Tiny Ranger', text: `Join my Tiny Ranger game! Code ${this.code}`, url: link });
        else { await navigator.clipboard.writeText(link); this.menus.toast('Invite link copied'); }
      } catch (e) { /* cancelled */ }
    }));
    left.appendChild(el('div', 't16 dim', 'BOTS'));
    const keys = Object.keys(DIFFICULTY);
    const db = btn(`${DIFFICULTY[this.difficulty].name.toUpperCase()} ▶`, '', () => {
      this.difficulty = keys[(keys.indexOf(this.difficulty) + 1) % keys.length];
      db.textContent = `${DIFFICULTY[this.difficulty].name.toUpperCase()} ▶`;
      this.hostLobby();
    });
    left.appendChild(db);
    left.appendChild(el('div', 'grow'));
    left.appendChild(btn('START', 'gold big', () => this.hostStart()));
    body.appendChild(left);
    body.appendChild(this.teamLists(true));
    s.appendChild(body);
    this.menus.mount(s);
    this.broadcastLobby();
  }

  lobbyState() {
    return { code: this.code, difficulty: this.difficulty, slots: this.slots.map((s) => ({ kind: s.kind, team: s.team, name: s.info ? s.info.name : '?', ranger: s.info ? s.info.ranger : 'grey', peer: s.peer || null })) };
  }

  broadcastLobby() { if (this.net && this.net.lobby) this.net.lobby(this.lobbyState()); }

  teamLists(editable, state) {
    const st = state || this.lobbyState();
    const wrap = el('div', 'row grow');
    wrap.style.alignItems = 'stretch';
    for (const team of ['blue', 'red']) {
      const col = el('div', 'px-panel col grow');
      col.style.padding = '10px';
      col.appendChild(el('div', 't24', `<span style="color:${team === 'blue' ? '#4fc3ff' : '#ff5a6e'}">${team === 'blue' ? 'BLUE' : 'RED'}</span>`));
      const members = st.slots.filter((s) => s.team === team);
      for (let i = 0; i < 4; i++) {
        const m = members[i];
        const row = el('div', 'wslot px-panel');
        if (m) {
          row.appendChild(sprite(anim(STAGES[0].dir(RANGERS[m.ranger].folder), 'idle'), 1, { box: [28, 28] }));
          row.appendChild(el('div', 'wn clip grow', `${m.name}${m.kind === 'host' ? ' <span class="gold-t">(host)</span>' : ''}`));
          if (editable) {
            row.addEventListener('click', () => {
              const slot = this.slots.find((s) => (s.peer || null) === m.peer && s.kind === m.kind);
              const other = team === 'blue' ? 'red' : 'blue';
              if (this.slots.filter((s) => s.team === other).length >= 4) { this.menus.toast('That team is full'); return; }
              slot.team = other; sfx('ui'); this.hostLobby();
            });
          }
        } else {
          row.appendChild(el('div', 'wt grow', `Bot · ${DIFFICULTY[st.difficulty || 'ranger'].name}`));
        }
        col.appendChild(row);
      }
      wrap.appendChild(col);
    }
    return wrap;
  }

  hostStart() {
    const rng = new RNG((Math.random() * 1e9) | 0);
    const players = [];
    const used = new Set();
    const okKit = (k) => {
      const K = k || {};
      const pick = (v, list, d) => (list.includes(v) ? v : d);
      return {
        attach: (Array.isArray(K.attach) ? K.attach : []).filter((x) => ATTACH_IDS.includes(x)).slice(0, 2),
        element: pick(K.element, ELEMENT_IDS, 'fire'), behavior: pick(K.behavior, BEHAVIOR_IDS, 'pierce'), body: pick(K.body, BODY_IDS, 'tough'),
        summons: (Array.isArray(K.summons) ? K.summons : []).filter((x) => SUMMON_IDS.includes(x)).slice(0, 3),
      };
    };
    for (const team of ['blue', 'red']) {
      const members = this.slots.filter((s) => s.team === team);
      for (const m of members) {
        used.add(m.info.name);
        const lo = Array.isArray(m.info.loadout) ? m.info.loadout.filter((id) => this.app.weapons.byId[id]) : [];
        players.push({ slot: players.length, team, human: m.kind === 'host', netPeer: m.peer || null, ranger: RANGER_IDS.includes(m.info.ranger) ? m.info.ranger : 'blu', skin: ['classic', 'frost', 'shadow', 'gold', 'neon'].includes(m.info.skin) ? m.info.skin : 'classic', loadout: lo.length === 2 ? lo : [this.app.weapons.starters[2], this.app.weapons.starters[0]], kit: okKit(m.info.kit), name: m.info.name });
      }
      for (let i = members.length; i < 4; i++) {
        const pers = rng.pick(Object.keys(PERSONALITIES));
        players.push({ slot: players.length, team, name: this.app.botName(rng, used), ranger: rng.pick(RANGER_IDS), bot: { difficulty: this.difficulty, personality: pers }, loadout: pickBotLoadout({ weapons: this.app.weapons }, pers, rng), kit: pickBotKit(pers, rng) });
      }
    }
    const arena = this.p.settings.arena && this.p.settings.arena !== 'random' ? this.p.settings.arena : rng.pick(ARENA_IDS);
    const wire = { seed: (Math.random() * 1e9) | 0, arena, scoreLimit: 50, players };
    const match = this.app.startMatch({ ...wire, weapons: this.app.weapons, net: this.net, online: true, noTips: true });
    this.net.start(wire, match.game);
  }

  // ------------------------------------------------------------ guest
  async join(code) {
    this.failed = false;
    this.status('JOINING', `Looking for ${code}…`);
    let Peer;
    try { Peer = await loadPeer(); } catch (e) { this.status('OFFLINE', e.message); return; }
    this.net = new NetGuest(Peer, code, this.myInfo(), {
      onConnected: () => { if (!this.failed) this.status('JOINED', 'Waiting for the host to start…'); },
      onLobby: (state) => this.guestLobby(state),
      onError: (e) => { if (!this.app.match) { this.failed = true; this.status('NO LUCK', e.message || 'Could not connect'); } },
      onRejoined: () => { if (this.app.match) { this.app.match.hud.say('RECONNECTED', '#8ee23a', 1.6); } },
      onChat: (id, k) => { if (this.app.match) this.app.match.showChat(id, k); },
      onClose: () => {
        if (this.app.match && this.app.match.cfg.net === this.net) { this.app.quitMatch(); this.menus.toast('Lost the connection to the host'); }
        else if (!this.app.match && !this.failed) this.status('DISCONNECTED', 'The room closed');
      },
      onStart: (cfg, meId) => {
        const match = this.app.startMatch({ ...cfg, weapons: this.app.weapons, remote: true, net: this.net, meId, online: true, noTips: true });
        this.net.game = match.game;
      },
    });
  }

  guestLobby(state) {
    if (this.app.match) return;
    const s = el('div', 'screen solid');
    s.appendChild(this.menus.topbar(`ROOM ${state.code}`, () => { this.leave(); this.menu(); }));
    s.appendChild(el('div', 't16 dim', 'Waiting for the host to start the match…'));
    const lists = this.teamLists(false, state);
    lists.style.marginTop = '8px';
    s.appendChild(lists);
    this.menus.mount(s);
  }
}
