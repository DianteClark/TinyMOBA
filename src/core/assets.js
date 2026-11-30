// Loads the sprite atlas, tile sheets and font, and exposes sprite helpers.

export const Assets = {
  atlas: null,
  frames: {},
  keys: [],
  tiles: null,
  house: null,
  anims: new Map(),
  voidColor: '#4b3a7a',
};

function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Failed to load ' + src));
    im.src = src;
  });
}

export async function loadAssets(onProgress = () => {}) {
  const v = window.TM_VERSION || '';
  onProgress(0.05, 'Unpacking sprites');
  const [json, atlas, tiles, house, uiSmall, uiNight, uiLarge, prompts, deco] = await Promise.all([
    fetch('gfx/atlas.json?' + v).then((r) => r.json()),
    loadImage('gfx/atlas.png?' + v),
    loadImage('gfx/tiles.png?' + v),
    loadImage('gfx/house.png?' + v),
    loadImage('gfx/ui/ui_small.png?' + v),
    loadImage('gfx/ui/ui_small_night.png?' + v),
    loadImage('gfx/ui/ui_large_night.png?' + v),
    loadImage('gfx/ui/prompts.png?' + v),
    loadImage('gfx/deco.png?' + v),
  ]);
  Assets.deco = deco;
  Assets.ui = { small: uiSmall, night: uiNight, large: uiLarge, prompts };
  onProgress(0.7, 'Sharpening pixels');
  Assets.atlas = atlas;
  Assets.frames = json.frames;
  Assets.keys = Object.keys(json.frames);
  Assets.tiles = tiles;
  Assets.house = house;
  try {
    const font = new FontFace('BoldPixels', 'url(gfx/fonts/boldpixels.woff2)');
    await font.load();
    document.fonts.add(font);
  } catch (e) { /* fallback font still works */ }
  // sample the void colour from the pit tile so the background matches the art
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d');
    g.drawImage(tiles, 5 * 16 + 8, 9 * 16 + 8, 1, 1, 0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    Assets.voidColor = `rgb(${d[0]},${d[1]},${d[2]})`;
  } catch (e) { /* keep default */ }
  onProgress(1, 'Ready');
}

export function hasFrame(key) {
  return !!Assets.frames[key];
}

// Frames named `${dir}/${prefix}_${n}` sorted by n, or [dir/prefix] if single.
export function anim(dir, prefix) {
  const id = dir + '|' + prefix;
  let a = Assets.anims.get(id);
  if (a) return a;
  const base = `${dir}/${prefix}_`;
  a = [];
  for (const k of Assets.keys) {
    if (k.startsWith(base)) {
      const rest = k.slice(base.length);
      if (/^\d+$/.test(rest)) a.push([+rest, k]);
    }
  }
  a.sort((x, y) => x[0] - y[0]);
  a = a.map((x) => x[1]);
  if (!a.length && Assets.frames[`${dir}/${prefix}`]) a = [`${dir}/${prefix}`];
  Assets.anims.set(id, a);
  return a;
}

export function frameSize(key) {
  const f = Assets.frames[key];
  return f ? [f[2], f[3]] : [0, 0];
}

// Draw an atlas frame. (x, y) is the top-left in current transform units.
export function drawFrame(g, key, x, y, flip = false, sx = 0, sw = 0) {
  const f = Assets.frames[key];
  if (!f) return;
  let [fx, fy, fw, fh] = f;
  if (sw) { fx += sx; fw = sw; }
  if (flip) {
    g.save();
    g.translate(Math.round(x) + fw, Math.round(y));
    g.scale(-1, 1);
    g.drawImage(Assets.atlas, fx, fy, fw, fh, 0, 0, fw, fh);
    g.restore();
  } else {
    g.drawImage(Assets.atlas, fx, fy, fw, fh, Math.round(x), Math.round(y), fw, fh);
  }
}

// Draw a frame centred horizontally on x with its bottom at y (feet anchor).
export function drawFeet(g, key, x, y, flip = false) {
  const f = Assets.frames[key];
  if (!f) return;
  drawFrame(g, key, x - f[2] / 2, y - f[3], flip);
}

// Draw a sub-frame of a horizontal strip (e.g. 80x16 bullet strips of 16px frames).
export function drawStrip(g, key, index, cx, cy, size = 16, rot = 0) {
  const f = Assets.frames[key];
  if (!f) return;
  const n = Math.max(1, Math.floor(f[2] / size));
  const i = Math.min(n - 1, index);
  g.save();
  g.translate(cx, cy);
  if (rot) g.rotate(rot);
  g.drawImage(Assets.atlas, f[0] + i * size, f[1], size, f[3], -size / 2, -f[3] / 2, size, f[3]);
  g.restore();
}

// Rotated frame around a pivot (px, py are pivot offsets within the frame).
export function drawRotated(g, key, x, y, rot, px, py, flipY = false) {
  const f = Assets.frames[key];
  if (!f) return;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (flipY) g.scale(1, -1);
  g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], -px, -py, f[2], f[3]);
  g.restore();
}

export function drawTile(g, tx, ty, x, y, w = 16, h = 16) {
  g.drawImage(Assets.tiles, tx * 16, ty * 16, w, h, x, y, w, h);
}

export function drawTileRect(g, r, x, y) {
  g.drawImage(Assets.tiles, r[0], r[1], r[2], r[3], x, y, r[2], r[3]);
}

// Decoration sprites (gfx/deco.png). Feet-anchored at (x, y).
import { DECO } from '../data/deco_frames.js';
export function decoSize(key) { const f = DECO.frames[key]; return f ? [f[2], f[3]] : [0, 0]; }
export function drawDeco(g, key, x, y, flip = false) {
  const f = DECO.frames[key];
  if (!f || !Assets.deco) return;
  const dx = Math.round(x - f[2] / 2), dy = Math.round(y - f[3]);
  if (flip) {
    g.save(); g.translate(dx + f[2], dy); g.scale(-1, 1);
    g.drawImage(Assets.deco, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    g.restore();
  } else g.drawImage(Assets.deco, f[0], f[1], f[2], f[3], dx, dy, f[2], f[3]);
}

// Recoloured copies of atlas frames for ranger skins (cached per frame+skin).
const skinCache = new Map();
function skinPixel(skin, r, g, b) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  if (lum < 28) return [r, g, b]; // keep outlines
  switch (skin) {
    case 'frost': return [lum * 0.62 + 20, lum * 0.86 + 25, Math.min(255, lum * 1.05 + 55)];
    case 'shadow': return [lum * 0.42 + 26, lum * 0.32 + 16, lum * 0.55 + 40];
    case 'gold': return [Math.min(255, lum * 1.15 + 30), Math.min(255, lum * 0.92 + 12), lum * 0.32];
    case 'neon': return [255 - r * 0.6 + 20 > 255 ? 255 : 255 - r * 0.6 + 20, Math.min(255, b * 1.1 + 30), Math.min(255, g * 1.1 + 40)];
    default: return [r, g, b];
  }
}
export function skinFrame(key, skin) {
  const k = key + '|' + skin;
  let c = skinCache.get(k);
  if (c !== undefined) return c;
  const f = Assets.frames[key];
  if (!f) { skinCache.set(k, null); return null; }
  c = document.createElement('canvas');
  c.width = f[2]; c.height = f[3];
  const g = c.getContext('2d');
  g.drawImage(Assets.atlas, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
  try {
    const d = g.getImageData(0, 0, f[2], f[3]);
    const p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const [nr, ng, nb] = skinPixel(skin, p[i], p[i + 1], p[i + 2]);
      p[i] = nr; p[i + 1] = ng; p[i + 2] = nb;
    }
    g.putImageData(d, 0, 0);
  } catch (e) { /* tainted: fall back to the plain frame */ }
  skinCache.set(k, c);
  return c;
}
