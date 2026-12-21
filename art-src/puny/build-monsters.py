"""Acorn (48px cells) from Puny Characters (CC0, Shade): the Puny slime recoloured brown and enlarged. Rows: idle (2), attack (3), hit (2).
The boss kkureutan is a pig (see art-src/kkureutan), not from the pack. Usage from repo root: python art-src/puny/build-monsters.py"""
import colorsys, subprocess, sys
from PIL import Image
import numpy as np
PACK = "tmp/packs/puny/x/Puny-Characters/"; OUT = "client/public/assets/external/"
def gradient(a, rules):
    a = a.copy()
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            if a[y, x, 3] == 0: continue
            R, G, B = a[y, x, :3] / 255.0; h, s, v = colorsys.rgb_to_hsv(R, G, B)
            if v < 0.12: continue
            for sel, lo, hi in rules:
                if sel(h * 360, s, v):
                    t = min(1.0, max(0.0, (v - 0.15) / 0.8)); a[y, x, :3] = [int(lo[i] + (hi[i] - lo[i]) * t) for i in range(3)]; break
    return a
def sheet(src, rows, cell, scale, crop, rules):
    im = gradient(np.array(Image.open(PACK + src + ".png").convert("RGBA")), rules)
    out = Image.new("RGBA", (8 * cell, len(rows) * cell), (0, 0, 0, 0))
    for r, (srow, cols) in enumerate(rows):
        for k, c in enumerate(cols):
            x0, y0, x1, y1 = crop; src_cell = Image.fromarray(im[srow * 32 + y0:srow * 32 + y1, c * 32 + x0:c * 32 + x1])
            big = src_cell.resize((src_cell.width * scale, src_cell.height * scale), Image.NEAREST)
            # feet (lowest opaque row) sit on the cell bottom, centred
            arr = np.array(big)[:, :, 3]; ys = np.where(arr.any(axis=1))[0]; xs = np.where(arr.any(axis=0))[0]
            big = big.crop((0, 0, big.width, ys.max() + 1)) if len(ys) else big
            out.alpha_composite(big, (k * cell + (cell - big.width) // 2, r * cell + cell - big.height))
    return out
ACORN_RULES = [(lambda h, s, v: s >= 0.25, (80, 45, 20), (205, 150, 80)), (lambda h, s, v: True, (110, 70, 35), (225, 185, 120))]
acorn = sheet("Slime", [(0, [0, 1]), (0, [3, 4, 8]), (0, [6, 0])], 48, 2, (4, 8, 28, 30), ACORN_RULES)
for name, img in (("acorn", acorn),):
    p = OUT + name + "-sd.png"; img.save(p)
    subprocess.run([sys.executable, "art-src/slot-quantize.py", p, "15"], check=True, stdout=subprocess.DEVNULL); print("built", name, img.size)
