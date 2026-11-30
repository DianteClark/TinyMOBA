#!/usr/bin/env python3
"""Pick Kenney UI pieces (CC0) into gfx/ui/.
Usage: python3 tools/build_ui.py /path/to/Kenney"""
import os, sys
from PIL import Image
K = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'gfx', 'ui')
os.makedirs(OUT, exist_ok=True)
pa = os.path.join(K, 'UI assets', 'UI Pack - Pixel Adventure', 'Tilesheets')
small = Image.open(os.path.join(pa, 'Small tiles', 'Thick outline', 'tilemap_packed.png')).convert('RGBA')
large = Image.open(os.path.join(pa, 'Large tiles', 'Thick outline', 'tilemap_packed.png')).convert('RGBA')
prompts = Image.open(os.path.join(K, 'Icons', 'Input Prompts Pixel', 'Tilemap', 'tilemap_packed.png')).convert('RGBA')
small.save(os.path.join(OUT, 'ui_small.png'))
large.save(os.path.join(OUT, 'ui_large.png'))
prompts.save(os.path.join(OUT, 'prompts.png'))
def cut(img, x, y, w, h, name, s=2):
    img.crop((x * 16, y * 16, x * 16 + w * 16, y * 16 + h * 16)).resize((w * 16 * s, h * 16 * s), Image.NEAREST).save(os.path.join(OUT, name))
cut(large, 6, 0, 2, 2, 'panel.png')
cut(large, 4, 0, 2, 2, 'panel_light.png')
cut(large, 2, 0, 2, 2, 'panel_wood.png')
cut(large, 0, 0, 2, 2, 'panel_paper.png')
cut(small, 13, 0, 1, 1, 'btn.png')
cut(small, 11, 0, 1, 1, 'btn_gold.png')
cut(small, 12, 0, 1, 1, 'btn_light.png')
cut(small, 3, 0, 1, 1, 'btn_red.png')
# purple-night recolours of the slate pieces so they match the game's palette
import colorsys
def tint(name, out, hue=0.72, sat=0.38, val=0.78):
    im = Image.open(os.path.join(OUT, name)).convert('RGBA')
    px = im.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b, a = px[x, y]
            if not a: continue
            h, s_, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            r2, g2, b2 = colorsys.hsv_to_rgb(hue, min(1, s_ + sat), v * val)
            px[x, y] = (int(r2 * 255), int(g2 * 255), int(b2 * 255), a)
    im.save(os.path.join(OUT, out))
tint('panel.png', 'panel_night.png', val=0.62)
tint('btn.png', 'btn_night.png', val=0.82)
tint('btn_light.png', 'btn_night_sel.png', val=1.0, sat=0.25)
tint('ui_small.png', 'ui_small_night.png', val=0.8)
tint('ui_large.png', 'ui_large_night.png', val=0.62)
print('ui ok')
