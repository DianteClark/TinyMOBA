// Weapon catalog. Every gun sprite in the kit becomes a weapon. Stats come
// from its class rhythm, its biome family, and one signature trait; a few
// oddballs are fully hand-built. Built once from the atlas key list.

export const ELEMENTS = ['fire', 'frost', 'electric', 'poison', 'water'];
export const ELEMENT_INFO = {
  fire: { name: 'Fire', color: '#ff7a2a', bullet: 'fire_bullets', icon: 1 },
  frost: { name: 'Frost', color: '#7fd6ff', bullet: 'frost_bullets', icon: 2 },
  electric: { name: 'Electric', color: '#ffe23a', bullet: 'elettric_bullets', icon: 5 },
  poison: { name: 'Poison', color: '#8ee23a', bullet: 'poison_bullets', icon: 3 },
  water: { name: 'Water', color: '#3ab0ff', bullet: 'water_bullets', icon: 4 },
  none: { name: 'None', color: '#ffd27a', bullet: 'normal_bullets', icon: 0 },
};

// Class rhythm. dmg per bullet, cd = seconds between shots, mag, reload (s),
// range (px), speed (px/s), spread (deg), pellets, kb = knockback impulse.
export const CLASSES = {
  pistol: { name: 'Pistol', dmg: 15, cd: 0.26, mag: 8, reload: 0.8, range: 118, speed: 270, spread: 3, bullet: 'pistol_&_smg_bullet', kb: 18, blurb: 'Reliable sidearm. Fast reload.' },
  smg: { name: 'SMG', dmg: 7, cd: 0.085, mag: 24, reload: 1.6, range: 98, speed: 285, spread: 9, bullet: 'pistol_&_smg_bullet', kb: 8, blurb: 'Close-range spray.' },
  rifle: { name: 'Rifle', dmg: 12, cd: 0.15, mag: 16, reload: 1.4, range: 145, speed: 330, spread: 3, bullet: 'rifle_bullet', kb: 14, blurb: 'Steady all-rounder.' },
  shotgun: { name: 'Shotgun', dmg: 8, cd: 0.72, mag: 4, reload: 2.0, range: 78, speed: 260, spread: 28, pellets: 6, bullet: 'shotgun_bullet', kb: 26, blurb: 'Huge burst up close. Knocks foes back.' },
  sniper: { name: 'Sniper', dmg: 78, cd: 1.1, mag: 2, reload: 2.6, range: 235, speed: 540, spread: 0, bullet: 'sniper_bullet', kb: 60, pierce: 1, manual: true, blurb: 'Hand-aim only. Massive hits.' },
  heavy: { name: 'Heavy', dmg: 9, cd: 0.075, mag: 0, reload: 0, range: 122, speed: 300, spread: 7, bullet: 'heavy_bullet', kb: 12, energy: true, blurb: 'No mag: burns energy, then overheats.' },
  melee: { name: 'Melee', dmg: 34, cd: 0.46, mag: 0, reload: 0, range: 30, speed: 0, spread: 0, kb: 95, melee: true, blurb: 'No ammo. Big knockback, commits you.' },
  throw: { name: 'Throw', dmg: 46, cd: 0.8, mag: 3, reload: 2.2, range: 120, speed: 190, spread: 0, kb: 140, lob: true, aoe: 28, blurb: 'Lobbed blasts that shove crowds.' },
  bow: { name: 'Bow', dmg: 38, cd: 0.38, mag: 1, reload: 0.32, range: 195, speed: 360, spread: 0, kb: 40, charge: true, pierce: 1, blurb: 'Hold to draw. Full draws pierce.' },
  crossbow: { name: 'Crossbow', dmg: 30, cd: 0.55, mag: 5, reload: 1.8, range: 175, speed: 400, spread: 1, kb: 45, pierce: 2, blurb: 'Bolts punch through lines.' },
  launcher: { name: 'Launcher', dmg: 70, cd: 1.0, mag: 2, reload: 2.5, range: 165, speed: 220, spread: 0, kb: 170, aoe: 32, rocket: true, blurb: 'Rockets. Blast knocks you back too.' },
  harpoon: { name: 'Harpoon', dmg: 50, cd: 0.9, mag: 1, reload: 1.05, range: 145, speed: 330, spread: 0, kb: -150, hook: true, blurb: 'Hooks a target and drags it to you.' },
};

// Class each kit folder maps to.
const FOLDER_CLASS = {
  pistol: 'pistol', pistols: 'pistol', smg: 'smg', rifle: 'rifle', shotgun: 'shotgun',
  sniper: 'sniper', snipers: 'sniper', heavy: 'heavy', melee: 'melee', throw: 'throw',
  throwable: 'throw', bow: 'bow', bows: 'bow', crossbow: 'crossbow', crossbows: 'crossbow',
  launcher: 'launcher', hapoon: 'harpoon', harpoon: 'harpoon',
};

// Biome family flavour: name prefix, innate element (on some guns), stat lean.
export const FAMILIES = {
  wood: { name: 'Timber', element: null, lean: { reload: 0.92 } },
  forest: { name: 'Grove', element: 'poison', lean: { range: 1.06 } },
  cave: { name: 'Toxic', element: 'poison', lean: { dmg: 1.04 } },
  desert: { name: 'Dune', element: 'fire', lean: { range: 1.08 } },
  peak: { name: 'Gale', element: 'frost', lean: { speed: 1.12 } },
  pirates_cave: { name: 'Corsair', element: null, lean: { kb: 1.4 } },
  underwater: { name: 'Tidal', element: 'water', lean: { mag: 1.2 } },
  void_realm: { name: 'Void', element: 'electric', lean: { dmg: 1.08, reload: 1.08 } },
  vulcano: { name: 'Magma', element: 'fire', lean: { dmg: 1.06 } },
  tiny_house: { name: 'Homemade', element: null, lean: {} },
  mountain: { name: 'Granite', element: null, lean: { kb: 1.2 } },
  ice_crystal_peak: { name: 'Glacier', element: 'frost', lean: {} },
};

const NOUNS = {
  pistol: ['Popper', 'Sidekick', 'Peacemaker', 'Viper', 'Duke', 'Spark', 'Snapper', 'Hornet', 'Bandit', 'Rascal', 'Ace', 'Fang', 'Pip'],
  smg: ['Buzzsaw', 'Hailstorm', 'Rattler', 'Swarm', 'Chatter', 'Ripper', 'Zipper', 'Wasp'],
  rifle: ['Ranger', 'Longarm', 'Marshal', 'Warden', 'Sentinel', 'Trailblazer', 'Outrider', 'Pathfinder', 'Vanguard', 'Scout', 'Lancer', 'Herald'],
  shotgun: ['Boomstick', 'Thunder', 'Blunderbuss', 'Scattergun', 'Brawler', 'Doorbuster', 'Mule', 'Roarer', 'Crusher', 'Grizzly', 'Breaker', 'Bully', 'Wallop'],
  sniper: ['Longshot', 'Hawkeye', 'Needle', 'Farsight', 'Pinpoint', 'Eagle', 'Whisper', 'Lance'],
  heavy: ['Minigun', 'Grinder', 'Juggernaut', 'Lawnmower', 'Typhoon', 'Bulldozer', 'Furnace', 'Avalanche', 'Titan', 'Gatling'],
  melee: ['Cleaver', 'Bonker', 'Mallet', 'Saber', 'Whacker', 'Crowbar', 'Glaive', 'Paddle', 'Pickaxe', 'Hatchet', 'Club', 'Machete', 'Rapier'],
  throw: ['Bomb Bag', 'Pineapple', 'Pocket Mortar', 'Lobber'],
  bow: ['Shortbow', 'Longbow', 'Recurve', 'Hunter'],
  crossbow: ['Bolter', 'Arbalest', 'Repeater', 'Stinger', 'Ballista'],
  launcher: ['Bazooka', 'Rocketeer', 'Tube', 'Boomer', 'Skyburst', 'Firework', 'Comet'],
  harpoon: ['Harpoon', 'Gaff'],
};

// Signature traits. Each gun gets exactly one.
export const TRAITS = {
  burst3: { name: 'Burst Fire', desc: 'Fires 3-round bursts.' },
  spinup: { name: 'Spin-Up', desc: 'Fire rate climbs the longer you hold.' },
  ricochet: { name: 'Ricochet', desc: 'Bullets bounce off walls once.' },
  pierce: { name: 'Piercing', desc: 'Bullets pass through one extra target.' },
  twin: { name: 'Twin Barrel', desc: 'Fires two parallel bullets.' },
  lastshot: { name: 'Big Finish', desc: 'Last bullet in the mag hits 2.5x.' },
  quickdraw: { name: 'Quickdraw', desc: 'First shot after swap or reload hits +70%.' },
  recoil: { name: 'Kickback', desc: 'Each blast shoves you backwards. Use it to dash.' },
  ring: { name: 'Nova', desc: 'Every 5th shot also fires a ring of 8.' },
  crit: { name: 'Keen Sight', desc: '+30% crit chance.' },
  slow: { name: 'Sticky Rounds', desc: 'Hits slow targets by 25%.' },
  chain: { name: 'Arc Rounds', desc: 'Hits jump to one nearby foe for half damage.' },
  vamp: { name: 'Leech', desc: 'Heals you for 10% of damage dealt.' },
  phase: { name: 'Phase Shot', desc: 'Shots pass through walls.' },
  homing: { name: 'Seeker', desc: 'Bullets curve toward targets.' },
  execute: { name: 'Finisher', desc: '+60% damage to targets under 30% HP.' },
  mark: { name: 'Tracer', desc: 'Hits mark targets to take +15% damage for 3s.' },
  wave: { name: 'Shockwave', desc: 'Swings also launch a short wave.' },
  deflect: { name: 'Parry', desc: 'Swings destroy enemy bullets.' },
  bigmag: { name: 'Drum Mag', desc: '+60% magazine, slower reload.' },
  slug: { name: 'Slug', desc: 'Fires one heavy slug instead of pellets.' },
  cluster: { name: 'Cluster', desc: 'Blasts split into 3 bomblets.' },
  frenzy: { name: 'Frenzy', desc: 'Hits speed up your fire rate for 2s.' },
  overheat: { name: 'Cool Running', desc: 'Energy drains 40% slower.' },
};

const CLASS_TRAITS = {
  pistol: ['quickdraw', 'twin', 'crit', 'lastshot', 'ricochet', 'burst3', 'execute', 'mark', 'chain', 'vamp', 'homing', 'pierce'],
  smg: ['spinup', 'ricochet', 'bigmag', 'slow', 'frenzy', 'chain', 'twin', 'vamp'],
  rifle: ['burst3', 'pierce', 'crit', 'mark', 'lastshot', 'ricochet', 'execute', 'homing', 'frenzy', 'quickdraw', 'chain', 'slow'],
  shotgun: ['recoil', 'slug', 'ring', 'slow', 'twin', 'quickdraw', 'execute', 'bigmag', 'vamp', 'chain'],
  sniper: ['phase', 'execute', 'mark', 'crit', 'quickdraw', 'ricochet', 'chain'],
  heavy: ['spinup', 'overheat', 'slow', 'ricochet', 'vamp', 'chain', 'mark', 'frenzy'],
  melee: ['wave', 'deflect', 'vamp', 'execute', 'crit', 'slow', 'frenzy'],
  throw: ['cluster', 'slow', 'bigmag', 'chain'],
  bow: ['pierce', 'homing', 'crit', 'execute', 'mark'],
  crossbow: ['pierce', 'ricochet', 'burst3', 'mark', 'chain'],
  launcher: ['cluster', 'homing', 'bigmag', 'quickdraw', 'execute'],
  harpoon: ['execute', 'slow'],
};

// Hand-built oddballs (keyed by atlas key).
const SPECIALS = {
  'tiny_house/weapons/ramen_soup/ramen': {
    name: 'Ramen Toss', cls: 'throw', trait: 'ramen', dmg: 22, aoe: 30, cd: 0.9, mag: 2, reload: 2.4, kb: 30,
    desc: 'Lobbed bowl leaves a hot puddle: burns foes, heals allies.', proj: 'tiny_house/weapons/ramen_soup/bullet',
  },
  'tiny_house/weapons/slingshot/slingshot': {
    name: 'Slingshot', cls: 'bow', trait: 'sling', dmg: 18, range: 170, speed: 300,
    desc: 'Hold to stretch. Stones bounce off walls twice.', proj: 'tiny_house/weapons/slingshot/bullet',
  },
  'tiny_house/weapons/waterbottle/waterbattle': {
    name: 'Squirt Bottle', cls: 'smg', trait: 'squirt', dmg: 4, cd: 0.06, mag: 40, reload: 1.8, range: 80, kb: 22, element: 'water',
    desc: 'Soaks everything. Soaked foes take chain lightning and freeze.', proj: 'forest/weapons/bullets/water_bullets/pistol_&_smg_bullet',
  },
  'tiny_house/weapons/boomerang': {
    name: 'Boomerang', cls: 'throw', trait: 'boomerang', dmg: 34, cd: 0.7, mag: 1, reload: 0.1, range: 120, speed: 230, kb: 40,
    desc: 'Flies out and back, hitting twice. Catch it to throw again.', proj: 'tiny_house/weapons/boomerang',
  },
  'cave/weapons/heavy/heavy_14/heavy_14': {
    name: 'Rang Cannon', cls: 'heavy', trait: 'boomerang', dmg: 30, cd: 0.9, energyCost: 18, range: 130, speed: 220, kb: 50,
    desc: 'Lobs giant boomerangs that return.', proj: 'cave/weapons/heavy/heavy_14/heavy_14_boomerang',
  },
  'cave/weapons/rifle/rifle_21/rifle_21': {
    name: 'Prism Rifle', cls: 'rifle', trait: 'prism',
    desc: 'Cycles through every element, one per shot.',
  },
  'pirates_cave/weapons/heavy/heavy_29/heavy_29': {
    name: 'Dragon Breath', cls: 'heavy', trait: 'flame', dmg: 5, cd: 0.05, range: 70, speed: 170, spread: 16, element: 'fire',
    desc: 'Flamethrower. Short range, sets everything ablaze.', proj: 'pirates_cave/weapons/heavy/heavy_29/flames',
  },
  'cave/weapons/melee/melee_23/melee_23': {
    name: 'Gunblade', cls: 'melee', trait: 'gunblade',
    desc: 'Swing up close, or fire its pistol at range.',
  },
};

const SKIP = /(bullet|arrow|flames|rocket|granate|grenade|_boomerang$|sticks|bottle_cap|spear$|_pistol$|_f$)/;

const STARTERS = [
  'wood/weapons/pistols/pistol_1',
  'wood/weapons/smg/smg_1',
  'wood/weapons/rifle/rifle_2',
  'wood/weapons/shotgun/shotgun_1',
  'cave/weapons/sniper/sniper_11',
  'wood/weapons/heavy/heavy_1',
  'wood/weapons/melee/melee_1',
  'cave/weapons/throwable/throwable_1',
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function buildWeaponCatalog(atlasKeys) {
  const list = [];
  const perClassCount = {};
  const keys = atlasKeys.filter((k) => /\/weapons\//.test(k) && !/\/bullets(_&_granates)?\//.test(k)).sort((a, b) => {
    const na = parseInt((a.match(/(\d+)(?!.*\d)/) || [0, 0])[1], 10);
    const nb = parseInt((b.match(/(\d+)(?!.*\d)/) || [0, 0])[1], 10);
    return na - nb || a.localeCompare(b);
  });
  const seen = new Set();
  for (const key of keys) {
    const parts = key.split('/');
    const pack = parts[0];
    const special = SPECIALS[key];
    let folder = parts[2];
    if (parts.length === 3) folder = parts[2].replace(/_\d+$/, '').replace(/\d+$/, '');
    let cls = FOLDER_CLASS[folder];
    if (special) cls = special.cls;
    if (!cls) continue;
    const leaf = parts[parts.length - 1];
    if (!special && SKIP.test(leaf)) continue;
    // weapons that live in a subfolder (e.g. heavy/heavy_13/heavy_13) keep only the main sprite
    if (!special && parts.length === 5 && leaf !== parts[3]) continue;
    const id = key;
    if (seen.has(id)) continue;
    seen.add(id);
    perClassCount[cls] = (perClassCount[cls] || 0) + 1;
    list.push(makeWeapon(id, pack, cls, perClassCount[cls] - 1, special));
  }
  const byId = {};
  for (const w of list) byId[w.id] = w;
  // rarity by order within class
  const groups = {};
  for (const w of list) (groups[w.cls] = groups[w.cls] || []).push(w);
  for (const cls in groups) {
    const g = groups[cls];
    g.forEach((w, i) => {
      if (w.special) w.rarity = 3;
      else w.rarity = i < g.length * 0.4 ? 0 : i < g.length * 0.75 ? 1 : 2;
    });
  }
  for (const s of STARTERS) if (byId[s]) { byId[s].starter = true; byId[s].rarity = 0; }
  return { list, byId, starters: STARTERS.filter((s) => byId[s]) };
}

export const RARITY = [
  { name: 'Common', color: '#c8c8d8', cost: 3 },
  { name: 'Rare', color: '#5ab8ff', cost: 6 },
  { name: 'Epic', color: '#c070ff', cost: 10 },
  { name: 'Legend', color: '#ffb02e', cost: 15 },
];

function makeWeapon(id, pack, cls, index, special) {
  const base = CLASSES[cls];
  const fam = FAMILIES[pack] || { name: 'Odd', element: null, lean: {} };
  const h = hash(id);
  const pool = CLASS_TRAITS[cls];
  const trait = special?.trait || pool[(index + (h % 3)) % pool.length];
  const vary = (k, amt) => 1 + (((h >>> (k * 3)) % 1000) / 1000 - 0.5) * amt;
  const w = {
    id, cls, pack, sprite: id,
    name: special?.name || `${fam.name} ${NOUNS[cls][index % NOUNS[cls].length]}`,
    trait,
    family: pack,
    dmg: base.dmg * vary(1, 0.24) * (fam.lean.dmg || 1),
    cd: base.cd * vary(2, 0.2),
    mag: base.mag ? Math.max(1, Math.round(base.mag * (fam.lean.mag || 1) * vary(3, 0.3))) : 0,
    reload: base.reload * vary(4, 0.24) * (fam.lean.reload || 1),
    range: base.range * vary(5, 0.16) * (fam.lean.range || 1),
    speed: base.speed * (fam.lean.speed || 1),
    spread: base.spread,
    pellets: base.pellets || 1,
    kb: base.kb * (fam.lean.kb || 1),
    pierce: base.pierce || 0,
    aoe: base.aoe || 0,
    element: null,
    proj: null,
    desc: '',
    special: !!special,
  };
  // innate element on roughly every third gun of an elemental family
  if (fam.element && (index % 3 === 1)) w.element = fam.element;
  if (special) {
    for (const k of ['dmg', 'cd', 'mag', 'reload', 'range', 'speed', 'spread', 'kb', 'aoe', 'element', 'proj', 'energyCost']) {
      if (special[k] !== undefined) w[k] = special[k];
    }
    w.desc = special.desc;
  }
  // trait stat adjustments
  if (trait === 'bigmag') { w.mag = Math.round(w.mag * 1.6); w.reload *= 1.25; }
  if (trait === 'slug') { w.pellets = 1; w.dmg *= 4.2; w.spread = 1; w.range *= 1.5; w.speed *= 1.4; }
  if (trait === 'burst3') { w.cd *= 2.6; }
  if (trait === 'twin') { w.dmg *= 0.62; }
  if (trait === 'spinup') { w.cd *= 0.85; }
  if (trait === 'ring') { w.dmg *= 0.92; }
  if (trait === 'recoil') { w.kb *= 1.2; }
  w.dmg = Math.round(w.dmg * 10) / 10;
  w.rarity = 0;
  if (!w.desc) w.desc = TRAITS[trait] ? TRAITS[trait].desc : base.blurb;
  return w;
}

// Bullet sprite strip key for a weapon & element (5 frames: shadow, flash, projectile, hit, hit).
export function bulletStrip(w, element) {
  const info = ELEMENT_INFO[element || 'none'];
  const type = CLASSES[w.cls].bullet || 'rifle_bullet';
  return `forest/weapons/bullets/${info.bullet}/${type}`;
}

// In-match upgrades sold at the weapon machine.
export const UPGRADES = {
  element: {
    name: 'Element', cost: 250,
    options: ELEMENTS.map((e) => ({ id: e, name: ELEMENT_INFO[e].name, desc: elementDesc(e) })),
  },
  behavior: {
    name: 'Behavior', cost: 350,
    options: [
      { id: 'pierce', name: 'Pierce', desc: 'Bullets pass through one more target.' },
      { id: 'bounce', name: 'Bounce', desc: 'Bullets ricochet off walls twice.' },
      { id: 'homing', name: 'Homing', desc: 'Bullets curve toward enemies.' },
      { id: 'spread', name: 'Wide Spread', desc: '+2 extra bullets in a fan, -25% damage each.' },
    ],
  },
  handling: {
    name: 'Handling', cost: 250,
    options: [
      { id: 'autoreload', name: 'Auto-Reload', desc: 'Tops off after 1.2s without firing. Reloads start themselves.' },
      { id: 'activereload', name: 'Active Reload', desc: 'Tap Reload in the gold zone: instant reload and +25% damage for 4s.' },
      { id: 'quickswap', name: 'Quick Swap', desc: 'Instant swaps. Holstered gun reloads at full speed.' },
      { id: 'extmag', name: 'Extended Mag', desc: '+50% magazine (or +50% energy).' },
      { id: 'reloadburst', name: 'Reload Burst', desc: 'Starting a reload releases a blast around you.' },
      { id: 'lastshot', name: 'Final Round', desc: 'Last bullet in each mag deals +60%.' },
    ],
  },
  stats: {
    name: 'Tuning', tiers: [150, 250, 400],
    options: [
      { id: 'damage', name: 'Damage', desc: '+12% damage per tier.' },
      { id: 'rate', name: 'Fire Rate', desc: '+10% fire rate per tier.' },
      { id: 'range', name: 'Range', desc: '+12% range per tier.' },
      { id: 'critup', name: 'Crit', desc: '+8% crit chance per tier.' },
    ],
  },
};

function elementDesc(e) {
  return {
    fire: 'Burns for damage over time. Fire on frozen foes makes steam.',
    frost: 'Slows. Frost on soaked foes freezes them solid.',
    electric: 'Shocks. Chains between soaked foes.',
    poison: 'Stacking poison. Poison + fire explodes.',
    water: 'Soaks. Sets up freeze and chain lightning, puts out burns.',
  }[e];
}
