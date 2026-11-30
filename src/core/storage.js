// Player profile: unlocks, loadout, settings, stats. Saved to localStorage,
// with a copy-paste backup code because iOS can clear web app storage.

const KEY = 'tinyranger.profile.v1';

export function defaultProfile(starters) {
  return {
    v: 1,
    name: 'Ranger',
    stars: 6,
    unlocked: { weapons: starters.slice(), squads: ['basic'] },
    loadout: { ranger: 'blu', primary: starters[2], secondary: starters[0], attach: ['barrel', 'mag'], element: 'fire', behavior: 'pierce', body: 'tough', summons: ['pups', 'wolf', 'rex'] },
    settings: { sound: true, volume: 0.7, music: 0.45, voice: true, difficulty: 'ranger', showTips: true, leftHanded: false, teamSize: 4, arena: 'random' },
    stats: { matches: 0, wins: 0, kills: 0, deaths: 0, summons: 0, best: 0 },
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
    // first launch of Tiny Ranger: carry stars, guns, skins and mastery over from TinyMOBA
    const old = localStorage.getItem('tinymoba.profile.v1');
    if (old) {
      const o = JSON.parse(old);
      const d = defaultProfile(starters);
      d.name = o.name || d.name;
      d.stars = Math.max(d.stars, o.stars || 0);
      d.unlocked.weapons = Array.from(new Set([...(o.unlocked && o.unlocked.weapons || []), ...starters]));
      d.skins = o.skins || {}; d.mastery = o.mastery || {}; d.ach = {};
      if (o.settings) for (const k of ['sound', 'volume', 'music', 'voice', 'leftHanded', 'palette', 'graphics', 'fps']) if (k in o.settings) d.settings[k] = o.settings[k];
      d.seenTutorial = true;
      return d;
    }
  } catch (e) { /* fall through */ }
  return defaultProfile(starters);
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage full or blocked */ }
}

export function exportCode(p) {
  const json = JSON.stringify(p);
  return 'TR1-' + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code, starters) {
  const s = code.trim().replace(/^T[MR]1-/, '');
  const json = decodeURIComponent(escape(atob(s)));
  const p = JSON.parse(json);
  if (!p || !p.unlocked) throw new Error('Not a Tiny Ranger save code');
  const d = defaultProfile(starters);
  return { ...d, ...p, unlocked: { ...d.unlocked, ...p.unlocked }, loadout: { ...d.loadout, ...p.loadout }, settings: { ...d.settings, ...p.settings }, stats: { ...d.stats, ...p.stats } };
}
