// Creatures: lane minions, minion squads, and rideable jungle bodies.
// `dir` is the atlas folder; anim values are frame-name prefixes inside it
// (frames are found as `${dir}/${prefix}_${n}`; `dead` is a single frame).
//
// tier:  minion | small | mid | boss   (small = Base ranger, mid = Super, boss = Ultra)
// skill: the body's signature move when a ranger rides it.

const C = (o) => o;

export const CREATURES = {
  // ---------- lane minions ----------
  slime: C({ name: 'Goo', dir: 'cave/enemies/enemy_18', idle: 'enemy_18', move: 'enemy_18', dead: 'enemy_18_dead', tier: 'minion', hp: 95, speed: 34, r: 6, dmg: 9, atk: 'melee', range: 14, rate: 0.9 }),
  archer: C({ name: 'Sprout Archer', dir: 'wood/enemies/enemy_9', idle: 'enemy_9_idle', move: 'enemy_9_walk', dead: 'enemy_9_dead_', tier: 'minion', hp: 70, speed: 32, r: 6, dmg: 8, atk: 'ranged', range: 78, rate: 1.2, gun: 'wood/enemies/enemy_9/bow', proj: 'wood/enemies/enemy_9/arrow' }),
  wolfpup: C({ name: 'Ash Pup', dir: 'forest/enemies/enemy_23', idle: 'enemy_23_idle', move: 'enemy_23_run', dead: 'enemy_23_dead', tier: 'minion', hp: 110, speed: 44, r: 7, dmg: 12, atk: 'melee', range: 14, rate: 0.8 }),
  goblin: C({ name: 'Goblin Gunner', dir: 'forest/enemies/enemy_37', idle: 'enemy_37_idle', move: 'enemy_37_walk', dead: 'enemy_37_dead', tier: 'minion', hp: 85, speed: 32, r: 6, dmg: 6, atk: 'ranged', range: 84, rate: 0.5, gun: 'forest/enemies/enemy_37/smg' }),
  skeleton: C({ name: 'Bone Bandit', dir: 'halloween/enemies/enemy_1', idle: 'enemy_1_idle', move: 'enemy_1_walk', dead: 'enemy_1_dead', tier: 'minion', hp: 90, speed: 33, r: 6, dmg: 11, atk: 'ranged', range: 80, rate: 1.0, gun: 'halloween/enemies/enemy_1/pistol' }),
  viking: C({ name: 'Frost Viking', dir: 'frosty_forest/enemies/enemy_129', idle: 'enemy_129_idle', move: 'enemy_129_walk', dead: 'enemy_129_dead', tier: 'minion', hp: 160, speed: 30, r: 7, dmg: 15, atk: 'melee', range: 16, rate: 1.0, gun: 'frosty_forest/enemies/enemy_129/spear' }),
  birdie: C({ name: 'Gale Finch', dir: 'peak/enemies/enemy_55', idle: 'enemy_55', move: 'enemy_55', dead: 'enemy_55_dead', tier: 'minion', hp: 60, speed: 40, r: 6, dmg: 7, atk: 'ranged', range: 70, rate: 0.9, fly: true, proj: 'peak/enemies/enemy_55/speed_bullet' }),
  pumpkin: C({ name: 'Pumpkin Brute', dir: 'halloween/enemies/enemy_8', idle: 'enemy_8_idle', move: 'enemy_8_walk', dead: 'enemy_8_dead', tier: 'minion', hp: 300, speed: 24, r: 11, dmg: 26, atk: 'melee', range: 18, rate: 1.4 }),
  reindeer: C({ name: 'Antler Brute', dir: 'christmas/enemies/enemy_5', idle: 'enemy_5_idle', move: 'enemy_5_run', dead: 'enemy_5_dead', tier: 'minion', hp: 340, speed: 26, r: 12, dmg: 22, atk: 'melee', range: 20, rate: 1.2 }),
  boulder: C({ name: 'Boulder Brute', dir: 'mountain/enemies/enemy_42', idle: 'enemy_42', move: 'enemy_42', dead: 'enemy_42_dead', tier: 'minion', hp: 380, speed: 20, r: 12, dmg: 20, atk: 'ranged', range: 70, rate: 1.6, proj: 'mountain/enemies/enemy_42/rocks_bullet' }),

  // ---------- jungle bodies ----------
  wolf: C({ name: 'Ash Wolf', dir: 'forest/enemies/enemy_23', idle: 'enemy_23_idle', move: 'enemy_23_run', dead: 'enemy_23_dead', tier: 'small', hp: 170, speed: 62, r: 7, dmg: 14, skill: 'charge', passive: 'swift' }),
  boarbear: C({ name: 'Bristleback', dir: 'forest/enemies/enemy_24', idle: 'enemy_24_idle', move: 'enemy_24_run', dead: 'enemy_24_dead', tier: 'mid', hp: 320, speed: 50, r: 10, dmg: 22, skill: 'charge', passive: 'tough' }),
  bushbeast: C({ name: 'Thicket Lurker', dir: 'forest/enemies/enemy_36', idle: 'enemy_36', move: 'enemy_36', dead: 'enemy_36_dead', tier: 'mid', hp: 340, speed: 44, r: 11, dmg: 24, skill: 'slam', passive: 'tough' }),
  mossturtle: C({ name: 'Moss Turtle', dir: 'forest/enemies/enemy_32', idle: 'enemy_32_idle', move: 'enemy_32_run', dead: 'enemy_32_dead', tier: 'mid', hp: 420, speed: 38, r: 12, dmg: 18, skill: 'shell', passive: 'heavy' }),
  razorboar: C({ name: 'Razorboar', dir: 'wood/enemies/enemy_7', idle: 'enemy_7_idle', move: 'enemy_7_walk', dead: 'enemy_7_dead', tier: 'small', hp: 190, speed: 56, r: 9, dmg: 18, skill: 'charge', passive: 'tough' }),
  snapvine: C({ name: 'Snapvine', dir: 'wood/enemies/enemy_5', idle: 'enemy_5_idle', move: 'enemy_5_run_mouth_close', dead: 'enemy_5_dead', tier: 'mid', hp: 300, speed: 48, r: 10, dmg: 24, skill: 'burrow', passive: 'none' }),
  shellback: C({ name: 'Shellback', dir: 'wood/enemies/enemy_8', idle: 'enemy_8_idle', move: 'enemy_8_run', dead: 'enemy_8_dead', tier: 'mid', hp: 440, speed: 36, r: 12, dmg: 20, skill: 'shell', passive: 'heavy' }),
  rollo: C({ name: 'Rollo', dir: 'mountain/enemies/enemy_43', idle: 'enemy_43_idle', move: 'enemy_43_walk', dead: 'enemy_43_dead', tier: 'small', hp: 200, speed: 50, r: 9, dmg: 20, skill: 'charge', passive: 'heavy' }),
  stonegolem: C({ name: 'Cairn Golem', dir: 'mountain/enemies/enemy_44', idle: 'enemy_44_idle', move: 'enemy_44_walk', dead: 'enemy_44_dead', tier: 'boss', hp: 760, speed: 34, r: 15, dmg: 40, skill: 'slam', passive: 'heavy' }),
  crabbit: C({ name: 'Crabbit', dir: 'mountain/enemies/enemy_45', idle: 'enemy_45_idle', move: 'enemy_45_walk', dead: 'enemy_45_dead', tier: 'small', hp: 160, speed: 58, r: 8, dmg: 14, skill: 'leap', passive: 'swift' }),
  frostpine: C({ name: 'Frostpine', dir: 'ice_crystal_peak/enemies/enemy_145', idle: 'enemy_145_idle', move: 'enemy_145_walk', dead: 'enemy_145_dead', tier: 'small', hp: 170, speed: 52, r: 8, dmg: 14, skill: 'volley', passive: 'frostproof', element: 'frost' }),
  quillback: C({ name: 'Quillback', dir: 'ice_crystal_peak/enemies/enemy_144', idle: 'enemy_144_idle', move: 'enemy_144_run', dead: 'enemy_144_dead', tier: 'mid', hp: 330, speed: 46, r: 12, dmg: 20, skill: 'volley', passive: 'tough', element: 'frost' }),
  yeti: C({ name: 'Yeti', dir: 'ice_crystal_peak/enemies/enemy_148', idle: 'enemy_148_idle', move: 'enemy_148_walk', dead: 'enemy_148_dead', tier: 'boss', hp: 780, speed: 38, r: 15, dmg: 40, skill: 'slam', passive: 'frostproof', element: 'frost' }),
  scorptank: C({ name: 'Scorptank', dir: 'desert/enemies/enemy_83', idle: 'enemy_83_idle', move: 'enemy_83_walk', dead: 'enemy_83_dead', tier: 'mid', hp: 360, speed: 40, r: 12, dmg: 22, skill: 'beam', passive: 'tough' }),
  sandworm: C({ name: 'Dune Maw', dir: 'desert/enemies/enemy_80', idle: 'enemy_80', move: 'enemy_80', dead: 'enemy_80_dead', tier: 'mid', hp: 300, speed: 46, r: 11, dmg: 22, skill: 'spit', passive: 'none', element: 'poison' }),
  cactling: C({ name: 'Cactling', dir: 'desert/enemies/enemy_81', idle: 'enemy_81_big', move: 'enemy_81_big', dead: 'enemy_81_big_dead', tier: 'small', hp: 180, speed: 44, r: 8, dmg: 14, skill: 'volley', passive: 'tough' }),
  magmalizard: C({ name: 'Magma Newt', dir: 'vulcano/enemies/enemy_67', idle: 'enemy_67_idle', move: 'enemy_67_walk', dead: 'enemy_67_dead', tier: 'small', hp: 180, speed: 54, r: 9, dmg: 16, skill: 'spit', passive: 'fireproof', element: 'fire' }),
  lavabull: C({ name: 'Lava Bull', dir: 'vulcano/enemies/enemy_72', idle: 'enemy_72_idle', move: 'enemy_72_walk', dead: 'enemy_72_dead', tier: 'boss', hp: 800, speed: 42, r: 16, dmg: 42, skill: 'charge', passive: 'fireproof', element: 'fire' }),
  emberimp: C({ name: 'Ember Imp', dir: 'vulcano/enemies/enemy_69', idle: 'enemy_69_idle', move: 'enemy_69_walk', dead: 'enemy_69_dead', tier: 'mid', hp: 280, speed: 50, r: 9, dmg: 20, skill: 'spit', passive: 'fireproof', element: 'fire' }),
  snowfox: C({ name: 'Snow Fox', dir: 'frosty_forest/enemies/enemy_135', idle: 'enemy_135_idle', move: 'enemy_135_run', dead: 'enemy_135_dead', tier: 'small', hp: 160, speed: 64, r: 8, dmg: 14, skill: 'leap', passive: 'swift' }),
  tundrawolf: C({ name: 'Tundra Wolf', dir: 'frosty_forest/enemies/enemy_136', idle: 'enemy_136_idle', move: 'enemy_136_run', dead: 'enemy_136_dead', tier: 'mid', hp: 300, speed: 58, r: 10, dmg: 22, skill: 'charge', passive: 'frostproof' }),
  polarbear: C({ name: 'Polar Bear', dir: 'frosty_forest/enemies/enemy_137', idle: 'enemy_137_idle', move: 'enemy_137_run', dead: 'enemy_137_dead', tier: 'boss', hp: 820, speed: 40, r: 16, dmg: 42, skill: 'slam', passive: 'heavy' }),
  raptor: C({ name: 'Raptling', dir: 'lost_world/enemies/enemy_2', idle: 'enemy_2_idle', move: 'enemy_2_walk', dead: 'enemy_2_dead', tier: 'small', hp: 170, speed: 62, r: 8, dmg: 16, skill: 'leap', passive: 'swift' }),
  tuskboar: C({ name: 'Tusk Lord', dir: 'lost_world/enemies/enemy_10', idle: 'enemy_10_idle', move: 'enemy_10_walk', dead: 'enemy_10_dead', tier: 'mid', hp: 380, speed: 48, r: 14, dmg: 26, skill: 'charge', passive: 'heavy' }),
  dinoking: C({ name: 'Rex', dir: 'lost_world/enemies/enemy_9', idle: 'enemy_9_idle', move: 'enemy_9_walk', dead: 'enemy_9_dead', tier: 'boss', hp: 820, speed: 42, r: 15, dmg: 44, skill: 'slam', passive: 'tough' }),
  stripetiger: C({ name: 'Stripe Tiger', dir: 'jungle/enemies/enemy_102', idle: 'enemy_102_idle', move: 'enemy_102_run', dead: 'enemy_102_dead', tier: 'mid', hp: 320, speed: 62, r: 13, dmg: 24, skill: 'leap', passive: 'swift' }),
  monkeylad: C({ name: 'Monkey Lad', dir: 'jungle/enemies/enemy_103', idle: 'enemy_103_idle', move: 'enemy_103_run', dead: 'enemy_103_dead', tier: 'small', hp: 160, speed: 58, r: 8, dmg: 14, skill: 'leap', passive: 'swift' }),
  gorillaking: C({ name: 'Silverback', dir: 'jungle/enemies/enemy_104', idle: 'enemy_104_idle', move: 'enemy_104_run', dead: 'enemy_104_dead', tier: 'boss', hp: 800, speed: 44, r: 15, dmg: 44, skill: 'slam', passive: 'tough' }),
  puffer: C({ name: 'Puffer', dir: 'underwater/enemies/enemy_110', idle: 'enemy_110_normal', move: 'enemy_110_normal', dead: 'enemy_110_normal_dead', tier: 'small', hp: 170, speed: 48, r: 8, dmg: 12, skill: 'spit', passive: 'hover', element: 'water' }),
  reefcrab: C({ name: 'Reef Crab', dir: 'pirates_cave/enemies/enemy_91', idle: 'enemy_91_idle', move: 'enemy_91_walk', dead: 'enemy_91_dead', tier: 'mid', hp: 400, speed: 40, r: 13, dmg: 22, skill: 'shell', passive: 'heavy' }),
  hammershark: C({ name: 'Hammershark', dir: 'underwater/enemies/enemy_115', idle: 'enemy_115', move: 'enemy_115_chase', dead: 'enemy_115_dead', tier: 'boss', hp: 760, speed: 52, r: 15, dmg: 40, skill: 'charge', passive: 'hover' }),
  mechcrab: C({ name: 'Void Crab Mk.II', dir: 'void_realm/enemies/enemy_158', idle: 'enemy_158_idle', move: 'enemy_158_walk', dead: 'enemy_158_dead', tier: 'boss', hp: 1400, speed: 36, r: 20, dmg: 50, skill: 'beam', passive: 'heavy', element: 'electric' }),
};

export const SKILLS = {
  charge: { name: 'Charge', cd: 6, desc: 'Dash forward, slamming and shoving anything you hit.' },
  slam: { name: 'Ground Slam', cd: 8, desc: 'Short windup, then a quake that blasts foes away.' },
  shell: { name: 'Shell Up', cd: 9, desc: 'Take 70% less damage and shrug off knockback for 2.5s.' },
  spit: { name: 'Spit', cd: 5, desc: 'Lob a glob that leaves a hazardous puddle.' },
  volley: { name: 'Spine Volley', cd: 6, desc: 'Fire a ring of spines in every direction.' },
  leap: { name: 'Leap', cd: 6, desc: 'Jump to the aimed spot (even over pits) and land with a thud.' },
  burrow: { name: 'Burrow', cd: 8, desc: 'Dive underground: untargetable and fast for 1.4s.' },
  beam: { name: 'Beam', cd: 7, desc: 'Charge and fire a piercing beam.' },
};

export const PASSIVES = {
  none: { name: '—', desc: '' },
  swift: { name: 'Swift', desc: '+15% move speed.' },
  tough: { name: 'Tough', desc: 'Takes 12% less damage.' },
  heavy: { name: 'Heavy', desc: 'Knockback barely moves you.' },
  hover: { name: 'Hover', desc: 'Floats over liquids and traps.' },
  fireproof: { name: 'Fireproof', desc: 'Immune to burns and lava.' },
  frostproof: { name: 'Frostproof', desc: 'Immune to slows and freezing.' },
};

// Lane wave squads. weight: swarm 5 / standard 3 / brute 1-2.
export const SQUADS = {
  basic: { name: 'Sprout Patrol', units: ['slime', 'slime', 'archer', 'archer', 'slime'], weight: 'swarm', desc: 'Goo blobs and sprout archers. Balanced.', starter: true },
  pups: { name: 'Pup Pack', units: ['wolfpup', 'wolfpup', 'wolfpup'], weight: 'standard', desc: 'Fast biters that dive the backline.', cost: 4 },
  goblins: { name: 'Goblin Gunline', units: ['goblin', 'goblin', 'goblin'], weight: 'standard', desc: 'Rapid-fire chip damage from range.', cost: 4 },
  bones: { name: 'Bone Bandits', units: ['skeleton', 'skeleton', 'skeleton'], weight: 'standard', desc: 'Steady pistols. Good against towers.', cost: 4 },
  vikings: { name: 'Viking Wall', units: ['viking', 'viking', 'viking'], weight: 'standard', desc: 'Tanky spears that soak tower shots.', cost: 6 },
  finches: { name: 'Finch Flock', units: ['birdie', 'birdie', 'birdie', 'birdie', 'birdie'], weight: 'swarm', desc: 'Flyers: they ignore pits and liquids.', cost: 6 },
  pumpkin: { name: 'Pumpkin Brute', units: ['pumpkin', 'pumpkin'], weight: 'brute', desc: 'Two heavy hitters.', cost: 8 },
  reindeer: { name: 'Antler Brute', units: ['reindeer', 'reindeer'], weight: 'brute', desc: 'Two charging tanks.', cost: 8 },
  boulder: { name: 'Boulder Brute', units: ['boulder'], weight: 'brute', desc: 'One siege golem that lobs rocks at towers.', cost: 10 },
};

export const TIER_INFO = {
  minion: { name: 'Minion', stage: 0, captureTime: 1.0 },
  small: { name: 'Small', stage: 0, captureTime: 1.0 },
  mid: { name: 'Mid', stage: 1, captureTime: 2.2 },
  boss: { name: 'Boss', stage: 2, captureTime: 3.6 },
};
