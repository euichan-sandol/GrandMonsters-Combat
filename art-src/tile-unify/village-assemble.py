"""Zone 1 village assembled map (GM-08 layout) with seamless grass, plaza border tiles, auto-tiled dirt roads to the arch, smithy and farm, a unified smithy and a fenced farm.
Run from the repo root: python art-src/tile-unify/village-assemble.py   -> art-src/tile-unify/village-assembled.png (2x) and village-grass.json (seamless grass tiles written back into the atlas data)"""
import json, random
import numpy as np
from PIL import Image, ImageDraw
meta = json.load(open("client/src/village-tiles-v2.json")); img = Image.open("client/public/assets/external/village-tiles-v2.png").convert("RGBA")
T = {k: img.crop((v[0], v[1], v[0] + v[2], v[1] + v[3])) for k, v in meta["frames"].items()}
base = json.load(open("client/src/human-parts.json")); st = json.load(open("client/src/human-styles.json"))
parts = Image.open("client/public/assets/external/human-parts.png").convert("RGBA"); sty = Image.open("client/public/assets/external/human-styles.png").convert("RGBA")
crop = lambda im, fr: im.crop((fr[0], fr[1], fr[0] + fr[2], fr[1] + fr[3]))
def human(direction, hair, outfit):
    d = base["directions"][direction]; view = d["view"]; cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); lay = base["layout"][view]
    for m in st["markers"][view]:
        if m == "HAIR": n, x, y = st["hair"][hair][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        elif m in ("OUTFIT", "WEAPON"): n, x, y = st["outfit" if m == "OUTFIT" else "weapon"][outfit][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        else: cell.alpha_composite(crop(parts, base["frames"][f"{view}_{m}"]), tuple(lay["pos"][m]))
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if d["flipX"] else cell
# ---- 1. seamless grass: every tile edge is the pure base colour; only interior tufts (>= 4 px from the border) are kept ----
src = [np.array(T[k]) for k in ("common_01", "common_02", "common_11", "common_12")]
basec = np.median(np.concatenate([s[:, :, :3].reshape(-1, 3) for s in src]), axis=0)
def seamless(a):
    a = a.copy(); a[:, :, :3] = np.where((np.abs(a[:, :, :3].astype(int) - basec).sum(axis=2) > 36)[:, :, None], a[:, :, :3], basec.astype(np.uint8)); mask = np.zeros(a.shape[:2], bool); mask[4:-4, 4:-4] = True
    detail = (np.abs(a[:, :, :3].astype(int) - basec).sum(axis=2) > 36) & mask; out = np.empty_like(a); out[:, :, :3] = basec.astype(np.uint8); out[:, :, 3] = 255; out[detail] = a[detail]; return Image.fromarray(out, "RGBA")
GRASS = [seamless(s) for s in src]
# ---- 2. dirt roads: auto-tiled from the sheet's dirt pieces and their rotations, matched by which tile edges are dirt ----
def openings(im):
    a = np.array(im); dirt = lambda p: p[0] > 170 and p[1] > 130 and p[2] < 140 and p[0] - p[2] > 50
    N = dirt(a[1, 16]) and dirt(a[2, 15]); S = dirt(a[30, 16]) and dirt(a[29, 15]); W = dirt(a[16, 1]) and dirt(a[15, 2]); E = dirt(a[16, 30]) and dirt(a[15, 29])
    return frozenset(d for d, v in zip("NSWE", (N, S, W, E)) if v)
BANK = {}
for k in ("common_03", "common_04", "common_05", "common_13", "common_14", "common_15"):
    for flip in (False, True):
        t = T[k].transpose(Image.FLIP_LEFT_RIGHT) if flip else T[k]
        for r in range(4):
            tt = t.rotate(-90 * r); BANK.setdefault(openings(tt), tt)
print("road tile configs found:", sorted("".join(sorted(k)) for k in BANK))
def road_tile(conn):
    if conn in BANK: return BANK[conn]
    if len(conn) <= 1:
        axis = "NS" if ("N" in conn or "S" in conn) else "WE"; return BANK.get(frozenset(axis)) or next(iter(BANK.values()))
    return BANK.get(frozenset("NS")) or next(iter(BANK.values()))
TW, TH = 25, 13; scene = Image.new("RGBA", (TW * 32, TH * 32)); rnd = random.Random(11)
for y in range(TH):
    for x in range(TW): scene.alpha_composite(GRASS[(x * 7 + y * 13 + rnd.randrange(2)) % 4], (x * 32, y * 32))
PX0, PY0, PX1, PY1 = 7, 6, 16, 10                      # plaza tiles (inclusive)
road = {(9, 5), (9, 4), (9, 3), (6, 8), (5, 8), (5, 9), (5, 10), (5, 11), (4, 11), (3, 11), (2, 11), (1, 11), (17, 8), (18, 8), (19, 8), (19, 9)}
plaza = {(x, y) for x in range(PX0, PX1 + 1) for y in range(PY0, PY1 + 1)}
for (x, y) in sorted(road):
    conn = frozenset(d for d, (dx, dy) in {"N": (0, -1), "S": (0, 1), "W": (-1, 0), "E": (1, 0)}.items() if (x + dx, y + dy) in road or (x + dx, y + dy) in plaza)
    scene.alpha_composite(road_tile(conn), (x * 32, y * 32))
# plaza with the stone border tiles pl_02..04 / pl_10..12 / pl_19..21
rows = (("plaza_02", "plaza_03", "plaza_04"), ("plaza_10", "plaza_11", "plaza_12"), ("plaza_19", "plaza_20", "plaza_21"))
for (x, y) in sorted(plaza):
    r = 0 if y == PY0 else (2 if y == PY1 else 1); c = 0 if x == PX0 else (2 if x == PX1 else 1); scene.alpha_composite(T[rows[r][c]], (x * 32, y * 32))
well = T["plaza_27"]; scene.alpha_composite(well, ((PX0 + PX1 + 1) * 16 - well.width // 2, (PY0 + PY1 + 1) * 16 - well.height // 2 - 4))
# arch (north expedition entrance), 2x, in front of the road end
arch = T["gate_01"].resize((T["gate_01"].width * 2, T["gate_01"].height * 2), Image.NEAREST); scene.alpha_composite(arch, (9 * 32 + 16 - arch.width // 2, 0))
# village hall 5x4, door above the plaza top edge
hall = (("plaza_05", "plaza_08", "plaza_06", "plaza_09", "plaza_07"), ("plaza_13", "plaza_14", "plaza_15", "plaza_16", "plaza_17"), ("plaza_22", "plaza_23", "plaza_24", "plaza_25", "plaza_26"), ("plaza_28", "plaza_29", "plaza_30", "plaza_31", "plaza_32"))
for r, row in enumerate(hall):
    for c, k in enumerate(row): scene.alpha_composite(T[k], ((13 + c) * 32, (2 + r) * 32))
# smithy: roof row + front row as one building, forge attached on the right, anvil, rack, barrel in the yard
sx, sy = 0, 9
for c, k in enumerate(("smithy_01", "smithy_02", "smithy_03")): scene.alpha_composite(T[k], ((sx + c) * 32, sy * 32))
for c, k in enumerate(("smithy_05", "smithy_06", "smithy_07")): scene.alpha_composite(T[k], ((sx + c) * 32, (sy + 1) * 32))
scene.alpha_composite(T["smithy_04"], (3 * 32, 11 * 32 - T["smithy_04"].height)); scene.alpha_composite(T["smithy_08"], (4 * 32 + 18, 11 * 32 - 2 - T["smithy_08"].height))
scene.alpha_composite(T["smithy_09"], (0, 8 * 32)); scene.alpha_composite(T["smithy_11"], (4 * 32 + 14, 8 * 32 + 4))
# farm: fenced block x 18..23, y 9..12 with a gate on the road side; plots, hay and trough outside/inside
fh = T["common_08"].crop((3, 0, 31, 20)); fv = T["common_08"].crop((56, 0, 64, 32))
FX0, FX1, FY0, FY1 = 18 * 32, 24 * 32 + 8, 9 * 32 + 12, 13 * 32 - 4
for x in range(FX0, FX1 - 28, 28):
    if not (19 * 32 - 4 <= x <= 20 * 32 + 4): scene.alpha_composite(fh, (x, FY0))
    scene.alpha_composite(fh, (x, FY1 - 20))
scene.alpha_composite(T["farm_14"], (19 * 32, FY0 - 2))
for y in range(FY0, FY1 - 12, 32): scene.alpha_composite(fv, (FX0, y)); scene.alpha_composite(fv, (FX1 - 8, y))
for r in range(2):
    for c, k in enumerate(("farm_01", "farm_02", "farm_03", "farm_04")): scene.alpha_composite(T[k], ((19 + c) * 32, (10 + r) * 32 - 2 + r * 0))
scene.alpha_composite(T["farm_09"], (16 * 32 - 8, 10 * 32 + 8)); scene.alpha_composite(T["farm_16"], (16 * 32 - 4, 12 * 32 - 6))
# people on the plaza with foot shadows
for hm, cx, fy in ((human("south", "bob", "sword"), 340, 300), (human("southeast", "spiky", "staff"), 270, 270), (human("southwest", "ponytail", "bow"), 440, 290)):
    sh = Image.new("RGBA", scene.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse((cx - 11, fy - 4, cx + 11, fy + 3), fill=(0, 0, 0, 95)); scene.alpha_composite(sh); scene.alpha_composite(hm, (cx - 32, fy - 63))
scene.resize((scene.width * 2, scene.height * 2), Image.NEAREST).convert("RGB").save("art-src/tile-unify/village-assembled.png")
# the seamless grass tiles as an extra strip next to the atlas data
for i, g in enumerate(GRASS): g.save(f"client/public/assets/external/village-grass-seamless-{i + 1}.png")
print("ok")
