// Player profile: unlocks, loadout, settings, stats. Saved to localStorage,
// with a copy-paste backup code because iOS can clear web app storage.

const KEY = 'tinymoba.profile.v1';

export function defaultProfile(starters) {
  return {
    v: 1,
    name: 'Ranger',
    stars: 6,
    unlocked: { weapons: starters.slice(), squads: ['basic'] },
    loadout: { ranger: 'blu', primary: starters[2], sidearm: starters[0], squad: 'basic', lane: 'top' },
    settings: { sound: true, volume: 0.7, music: 0.45, voice: true, difficulty: 'ranger', showTips: true, leftHanded: false },
    stats: { matches: 0, wins: 0, kills: 0, bodies: 0, best: 0 },
    seenTutorial: false,
  };
}

export function loadProfile(starters) {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const d = defaultProfile(starters);
      const merged = { ...d, ...p, unlocked: { ...d.unlocked, ...p.unlocked }, loadout: { ...d.loadout, ...p.loadout }, settings: { ...d.settings, ...p.settings }, stats: { ...d.stats, ...p.stats } };
      for (const s of starters) if (!merged.unlocked.weapons.includes(s)) merged.unlocked.weapons.push(s);
      return merged;
    }
  } catch (e) { /* fall through */ }
  return defaultProfile(starters);
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage full or blocked */ }
}

export function exportCode(p) {
  const json = JSON.stringify(p);
  return 'TM1-' + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code, starters) {
  const s = code.trim().replace(/^TM1-/, '');
  const json = decodeURIComponent(escape(atob(s)));
  const p = JSON.parse(json);
  if (!p || !p.unlocked) throw new Error('Not a TinyMOBA save code');
  const d = defaultProfile(starters);
  return { ...d, ...p, unlocked: { ...d.unlocked, ...p.unlocked }, loadout: { ...d.loadout, ...p.loadout }, settings: { ...d.settings, ...p.settings }, stats: { ...d.stats, ...p.stats } };
}
