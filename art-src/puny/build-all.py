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
# species id -> (slot file, pack file, recolour rules, figure height)
# rule: {"hue": [lo, hi] degrees, "minSat": s, "to": hue degrees or None, "sat": factor, "val": factor}
SPECIES = {
  "human":    (0, "Human-Soldier-Cyan", [], 46),
  "slime":    (1, "Slime", [], 32),
  "goblin":   (2, "Orc-Peon-Red", [], 40),
  "orc":      (3, "Orc-Grunt", [], 46),
  "skeleton": (4, "Character-Base", [{"hue": [0, 60], "minSat": 0.12, "set": [45, 0.10, 0.96]}], 42),
  "ghost":    (5, "Character-Base", [{"hue": [0, 360], "minSat": 0.0, "set": [265, 0.22, 1.0], "keepDark": True}], 42),
  "mushroom": (6, "Archer-Green", [{"hue": [45, 110], "minSat": 0.25, "to": 2, "sat": 1.25, "val": 1.15}], 46),
  "dragon":   (7, "Warrior-Blue", [{"hue": [150, 210], "minSat": 0.25, "to": 120, "sat": 1.0, "val": 1.0}], 46),
  "demon":    (8, "Warrior-Red", [{"hue": [10, 45], "minSat": 0.25, "to": 285, "sat": 0.8, "val": 0.9}], 46),
  "golem":    (9, "Soldier-Yellow", [{"hue": [30, 70], "minSat": 0.3, "set": [25, 0.12, 0.62]}], 46),
}
def recolour(a, rules):
    a = a.copy()
    for r in rules:
        for y in range(a.shape[0]):
            for x in range(a.shape[1]):
                if a[y, x, 3] == 0: continue
                R, G, B = a[y, x, :3] / 255.0
                h, s, v = colorsys.rgb_to_hsv(R, G, B)
                if v < 0.12: continue                      # outline stays black
                hd = h * 360
                if not (r["hue"][0] <= hd <= r["hue"][1] and s >= r["minSat"]): continue
                if "set" in r:
                    th, ts, tv = r["set"]; h2, s2, v2 = th / 360, ts, min(1, v * tv * (1.0 if tv >= 1 else 1.0) + (0 if tv >= 1 else 0))
                    if tv < 1: v2 = v * tv
                    if tv >= 1: v2 = 0.55 + 0.45 * v
                else:
                    h2 = (r["to"] / 360) % 1; s2 = min(1, s * r["sat"]); v2 = min(1, v * r["val"])
                a[y, x, :3] = [int(c * 255) for c in colorsys.hsv_to_rgb(h2, s2, v2)]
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
