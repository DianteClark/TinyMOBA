import { loadAssets } from './core/assets.js';
import { initView } from './core/view.js';
import { App } from './app.js';

async function boot() {
  const bar = document.querySelector('#boot .boot-bar i');
  const msg = document.querySelector('#boot .boot-msg');
  try {
    await loadAssets((p, m) => { bar.style.width = (p * 100) + '%'; msg.textContent = m; });
  } catch (e) {
    msg.textContent = 'Could not load: ' + e.message;
    return;
  }
  initView(document.getElementById('game'));
  const app = new App();
  window.__app = app;
  document.getElementById('boot').classList.add('done');
  const q = new URLSearchParams(location.search);
  if (q.has('seed')) { const { RNG } = await import('./game/rng.js'); const r = new RNG(+q.get('seed')); Math.random = () => r.next(); }
  if (q.has('quick')) {
    const cfg = app.buildBotMatch({ difficulty: q.get('d') || 'ranger' });
    cfg.noTips = true;
    if (q.has('bots')) { cfg.players[0].human = false; cfg.players[0].bot = { difficulty: q.get('d') || 'ranger', personality: 'pusher' }; }
    app.startMatch(cfg);
    const m = app.match;
    if (q.has('follow')) m.meId = m.game.rangers[+q.get('follow')].id;
    if (q.has('bots') && !q.has('follow')) m.meId = m.game.rangers[0].id;
    if (q.has('bots')) { m.brains = []; const { BotBrain } = await import('./game/bot.js'); for (const r of m.game.rangers) if (r.bot) m.brains.push(new BotBrain(m.game, r, r.bot.difficulty, r.bot.personality)); }
    const ff = +(q.get('ff') || 0);
    for (let i = 0; i < ff * 30; i++) { for (const e of m.game.ents.values()) { e.ox = e.x; e.oy = e.y; } for (const b of m.brains) b.update(1 / 30); m.game.step(1 / 30); m.drainEvents(); }
  } else {
    app.menus.title();
    if (q.has('join')) app.onlineUI.join(q.get('join').toUpperCase().slice(0, 5));
  }
  window.__ready = true;
}
boot();

if ('serviceWorker' in navigator && !location.search.includes('nosw') && location.hostname !== 'localhost') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
