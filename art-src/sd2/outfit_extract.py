"""Reads the supplied outfit sheet (3 rows x 8 views: swordsman leather, archer tunic, mage robe; magenta background) into tight native cells:
art-src/sd2/outfit/cells/{name}_{col}.png. Grid reading only (one colour per block)."""
import sys, os
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import gridsample as g
NAMES = ["swordsman", "archer", "mage"]; P, OX, OY = 3.45, 2.5, 2.0
os.makedirs("art-src/sd2/outfit/cells", exist_ok=True)
def runs(mask, gap=2):
    idx = np.where(mask)[0]; out = []; s = p = idx[0]
    for c in idx[1:]:
        if c - p > gap: out.append((s, p)); s = c
        p = c
    out.append((s, p)); return out
nat = np.array(g.sample(Image.open("art-src/sd2/outfits-src.png"), P, P, OX, OY)).astype(int); H, W = nat.shape[:2]
mag = (nat[:, :, 0] > 120) & (nat[:, :, 2] > 90) & (nat[:, :, 1] < 125) & (nat[:, :, 0] - nat[:, :, 1] > 40) & (nat[:, :, 2] - nat[:, :, 1] > 30)
fg = ~mag & ~((nat[:, :, 0] - nat[:, :, 1] > 40) & (nat[:, :, 2] - nat[:, :, 1] > 40))
rws = [r for r in runs(fg.any(axis=1)) if r[1] - r[0] > 6]; assert len(rws) == 3, rws
for name, (y0, y1) in zip(NAMES, rws):
    cols = [c for c in runs(fg[y0:y1 + 1].any(axis=0)) if c[1] - c[0] > 4]; assert len(cols) == 8, (name, cols)
    for ci, (x0, x1) in enumerate(cols):
        ys, xs = np.where(fg[y0:y1 + 1, x0:x1 + 1]); ya, yb, xa, xb = ys.min() + y0, ys.max() + y0, xs.min() + x0, xs.max() + x0
        cell = np.zeros((yb - ya + 1, xb - xa + 1, 4), np.uint8); m = fg[ya:yb + 1, xa:xb + 1]; cell[m, :3] = nat[ya:yb + 1, xa:xb + 1][m]; cell[m, 3] = 255
        Image.fromarray(cell, "RGBA").save(f"art-src/sd2/outfit/cells/{name}_{ci}.png")
print("ok", W, H)
