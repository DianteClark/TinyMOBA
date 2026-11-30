// Biome tile kits. All coordinates are 16px tile cells in gfx/tiles.png
// (the kit's new_tileset.png). Each biome block in that sheet follows the same
// layout, so a kit is mostly a handful of origins.
//
//  walls      : 16x32 wall sprites (top row of the pair is the cell listed)
//  wallCliff  : piece drawn under a wall on a room's bottom edge (drops to void)
//  rim        : flat stone rim tiles (walkable)            rimCliff: under rim on bottom edge
//  floorTop   : floor row that sits directly under a wall (has the wall shadow)
//  floor      : regular floor cells, first entries are weighted more (plainer)
//  pit        : origin of the 3x3 pit autotile (centre cell is transparent)
//  liquid     : origin of the 3x3 liquid autotile + its kind
//  props      : decorative/solid props as pixel rects [x, y, w, h] in tiles.png
//  bodies     : creature ids that spawn in this biome's jungle camps
//  hazards    : hazard flavours rooms of this biome favour

export const LIQUIDS = {
  water: { x: 5, y: 12, name: 'Water', color: '#3ea0c8' },
  acid: { x: 20, y: 12, name: 'Acid', color: '#9be312' },
  lava: { x: 72, y: 12, name: 'Lava', color: '#f07818' },
};

const P = (x, y, w, h, solid = true) => ({ r: [x, y, w, h], solid });

export const BIOMES = {
  forest: {
    name: 'Verdant Grove',
    walls: [[5, 1], [6, 1]], wallCliff: [[5, 3], [6, 3]],
    rim: [[4, 4], [4, 6]], rimCliff: [4, 3],
    floorTop: [[5, 4], [6, 4], [7, 4]],
    floor: [[5, 5], [5, 5], [6, 5], [7, 5], [5, 6], [6, 6], [7, 6]],
    pit: [5, 8], liquid: 'water',
    props: [P(161, 96, 31, 32), P(144, 113, 16, 15), P(146, 128, 44, 48), P(225, 96, 31, 32), P(208, 113, 16, 15), P(210, 128, 44, 48)],
    bodies: ['wolf', 'boarbear', 'bushbeast', 'mossturtle'],
    hazards: ['pit', 'liquid', 'spikes'],
    tint: '#5d9b3a',
  },
  autumn: {
    name: 'Ember Woods',
    walls: [[20, 1], [21, 1]], wallCliff: [[20, 3], [21, 3]],
    rim: [[19, 4], [19, 6]], rimCliff: [4, 3],
    floorTop: [[20, 4], [21, 4], [22, 4]],
    floor: [[21, 5], [20, 5], [21, 5], [22, 5], [20, 6], [21, 6], [22, 6]],
    pit: [20, 8], liquid: 'acid',
    props: [P(402, 80, 28, 31), P(466, 80, 28, 31), P(403, 112, 42, 47), P(467, 112, 42, 47), P(384, 113, 16, 15), P(448, 113, 16, 15)],
    bodies: ['razorboar', 'snapvine', 'shellback', 'wolf'],
    hazards: ['pit', 'liquid', 'poisonvent'],
    tint: '#c2603a',
  },
  canyon: {
    name: 'Rustrock Canyon',
    walls: [[35, 1], [36, 1]], wallCliff: [[35, 3], [36, 3]],
    rim: [[34, 4], [34, 6]], rimCliff: [33, 3],
    floorTop: [[35, 4], [36, 4], [37, 4]],
    floor: [[35, 5], [35, 5], [36, 5], [37, 5]],
    pit: [35, 8], liquid: 'lava',
    props: [P(624, 81, 16, 14), P(641, 81, 14, 13), P(624, 98, 63, 30), P(624, 129, 16, 14), P(641, 129, 14, 13), P(624, 146, 63, 30)],
    bodies: ['rollo', 'stonegolem', 'crabbit'],
    hazards: ['pit', 'spikes', 'firevent'],
    tint: '#c59b6b',
  },
  crystal: {
    name: 'Prism Hollow',
    walls: [[44, 1], [45, 1], [46, 1], [47, 1]], wallCliff: [[46, 3], [47, 3]],
    rim: [[44, 4], [44, 6]], rimCliff: [43, 3],
    floorTop: [[45, 4], [46, 4], [47, 4], [48, 4]],
    floor: [[45, 5], [46, 5], [47, 5], [46, 6], [47, 6], [48, 6]],
    pit: [46, 8], liquid: 'water',
    props: [P(834, 112, 28, 64), P(816, 125, 15, 19), P(800, 129, 15, 15), P(816, 157, 15, 19), P(800, 195, 48, 28), P(800, 227, 48, 28)],
    bodies: ['frostpine', 'quillback', 'yeti'],
    hazards: ['pit', 'frostvent', 'liquid'],
    tint: '#8aa3c9',
  },
  dunes: {
    name: 'Sunspire Dunes',
    walls: [[58, 1], [59, 1]], wallCliff: [[58, 3], [59, 3]],
    rim: [[57, 4], [57, 6]], rimCliff: [56, 3],
    floorTop: [[58, 4], [59, 4], [60, 4], [61, 4]],
    floor: [[58, 5], [58, 5], [59, 5], [60, 5], [59, 6], [60, 6], [61, 6]],
    pit: [58, 8], liquid: 'lava',
    props: [P(1045, 65, 43, 31), P(1008, 67, 31, 28), P(1090, 82, 13, 13), P(1045, 97, 43, 31), P(1008, 99, 31, 28), P(1472, 195, 32, 29), P(1505, 204, 15, 20)],
    bodies: ['scorptank', 'sandworm', 'cactling'],
    hazards: ['pit', 'firevent', 'spikes'],
    tint: '#e2b25c',
  },
  volcano: {
    name: 'Cinder Peaks',
    walls: [[72, 1], [73, 1], [76, 1], [77, 1], [78, 1]], wallCliff: [[72, 3], [73, 3]],
    rim: [[71, 4], [71, 6]], rimCliff: [70, 3],
    floorTop: [[72, 4], [73, 4], [74, 4]],
    floor: [[72, 5], [72, 5], [73, 5], [74, 5]],
    pit: [72, 8], liquid: 'lava',
    props: [P(1249, 131, 30, 29), P(1281, 132, 31, 27), P(1216, 144, 32, 16), P(1249, 163, 30, 29), P(1281, 164, 31, 27), P(1216, 176, 32, 16)],
    bodies: ['magmalizard', 'lavabull', 'emberimp'],
    hazards: ['liquid', 'firevent', 'pit'],
    tint: '#d0503a',
  },
  snow: {
    name: 'Frostbite Pass',
    walls: [[5, 17], [6, 17]], wallCliff: [[5, 19], [6, 19]],
    rim: [[4, 20], [4, 22]], rimCliff: [3, 19],
    floorTop: [[5, 20], [6, 20], [7, 20], [8, 20], [9, 20]],
    floor: [[5, 21], [5, 21], [6, 21], [7, 21], [6, 22], [7, 22], [8, 22], [9, 22]],
    pit: [5, 24], liquid: 'water',
    props: [P(178, 305, 30, 31), P(209, 308, 15, 28), P(225, 321, 14, 14), P(178, 337, 30, 31), P(209, 340, 15, 28), P(225, 353, 14, 14)],
    bodies: ['snowfox', 'tundrawolf', 'polarbear'],
    hazards: ['pit', 'frostvent', 'liquid'],
    tint: '#d8e8f0',
  },
  gold: {
    name: 'Gilded Vault',
    walls: [[20, 17], [21, 17]], wallCliff: [[20, 19], [21, 19]],
    rim: [[19, 20], [19, 22]], rimCliff: [18, 19],
    floorTop: [[20, 20], [21, 20], [22, 20], [23, 20]],
    floor: [[20, 21], [20, 21], [21, 21], [22, 21], [23, 21], [21, 22], [22, 22], [23, 22]],
    pit: [20, 24], liquid: 'lava',
    props: [P(450, 320, 28, 64), P(432, 333, 15, 19), P(416, 337, 14, 15), P(432, 365, 15, 19), P(416, 369, 14, 15)],
    bodies: ['raptor', 'tuskboar', 'dinoking'],
    hazards: ['pit', 'spikes', 'firevent'],
    tint: '#f0c040',
  },
  jungle: {
    name: 'Tangle Ruins',
    walls: [[34, 17], [35, 17], [48, 17], [49, 17]], wallCliff: [[34, 19], [35, 19]],
    rim: [[33, 20], [33, 22]], rimCliff: [32, 19],
    floorTop: [[34, 20], [35, 20], [36, 20]],
    floor: [[35, 21], [34, 21], [35, 21], [36, 21], [34, 22], [35, 22], [36, 22]],
    pit: [34, 24], liquid: 'water',
    props: [P(612, 325, 40, 40), P(659, 339, 26, 28), P(689, 353, 14, 13), P(626, 368, 29, 31), P(673, 372, 30, 24), P(720, 381, 16, 19), P(612, 405, 40, 40)],
    bodies: ['stripetiger', 'monkeylad', 'gorillaking'],
    hazards: ['pit', 'liquid', 'poisonvent'],
    tint: '#4f9a52',
  },
  reef: {
    name: 'Coral Shallows',
    walls: [[66, 17], [67, 17]], wallCliff: [[66, 19], [67, 19]],
    rim: [[64, 20], [64, 22]], rimCliff: [63, 19],
    floorTop: [[65, 20], [66, 20], [67, 20], [68, 20]],
    floor: [[65, 21], [65, 21], [66, 21], [67, 21], [68, 21]],
    pit: [65, 24], liquid: 'water',
    props: [P(1137, 321, 30, 30), P(1185, 322, 15, 30), P(1202, 324, 27, 27), P(1168, 336, 15, 16), P(1137, 353, 30, 30), P(1169, 393, 29, 38), P(1200, 397, 32, 35), P(1139, 401, 25, 30)],
    bodies: ['puffer', 'reefcrab', 'hammershark'],
    hazards: ['liquid', 'pit', 'spikes'],
    tint: '#6fc6c0',
  },
};

export const BIOME_IDS = Object.keys(BIOMES);

// Bridges (kit's dock pieces)
export const BRIDGE = {
  vertical: [12, 1],     // planks running up/down
  horizontal: [12, 3],   // planks running left/right
  post: [12, 4],         // underside with post, drawn below a horizontal bridge
  lip: [13, 4],          // underside without post
};

// Team towers: 5 waving-flag frames, 16x48 cells (flag pokes 8px right)
export const TOWER_FRAMES = {
  red: [81, 83, 85, 87, 89].map((x) => [x, 28]),
  blue: [81, 83, 85, 87, 89].map((x) => [x, 31]),
};

// Pixel used for the void between rooms / inside pits
export const VOID_SAMPLE = [5 * 16 + 8, 10 * 16 + 4];

// Per-biome dressing (sprites from gfx/deco.png, groups in deco_frames.js).
//  decals : flat ground detail baked into the floor (never solid)
//  props  : extra solid scenery mixed with the tile-sheet props
//  light  : animated light source used for 'L' marks
//  ambient: particle weather drawn over the room
//  glow   : colour of that light's halo
export const DECOR = {
  forest: { decals: ['flower', 'flower', 'sprig', 'vine', 'pebble'], props: ['boulder', 'flowerbush_s', 'pine', 'stump'], light: 'torch_fo', glow: '255,200,110', ambient: 'firefly' },
  autumn: { decals: ['mush', 'sprig', 'pebble', 'flower'], props: ['pine_y', 'stump', 'rock_fo', 'mush'], light: 'torch_fo', glow: '255,170,90', ambient: 'leaves' },
  canyon: { decals: ['crack', 'tuft_rm', 'pebble_sand', 'bones', 'pebble'], props: ['rock_brown', 'rock_brown_s', 'sandstone'], light: 'brazier', glow: '255,180,100', ambient: 'dust' },
  crystal: { decals: ['icecrack', 'crystal_s', 'shard', 'pebble_grey'], props: ['crystal', 'crystal_big', 'snowrock_cp'], light: 'brazier', glow: '170,220,255', ambient: 'sparkle' },
  dunes: { decals: ['swirl', 'pebble_sand', 'bones', 'cactus_s', 'pebble_sand'], props: ['cactus', 'sandstone', 'rock_sand'], light: 'torch_jt', glow: '255,190,100', ambient: 'dust' },
  volcano: { decals: ['lavacrack_s', 'ember', 'pebble_grey', 'lavacrack', 'pebble_grey'], props: ['vent', 'rock_grey'], light: 'brazier', glow: '255,120,60', ambient: 'embers' },
  snow: { decals: ['shard', 'icecrack', 'pebble_grey', 'shard'], props: ['snowpine', 'deadtree', 'snowrock', 'stump_snow'], light: 'torch_ff', glow: '255,200,140', ambient: 'snow' },
  gold: { decals: ['goldpile', 'pebble_sand', 'goldpile'], props: ['crystal_gold', 'gold_chest', 'sandstone'], light: 'brazier', glow: '255,210,90', ambient: 'sparkle' },
  jungle: { decals: ['leaf', 'leaf_jt', 'flower', 'sprig', 'leaf'], props: ['palm', 'pod', 'temple_statue', 'pillar', 'pillar_broken', 'glyph', 'urn_jg'], light: 'torch_jt', glow: '255,200,110', ambient: 'firefly' },
  reef: { decals: ['shell', 'star', 'pebble', 'shell'], props: ['bluebush', 'coral', 'anchor', 'kelp', 'bluebush_s'], light: 'brazier', glow: '150,230,255', ambient: 'bubbles' },
};

// Vines/roots/icicles that hang off a room's bottom cliff (16x32 cells, void-backed)
export const HANG = {"forest": [[8, 1], [10, 1]], "autumn": [[23, 1], [25, 1]], "canyon": [[38, 1], [40, 1]], "crystal": [[50, 1], [52, 1]], "dunes": [[62, 1], [64, 1]], "volcano": [[81, 1], [83, 1]], "snow": [[8, 17], [10, 17]], "gold": [[23, 17], [25, 17]], "jungle": [[37, 17], [39, 17]], "reef": [[69, 17]]};
