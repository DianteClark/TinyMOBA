// Between-match progression: daily challenges, per-ranger mastery, match
// history and the highlights shown on the results screen.

import { RANGERS, RANGER_IDS } from '../data/rangers.js';

// ---------------------------------------------------------------- dailies
const DAILY = [
  { id: 'kills', text: 'Take down {n} rangers', stat: 'kills', n: [5, 12, 20] },
  { id: 'assists', text: 'Get {n} assists', stat: 'assists', n: [3, 6, 10] },
  { id: 'dmg', text: 'Deal {n} damage', stat: 'dmg', n: [3000, 6000, 10000] },
  { id: 'actives', text: 'Use your ranger skill {n} times', stat: 'actives', n: [6, 12, 20] },
  { id: 'summons', text: 'Call in {n} summons', stat: 'summons', n: [2, 4, 7] },
  { id: 'summonKills', text: 'Take out {n} enemy summons', stat: 'summonKills', n: [2, 4, 7] },
  { id: 'finishers', text: 'Finish {n} rangers with a last-round finisher', stat: 'finishers', n: [1, 3, 5] },
  { id: 'wins', text: 'Win {n} matches', stat: 'win', n: [1, 2, 3] },
  { id: 'streak', text: 'Get a {n} takedown streak', stat: 'maxStreak', best: true, n: [3, 5, 7] },
  { id: 'play', text: 'Play {n} matches as {r}', stat: 'asRanger', n: [1, 2, 3] },
];
export const DAILY_REWARD = 3;
export const DAILY_BONUS = 5;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

export function dailies(p) {
  const date = today();
  if (!p.daily || p.daily.date !== date) {
    let h = hashStr(date);
    const pool = DAILY.slice();
    const list = [];
    while (list.length < 3) {
      h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
      const t = pool.splice(h % pool.length, 1)[0];
      const tier = list.length; // one easy, one medium, one hard
      const r = RANGER_IDS[(h >>> 8) % RANGER_IDS.length];
      list.push({ id: t.id, n: t.n[tier], prog: 0, done: false, r: t.id === 'play' ? r : null });
    }
    p.daily = { date, list, bonus: false };
  }
  return p.daily;
}

export function dailyText(c) {
  const t = DAILY.find((d) => d.id === c.id);
  if (!t) return '';
  return t.text.replace('{n}', c.n >= 1000 ? (c.n / 1000) + 'k' : c.n).replace('{r}', c.r ? RANGERS[c.r].name : '');
}

// ---------------------------------------------------------------- mastery
export function masteryLevel(xp) {
  let lv = 0, need = 400;
  while (xp >= need && lv < 20) { xp -= need; lv++; need = Math.round(need * 1.18); }
  return { lv, into: xp, need };
}

// ---------------------------------------------------------------- match end
export function applyMatch(p, me, won, game, online) {
  const out = { daily: [], dailyStars: 0, mastery: null, highlights: [] };
  if (!me) return out;
  const st = me.stats;
  // dailies
  const D = dailies(p);
  for (const c of D.list) {
    if (c.done) continue;
    const t = DAILY.find((d) => d.id === c.id);
    let add = 0;
    if (t.stat === 'win') add = won ? 1 : 0;
    else if (t.stat === 'asRanger') add = me.ranger === c.r ? 1 : 0;
    else if (t.best) add = Math.max(0, Math.round(st[t.stat] || 0) - c.prog);
    else add = Math.round(st[t.stat] || 0);
    if (!add) continue;
    const before = c.prog;
    c.prog = Math.min(c.n, c.prog + add);
    if (c.prog >= c.n) { c.done = true; out.dailyStars += DAILY_REWARD; }
    out.daily.push({ text: dailyText(c), before, after: c.prog, n: c.n, done: c.done && before < c.n });
  }
  if (!D.bonus && D.list.every((c) => c.done)) { D.bonus = true; out.dailyStars += DAILY_BONUS; out.allDaily = true; }
  // mastery
  p.mastery = p.mastery || {};
  const xp0 = p.mastery[me.ranger] || 0;
  const gain = Math.round(100 + (won ? 100 : 0) + st.kills * 14 + st.assists * 6 + st.summons * 10 + st.summonKills * 6 + st.finishers * 10);
  p.mastery[me.ranger] = xp0 + gain;
  const a = masteryLevel(xp0), b = masteryLevel(xp0 + gain);
  out.mastery = { ranger: me.ranger, gain, lv: b.lv, into: b.into, need: b.need, up: b.lv > a.lv };
  // history
  p.history = p.history || [];
  p.history.unshift({ at: Date.now(), r: me.ranger, won, k: st.kills, d: st.deaths, a: st.assists, pts: st.points, t: Math.round(game.time), online: !!online, arena: game.map.arena.name });
  p.history.length = Math.min(p.history.length, 15);
  // highlights: what stood out this match
  const all = game.rangers;
  const top = (k) => all.every((r) => r === me || (r.stats[k] || 0) <= (st[k] || 0)) && (st[k] || 0) > 0;
  if (top('kills')) out.highlights.push(['MOST TAKEDOWNS', st.kills]);
  if (top('dmg')) out.highlights.push(['MOST DAMAGE', Math.round(st.dmg).toLocaleString()]);
  if (top('points')) out.highlights.push(['MVP', st.points + ' pts']);
  if (st.maxStreak >= 3) out.highlights.push(['STREAK', st.maxStreak + ' in a row']);
  if (st.summons >= 2) out.highlights.push(['SUMMONER', st.summons + ' called in']);
  if (st.finishers >= 2) out.highlights.push(['FINISHER', st.finishers + ' last-round takedowns']);
  if (st.summonKills >= 3) out.highlights.push(['BEAST HUNTER', st.summonKills + ' summons down']);
  if (st.deaths === 0 && st.kills > 0) out.highlights.push(['UNTOUCHABLE', 'No deaths']);
  out.highlights = out.highlights.slice(0, 4);
  p.stats.best = Math.max(p.stats.best || 0, st.kills);
  return out;
}

// ---------------------------------------------------------------- achievements
// check(ctx) gets { st, won, game, p, mode, ladder, online, allDaily, myScore, theirScore }
export const ACHIEVEMENTS = [
  { id: 'win1', name: 'First Win', desc: 'Win a match.', stars: 3, check: (c) => c.won },
  { id: 'played10', name: 'Regular', desc: 'Play 10 matches.', stars: 3, check: (c) => c.p.stats.matches >= 10 },
  { id: 'played50', name: 'Veteran', desc: 'Play 50 matches.', stars: 8, check: (c) => c.p.stats.matches >= 50 },
  { id: 'kills10', name: 'Double Digits', desc: 'Take down 10 rangers in one match.', stars: 3, check: (c) => c.st.kills >= 10 },
  { id: 'kills20', name: 'One Ranger Army', desc: 'Take down 20 rangers in one match.', stars: 8, check: (c) => c.st.kills >= 20 },
  { id: 'streak5', name: 'Rampage', desc: '5 takedowns in a row without dying.', stars: 3, check: (c) => c.st.maxStreak >= 5 },
  { id: 'streak10', name: 'Unstoppable', desc: '10 takedowns in a row without dying.', stars: 8, check: (c) => c.st.maxStreak >= 10 },
  { id: 'untouchable', name: 'Untouchable', desc: 'Win without dying.', stars: 8, check: (c) => c.won && c.st.deaths === 0 && c.st.kills >= 5 },
  { id: 'summon1', name: 'Beastcaller', desc: 'Call in a summon.', stars: 2, check: (c) => c.st.summons >= 1 },
  { id: 'summon3', name: 'Menagerie', desc: 'Call in 3 summons in one match.', stars: 5, check: (c) => c.st.summons >= 3 },
  { id: 'rex', name: 'Jurassic', desc: 'Call in a Rex.', stars: 5, check: (c) => (c.called || []).includes('rex') },
  { id: 'rider', name: 'Polar Express', desc: 'Ride a summoned Polar Bear.', stars: 5, check: (c) => (c.called || []).includes('ride') },
  { id: 'hunter', name: 'Beast Hunter', desc: 'Take out 5 enemy summons in one match.', stars: 3, check: (c) => c.st.summonKills >= 5 },
  { id: 'finisher', name: 'Last Round', desc: 'Take down a ranger with a finisher round.', stars: 2, check: (c) => c.st.finishers >= 1 },
  { id: 'finisher5', name: 'Closer', desc: '5 finisher takedowns in one match.', stars: 5, check: (c) => c.st.finishers >= 5 },
  { id: 'skillful', name: 'Skillful', desc: 'Use your ranger skill 15 times in one match.', stars: 2, check: (c) => c.st.actives >= 15 },
  { id: 'comeback', name: 'Comeback', desc: 'Win after trailing by 10 or more.', stars: 5, check: (c) => c.won && c.comeback },
  { id: 'mvp', name: 'MVP', desc: 'Top the scoreboard in a win.', stars: 3, check: (c) => c.won && c.game.rangers.every((r) => r.stats.points <= c.st.points) },
  { id: 'online', name: 'Plays Well With Others', desc: 'Finish an online match.', stars: 3, check: (c) => c.online },
  { id: 'arenas', name: 'Tourist', desc: 'Win on every arena.', stars: 5, check: (c) => ['courtyard', 'ruins', 'foundry', 'frostbite'].every((a) => (c.p.winsOn || {})[a]) },
  { id: 'armory', name: 'Collector', desc: 'Unlock 25 guns.', stars: 5, check: (c) => c.p.unlocked.weapons.length >= 25 },
  { id: 'mastery5', name: 'Specialist', desc: 'Reach mastery 5 with any ranger.', stars: 5, check: (c) => Object.values(c.p.mastery || {}).some((x) => masteryLevel(x).lv >= 5) },
  { id: 'mastery10', name: 'Grand Master', desc: 'Reach mastery 10 with any ranger.', stars: 12, check: (c) => Object.values(c.p.mastery || {}).some((x) => masteryLevel(x).lv >= 10) },
  { id: 'allrangers', name: 'All Rounder', desc: 'Win with all six rangers.', stars: 8, check: (c) => RANGER_IDS.every((id) => (c.p.winsBy || {})[id]) },
  { id: 'dailies', name: 'Daily Grind', desc: 'Finish all three dailies in a day.', stars: 3, check: (c) => c.allDaily || (c.p.daily && c.p.daily.bonus) },
];

export function checkAchievements(p, ctx) {
  p.ach = p.ach || {};
  const out = [];
  for (const a of ACHIEVEMENTS) {
    if (p.ach[a.id]) continue;
    let ok = false;
    try { ok = !!a.check({ ...ctx, p }); } catch (e) { ok = false; }
    if (ok) { p.ach[a.id] = Date.now(); p.stars += a.stars; out.push(a); }
  }
  return out;
}
