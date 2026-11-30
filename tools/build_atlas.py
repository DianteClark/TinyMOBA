#!/usr/bin/env python3
"""Pack every small sprite under assets/ into gfx/atlas.png + gfx/atlas.json.

Keys are the lowercase relative path without extension, spaces -> '_'.
e.g. assets/Wood/Players/Blu/idle_1.png -> "wood/players/blu/idle_1"
Large sheets (tilesets, previews) are skipped; the ones the game needs
are copied whole into gfx/.
Usage: python3 tools/build_atlas.py   (run from repo root)
"""
import json, os, re, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets')
OUT = os.path.join(ROOT, 'gfx')
MAX_AREA = 128 * 128
WIDTH = 2048
PAD = 1
SHEETS = {
    'New_Tileset/new_tileset.png': 'tiles.png',
    'Tiny_House/tiny_house_tileset.png': 'house.png',
}

def key_for(rel):
    k = os.path.splitext(rel)[0].lower()
    k = re.sub(r'\s+', '_', k)
    return k

def main():
    os.makedirs(OUT, exist_ok=True)
    items = []
    for dp, _, fs in os.walk(SRC):
        for f in fs:
            if not f.lower().endswith('.png'):
                continue
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, SRC).replace(os.sep, '/')
            im = Image.open(p).convert('RGBA')
            low = os.path.basename(rel).lower()
            if 'tileset' in low or 'list' in low or im.size[0] > 256 or im.size[1] > 256:
                continue
            bbox = im.getbbox()
            if bbox is None:
                continue
            items.append((key_for(rel), im))
    # dedupe identical keys (keep first)
    seen = {}
    for k, im in items:
        seen.setdefault(k, im)
    items = sorted(seen.items(), key=lambda kv: (-kv[1].size[1], -kv[1].size[0], kv[0]))
    x = y = 0
    shelf = 0
    rects = {}
    for k, im in items:
        w, h = im.size
        if x + w + PAD > WIDTH:
            x = 0
            y += shelf + PAD
            shelf = 0
        rects[k] = (x, y, w, h)
        x += w + PAD
        shelf = max(shelf, h)
    H = y + shelf
    H = (H + 3) // 4 * 4
    atlas = Image.new('RGBA', (WIDTH, H), (0, 0, 0, 0))
    for k, im in items:
        x, y, w, h = rects[k]
        atlas.paste(im, (x, y))
    atlas.save(os.path.join(OUT, 'atlas.png'), optimize=True)
    with open(os.path.join(OUT, 'atlas.json'), 'w') as fh:
        json.dump({'w': WIDTH, 'h': H, 'frames': rects}, fh, separators=(',', ':'), sort_keys=True)
    for src, dst in SHEETS.items():
        shutil.copy(os.path.join(SRC, src), os.path.join(OUT, dst))
    print(f'{len(rects)} sprites -> {WIDTH}x{H}')

if __name__ == '__main__':
    main()
