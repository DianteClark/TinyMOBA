// The six rangers. Duplicates are allowed; teams are shown by the ring under
// each unit, never by ranger colour.

export const RANGERS = {
  red: {
    name: 'Red', folder: 'red', element: 'fire', color: '#ff5a5a', label: 'label_red',
    passive: 'Hot Blood',
    desc: 'Bodies you ride hit 20% harder, but their HP slowly drains.',
  },
  blu: {
    name: 'Blu', folder: 'blu', element: 'water', color: '#4fc3ff', label: 'label_blu',
    passive: 'Quick Hands',
    desc: 'Takes over creatures 40% faster. Converts lane minions in a blink.',
  },
  green: {
    name: 'Green', folder: 'green', element: 'poison', color: '#8ee23a', label: 'label_green',
    passive: 'Green Thumb',
    desc: 'Bodies slowly heal. Fruit heals 50% more.',
  },
  yellow: {
    name: 'Yellow', folder: 'yellow', element: 'electric', color: '#ffc83a', label: 'label_yellow',
    passive: 'Tinkerer',
    desc: 'Weapon upgrades cost 20% less. Reloads 15% faster.',
  },
  purple: {
    name: 'Purple', folder: 'purple', element: 'void', color: '#c46cff', label: 'label_purple',
    passive: 'Void Pop',
    desc: 'Getting thrown out of a body sets off a blast. Ghost timer 30% shorter.',
  },
  grey: {
    name: 'Grey', folder: 'grey', element: 'frost', color: '#c8ccd8', label: 'label',
    passive: 'Ironhide',
    desc: '+35% ranger HP. Best at fighting without a body.',
  },
};

// Second active ability (ABILITY button, on foot)
export const ACTIVES = {
  red: { name: 'Firebomb', short: 'BOMB', cd: 11, desc: 'Lob a firebomb that bursts and leaves flames.' },
  blu: { name: 'Riptide', short: 'TIDE', cd: 10, desc: 'A wave that soaks and shoves everything in front of you.' },
  green: { name: 'Bloom', short: 'BLOOM', cd: 14, desc: 'Grow a patch that heals allies and cleanses burns and poison.' },
  yellow: { name: 'Tesla Mine', short: 'MINE', cd: 12, desc: 'Drop a mine that zaps and shocks the first enemies to step close.' },
  purple: { name: 'Blink', short: 'BLINK', cd: 8, desc: 'Short teleport the way you are moving.' },
  grey: { name: 'Frost Guard', short: 'GUARD', cd: 13, desc: 'Absorb damage for 3s and chill enemies around you.' },
};

export const RANGER_IDS = ['red', 'blu', 'green', 'yellow', 'purple', 'grey'];

export const STAGES = [
  { name: 'Base', level: 1, hpMul: 1, dir: (f) => `wood/players/${f}` },
  { name: 'Super', level: 5, hpMul: 1.25, dir: (f) => `mountain/player/super/${f}` },
  { name: 'Ultra', level: 10, hpMul: 1.5, dir: (f) => `mountain/player/ultra/${f}` },
];

export const LEVEL_XP = (lvl) => 90 + 55 * (lvl - 1);
export const MAX_LEVEL = 12;
export const RANGER_BASE_HP = 120;
export const RANGER_HP_PER_LEVEL = 12;
export const RANGER_SPEED = 58;

// Palette-swap skins, unlocked by ranger mastery
export const SKINS = [
  { id: 'classic', name: 'Base', mastery: 0 },
  { id: 'frost', name: 'Frost', mastery: 2 },
  { id: 'shadow', name: 'Shadow', mastery: 4 },
  { id: 'gold', name: 'Gold', mastery: 6 },
  { id: 'neon', name: 'Neon', mastery: 9 },
];
