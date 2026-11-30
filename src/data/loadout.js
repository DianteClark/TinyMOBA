// Tiny Ranger loadout data: summon streaks, perks and attachments.

// Summon streaks. Earned by streak points (kill 100, assist 50, summon kill 50),
// which reset when you die. An earned summon stays banked until you call it in.
//   kind   creature to spawn        n      how many
//   ai     hunt | guard | sentry | stampede | ride | scout
//   life   seconds before it leaves
export const SUMMONS = {
  pups: { name: 'Pup Pack', cost: 300, kind: 'wolfpup', n: 3, ai: 'hunt', life: 22, hp: 70, dmg: 11,
    desc: 'Three Ash Pups sprint at the nearest enemies.' },
  finch: { name: 'Scout Finch', cost: 300, kind: 'birdie', n: 1, ai: 'scout', life: 28, hp: 60, dmg: 6,
    desc: 'A finch circles the arena and shows every enemy on your team\'s map.' },
  goblins: { name: 'Goblin Gunline', cost: 450, kind: 'goblin', n: 2, ai: 'sentry', life: 32, hp: 110, dmg: 7,
    desc: 'Two goblin gunners dig in where you call them and hold the spot.' },
  wolf: { name: 'Guard Wolf', cost: 500, kind: 'tundrawolf', n: 1, ai: 'guard', life: 45, hp: 240, dmg: 20,
    desc: 'A Tundra Wolf sticks by your side and mauls anyone who gets close.' },
  newts: { name: 'Magma Newts', cost: 600, kind: 'magmalizard', n: 2, ai: 'hunt', life: 26, hp: 150, dmg: 16,
    desc: 'Two newts that spit burning puddles as they chase.' },
  stampede: { name: 'Boar Stampede', cost: 700, kind: 'razorboar', n: 4, ai: 'stampede', life: 6, hp: 160, dmg: 34,
    desc: 'Four Razorboars charge across the arena the way you aim.' },
  rex: { name: 'Rex', cost: 1000, kind: 'dinoking', n: 1, ai: 'hunt', life: 25, hp: 600, dmg: 40,
    desc: 'A Rex rampages after your enemies, slamming anything in reach.' },
  ride: { name: 'Polar Rider', cost: 1100, kind: 'polarbear', n: 1, ai: 'ride', life: 30, hp: 700, dmg: 42,
    desc: 'Summon a Polar Bear and ride it for 30 seconds.' },
};
export const SUMMON_IDS = Object.keys(SUMMONS);
export const DEFAULT_SUMMONS = ['pups', 'wolf', 'rex'];

export const POINTS = { kill: 100, assist: 50, summonKill: 50, summonAssist: 25 };

// Body perk: one per loadout.
export const BODY_PERKS = {
  tough: { name: 'Tough', desc: '+15% health.' },
  swift: { name: 'Swift', desc: 'Move 10% faster.' },
  medic: { name: 'Quick Mend', desc: 'Health starts coming back 2s sooner.' },
  summoner: { name: 'Summoner', desc: 'Summons cost 15% fewer points.' },
  dodger: { name: 'Light Feet', desc: 'Dodge comes back 35% faster.' },
};
export const BODY_IDS = Object.keys(BODY_PERKS);

// Gun attachments: pick two.
export const ATTACHMENTS = {
  barrel: { name: 'Heavy Barrel', desc: '+15% damage.' },
  trigger: { name: 'Hair Trigger', desc: '+12% fire rate.' },
  scope: { name: 'Long Barrel', desc: '+20% range.' },
  sight: { name: 'Precision Sight', desc: '+10% critical hit chance.' },
  mag: { name: 'Extended Mag', desc: '+50% magazine.' },
  speedload: { name: 'Speed Loader', desc: 'Reload 25% faster.' },
  grip: { name: 'Quick Grip', desc: 'Instant swaps; your other gun reloads at full speed.' },
};
export const ATTACH_IDS = Object.keys(ATTACHMENTS);

// Element perk: every bullet carries a light effect, the LAST bullet in the
// magazine carries the finisher.
export const ELEMENT_PERKS = {
  fire: { name: 'Fire', each: 'Burns.', finisher: 'Ignite: a fiery blast.' },
  frost: { name: 'Frost', each: 'Slows.', finisher: 'Freeze solid for a moment.' },
  electric: { name: 'Shock', each: 'Small zaps.', finisher: 'Paralyze and chain to nearby foes.' },
  poison: { name: 'Poison', each: 'Stacks poison.', finisher: 'Burst: poison cloud on the target.' },
  water: { name: 'Soak', each: 'Soaks (sets up Shock and Frost).', finisher: 'Splash: soaks everyone around.' },
};
export const ELEMENT_IDS = Object.keys(ELEMENT_PERKS);

export const BEHAVIORS = {
  pierce: { name: 'Pierce', desc: 'Bullets pass through one more target.' },
  bounce: { name: 'Wall Bounce', desc: 'Bullets ricochet off walls twice.' },
  homing: { name: 'Homing', desc: 'Bullets curve toward enemies.' },
  spread: { name: 'Split Shot', desc: '+2 extra bullets in a fan, -25% damage each.' },
};
export const BEHAVIOR_IDS = Object.keys(BEHAVIORS);

// Arena passives for the six rangers (their skills are unchanged).
export const RANGER_PASSIVES = {
  red: { name: 'Firestarter', desc: 'Your burns last 50% longer.' },
  blu: { name: 'Quick Hands', desc: 'Reload 20% faster.' },
  green: { name: 'Green Thumb', desc: 'Health comes back sooner and faster.' },
  yellow: { name: 'Tinkerer', desc: 'Your summons last 25% longer.' },
  purple: { name: 'Void Step', desc: 'Dodge comes back 30% faster.' },
  grey: { name: 'Ironhide', desc: '+20% health.' },
};

export function defaultLoadout(weapons, ranger = 'blu') {
  return {
    ranger,
    primary: weapons.starter[0], secondary: weapons.starter[1],
    attach: ['barrel', 'mag'],
    element: 'fire', behavior: 'pierce', body: 'tough',
    summons: DEFAULT_SUMMONS.slice(),
  };
}
