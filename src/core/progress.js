// Between-match progression: daily challenges, per-ranger mastery, match
// history and the highlights shown on the results screen.

import { RANGERS, RANGER_IDS } from '../data/rangers.js';

// ---------------------------------------------------------------- dailies
const DAILY = [
  { id: 'kills', text: 'Take down {n} rangers', stat: 'kills', n: [3, 6, 10] },
  { id: 'cs', text: 'Finish off {n} minions', stat: 'cs', n: [30, 60, 100] },
  { id: 'captures', text: 'Convert {n} minions', stat: 'captures', n: [4, 8, 14] },
  { id: 'bodies', text: 'Ride {n} creatures', stat: 'bodies', n: [2, 4, 7] },
  { id: 'dmg', text: 'Deal {n} damage', stat: 'dmg', n: [4000, 8000, 14000] },
  { id: 'actives', text: 'Use your ranger skill {n} times', stat: 'actives', n: [8, 15, 25] },
  { id: 'towers', text: 'Help destroy {n} towers', stat: 'towers', n: [2, 4, 6] },
  { id: 'wins', text: 'Win {n} matches', stat: 'win', n: [1, 2, 3] },
  { id: 'crab', text: 'Defeat the Void Crab', stat: 'crabs', n: [1, 1, 2] },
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
  const gain = Math.round(120 + (won ? 120 : 0) + st.kills * 15 + st.assists * 6 + st.cs * 1.2 + st.captures * 6 + st.bodies * 12 + st.towers * 25 + st.crabs * 40);
  p.mastery[me.ranger] = xp0 + gain;
  const a = masteryLevel(xp0), b = masteryLevel(xp0 + gain);
  out.mastery = { ranger: me.ranger, gain, lv: b.lv, into: b.into, need: b.need, up: b.lv > a.lv };
  // history
  p.history = p.history || [];
  p.history.unshift({ at: Date.now(), r: me.ranger, won, k: st.kills, d: st.deaths, a: st.assists, cs: st.cs, t: Math.round(game.time), online: !!online });
  p.history.length = Math.min(p.history.length, 15);
  // highlights: what stood out this match
  const all = game.rangers;
  const top = (k) => all.every((r) => r === me || (r.stats[k] || 0) <= (st[k] || 0)) && (st[k] || 0) > 0;
  if (top('dmg')) out.highlights.push(['MOST DAMAGE', Math.round(st.dmg).toLocaleString()]);
  if (top('kills')) out.highlights.push(['MOST TAKEDOWNS', st.kills]);
  if (top('cs')) out.highlights.push(['TOP FARMER', st.cs + ' minions']);
  if (st.maxStreak >= 3) out.highlights.push(['STREAK', st.maxStreak + ' in a row']);
  if (st.bigHit >= 60) out.highlights.push(['BIGGEST HIT', Math.round(st.bigHit)]);
  if (st.crabs) out.highlights.push(['CRAB SLAYER', 'Void Crab down']);
  if (st.bodies >= 3) out.highlights.push(['RIDER', st.bodies + ' bodies']);
  if (st.towers >= 2) out.highlights.push(['DEMOLITION', st.towers + ' towers']);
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
  { id: 'hattrick', name: 'Hat Trick', desc: 'Take down 3 rangers in one match.', stars: 2, check: (c) => c.st.kills >= 3 },
  { id: 'rampage', name: 'Rampage', desc: '5 takedowns in a row without dying.', stars: 5, check: (c) => c.st.maxStreak >= 5 },
  { id: 'untouchable', name: 'Untouchable', desc: 'Win without dying.', stars: 5, check: (c) => c.won && c.st.deaths === 0 },
  { id: 'farmer', name: 'Farmer', desc: 'Finish off 60 minions in one match.', stars: 2, check: (c) => c.st.cs >= 60 },
  { id: 'recruiter', name: 'Recruiter', desc: 'Convert 10 minions in one match.', stars: 2, check: (c) => c.st.captures >= 10 },
  { id: 'rider', name: 'Beast Rider', desc: 'Ride 5 creatures in one match.', stars: 3, check: (c) => c.st.bodies >= 5 },
  { id: 'crab', name: 'Crab Hunter', desc: 'Land the final blow on the Void Crab.', stars: 3, check: (c) => c.st.crabs >= 1 },
  { id: 'demo', name: 'Demolition Crew', desc: 'Help take down 4 towers in one match.', stars: 3, check: (c) => c.st.towers >= 4 },
  { id: 'supply', name: 'Supply Run', desc: 'Crack open a supply drop.', stars: 2, check: (c) => c.st.drops >= 1 },
  { id: 'bighit', name: 'Big Hitter', desc: 'Deal 150 damage in a single hit.', stars: 3, check: (c) => c.st.bigHit >= 150 },
  { id: 'skillful', name: 'Skillful', desc: 'Use your ranger skill 25 times in one match.', stars: 2, check: (c) => c.st.actives >= 25 },
  { id: 'comeback', name: 'Comeback', desc: 'Win a match where the enemy had more takedowns.', stars: 5, check: (c) => c.won && c.theirScore > c.myScore },
  { id: 'speedrun', name: 'Speedrun', desc: 'Win a full match in under 10 minutes.', stars: 5, check: (c) => c.won && c.mode !== 'rush' && c.game.time < 600 },
  { id: 'rush', name: 'Rush Hour', desc: 'Win a Rush match.', stars: 3, check: (c) => c.won && c.mode === 'rush' },
  { id: 'ladder5', name: 'Halfway Up', desc: 'Clear Ladder rung 5.', stars: 5, check: (c) => (c.p.ladder || 0) >= 5 },
  { id: 'ladder10', name: 'King of the Ladder', desc: 'Clear the whole Ladder.', stars: 15, check: (c) => (c.p.ladder || 0) >= 10 },
  { id: 'online', name: 'Plays Well With Others', desc: 'Finish an online match.', stars: 3, check: (c) => c.online },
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
