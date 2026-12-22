"""Forest monsters (supplied sheet forest-src.png: 3 rows slime / goblin / mushroom, 4 columns idle / move / attack / hit).
The sheet's pixel grid is read (gridsample: one colour per block, no resampling), each cell is cut, the main body (largest connected part) is put on a 64x64 cell with its
feet centre on column 32 and its bottom on row 62, effects keep their place relative to the body, and the cell is fitted with nearest-neighbour only.
Writes client/public/assets/external/forest-{slime,goblin,mushroom}.png (256x64: idle, move, attack, hit). Run from the repo root."""
import sys
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import gridsample as g
NAMES = ["slime", "goblin", "mushroom"]; FIT = {"slime": 1.8, "goblin": 1.5, "mushroom": 1.5}
nat = np.array(g.sample(Image.open("art-src/monsters/forest-src.png"), 8.7, 8.7, 5.0, 6.0)).astype(int); H, W = nat.shape[:2]
mag = ((nat[:, :, 0] > 150) & (nat[:, :, 2] > 120) & (nat[:, :, 1] < 120) & (nat[:, :, 0] - nat[:, :, 1] > 50) & (nat[:, :, 2] - nat[:, :, 1] > 40) & (np.abs(nat[:, :, 0] - nat[:, :, 2]) < 90))
# the purple spore of the mushroom is not magenta-bright: only near-pure magenta is background
mag = (nat[:, :, 0] > 190) & (nat[:, :, 2] > 190) & (nat[:, :, 1] < 110)
fg = ~mag
blend = fg & (nat[:, :, 1] < 45) & (nat[:, :, 0] > 60) & (nat[:, :, 2] > 60) & (np.abs(nat[:, :, 0] - nat[:, :, 2]) < 60)     # outline pixels blended with the magenta background become outline black
nat[blend] = (12, 6, 12)
cw, ch = W / 4, H / 3
def comps(mask):
    seen = np.zeros_like(mask); out = []
    for y in range(mask.shape[0]):
        for x in range(mask.shape[1]):
            if mask[y, x] and not seen[y, x]:
                c = [(y, x)]; seen[y, x] = True; i = 0
                while i < len(c):
                    cy, cx = c[i]; i += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; c.append((ny, nx))
                out.append(c)
    return out
for r, name in enumerate(NAMES):
    sheet = Image.new("RGBA", (256, 64), (0, 0, 0, 0))
    for c in range(4):
        x0, x1, y0, y1 = round(c * cw), round((c + 1) * cw), round(r * ch), round((r + 1) * ch)
        m = fg[y0:y1, x0:x1].copy(); cs = [k for k in comps(m) if len(k) >= 3]; main = max(cs, key=len)
        ys = [p[0] for p in main]; xs = [p[1] for p in main]; bottom = max(ys); cx = (min(xs) + max(xs)) // 2
        cell = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0)); px = cell.load()
        for k in cs:
            for (yy, xx) in k: px[xx, yy] = (*nat[y0 + yy, x0 + xx], 255)
        s = FIT[name]; cell = cell.resize((round(cell.width * s), round(cell.height * s)), Image.NEAREST)
        out = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); out.alpha_composite(cell, (32 - round(cx * s), 62 - round(bottom * s)))
        sheet.alpha_composite(out, (c * 64, 0))
    sheet.save(f"client/public/assets/external/forest-{name}.png")
o = Image.new("RGBA", (256, 192), (110, 160, 110, 255))
for r, name in enumerate(NAMES): o.alpha_composite(Image.open(f"client/public/assets/external/forest-{name}.png"), (0, r * 64))
o.resize((o.width * 3, o.height * 3), Image.NEAREST).convert("RGB").save("art-src/monsters/forest-check.png")
