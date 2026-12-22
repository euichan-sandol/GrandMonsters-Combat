"""Builds the bare base body (no armor, helmet or weapon) from the clothed human sheet.
Per 64px frame: the head zone (top ~57% of the figure) is kept; below it every clothing pixel is repainted with skin shades,
a small band at the hips becomes plain shorts, and the feet are bare. Runs offline; the result replaces human-sd.png.
Usage: python build.py <clothed.png> <out.png>"""
import sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
im = np.array(Image.open(src).convert("RGBA"))
F = 64
SKIN = {(0xfc, 0xdc, 0xb2)}  # the light skin tone (face, hands) is kept; every other colour below the head is repainted
SHADOW, BASE, LIGHT, SHORTS = (0xab, 0x5f, 0x37), (0xd7, 0x86, 0x4f), (0xe9, 0xb8, 0x63), (0xc9, 0xd2, 0xe8)
res = im.copy()
for row in range(24):
    for col in range(8):
        cell = im[row * F:(row + 1) * F, col * F:(col + 1) * F]
        ys = np.where(cell[:, :, 3].max(axis=1) > 0)[0]
        if not len(ys): continue
        y0, y1 = ys.min(), ys.max(); H = y1 - y0 + 1
        head_end = y0 + int(H * 0.57); shorts0, shorts1 = y0 + int(H * 0.76), y0 + int(H * 0.87)
        dst = res[row * F:(row + 1) * F, col * F:(col + 1) * F]
        for y in range(head_end, y1 + 1):
            for x in range(F):
                r, g, b, a = cell[y, x]
                if a == 0 or (r, g, b) in SKIN or (r, g, b) == (0, 0, 0): continue
                lum = 0.3 * r + 0.59 * g + 0.11 * b
                shade = SHADOW if lum < 70 else BASE
                if shorts0 <= y < shorts1: shade = SHORTS
                dst[y, x, :3] = shade
Image.fromarray(res).save(out)
print("saved", out)
