"""Zone 1 village tileset v2 (32x32 modular, GM-08 layout: central plaza + hall, south-west smithy, south-east farm and barn, north expedition entrance).
Cuts the Gemini sheet into pieces, scales by one factor, snaps near-multiples of 32 px to exact multiples, quantizes, and writes an atlas + json:
client/public/assets/external/village-tiles-v2.png, client/src/village-tiles-v2.json, art-src/tile-unify/village-sheet-preview.png.
Run from the repo root: python art-src/tile-unify/village-sheet.py"""
import json
from collections import deque
import numpy as np
from PIL import Image, ImageDraw
SRC = "art-src/tile-unify/zone1-village-sheet-gemini-v2.png"; SCALE = 0.256
img = np.array(Image.open(SRC).convert("RGB")).astype(int)
fg = ~((img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50)); fg[2150:, 1540:1700] = False   # corner watermark
p = np.pad(fg, 1); fg = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
small = fg[::4, ::4]; lab = np.zeros(small.shape, int); n = 0
for y in range(small.shape[0]):
    for x in range(small.shape[1]):
        if small[y, x] and lab[y, x] == 0:
            n += 1; q = deque([(y, x)]); lab[y, x] = n
            while q:
                cy, cx = q.popleft()
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < lab.shape[0] and 0 <= nx < lab.shape[1] and small[ny, nx] and lab[ny, nx] == 0: lab[ny, nx] = n; q.append((ny, nx))
boxes = []
for i in range(1, n + 1):
    ys, xs = np.where(lab == i)
    if len(ys) < 60: continue
    boxes.append((max(xs.min() * 4 - 3, 0), max(ys.min() * 4 - 3, 0), xs.max() * 4 + 7, ys.max() * 4 + 7))
boxes.sort(key=lambda b: (b[1] // 90, b[0]))
SECT = [(760, "plaza"), (1150, "smithy"), (1560, "farm"), (1920, "gate"), (9999, "common")]
pieces = {}; counts = {}
for b in boxes:
    x0, y0, x1, y1 = b; m = fg[y0:y1, x0:x1]; ys, xs = np.where(m)
    if len(ys) == 0: continue
    bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgb = Image.fromarray(img[y0:y1, x0:x1][by0:by1, bx0:bx1].astype(np.uint8), "RGB"); al = Image.fromarray((m[by0:by1, bx0:bx1] * 255).astype(np.uint8), "L")
    W, H = rgb.size; w, h = max(1, round(W * SCALE)), max(1, round(H * SCALE))
    snap = lambda v: (round(v / 32) * 32) if abs(v - round(v / 32) * 32) <= 5 and v >= 26 else v
    w, h = (64, 64) if (60 <= w <= 90 and 60 <= h <= 90) else (snap(w), snap(h))   # the two plaza floor blocks are 2x2 tiles
    A = np.array(al.resize((w, h), Image.BOX)).astype(np.float32) / 255.0; pm = np.array(rgb).astype(np.float32) * (np.array(al).astype(np.float32) / 255.0)[:, :, None]
    c = np.dstack([np.array(Image.fromarray(pm[:, :, i], "F").resize((w, h), Image.BOX)) for i in range(3)]); col = np.clip(c / np.maximum(A, 0.02)[:, :, None], 0, 255).astype(np.uint8)
    im = Image.fromarray(np.dstack([col, ((A >= 0.5) * 255).astype(np.uint8)]), "RGBA")
    sect = next(s for lim, s in SECT if (y0 + y1) / 2 < lim); counts[sect] = counts.get(sect, 0) + 1; pieces[f"{sect}_{counts[sect]:02d}"] = im
# pack
W = 512; frames = {}; x = y = rowh = 0
for k, im in pieces.items():
    if x + im.width > W: x = 0; y += rowh + 1; rowh = 0
    frames[k] = [x, y, im.width, im.height]; x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new("RGBA", (W, y + rowh), (0, 0, 0, 0))
for k, im in pieces.items(): atlas.paste(im, tuple(frames[k][:2]))
a = np.array(atlas)[:, :, 3]; q = atlas.convert("RGB").quantize(colors=48, method=Image.Quantize.MEDIANCUT).convert("RGB"); out = np.dstack([np.array(q), a]); out[a == 0, :3] = 0
atlas = Image.fromarray(out.astype(np.uint8), "RGBA"); atlas.save("client/public/assets/external/village-tiles-v2.png")
json.dump({"file": "village-tiles-v2.png", "tile": 32, "frames": frames}, open("client/src/village-tiles-v2.json", "w"), indent=1)
# labelled preview
S = 2; prev = Image.new("RGB", (atlas.width * S, atlas.height * S), (255, 0, 255)); big = atlas.resize((atlas.width * S, atlas.height * S), Image.NEAREST); prev.paste(big, (0, 0), big)
d = ImageDraw.Draw(prev)
for k, (fx, fy, fw, fh) in frames.items(): d.rectangle((fx * S, fy * S, (fx + fw) * S, (fy + fh) * S), outline=(255, 255, 255)); d.text((fx * S + 2, fy * S + 1), k.replace("common", "cm").replace("plaza", "pl").replace("smithy", "sm"), fill=(0, 0, 0))
prev.save("art-src/tile-unify/village-sheet-preview.png"); print(len(pieces), atlas.size, {k: v[2:] for k, v in list(frames.items())[:12]})
