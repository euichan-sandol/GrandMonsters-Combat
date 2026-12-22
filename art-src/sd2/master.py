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
NOARC = True
def arc(img, fwd, radius, half_deg, color, edge=None, dotted=False, center=(32, 50), thick=2):
    import math
    if NOARC: return img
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
build("sample", "art-src/sd2/human-sample-sheet.png"); build("body", "client/public/assets/external/human-sd.png")
# overview: body and sample outfit, eight directions each (3x, nearest)
turn = Image.new("RGBA", (8 * 64, 2 * 64), (90, 150, 90, 255))
for ri, name in enumerate(("body", "sample")):
    for i, (d, (view, flip)) in enumerate(DIRS8.items()):
        c = view_png(name, view); c = c.transpose(Image.FLIP_LEFT_RIGHT) if flip else c; turn.alpha_composite(c, (i * 64, ri * 64))
turn.resize((turn.width * 3, turn.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/assembled-8dir.png")
print(json.dumps(out["anchors"]))

# ---- independent hair layers (supplied sheets, art-src/sd2/hair_extract.py) on the bald body ----
NOARC = True
HAIR_SETS = {"spiky": ("spiky-twintail", 0, 1.0), "shaggy": ("shaggy-twintail", 0, 1.0), "bob": ("bob-ponytail", 0, 0.85), "ponytail": ("bob-ponytail", 1, 0.85), "twintail": ("shaggy-twintail", 1, 1.0)}
# direction -> (hair cell column, mirrored). Column 0 is the side view, 1/4/5 front diagonals, 2/6/7 backs, 3 the front.
HAIR_CELL = {"south": (3, False), "southeast": (4, False), "southwest": (4, True), "east": (0, True), "west": (0, False), "north": (2, False), "northeast": (6, False), "northwest": (7, False)}
# Left/right pairs share ONE drawn side: west, southwest and northwest are the whole east, southeast and northeast hair layer mirrored (like the body), so turning never jitters the head.
HAIR_MIRROR = {"west": "east", "southwest": "southeast", "northwest": "northeast"}
# Offset table (whole pixels, per style and drawn direction) against the body head: profile and diagonal hair is pulled back from the face,
# the front view of the ponytail goes 1px up so its fringe stays off the eyes.
HAIR_DX = {(st, d): v for st in HAIR_SETS for d, v in (("east", -2), ("southeast", -1), ("south", 0), ("north", 0), ("northeast", 0))}
HAIR_DY = {**{("bob", d): -3 for d in ("south", "east", "southeast", "northeast", "north")}, **{("ponytail", d): -3 for d in ("south", "east", "southeast", "northeast", "north")}, **{("twintail", d): -2 for d in ("south", "east", "southeast", "northeast", "north")}}      # the bob fringe sits 3px higher so it ends above the eyes
def hair_layer(style, d, body_view_img):
    name, row, sc = HAIR_SETS[style]; col, flip = HAIR_CELL[d]
    h = Image.open(f"art-src/sd2/hair/cells/{name}_{row}{col}.png").convert("RGBA")
    if sc != 1.0: h = h.resize((round(h.width * sc), round(h.height * sc)), Image.NEAREST)       # nearest only
    if flip: h = h.transpose(Image.FLIP_LEFT_RIGHT)
    a = np.array(body_view_img); ys, xs = np.where(a[38:52, :, 3] > 0); cx = (xs.min() + xs.max()) // 2
    x = cx - h.width // 2 + HAIR_DX.get((style, d), 0); y = 36 + HAIR_DY.get((style, d), 0)
    out = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); out.alpha_composite(h, (x, y)); return out
def build_hair(style):
    sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
    for di, (d, (view, flip)) in enumerate(DIRS8.items()):
        src = HAIR_MIRROR.get(d, d); sview = DIRS8[src][0]
        layer = hair_layer(style, src, view_png("body", sview))
        if d in HAIR_MIRROR: layer = layer.transpose(Image.FLIP_LEFT_RIGHT)
        frames = motion_frames(layer, d)
        for mi, (m, n) in enumerate(MOTIONS.items()):
            for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
    sheet.save(f"client/public/assets/external/human-hair-{style}.png")
for st in HAIR_SETS: build_hair(st)
# check sheet: every style on every direction (idle frame 0)
chk = Image.new("RGBA", (8 * 64, len(HAIR_SETS) * 64), (90, 150, 90, 255))
for si, st in enumerate(HAIR_SETS):
    hs = Image.open(f"client/public/assets/external/human-hair-{st}.png"); bs = Image.open("client/public/assets/external/human-sd.png")
    for di in range(8):
        fr = bs.crop((0, di * 6 * 64, 64, di * 6 * 64 + 64)); chk.alpha_composite(fr, (di * 64, si * 64)); chk.alpha_composite(hs.crop((0, di * 6 * 64, 64, di * 6 * 64 + 64)), (di * 64, si * 64))
chk.resize((chk.width * 3, chk.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/hair-check.png")

# ---- independent outfit layers (supplied sheet, art-src/sd2/outfit_extract.py): body -> outfit -> hair ----
OUTFITS = ["swordsman", "archer", "mage"]; OUTFIT_SX, OUTFIT_SY = 0.8, 0.6       # the outfit sheet is drawn larger than the body; nearest-neighbour fit so the face stays free
def outfit_layer(name, d, body_view_img):
    col, flip = HAIR_CELL[d]; h = Image.open(f"art-src/sd2/outfit/cells/{name}_{col}.png").convert("RGBA")
    h = h.resize((max(1, round(h.width * OUTFIT_SX)), max(1, round(h.height * OUTFIT_SY))), Image.NEAREST)
    if flip: h = h.transpose(Image.FLIP_LEFT_RIGHT)
    a = np.array(body_view_img); ys, xs = np.where(a[54:60, :, 3] > 0); cx = (xs.min() + xs.max()) // 2
    out = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); out.alpha_composite(h, (cx - h.width // 2, 53)); return out
for name in OUTFITS:
    sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
    for di, (d, (view, flip)) in enumerate(DIRS8.items()):
        b = view_png("body", view); b = b.transpose(Image.FLIP_LEFT_RIGHT) if flip else b
        frames = motion_frames(outfit_layer(name, d, b), d)
        for mi, (m, n) in enumerate(MOTIONS.items()):
            for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
    sheet.save(f"client/public/assets/external/human-outfit-{name}.png")
chk = Image.new("RGBA", (8 * 64, len(OUTFITS) * 64), (90, 150, 90, 255)); bs = Image.open("client/public/assets/external/human-sd.png"); hs = Image.open("client/public/assets/external/human-hair-shaggy.png")
for si, name in enumerate(OUTFITS):
    os_ = Image.open(f"client/public/assets/external/human-outfit-{name}.png")
    for di in range(8):
        box = (0, di * 6 * 64, 64, di * 6 * 64 + 64)
        for layer in (bs, os_, hs): chk.alpha_composite(layer.crop(box), (di * 64, si * 64))
chk.resize((chk.width * 3, chk.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/outfit-check.png")


# ---- body under an outfit: head, feet and hand tips only (torso and upper arms hidden) ----
def dressed(img):
    a = np.array(img); H = a.shape[0]; ys, xs = np.where(a[53:60, :, 3] > 0); x0, x1 = xs.min(), xs.max()
    for y in range(53, 60):
        for x in range(64):
            if a[y, x, 3] and not (y >= 57 and (x <= x0 + 1 or x >= x1 - 1)): a[y, x] = 0       # keep the outermost 2 columns of the lower arm rows: the hands
    return Image.fromarray(a, "RGBA")
sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
for di, (d, (view, flip)) in enumerate(DIRS8.items()):
    b = view_png("body", view); b = b.transpose(Image.FLIP_LEFT_RIGHT) if flip else b
    frames = motion_frames(dressed(b), d)
    for mi, (m, n) in enumerate(MOTIONS.items()):
        for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
sheet.save("client/public/assets/external/human-body-dressed.png")

# ---- independent weapon layers (supplied sheet, art-src/sd2/weapon_extract.py) ----
WEAPONS = {"sword": 0.5, "bow": 0.6, "staff": 0.55}      # nearest-neighbour fit of the supplied size to the body
#            dir: (cell column, centre dx from the torso centre, centre y)   front-facing: held at the hand; back-facing: on the back (drawn behind the body)
WEAPON_AT = {"east": (7, 6, 57), "west": (0, -6, 57), "south": (3, -8, 56), "north": (2, 5, 54), "southeast": (4, 8, 56), "southwest": (5, -8, 56), "northeast": (6, 6, 54), "northwest": (1, -6, 54)}
def weapon_layer(name, d, body_view_img):
    col, dx, cy = WEAPON_AT[d]; h = Image.open(f"art-src/sd2/weapon/cells/{name}_{col}.png").convert("RGBA"); sc = WEAPONS[name]
    h = h.resize((max(1, round(h.width * sc)), max(1, round(h.height * sc))), Image.NEAREST)
    if name == "bow" and FWD[d][0]: h = h.transpose(Image.FLIP_LEFT_RIGHT)       # the curved stave faces outward, the white string faces the body
    a = np.array(body_view_img); ys, xs = np.where(a[54:60, :, 3] > 0); cx = (xs.min() + xs.max()) // 2
    out = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); out.alpha_composite(h, (cx + dx - h.width // 2, cy - h.height // 2)); return out
def dots(img, fwd, dist, size, color, step=0):
    o = img.copy(); px = o.load(); k = 1.0 if not (fwd[0] and fwd[1]) else 0.7
    for i in range(size):
        x = round(32 + fwd[0] * (dist + i * step) * k) + (0 if fwd[0] else 0); y = round(52 + fwd[1] * (dist + i * step) * k)
        for ox in range(size if size == 3 and i == 0 else 1):
            pass
    return o
def blob(img, cx, cy, w, h, color):
    o = img.copy(); px = o.load()
    for y in range(cy, cy + h):
        for x in range(cx, cx + w):
            if 0 <= x < 64 and 0 <= y < 64: px[x, y] = (*color, 255)
    return o
def weapon_effects(name, frames, d):
    fwd = FWD[d]; k = 0.7 if (fwd[0] and fwd[1]) else 1.0; at = frames["attack"]
    def pt(dist): return round(32 + fwd[0] * dist * k), round(56 + fwd[1] * dist * k)
    if name == "sword":
        global NOARC; NOARC = False
        at[0] = arc(at[0], fwd, 11, 18, (255, 255, 255)); at[1] = arc(at[1], fwd, 12, 62, (255, 255, 255), edge=(255, 232, 140), thick=3); at[2] = arc(at[2], fwd, 15, 46, (225, 225, 225), dotted=True, thick=1)
        NOARC = True
    elif name == "bow":                                   # 7px arrow: white fletching, brown shaft, silver head; leaves the bow in the strike frame, then flies on
        for fi, dist in ((1, 9), (2, 21)):
            cols = [(250, 250, 250), (250, 250, 250), (140, 92, 52), (140, 92, 52), (140, 92, 52), (140, 92, 52), (205, 210, 220)]
            for i, c in enumerate(cols):
                x, y = pt(dist + i); at[fi] = blob(at[fi], x, y, 1, 1, c)
                if fwd[0] == 0 or fwd[1] == 0: pass
                else: at[fi] = blob(at[fi], x, y + 0, 1, 1, c)
    elif name == "staff":                                 # 5px sky-blue orb with a white core, flying on, with sparkle pixels
        for fi, dist in ((1, 12), (2, 22)):
            x, y = pt(dist); o = at[fi]
            for ox, oy in ((-1, -2), (0, -2), (1, -2), (-2, -1), (-1, -1), (0, -1), (1, -1), (2, -1), (-2, 0), (-1, 0), (0, 0), (1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1), (-1, 2), (0, 2), (1, 2)): o = blob(o, x + ox, y + oy, 1, 1, (120, 205, 255))
            o = blob(o, x - 1, y - 1, 2, 2, (240, 252, 255)); o = blob(o, x - 4, y - 3, 1, 1, (255, 255, 255)); o = blob(o, x + 3, y + 3, 1, 1, (255, 255, 255)); o = blob(o, x - fwd[0] * 5 - 1, y - fwd[1] * 5, 1, 1, (170, 225, 255)); at[fi] = o
    return frames
for name in WEAPONS:
    sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
    for di, (d, (view, flip)) in enumerate(DIRS8.items()):
        b = view_png("body", view); b = b.transpose(Image.FLIP_LEFT_RIGHT) if flip else b
        frames = motion_frames(weapon_layer(name, d, b), d)
        if name in ("bow", "staff"):                    # recoil: bow pushed 1-2px forward, staff raised/pushed 2-3px forward on top of the body's lunge
            ex = {"bow": (0, 2, 1), "staff": (1, 3, 2)}[name]; lay_ = weapon_layer(name, d, b)
            frames["attack"] = [shifted(frames["attack"][i], *move(FWD[d], ex[i])) for i in range(3)]
        frames = weapon_effects(name, frames, d)
        for mi, (m, n) in enumerate(MOTIONS.items()):
            for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
    sheet.save(f"client/public/assets/external/human-weapon-{name}.png")
# check sheets: idle frame of every direction, and attack frames of east/south for each weapon, full set (dressed body + outfit + weapon + hair)
def lay(name, di, mi, f): return Image.open(name).crop((f * 64, (di * 6 + mi) * 64, f * 64 + 64, (di * 6 + mi) * 64 + 64))
SET = [("swordsman", "sword", "spiky"), ("archer", "bow", "shaggy"), ("mage", "staff", "ponytail")]
chk = Image.new("RGBA", (11 * 64, 3 * 64), (90, 150, 90, 255)); E = "client/public/assets/external/"
for ri, (o, w, hr) in enumerate(SET):
    cells = [(di, 0, 0) for di in range(8)] + [(3, 2, 1), (0, 2, 1), (0, 2, 2)]
    for ci, (di, mi, f) in enumerate(cells):
        behind = di in (2, 6, 7)
        layers = ([E + f"human-weapon-{w}.png"] if behind else []) + [E + "human-body-dressed.png", E + f"human-outfit-{o}.png"] + ([] if behind else [E + f"human-weapon-{w}.png"]) + [E + f"human-hair-{hr}.png"]
        for ly in layers: chk.alpha_composite(lay(ly, di, mi, f), (ci * 64, ri * 64))
chk.resize((chk.width * 3, chk.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/weapon-check.png")

# ---- skeleton base body (supplied sheet art-src/sd2/skeleton/src.png), same anchors as the human body ----
import gridsample as _g
def skeleton_views(src="art-src/sd2/skeleton/src.png", outdir="art-src/sd2/skelbody", strict=False):
    nat = np.array(_g.sample(Image.open(src), 4.4, 4.4, 2.0, 1.5)).astype(int); H, W = nat.shape[:2]
    fgm = ~((nat[:, :, 0] > 120) & (nat[:, :, 2] > 90) & (nat[:, :, 1] < 125) & (nat[:, :, 0] - nat[:, :, 1] > 40)) & ~((nat[:, :, 0] - nat[:, :, 1] > 40) & (nat[:, :, 2] - nat[:, :, 1] > 40))
    if strict:      # the robe is purple: only near-pure magenta is background
        fgm = ~((nat[:, :, 0] > 185) & (nat[:, :, 2] > 185) & (nat[:, :, 1] < 150))
        for _ in range(3):          # magenta-ish pixels that still touch the background (blend fringe) go too
            pad = np.pad(fgm, 1); touch = ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
            fgm &= ~(touch & (nat[:, :, 0] > 140) & (nat[:, :, 2] > 140) & (nat[:, :, 1] < 110) & (nat[:, :, 0] - nat[:, :, 1] > 70) & (nat[:, :, 2] - nat[:, :, 1] > 70) & (np.abs(nat[:, :, 0] - nat[:, :, 2]) < 60))
    idx = np.where(fgm.any(axis=0))[0]; runs_ = []; st = pv = idx[0]
    for c in idx[1:]:
        if c - pv > 1: runs_.append((st, pv)); st = c
        pv = c
    runs_.append((st, pv)); runs_ = [r for r in runs_ if r[1] - r[0] > 6]; assert len(runs_) == 8, runs_
    os.makedirs(outdir, exist_ok=True)
    for v, ci in (("front", 3), ("fdiag", 4), ("side", 5), ("back", 2)):
        x0, x1 = runs_[ci]; ys = np.where(fgm[:, x0:x1 + 1].any(axis=1))[0]; top, bottom = ys.min(), ys.max()
        feet = np.where(fgm[bottom - 2:bottom + 1, x0:x1 + 1].any(axis=0))[0] + x0; fcx = (feet.min() + feet.max()) // 2
        cell = np.zeros((64, 64, 4), np.uint8)
        for y in range(top, bottom + 1):
            for x in range(x0, x1 + 1):
                if fgm[y, x]:
                    cy, cx = 62 - (bottom - y), 32 + (x - fcx)
                    if 0 <= cy < 64 and 0 <= cx < 64: cell[cy, cx] = (*nat[y, x], 255)
        if strict:      # blended magenta/black outline pixels become outline black (dark ones) or black (bright pink ones); purple fill has g ~ 70 and is untouched
            for yy in range(64):
                for xx in range(64):
                    r_, g_, b_, a_ = (int(c) for c in cell[yy, xx])
                    if a_ and ((g_ < 30 and r_ > 90 and b_ > 90) or (r_ > 175 and b_ > 140 and g_ < 110 and r_ - g_ > 100)): cell[yy, xx] = (10, 0, 10, 255)
        else:           # lone dark pixels sticking out of the outline (noise): fewer than 2 opaque 4-neighbours
            op_ = cell[:, :, 3] > 0
            for yy in range(1, 63):
                for xx in range(1, 63):
                    if op_[yy, xx] and int(op_[yy - 1, xx]) + int(op_[yy + 1, xx]) + int(op_[yy, xx - 1]) + int(op_[yy, xx + 1]) < 2 and cell[yy, xx, :3].max() < 120: cell[yy, xx] = 0
        Image.fromarray(cell, "RGBA").save(f"{outdir}/{v}.png")
skeleton_views()
def dressed_skel(img):
    """skeleton under a robe: head and feet stay, the torso is hidden, and the outer 4 columns of the arm rows stay so bone fingertips show through the sleeve openings"""
    a = np.array(img); ys, xs = np.where(a[53:60, :, 3] > 0); x0, x1 = xs.min(), xs.max()
    for y in range(53, 60):
        for x in range(64):
            if a[y, x, 3] and not (y >= 54 and (x <= x0 + 3 or x >= x1 - 3)): a[y, x] = 0
    return Image.fromarray(a, "RGBA")
def skel_sheet(path, masked):
    sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
    for di, (d, (view, flip)) in enumerate(DIRS8.items()):
        b = view_png("skelbody", view); b = b.transpose(Image.FLIP_LEFT_RIGHT) if flip else b
        frames = motion_frames(dressed_skel(b) if masked else b, d)
        for mi, (m, n) in enumerate(MOTIONS.items()):
            for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
    sheet.save(path)
skel_sheet("client/public/assets/external/human-skeleton.png", False); skel_sheet("client/public/assets/external/human-skeleton-dressed.png", True)

# ---- hooded robe for the skeleton (supplied sheet): the same grid, anchors and view order as the skeleton sheet, so the skull shows through the hood opening ----
skeleton_views("art-src/sd2/skeleton/robe-src.png", "art-src/sd2/robebody", strict=True)
sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
for di, (d, (view, flip)) in enumerate(DIRS8.items()):
    r = view_png("robebody", view); r = r.transpose(Image.FLIP_LEFT_RIGHT) if flip else r
    frames = motion_frames(r, d)
    for mi, (m, n) in enumerate(MOTIONS.items()):
        for f in range(n): sheet.alpha_composite(frames[m][f], (f * 64, (di * len(MOTIONS) + mi) * 64))
sheet.save("client/public/assets/external/human-outfit-hooded.png")
