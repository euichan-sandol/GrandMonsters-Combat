"""New master body of the human (user-approved 2026-12-22): the bald base body in four views (front, front-diagonal, side, back) and the sample outfit row below it.
Native pixels are read from the grid of the supplied image (gridsample: one colour per block, no resampling) and placed on 64x64 cells with integer anchors:
feet centre -> column 32, feet bottom -> row 62. Writes art-src/sd2/body/*.png, sample/*.png, anchors.json and the game sheet client/public/assets/external/human-sd.png.
Directions: south = front, southeast = front-diagonal, east = side, north = back; southwest / west are mirrors; the back-diagonals reuse the back view until they are drawn.
Run from the repo root: python art-src/sd2/master.py [--body-only]"""
import json, os, sys
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import gridsample as g
SRC = "art-src/sd2/master-body-sheet.png"; VIEWS = ["front", "fdiag", "side", "back"]
im = Image.open(SRC); P = 12.92; OX, OY = 10.0, 0.5
nat = np.array(g.sample(im, P, P, OX, OY)).astype(int); H, W = nat.shape[:2]
bgc = np.median(np.concatenate([nat[0], nat[-1], nat[:, 0], nat[:, -1]]), axis=0)
dist = np.abs(nat - bgc).sum(axis=2)
fg = dist > 45
fg &= ~((nat[:, :, 1] > nat[:, :, 0] + 6) & (nat[:, :, 1] > nat[:, :, 2] + 6) & (nat.max(axis=2) < 125))       # dark green fringe where the black outline blended with the background
# drop specks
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
            if len(comp) < 8:
                for cy, cx in comp: fg[cy, cx] = False
# green-tinted pixels left inside the sprite (a blend with the background) take the colour of their neighbours; the sprite has no green parts
for _ in range(2):
    greenish = fg & (nat[:, :, 1] > nat[:, :, 0] + 5) & (nat[:, :, 1] > nat[:, :, 2] + 5)
    for y, x in zip(*np.where(greenish)):
        nb = [tuple(nat[y + dy, x + dx]) for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)) if 0 <= y + dy < H and 0 <= x + dx < W and fg[y + dy, x + dx] and not greenish[y + dy, x + dx]]
        if nb: nat[y, x] = max(set(nb), key=nb.count)
        else: fg[y, x] = False
rows = [(0, H // 2 - 2), (H // 2 - 2, H)]
def views_in(band):
    y0, y1 = band; cols = np.where(fg[y0:y1].any(axis=0))[0]; runs = []; s = prev = cols[0]
    for c in cols[1:]:
        if c - prev > 1: runs.append((s, prev)); s = c
        prev = c
    runs.append((s, prev)); return runs
out = {"anchors": {}}
for name, band in (("body", rows[0]), ("sample", rows[1])):
    runs = views_in(band); assert len(runs) == 4, (name, runs); os.makedirs(f"art-src/sd2/{name}", exist_ok=True)
    for v, (x0, x1) in zip(VIEWS, runs):
        ys = np.where(fg[band[0]:band[1], x0:x1 + 1].any(axis=1))[0] + band[0]; top, bottom = ys.min(), ys.max()
        feet = np.where(fg[bottom - 2:bottom + 1, x0:x1 + 1].any(axis=0))[0] + x0; fcx = (feet.min() + feet.max()) // 2
        cell = np.zeros((64, 64, 4), np.uint8)
        for y in range(top, bottom + 1):
            for x in range(x0, x1 + 1):
                if fg[y, x]:
                    cy, cx = 62 - (bottom - y), 32 + (x - fcx)
                    if 0 <= cy < 64 and 0 <= cx < 64: cell[cy, cx] = (*nat[y, x], 255)
        Image.fromarray(cell, "RGBA").save(f"art-src/sd2/{name}/{v}.png")
        out["anchors"][f"{name}_{v}"] = {"height": int(bottom - top + 1), "headTop": int(62 - (bottom - top)), "feetRow": 62, "feetCenter": 32, "width": int(x1 - x0 + 1)}
json.dump(out, open("art-src/sd2/anchors.json", "w"), indent=1)
def view_png(name, v): return Image.open(f"art-src/sd2/{name}/{v}.png").convert("RGBA")
DIRS8 = {"east": ("side", False), "west": ("side", True), "north": ("back", False), "south": ("front", False),
         "southeast": ("fdiag", False), "southwest": ("fdiag", True), "northeast": ("back", False), "northwest": ("back", True)}
MOTIONS = {"idle": 2, "walk": 4, "attack": 3, "hit": 2, "dodge": 3, "down": 2}
# ---- motions: whole-pixel offsets of the finished sprite (no rotation, no scaling) plus a hard-edged slash arc ----
FWD = {"east": (1, 0), "west": (-1, 0), "north": (0, -1), "south": (0, 1), "southeast": (1, 1), "southwest": (-1, 1), "northeast": (1, -1), "northwest": (-1, -1)}
def move(fwd, k):
    """k pixels along the facing (diagonals count 0.7 per axis), rounded to whole pixels"""
    f = 0.7 if fwd[0] and fwd[1] else 1.0
    return (round(fwd[0] * k * f), round(fwd[1] * k * f))
def shifted(img, dx, dy):
    o = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); o.alpha_composite(img, (dx, dy)) if (abs(dx) < 64 and abs(dy) < 64) else None; return o
def arc(img, fwd, radius, half_deg, color, edge=None, dotted=False, center=(32, 50), thick=2):
    import math
    o = img.copy(); px = o.load(); base = math.atan2(fwd[1], fwd[0]); n = int(half_deg * 2 / 3) + 1
    for i in range(n + 1):
        ang = base + math.radians(-half_deg + i * (2 * half_deg) / n)
        if dotted and i % 2: continue
        for r in range(radius, radius + thick):
            x = round(center[0] + math.cos(ang) * r); y = round(center[1] + math.sin(ang) * r)
            if 0 <= x < 64 and 0 <= y < 64: px[x, y] = (*(edge if (edge and r == radius + thick - 1) else color), 255)
    return o
def motion_frames(base, d):
    fwd = FWD[d]; fr = {}
    fr["idle"] = [shifted(base, 0, 0), shifted(base, 0, -1)]                                                # breathing: 0 -> -1 px
    fr["walk"] = [shifted(base, dx, dy) for dx, dy in ((-1, 0), (0, -1), (1, 0), (0, -1))]                   # 1px bounce + 1px sway
    wind = move(fwd, -1); hit = move(fwd, 3); rec = move(fwd, 1)
    fr["attack"] = [arc(shifted(base, *wind), fwd, 11, 18, (255, 255, 255)),                                    # wind-up: lean back 1px, a first glint
                    arc(shifted(base, *hit), fwd, 12, 62, (255, 255, 255), edge=(255, 232, 140), thick=3),      # strike: 3px forward, bright slash arc
                    arc(shifted(base, *rec), fwd, 15, 46, (225, 225, 225), dotted=True, thick=1)]               # recovery: fading arc
    fr["hit"] = [shifted(base, *move(fwd, -2)), shifted(base, *move(fwd, -1))]
    fr["dodge"] = [shifted(base, *move(fwd, 1)), shifted(base, *move(fwd, 3)), shifted(base, *move(fwd, 2))]    # the slide itself is movement; the game adds afterimages and dust
    fr["down"] = [shifted(base, 0, 0), shifted(base, 0, 1)]
    return fr
def build(name, path):
    sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
    for di, (d, (view, flip)) in enumerate(DIRS8.items()):
        base = view_png(name, view); base = base.transpose(Image.FLIP_LEFT_RIGHT) if flip else base
        frames = motion_frames(base, d)
        for mi, (m, n) in enumerate(MOTIONS.items()):
            for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
    sheet.save(path); return sheet
build("sample", "client/public/assets/external/human-sd.png"); build("body", "art-src/sd2/human-body-sheet.png")
# overview: body and sample outfit, eight directions each (3x, nearest)
turn = Image.new("RGBA", (8 * 64, 2 * 64), (90, 150, 90, 255))
for ri, name in enumerate(("body", "sample")):
    for i, (d, (view, flip)) in enumerate(DIRS8.items()):
        c = view_png(name, view); c = c.transpose(Image.FLIP_LEFT_RIGHT) if flip else c; turn.alpha_composite(c, (i * 64, ri * 64))
turn.resize((turn.width * 3, turn.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/assembled-8dir.png")
print(json.dumps(out["anchors"]))
