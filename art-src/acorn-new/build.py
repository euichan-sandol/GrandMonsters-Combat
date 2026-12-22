"""Builds client/public/assets/external/acorn-sd.png (384x144, 48px cells, rows idle2 attack3 hit2) from the owner's 5-frame magenta
sheet source-5frames.png: removes the #FF00FF background and the corner watermark (only the five figure columns are read), cuts the
frames, scales them all by ONE factor from a shared ground line (so the feet stay put and only the jump/lunge frames lift), centres each
on its cap, thresholds alpha to 0/255 and quantizes to 15 colours. Usage from repo root: python art-src/acorn-new/build.py"""
import json, subprocess, sys
from PIL import Image
import numpy as np
SRC = "art-src/acorn-new/source-5frames.png"; OUT = "client/public/assets/external/acorn-sd.png"
F, FIG = 48, 42                                   # cell size and the standing figure height in game px
im = np.array(Image.open(SRC).convert("RGB")).astype(int)
mag = (im[:, :, 0] - im[:, :, 1] > 90) & (im[:, :, 2] - im[:, :, 1] > 60)           # magenta and its blends
fg = ~mag; fg[600:] = False                       # the watermark star sits below the figures
def erode(m, n):                                  # drop blended edge pixels (plain numpy, no scipy)
    for _ in range(n):
        p = np.pad(m, 1); m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m
fg = erode(fg, 2)
cols = fg.any(axis=0); runs = []; s = None
for x, v in enumerate(cols):
    if v and s is None: s = x
    if not v and s is not None:
        if x - s > 40: runs.append((s, x))
        s = None
assert len(runs) == 5, runs
ground = max(int(np.where(fg[:, a:b].any(axis=1))[0].max()) for a, b in runs[:1])     # feet line of the standing frame
top1 = int(np.where(fg[:, runs[0][0]:runs[0][1]].any(axis=1))[0].min()); k = FIG / (ground - top1 + 1)
def cap_centre(a, b):                             # x of the dark-brown cap, so dust or a leaning pose does not shift the body
    sub = im[:, a:b]; m = fg[:, a:b] & (sub[:, :, 0] < 140) & (sub[:, :, 1] < 90)
    return a + float(np.where(m)[1].mean())
cells = []
for a, b in runs:
    pad = 10; xa, xb = max(0, a - pad), b + pad
    rgb = Image.fromarray(im[:, xa:xb].astype(np.uint8)); alpha = Image.fromarray((fg[:, xa:xb] * 255).astype(np.uint8))
    cx = cap_centre(a, b) - xa
    w, h = int((xb - xa) * k + .5), int(im.shape[0] * k + .5)
    rgb2 = np.array(rgb.resize((w, h), Image.LANCZOS)); al2 = np.array(alpha.resize((w, h), Image.LANCZOS)) >= 128
    cell = np.zeros((F, F, 4), np.uint8)
    ox = int(F // 2 - cx * k + .5); oy = (F - 1) - int(ground * k + .5)          # shared ground line on the last row
    for y in range(h):
        for x in range(w):
            ty, tx = y + oy, x + ox
            if al2[y, x] and 0 <= ty < F and 0 <= tx < F: cell[ty, tx] = (*rgb2[y, x], 255)
    cells.append(cell)
f1, f2, f3, f4, f5 = cells
layout = [[f1, f2], [f2, f4, f5], [f3, f1]]       # idle, attack (windup, lunge, landing), hit (airborne flinch, recover)
sheet = np.zeros((3 * F, 8 * F, 4), np.uint8)
for r, row in enumerate(layout):
    for c, cell in enumerate(row): sheet[r * F:(r + 1) * F, c * F:(c + 1) * F] = cell
dark = (sheet[:, :, 3] > 0) & (sheet[:, :, :3].max(axis=2) < 80)   # the dark-brown outline and eyes become the pure-black outline
sheet[dark, :3] = 0
Image.fromarray(sheet, "RGBA").save(OUT)
subprocess.run([sys.executable, "art-src/slot-quantize.py", OUT, "15"], check=True)
print("built", OUT, "scale", round(k, 3), "figure", FIG)
