"""Cuts the Gemini equipment sheet (gear-sheet-gemini-v1.png, 1728x2304) into game parts: removes the #FF00FF background, the blended edge
and the corner watermark, finds the 12 pieces, scales each to its target width in game pixels with an alpha-weighted box filter, thresholds
alpha, turns the dark outline into pure black and quantizes the atlas. Writes client/public/assets/external/gear-parts.png and
client/src/gear-parts.json. The sword is rotated upright (grip at the bottom) and fitted into a 12x24 weapon canvas.
Usage from repo root: python art-src/gear-parts/build.py"""
import json
from collections import deque
from PIL import Image
import numpy as np
SRC = "art-src/gear-parts/gear-sheet-gemini-v1.png"; ATLAS = "client/public/assets/external/gear-parts.png"; META = "client/src/gear-parts.json"
# reading order: row by row. Target widths in game px (head hair is about 31px wide, torso with arms about 24px).
NAMES = [("helm_front", 26), ("helm_back", 26), ("helm_side", 28), ("mail_front", 30), ("mail_back", 30), ("mail_side", 20),
         ("leather_front", 30), ("leather_back", 30), ("leather_side", 20), ("sword", 0), ("sword2", 0), ("sword3", 0)]
img = np.array(Image.open(SRC).convert("RGB")).astype(int)
mag = (img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50)
fg = ~mag
def erode(m, n=1):
    for _ in range(n):
        p = np.pad(m, 1); m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m
fg = erode(fg, 2); fg[2140:, 1540:] = False                      # blended edge, watermark corner
def dilate(m, n):
    out = m.copy()
    for dy in range(-n, n + 1, 3):
        for dx in range(-n, n + 1, 3): out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out
grp = dilate(fg, 12)[::4, ::4]; h, w = grp.shape; lab = np.zeros((h, w), int); n = 0
for y in range(h):
    for x in range(w):
        if grp[y, x] and lab[y, x] == 0:
            n += 1; q = deque([(y, x)]); lab[y, x] = n
            while q:
                cy, cx = q.popleft()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and grp[ny, nx] and lab[ny, nx] == 0: lab[ny, nx] = n; q.append((ny, nx))
boxes = []
for i in range(1, n + 1):
    ys, xs = np.where(lab == i)
    if len(ys) < 200: continue
    boxes.append((xs.min() * 4, ys.min() * 4, xs.max() * 4 + 4, ys.max() * 4 + 4))
# row bands then x
boxes.sort(key=lambda b: ((b[1] + b[3]) // 2 // 450, b[0])); print(len(boxes), "components")
assert len(boxes) == len(NAMES), boxes
def cut(box):
    x0, y0, x1, y1 = box; sub = fg[y0:y1, x0:x1]; rgb = img[y0:y1, x0:x1].astype(np.uint8)
    return Image.fromarray(rgb, "RGB"), Image.fromarray((sub * 255).astype(np.uint8), "L")
def scale(rgb, al, tw=None, size=None):
    W, H = rgb.size
    if size is None: size = (tw, max(1, round(H * tw / W)))
    A = np.array(al).astype(np.float32)[:, :, None] / 255.0; pm = np.array(rgb).astype(np.float32) * A
    ch = [Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize(size, Image.BOX) for i in range(4)]
    big = np.dstack([np.array(c) for c in ch]); wa = big[:, :, 3:4] / 255.0
    a = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8); m = wa[:, :, 0] >= 0.5
    out = np.dstack([a, (m * 255).astype(np.uint8)]); dark = (out[:, :, 3] > 0) & (out[:, :, :3].max(axis=2) < 70); out[dark, :3] = 0
    return Image.fromarray(out, "RGBA")
parts = {}
for (name, tw), box in zip(NAMES, boxes):
    rgb, al = cut(box)
    if name == "sword":  # rotate so the blade points up (the art has it at 45 degrees up-right), then fit into 12x24
        rgb = rgb.rotate(45, resample=Image.NEAREST, expand=True, fillcolor=(255, 0, 255)); al = al.rotate(45, resample=Image.NEAREST, expand=True, fillcolor=0)
        bb = al.getbbox(); rgb, al = rgb.crop(bb), al.crop(bb)
        s = scale(rgb, al, size=(10, 24)); canvas = Image.new("RGBA", (12, 24), (0, 0, 0, 0)); canvas.paste(s, (1, 0)); parts[name] = canvas
    elif name in ("sword2", "sword3"): continue
    else:
        im = scale(rgb, al, tw)
        if name == "helm_front":  # open the visor: interior dark pixels (all four neighbours dark) become transparent, the black rim stays
            a = np.array(im); dark = (a[:, :, 3] > 0) & (a[:, :, :3].max(axis=2) < 70); p = np.pad(dark, 1)
            inner = dark & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]; a[inner, 3] = 0; im = Image.fromarray(a)
        parts[name] = im
# pack: a simple shelf, width 160
frames = {}; x = y = rowh = 0; W = 160
for k, im in parts.items():
    if x + im.width > W: x = 0; y += rowh + 1; rowh = 0
    frames[k] = [x, y, im.width, im.height]; x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new("RGBA", (W, y + rowh), (0, 0, 0, 0))
for k, im in parts.items(): atlas.paste(im, tuple(frames[k][:2]))
q = atlas.convert("RGB").quantize(colors=40, method=Image.Quantize.MEDIANCUT).convert("RGB"); aa = np.array(atlas)[:, :, 3]
out = np.dstack([np.array(q), aa]); out[aa == 0, :3] = 0
# the visor opening is the only dark navy fill; the rim and outlines are pure black already
Image.fromarray(out.astype(np.uint8), "RGBA").save(ATLAS)
json.dump({"image": "gear-parts.png", "frames": frames}, open(META, "w"), indent=1)
print("atlas", atlas.size, {k: v[2:] for k, v in frames.items()})
