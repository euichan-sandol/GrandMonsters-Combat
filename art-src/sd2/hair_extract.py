"""Reads the three supplied hair sheets (2 rows x 8 views, magenta background) into tight-cropped native cells: art-src/sd2/hair/cells/{set}_{row}{col}.png.
Grid reading only (gridsample: one colour per block). The bob sheet is a smoother upscale; it is read on its 3.5px grid and later fitted with nearest-neighbour."""
import sys, os
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import gridsample as g
SETS = {"bob-ponytail": (3.5, 0.5, 0.0), "spiky-twintail": (8.05, 7.5, 7.5), "shaggy-twintail": (8.05, 7.5, 8.0)}
os.makedirs("art-src/sd2/hair/cells", exist_ok=True)
def runs(mask):
    idx = np.where(mask)[0]; out = []; s = p = idx[0]
    for c in idx[1:]:
        if c - p > 2: out.append((s, p)); s = c
        p = c
    out.append((s, p)); return out
for name, (p, ox, oy) in SETS.items():
    nat = np.array(g.sample(Image.open(f"art-src/sd2/hair/src-{name}.png"), p, p, ox, oy)).astype(int); H, W = nat.shape[:2]
    mag = (nat[:, :, 0] > 120) & (nat[:, :, 2] > 90) & (nat[:, :, 1] < 120) & (nat[:, :, 0] - nat[:, :, 1] > 40) & (nat[:, :, 2] - nat[:, :, 1] > 30)
    fg = ~mag
    if name.startswith("bob"): fg[int(H * 0.8):, int(W * 0.85):] = False      # watermark star
    fg &= ~((nat[:, :, 0] - nat[:, :, 1] > 40) & (nat[:, :, 2] - nat[:, :, 1] > 40))   # magenta-tinted edge pixels
    rowsm = runs(fg.any(axis=1)); rowsm = [r for r in rowsm if r[1] - r[0] > 8]; assert len(rowsm) == 2, (name, rowsm)
    for ri, (y0, y1) in enumerate(rowsm):
        cols = [c for c in runs(fg[y0:y1 + 1].any(axis=0)) if c[1] - c[0] > 6]; assert len(cols) == 8, (name, ri, cols)
        for ci, (x0, x1) in enumerate(cols):
            sub = fg[y0:y1 + 1, x0:x1 + 1]; ys, xs = np.where(sub)
            ya, yb, xa, xb = ys.min() + y0, ys.max() + y0, xs.min() + x0, xs.max() + x0
            cell = np.zeros((yb - ya + 1, xb - xa + 1, 4), np.uint8)
            m = fg[ya:yb + 1, xa:xb + 1]; cell[m, :3] = nat[ya:yb + 1, xa:xb + 1][m]; cell[m, 3] = 255
            Image.fromarray(cell, "RGBA").save(f"art-src/sd2/hair/cells/{name}_{ri}{ci}.png")
    print(name, "ok", W, H)
