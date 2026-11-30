#!/usr/bin/env python3
"""App icons: a ranger riding a creature on the kit's purple void."""
import os
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')
def load(p): return Image.open(os.path.join(A, p)).convert('RGBA')
def make(size, pad=0.0):
    base = 64
    im = Image.new('RGBA', (base, base), (75, 58, 122, 255))
    d = ImageDraw.Draw(im)
    # floating room
    tiles = load('New_Tileset/new_tileset.png')
    for x in range(1, 7):
        for y in range(3, 7):
            t = tiles.crop((5 * 16 + 0, 5 * 16, 5 * 16 + 16, 5 * 16 + 16)).resize((8, 8), Image.NEAREST)
            im.alpha_composite(t, (x * 8, y * 8 - 2))
    cliff = tiles.crop((5 * 16, 3 * 16, 5 * 16 + 16, 3 * 16 + 16)).resize((8, 8), Image.NEAREST)
    for x in range(1, 7): im.alpha_composite(cliff, (x * 8, 54))
    wolf = load('Forest/Enemies/Enemy 24/enemy_24_idle_1.png')  # 48x32
    im.alpha_composite(wolf, (8, 26))
    ranger = load('Wood/Players/Blu/idle_1.png')
    im.alpha_composite(ranger, (16, 6))
    gun = load('Wood/Weapons/SMG/smg_1.png')
    im.alpha_composite(gun, (28, 20))
    out = im.resize((size, size), Image.NEAREST)
    if pad:
        bg = Image.new('RGBA', (size, size), (75, 58, 122, 255))
        inner = int(size * (1 - pad * 2))
        bg.alpha_composite(im.resize((inner, inner), Image.NEAREST), ((size - inner) // 2, (size - inner) // 2))
        out = bg
    return out
for s in (180, 192, 512):
    make(s).convert('RGB').save(os.path.join(ROOT, 'icons', f'icon-{s}.png'))
make(512, 0.1).convert('RGB').save(os.path.join(ROOT, 'icons', 'maskable-512.png'))
print('icons ok')
