"""Cuts the Gemini hunting-ground tileset sheet (zone2-tileset-gemini-v1.png) into a game atlas: removes the #FF00FF background and its blended
edge, ignores the corner watermark, finds every tile/prop, scales all of them by ONE factor (tile width -> 32 px), thresholds alpha to
0/255, turns the dark brown outline into pure black on props, quantizes the whole atlas to 24 colours and packs a shelf atlas.
Outputs client/public/assets/external/field-tiles.png and client/src/field-tiles.json (frame rects).
Usage from repo root: python art-src/field-tiles/build.py"""
import json, subprocess, sys
from collections import deque
from PIL import Image
import numpy as np
SRC = "art-src/field-tiles/zone2-tileset-gemini-v1.png"; ATLAS = "client/public/assets/external/field-tiles.png"; META = "client/src/field-tiles.json"
NAMES = ["grass", "grass_yellow", "grass_white", "grass_tall", "grass_bush", "grass_leaves",
         "trail_h", "trail_v", "trail_c1", "trail_c2", "trail_c3", "trail_c4", "trail_t", "trail_x",
         "water", "shore_n", "shore_s", "shore_w", "shore_e", "shore_bend", "bridge_h", "bridge_v",
         "cliff_front", "cliff_wall", "cliff_left", "cliff_right", "cliff_c1", "cliff_c2", "cliff_mid",
         "fence_h", "fence_post", "fence_corner", "fence_broken", "pillar", "pillar_broken", "ruin_block",
         "tree_big", "tree_small", "bush", "stump", "rock_big", "rocks", "acorns", "campfire"]
TILE_PREFIX = ("grass", "trail", "water", "shore", "cliff")
img = np.array(Image.open(SRC).convert("RGB")).astype(int)
mag = (img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50)
fg = ~mag
def erode(m, n=1):
    for _ in range(n):
        p = np.pad(m, 1); m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m
fg = erode(fg, 2); fg[1590:, 2170:] = False                      # blended edge, watermark corner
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
    if len(ys) < 40: continue
    b = (xs.min() * 4, ys.min() * 4, xs.max() * 4 + 4, ys.max() * 4 + 4)
    sub = fg[b[1]:b[3], b[0]:b[2]]; yy, xx = np.where(sub)
    boxes.append((b[0] + xx.min(), b[1] + yy.min(), b[0] + xx.max() + 1, b[1] + yy.max() + 1))
boxes.sort(key=lambda b: (b[3] // 220, b[0]))
print(len(boxes), "components")
boxes = boxes[:len(NAMES)]
assert len(boxes) == len(NAMES), len(boxes)
tw = int(np.median([boxes[i][2] - boxes[i][0] for i in range(6)])); K = 32.0 / tw
print("tile width", tw, "scale", round(K, 4))
sprites = {}
for name, (x0, y0, x1, y1) in zip(NAMES, boxes):
    rgb = Image.fromarray(img[y0:y1, x0:x1].astype(np.uint8)); al = Image.fromarray((fg[y0:y1, x0:x1] * 255).astype(np.uint8))
    sw, sh = max(1, round((x1 - x0) * K)), max(1, round((y1 - y0) * K))
    if name.startswith(TILE_PREFIX) and not name.startswith("grass_"[:0]) and sw > 24 and sh > 24 and name not in ("cliff_left", "cliff_right", "cliff_c1", "cliff_c2"): sw = sh = 32                         # tiles are exactly 32x32
    # alpha-weighted resize: the magenta behind a sprite must not tint its edges
    A = np.array(al).astype(np.float32)[:, :, None] / 255.0; pm = np.array(rgb).astype(np.float32) * A
    chans = [Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize((sw, sh), Image.BOX) for i in range(4)]
    big = np.dstack([np.array(c) for c in chans]); wa = big[:, :, 3:4] / 255.0
    a = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8); m = wa[:, :, 0] >= 0.5
    out = np.zeros((sh, sw, 4), np.uint8); out[m, :3] = a[m]; out[m, 3] = 255
    if not name.startswith(TILE_PREFIX):
        dark = (out[:, :, 3] > 0) & (out[:, :, :3].max(axis=2) < 70); out[dark, :3] = 0       # outline -> pure black
    sprites[name] = out
for g in ("grass", "grass_yellow", "grass_white", "grass_tall"):                                                                  # 16 px copies for the half-resolution ground
    im = Image.fromarray(sprites[g], "RGBA").resize((16, 16), Image.BOX); sprites[g + "_16"] = np.array(im)
# shelf pack
order = sorted(sprites, key=lambda k: -sprites[k].shape[0]); AW = 512; x = y = row_h = 0; frames = {}
for k in order:
    sh, sw = sprites[k].shape[:2]
    if x + sw + 1 > AW: x = 0; y += row_h + 1; row_h = 0
    frames[k] = [x, y, sw, sh]; x += sw + 1; row_h = max(row_h, sh)
AH = y + row_h + 1; atlas = np.zeros((AH, AW, 4), np.uint8)
for k, (fx, fy, sw, sh) in frames.items(): atlas[fy:fy + sh, fx:fx + sw] = sprites[k]
Image.fromarray(atlas, "RGBA").save(ATLAS)
subprocess.run([sys.executable, "art-src/slot-quantize.py", ATLAS, "24"], check=True)
json.dump({"file": "field-tiles.png", "frames": frames}, open(META, "w", encoding="utf8"), indent=1)
print("atlas", atlas.shape[1], "x", atlas.shape[0], len(frames), "frames")
for k in NAMES: print(k, frames[k][2:], end="; ")
