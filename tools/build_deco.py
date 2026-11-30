#!/usr/bin/env python3
"""Cut decoration sprites out of the kit's biome tilesets into gfx/deco.png + gfx/deco.json.

Sprites are picked either by blob index (connected opaque regions, numbered in
reading order the same way tools/blobs.py labels them) or by an explicit
[x, y, w, h] rect. Animated pieces (torches, braziers, campfires) are lists of
rects, one per frame.

Usage: python3 tools/build_deco.py [--sheet]   (run from repo root)
  --sheet also writes scratch/deco_sheet.png, a labelled contact sheet.
"""
import json, os, sys
from collections import deque
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')
SHEETS = {
    'fp': 'Castle/Tileset/flowers_plains_tileset.png',
    'cs': 'Castle/Tileset/castle_tileset.png',
    'jg': 'Jungle/Tileset/jungle_tileset.png',
    'jt': 'Jungle/Tileset/jungle_temple_tileset.png',
    'hd': 'Desert/Tileset/hot_desert_tileset.png',
    'lh': 'Vulcano/Tileset/lavahills_tileset.png',
    'cp': 'Ice_Crystal_Peak/Tileset/crystal_peak_tileset.png',
    'sea': 'Underwater/Tileset/sea_tileset.png',
    'cf': 'Tiny_House/camp_fire_tileset.png',
    'fo': 'Forest/Tileset/forest_tileset.png',
    'ff': 'Frosty_Forest/Tileset/frosty_forest_tileset.png',
    'gc': 'Pirates_Cave/Tileset/golden_chamber_tileset.png',
    'rm': 'Mountain/Tileset/rocky_mountain_tileset.png',
}

# group name -> (sheet, [blob ids])
GROUPS = {
    'flower': ('fp', [14, 15, 17, 18, 21, 25, 26, 27, 28, 29, 30, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 64, 65, 66, 67]),
    'sprig': ('fp', [24, 74, 76, 77, 78, 81, 82, 83, 84, 85, 86, 87]),
    'vine': ('fp', [43, 44, 45, 47]),
    'pebble': ('fp', [7, 9, 10]),
    'boulder': ('fp', [0, 1, 2, 4]),
    'flowerbush': ('fp', [8, 42]),
    'flowerbush_s': ('fp', [12, 51]),
    'stump_fp': ('fp', [63]),
    'banner_red': ('cs', [40]), 'banner_blue': ('cs', [41]),
    'orb': ('cs', [38, 39]),
    'statue_l': ('cs', [46]), 'statue_r': ('cs', [47]),
    'stone_c': ('cs', [9, 10, 11, 12, 13]),
    'palm_big': ('jg', [11, 33]), 'palm': ('jg', [19, 38]),
    'pod': ('jg', [8, 9]), 'bud': ('jg', [17, 25]), 'urn_jg': ('jg', [10]), 'ruin_jg': ('jg', [16]),
    'leaf': ('jg', [15, 18, 20, 22, 23, 26, 55, 56, 57, 58, 59]),
    'darkbush': ('jg', [37]),
    'rock_jg': ('jg', [3, 4, 5, 6]),
    'temple_statue': ('jt', [10, 24]), 'pillar': ('jt', [17, 31]), 'pillar_broken': ('jt', [18, 32]),
    'glyph': ('jt', [16, 30]), 'rubble': ('jt', [20, 34]), 'slab': ('jt', [19, 33]), 'leaf_jt': ('jt', [36, 37, 38, 39]),
    'rock_sand': ('hd', [11, 12, 15, 16, 21, 22]), 'sandstone': ('hd', [13, 14, 19, 17, 18, 20]),
    'cactus': ('hd', [31, 34, 35]), 'cactus_s': ('hd', [33]), 'bones': ('hd', [44, 45, 46]),
    'swirl': ('hd', [28, 38]), 'pebble_sand': ('hd', [24, 25, 26, 27, 29, 30]),
    'vent': ('lh', [10, 11, 12, 19]), 'vent_s': ('lh', [15, 16]), 'lavacrack': ('lh', [17, 18]),
    'lavacrack_s': ('lh', [20, 21]), 'scorch': ('lh', [26, 27, 28]), 'ember': ('lh', [30, 31]),
    'rock_grey': ('lh', [0, 1, 2, 4]), 'pebble_grey': ('lh', [6, 7, 8, 9]),
    'crystal_big': ('cp', [0, 1, 2, 16, 19, 22]), 'crystal': ('cp', [5, 7, 8, 9, 10, 23, 24, 25]),
    'crystal_s': ('cp', [14, 15, 17, 18, 20, 21]), 'snowrock_cp': ('cp', [3, 4]), 'icecrack': ('cp', [36, 38, 40, 41, 44]),
    'coral': ('sea', [30, 31, 43, 44]), 'kelp': ('sea', [0, 1, 3, 13]), 'shell': ('sea', [53, 54]), 'star': ('sea', [49]),
    'anchor': ('sea', [55]), 'sea_chest': ('sea', [56]), 'bluebush': ('sea', [32, 34, 40, 42]), 'bluebush_s': ('sea', [33, 35, 45, 46]),
    'tent_camp': ('cf', [0, 1]), 'logs': ('cf', [2, 3]), 'crate': ('cf', [6, 7]), 'fence': ('cf', [8]), 'urn_camp': ('cf', [4]),
    'pine': ('fo', [0, 1]), 'pine_y': ('fo', [2, 3]), 'stump': ('fo', [10]), 'mush': ('fo', [12, 13, 16, 17]),
    'tent': ('fo', [18, 19]), 'plant': ('fo', [14, 15]), 'tuft': ('fo', [21, 22, 23, 24, 25, 26]), 'darkbush_fo': ('fo', [20]),
    'rock_fo': ('fo', [4, 5, 6, 8, 9]),
    'snowrock': ('ff', [1, 3, 4, 8, 12, 14, 15]), 'rock_ff': ('ff', [5, 9, 13, 17]), 'snowpine': ('ff', [0, 10]),
    'deadtree': ('ff', [2, 11]), 'tent_snow': ('ff', [6, 7]), 'stump_snow': ('ff', [34]), 'shard': ('ff', [23, 27, 28, 30, 32]),
    'goldpile': ('gc', [17, 20]), 'crystal_gold': ('gc', [11, 16, 18, 23, 22]), 'gold_chest': ('gc', [24, 25]),
    'rock_brown': ('rm', [4, 5, 1, 9]), 'rock_brown_s': ('rm', [7, 11, 15, 16, 17, 18]), 'crack': ('rm', [22, 23]),
    'tuft_rm': ('rm', [40, 44, 46, 47]),
}

# animated pieces: name -> (sheet, [rects per frame]); first frame listed is the
# looping start; 'off' variants are single unlit frames
ANIMS = {
    'brazier': ('cs', [[390, 20, 20, 42], [422, 20, 20, 42], [454, 20, 20, 42]]),
    'torch_jt': ('jt', [[232, 20, 17, 42], [264, 20, 17, 42], [296, 20, 17, 42]]),
    'torch_fo': ('fo', [[259, 119, 11, 37], [275, 119, 11, 37], [291, 119, 11, 37]]),
    'torch_ff': ('ff', [[403, 55, 11, 37], [419, 55, 11, 37], [435, 55, 11, 37]]),
    'campfire': ('cf', [[49, 166, 30, 39], [81, 166, 30, 39], [113, 166, 30, 39], [145, 166, 30, 39]]),
    'brazier_jg': ('jg', [[177, 86, 24, 41], [209, 86, 24, 41], [241, 86, 24, 41]]),
}


def blobs(im):
    W, H = im.size
    a = im.split()[3].load()
    seen = bytearray(W * H)
    out = []
    for y in range(H):
        for x in range(W):
            if a[x, y] > 0 and not seen[y * W + x]:
                q = deque([(x, y)]); seen[y * W + x] = 1
                x0 = x1 = x; y0 = y1 = y
                while q:
                    cx, cy = q.popleft()
                    x0 = min(x0, cx); x1 = max(x1, cx); y0 = min(y0, cy); y1 = max(y1, cy)
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < W and 0 <= ny < H and not seen[ny * W + nx] and a[nx, ny] > 0:
                                seen[ny * W + nx] = 1; q.append((nx, ny))
                if (x1 - x0 + 1) * (y1 - y0 + 1) >= 6:
                    out.append([x0, y0, x1 - x0 + 1, y1 - y0 + 1])
    return out


def main():
    ims = {k: Image.open(os.path.join(A, v)).convert('RGBA') for k, v in SHEETS.items()}
    bl = {k: blobs(im) for k, im in ims.items()}
    pieces = []  # (key, image)
    groups, anims = {}, {}
    for g, (sh, ids) in GROUPS.items():
        groups[g] = []
        for n, i in enumerate(ids):
            if i >= len(bl[sh]):
                print('missing blob', g, sh, i); continue
            x, y, w, h = bl[sh][i]
            key = f'{g}_{len(groups[g])}'
            crop = ims[sh].crop((x, y, x + w, y + h))
            ca = crop.split()[3]
            corners = [ca.getpixel((0, 0)), ca.getpixel((w - 1, 0)), ca.getpixel((0, h - 1)), ca.getpixel((w - 1, h - 1))]
            if sum(1 for c in corners if c > 0) >= 3:
                print('skip tile-backed', g, i); continue
            pieces.append((key, crop))
            groups[g].append(key)
    for name, (sh, rects) in ANIMS.items():
        anims[name] = []
        for n, (x, y, w, h) in enumerate(rects):
            key = f'{name}_f{n}'
            pieces.append((key, ims[sh].crop((x, y, x + w, y + h))))
            anims[name].append(key)
    # shelf pack
    pieces.sort(key=lambda kv: (-kv[1].size[1], -kv[1].size[0]))
    WIDTH, PAD = 1024, 1
    x = y = shelf = 0
    rects = {}
    for k, im in pieces:
        w, h = im.size
        if x + w + PAD > WIDTH:
            x = 0; y += shelf + PAD; shelf = 0
        rects[k] = [x, y, w, h]
        x += w + PAD
        shelf = max(shelf, h)
    H = y + shelf
    sheet = Image.new('RGBA', (WIDTH, H), (0, 0, 0, 0))
    for k, im in pieces:
        r = rects[k]
        sheet.paste(im, (r[0], r[1]))
    sheet.save(os.path.join(ROOT, 'gfx', 'deco.png'), optimize=True)
    groups = {k: v for k, v in groups.items() if v}
    data = json.dumps({'frames': rects, 'groups': groups, 'anims': anims}, separators=(',', ':'))
    with open(os.path.join(ROOT, 'src', 'data', 'deco_frames.js'), 'w') as f:
        f.write('// Generated by tools/build_deco.py. Rects into gfx/deco.png.\n')
        f.write('export const DECO = ' + data + ';\n')
    print('deco', len(pieces), 'pieces', WIDTH, 'x', H)
    if '--sheet' in sys.argv:
        S = 3
        big = Image.new('RGBA', (WIDTH * S, H * S), (40, 40, 60, 255))
        big.alpha_composite(sheet.resize((WIDTH * S, H * S), Image.NEAREST))
        d = ImageDraw.Draw(big)
        for k, (x, y, w, h) in rects.items():
            d.rectangle([x * S, y * S, (x + w) * S - 1, (y + h) * S - 1], outline=(255, 0, 255))
            d.text((x * S + 1, y * S + 1), k, fill=(255, 255, 0))
        os.makedirs('/home/claude/scratch', exist_ok=True)
        big.save('/home/claude/scratch/deco_sheet.png')


if __name__ == '__main__':
    main()
