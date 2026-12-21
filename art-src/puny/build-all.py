"""Builds all ten species slots from Puny Characters (CC0, Shade) with colour variants, then writes art-slots.json frames.
Source zip is extracted to tmp/packs/puny/x (not committed). Usage from repo root: python art-src/puny/build-all.py"""
import colorsys, json, subprocess, sys
from PIL import Image
import numpy as np
PACK = "tmp/packs/puny/x/Puny-Characters/"
OUT = "client/public/assets/external/"
F = 64
ORDER = ["idle", "walk", "attack", "hit", "dodge", "down"]
MOTION_COLS = {"idle": [0, 1], "walk": [1, 2, 3, 4], "attack": [5, 6, 8], "hit": [21, 22], "dodge": [2, 3, 1], "down": [22, 23]}
ROWS = {"east": 2, "west": 6, "north": 4, "south": 0}   # pack rows: 0 south, 2 east, 4 north, 6 west
# species id -> (slot index, pack file, gradient rules, figure height in game px = 2 x drawn height)
# A rule maps a colour group of the source pixels to a dark->light gradient by brightness (outline stays black).
# Groups: grey (s<.15), skin (hue 20-45, bright), brown (hue 10-45, dark), teal (150-200), green (70-140), red (<10 or >340), gold (40-65).
SPECIES = {
  "human":    (0, "Human-Worker-Cyan", [], 30),
  "slime":    (1, "Slime", [], 22),
  "goblin":   (2, "Orc-Peon-Red", [], 26),
  "orc":      (3, "Orc-Peon-Cyan", [("teal", (60, 38, 22), (150, 100, 55))], 28),
  "skeleton": (4, "Human-Worker-Red", [("skin", (170, 160, 135), (240, 232, 210)), ("brown", (140, 130, 105), (205, 196, 170)),
                                         ("red", (110, 102, 88), (238, 232, 214)), ("teal", (110, 102, 88), (238, 232, 214))], 28),
  "ghost":    (5, "Mage-Cyan", [("skin", (205, 195, 238), (252, 250, 255)), ("teal", (120, 110, 190), (228, 222, 250)),
                                ("brown", (95, 85, 160), (175, 165, 225))], 34),
  "mushroom": (6, "Archer-Green", [("green", (110, 20, 20), (235, 75, 60)), ("gold", (120, 20, 20), (235, 80, 60)),
                                  ("brown", (120, 25, 25), (225, 70, 60)), ("other", (120, 25, 25), (225, 70, 60))], 36),
  "dragon":   (7, "Warrior-Blue", [("teal", (30, 90, 30), (125, 205, 70)), ("grey", (28, 70, 32), (150, 215, 95))], 30),
  "demon":    (8, "Warrior-Red", [("skin", (95, 35, 130), (195, 115, 215))], 30),
  "golem":    (9, "Soldier-Yellow", [("grey", (62, 55, 50), (195, 180, 158)), ("gold", (95, 72, 50), (175, 145, 105)),
                                     ("skin", (75, 90, 55), (135, 155, 105))], 38),
}
def group(h, s, v):
    if s < 0.15: return "grey"
    if 20 <= h <= 45 and s >= 0.3 and v >= 0.55: return "skin"
    if 10 <= h <= 45 and v < 0.6: return "brown"
    if 40 <= h <= 65 and v >= 0.5: return "gold"
    if 150 <= h <= 200: return "teal"
    if 70 <= h <= 140: return "green"
    if h < 10 or h > 340: return "red"
    return "other"
def recolour(a, rules):
    a = a.copy(); by = {g: (lo, hi) for g, lo, hi in rules}
    if not by: return a
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            if a[y, x, 3] == 0: continue
            R, G, B = a[y, x, :3] / 255.0
            h, s, v = colorsys.rgb_to_hsv(R, G, B)
            if v < 0.12: continue
            g = group(h * 360, s, v)
            if g in by:
                lo, hi = by[g]; t = min(1.0, max(0.0, (v - 0.15) / 0.8))
                a[y, x, :3] = [int(lo[i] + (hi[i] - lo[i]) * t) for i in range(3)]
    return a
def cell(arr, row, col):
    return Image.fromarray(arr[row * 32:(row + 1) * 32, col * 32:(col + 1) * 32]).resize((F, F), Image.NEAREST)
slots = json.load(open("client/src/art-slots.json", encoding="utf8"))
for name, (sid, pack, rules, figure) in SPECIES.items():
    sheet = Image.new("RGBA", (8 * F, 24 * F), (0, 0, 0, 0))
    if pack == "Slime":
        im = np.array(Image.open(PACK + "Slime.png").convert("RGBA"))
        cols = {"idle": [0, 1], "walk": [0, 1, 3, 4], "attack": [3, 4, 8], "hit": [6, 0], "dodge": [4, 5, 4], "down": [10, 12]}
        for di in range(4):
            for mi, m in enumerate(ORDER):
                for k, c in enumerate(cols[m]):
                    sheet.alpha_composite(cell(im, 0, c), (k * F, (di * 6 + mi) * F))
    else:
        im = recolour(np.array(Image.open(PACK + pack + ".png").convert("RGBA")), rules)
        for di, d in enumerate(["east", "west", "north", "south"]):
            for mi, m in enumerate(ORDER):
                for k, c in enumerate(MOTION_COLS[m]):
                    sheet.alpha_composite(cell(im, ROWS[d], c), (k * F, (di * 6 + mi) * F))
    # The pack leaves a few px of padding under the feet (the slime floats mid-cell); the game anchors the cell bottom to the
    # ground, so shift the whole sheet by one constant so the standing idle frame's feet land on the last row.
    idle = np.array(sheet.crop((0, 0, F, F)))[:, :, 3]; rows_used = np.where(idle.any(axis=1))[0]
    shift = (F - 1) - int(rows_used.max())
    if shift:
        arr = np.array(sheet); out_arr = np.zeros_like(arr)
        for r in range(24):
            blk = arr[r * F:(r + 1) * F]
            if shift > 0: out_arr[r * F + shift:(r + 1) * F] = blk[:F - shift]
            else: out_arr[r * F:(r + 1) * F + shift] = blk[-shift:]
        sheet = Image.fromarray(out_arr, "RGBA")
    out = OUT + name + "-sd.png"; sheet.save(out)
    subprocess.run([sys.executable, "art-src/slot-quantize.py", out, "15"], check=True, stdout=subprocess.DEVNULL)
    spec = slots["sprites"][name]; spec["frame"] = F; spec["figure"] = figure
    spec["note"] = f"Puny Characters (CC0, Shade): {pack}; 32px art enlarged 2x into 64px cells; 4 directions x 6 motions"
    print("built", name, "from", pack)
json.dump(slots, open("client/src/art-slots.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
