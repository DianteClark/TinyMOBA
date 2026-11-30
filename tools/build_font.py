#!/usr/bin/env python3
"""Turn the kit's 8x9 bitmap font (HUD/fonts.png) into a pixel TTF/WOFF2.

Only the bright pixels become glyph squares; the kit's dark outline pixels are
recreated in CSS/canvas with a drop shadow. Glyphs the kit doesn't have
(punctuation) are drawn here in the same style.
Usage: python3 tools/build_font.py  (from repo root)
"""
import os
from PIL import Image
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'New_Tileset', 'HUD', 'fonts.png')
OUT = os.path.join(ROOT, 'gfx')
PX = 125          # font units per art pixel
UPM = 1000        # 8 art px per em
ASC = 7           # rows above baseline (cap height)

ROWS = [
    '0123456789-▲▼◀▶/!?',
    'ABCDEFGHIJKLMNO',
    'PQRSTUVWXYZ',
    'abcdefghijklmno',
    'pqrstuvwxyz',
]

# Extra glyphs, '#' = pixel. 9 rows, row 7 is baseline-1 (row index 6 = last cap row).
EXTRA = {
    '.': ['', '', '', '', '', '', '#'],
    ',': ['', '', '', '', '', '', '#', '#'],
    ':': ['', '', '#', '', '', '', '#'],
    ';': ['', '', '#', '', '', '', '#', '#'],
    "'": ['#', '#'],
    '"': ['#.#', '#.#'],
    '+': ['', '', '.#', '###', '.#'],
    '=': ['', '', '###', '', '###'],
    '%': ['#..#', '...#', '..#', '.#', '#', '#..#'],
    '(': ['.#', '#', '#', '#', '#', '#', '.#'],
    ')': ['#', '.#', '.#', '.#', '.#', '.#', '#'],
    '[': ['##', '#', '#', '#', '#', '#', '##'],
    ']': ['##', '.#', '.#', '.#', '.#', '.#', '##'],
    '_': ['', '', '', '', '', '', '', '####'],
    '*': ['', '#.#', '.#', '#.#'],
    '<': ['', '..#', '.#', '#', '.#', '..#'],
    '>': ['', '#', '.#', '..#', '.#', '#'],
    '&': ['.#', '#.#', '.#', '#.#.#', '#..#', '.##.#'],
    '#': ['.#.#', '####', '.#.#', '####', '.#.#'],
    '×': ['', '', '#.#', '.#', '#.#'],
    '•': ['', '', '##', '##'],
    '…': ['', '', '', '', '', '', '#.#.#'],
    '–': ['', '', '', '###'],
    '—': ['', '', '', '#####'],
    '’': ['#', '#'],
    '\u2605': ['..#', '..#', '#####', '.###', '.###', '#.#.#'],
    '\u25a0': ['', '#####', '#####', '#####', '#####', '#####'],
    '\u25a1': ['', '#####', '#...#', '#...#', '#...#', '#####'],
    '\u221e': ['', '', '.#.#.', '#.#.#', '.#.#.'],
    '\u00b7': ['', '', '', '#'],
    '\u2192': ['', '..#', '...#', '#####', '...#', '..#'],
    '\u2190': ['', '.#', '#', '#####', '#', '.#'],
    '@': ['.###', '#...#', '#.###', '#.#.#', '#.###', '#', '.###'],
    '$': ['.#', '.###', '#', '.##', '...#', '###', '.#'],
    '^': ['.#', '#.#'],
    '~': ['', '', '.#.#', '#.#'],
    '|': ['#', '#', '#', '#', '#', '#', '#', '#'],
    '♥': ['', '##.##', '#####', '#####', '.###', '..#'],
}

def glyph_bits_from_sheet(img, col, row):
    px = img.load()
    bits = []
    for y in range(9):
        line = ''
        for x in range(8):
            r, g, b, a = px[col * 8 + x, row * 9 + y]
            line += '#' if a > 0 and r + g + b > 300 else '.'
        bits.append(line)
    return bits

def build():
    img = Image.open(SRC).convert('RGBA')
    glyphs = {}
    for r, chars in enumerate(ROWS):
        for c, ch in enumerate(chars):
            glyphs[ch] = glyph_bits_from_sheet(img, c, r)
    for ch, rows in EXTRA.items():
        glyphs[ch] = [(row + '.' * 8)[:8] for row in rows] + ['.' * 8] * (9 - len(rows))
    glyphs[' '] = ['.' * 8] * 9

    names = ['.notdef']
    cmap = {}
    outlines = {}
    metrics = {}
    for ch, bits in glyphs.items():
        name = 'u%04X' % ord(ch)
        names.append(name)
        cmap[ord(ch)] = name
        pen = TTGlyphPen(None)
        maxx = -1
        for y, line in enumerate(bits):
            for x, b in enumerate(line):
                if b == '#':
                    maxx = max(maxx, x)
                    x0, x1 = x * PX, (x + 1) * PX
                    top = (ASC - y) * PX
                    bot = top - PX
                    pen.moveTo((x0, bot)); pen.lineTo((x0, top)); pen.lineTo((x1, top)); pen.lineTo((x1, bot)); pen.closePath()
        outlines[name] = pen.glyph()
        adv = (maxx + 2) * PX if maxx >= 0 else 4 * PX
        metrics[name] = (adv, 0)
    pen = TTGlyphPen(None)
    outlines['.notdef'] = pen.glyph()
    metrics['.notdef'] = (4 * PX, 0)

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(outlines)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=8 * PX, descent=-2 * PX)
    fb.setupNameTable({'familyName': 'TinyRangers', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=8 * PX, sTypoDescender=-2 * PX, usWinAscent=8 * PX, usWinDescent=2 * PX)
    fb.setupPost()
    fb.save(os.path.join(OUT, 'tinyrangers.ttf'))
    fb.font.flavor = 'woff2'
    fb.font.save(os.path.join(OUT, 'tinyrangers.woff2'))
    print(len(glyphs), 'glyphs')

if __name__ == '__main__':
    build()
