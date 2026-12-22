"""Step 1 of the new SD human: recover the native pixels of the Gemini warrior sheet (5 views) and place each view in a 64x64 cell, feet on the bottom row.
No resampling anywhere: gridsample reads one colour per native pixel block. Output: art-src/sd2/warrior/{front,back,side,fdiag,bdiag}.png (64x64 RGBA)."""
import sys
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import gridsample as g
SRC = "art-src/sd2/warrior-5views-gemini-v1.png"; VIEWS = ["front", "back", "side", "fdiag", "bdiag"]
im = Image.open(SRC); sc, p, ox, oy = g.detect_square(im, lo=17, hi=22, step=0.05); print("pixel block", round(p, 2), "offset", ox, oy)
nat = np.array(g.sample(im, p, p, ox, oy)).astype(int); H, W = nat.shape[:2]
bg = (nat[:, :, 0] > 110) & (nat[:, :, 2] > 90) & (nat[:, :, 1] < 110) & (nat[:, :, 0] - nat[:, :, 1] > 50) & (nat[:, :, 2] - nat[:, :, 1] > 30)
fg = ~bg; fg[48:, 124:] = False       # corner watermark
fg &= ~((nat[:, :, 0] - nat[:, :, 1] > 25) & (nat[:, :, 2] - nat[:, :, 1] > 25))   # magenta-tinted edge pixels
# drop tiny specks (components under 6 pixels)
seen = np.zeros_like(fg)
for y0 in range(H):
    for x0 in range(W):
        if fg[y0, x0] and not seen[y0, x0]:
            comp = [(y0, x0)]; seen[y0, x0] = True; i = 0
            while i < len(comp):
                cy, cx = comp[i]; i += 1
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and fg[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; comp.append((ny, nx))
            if len(comp) < 6:
                for cy, cx in comp: fg[cy, cx] = False
# the five views sit on a regular spacing: cut half way between the view centres
centres = [16, 43, 70, 97, 124]; cuts = [0] + [(a + b) // 2 + 1 for a, b in zip(centres, centres[1:])] + [W]
FEET = 50
for v, (c, x0, x1) in zip(VIEWS, zip(centres, cuts, cuts[1:])):
    cell = np.zeros((64, 64, 4), np.uint8)
    for y in range(H):
        for x in range(x0, x1):
            if not fg[y, x]: continue
            cx, cy = 32 + (x - c), 63 - (FEET - y)
            if 0 <= cx < 64 and 0 <= cy < 64: cell[cy, cx] = (*nat[y, x], 255)
    # drop specks inside the finished cell (components under 8 pixels)
    op = cell[:, :, 3] > 0; seen2 = np.zeros_like(op)
    for y0 in range(64):
        for x0 in range(64):
            if op[y0, x0] and not seen2[y0, x0]:
                comp = [(y0, x0)]; seen2[y0, x0] = True; i = 0
                while i < len(comp):
                    cy, cx2 = comp[i]; i += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx2 + dx
                            if 0 <= ny < 64 and 0 <= nx < 64 and op[ny, nx] and not seen2[ny, nx]: seen2[ny, nx] = True; comp.append((ny, nx))
                if len(comp) < 8:
                    for cy, cx2 in comp: cell[cy, cx2] = 0
    ys, xs = np.where(cell[:, :, 3] > 0); print(v, "bbox x", xs.min(), xs.max(), "y", ys.min(), ys.max())
    Image.fromarray(cell, "RGBA").save(f"art-src/sd2/warrior/{v}.png")
