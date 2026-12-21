"""Mob cleanup (acorn / kkureutan), same rules as the goblin G2 cleanup v2 (deterministic, no model call).
1. palette = 14 colours quantised from the clean base drawing (base/side-1.png) + pure black outline  -> <= 15 colours
2. every sheet pixel -> nearest palette colour in Lab; dark pixels -> #000000; alpha binary (>=128)
3. despeckle: a colour pixel with <= 1 same-colour 4-neighbour takes the majority colour of its 8 neighbours (2 passes)
4. drop 1px alpha islands
Usage: python cleanup.py [SRC.png]   (default run/goblin/sprite-sheet-alpha.png) -> sprite-sheet-alpha.png, manifest.json, previews/*-clean.gif
"""
import json, math, os, sys
from collections import Counter
from PIL import Image

NAME = sys.argv[1]  # acorn | kkureutan (run from art-src/)
NCOL = int(sys.argv[2]) if len(sys.argv) > 2 else 14
SRC = f"{NAME}/run/set/sprite-sheet-alpha.png"
BASE = f"{NAME}/base/{NAME}-1.png"
BLACK = (0, 0, 0)

def lab(c):
    def f(v):
        v /= 255.0
        v = v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
        return v
    r, g, b = f(c[0]), f(c[1]), f(c[2])
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    g_ = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return (116 * g_(y) - 16, 500 * (g_(x) - g_(y)), 200 * (g_(y) - g_(z)))

def dist(a, b):
    return math.dist(lab(a), lab(b))

# 1. palette from the base drawing (magenta and dark outline pixels excluded)
base = Image.open(BASE).convert("RGB")
bp = [p for p in base.getdata() if not (p[0] > 200 and p[1] < 90 and p[2] > 200) and sum(p) / 3 >= 62]
strip = Image.new("RGB", (len(bp), 1)); strip.putdata(bp)
q = strip.quantize(colors=NCOL, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE)
pal = q.getpalette()[: NCOL * 3]
PALETTE = sorted({tuple(pal[i:i + 3]) for i in range(0, len(pal), 3)})
LAB = [(c, lab(c)) for c in PALETTE]

def nearest(c):
    lc = lab(c)
    return min(LAB, key=lambda e: math.dist(lc, e[1]))[0]

im = Image.open(SRC).convert("RGBA"); w, h = im.size; px = im.load()
out = Image.new("RGBA", (w, h), (0, 0, 0, 0)); o = out.load()
cache = {}
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if a < 128: continue
        if (r + g + b) / 3 < 62: o[x, y] = (*BLACK, 255); continue
        c = cache.setdefault((r, g, b), nearest((r, g, b)))
        o[x, y] = (*c, 255)

def nb4(x, y): return [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
def nb8(x, y): return [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]
inside = lambda x, y: 0 <= x < w and 0 <= y < h
for _ in range(2):  # despeckle
    changes = {}
    for y in range(h):
        for x in range(w):
            p = o[x, y]
            if p[3] == 0 or p[:3] == BLACK: continue
            same = sum(1 for (a, b) in nb4(x, y) if inside(a, b) and o[a, b] == p)
            if same > 1: continue
            vote = Counter(o[a, b][:3] for (a, b) in nb8(x, y) if inside(a, b) and o[a, b][3] and o[a, b][:3] not in (BLACK, p[:3]))
            if vote:
                col, n = vote.most_common(1)[0]
                if n >= 3: changes[(x, y)] = (*col, 255)
    for k, v in changes.items(): o[k] = v
for y in range(h):  # 1px alpha islands
    for x in range(w):
        if o[x, y][3] and not any(inside(a, b) and o[a, b][3] for (a, b) in nb8(x, y)): o[x, y] = (0, 0, 0, 0)
out.save(f"{NAME}/sprite-sheet-alpha.png")
m = json.load(open(os.path.join(os.path.dirname(SRC), "manifest.json"))); json.dump(m, open(f"{NAME}/manifest.json", "w"), indent=2)
cols = {o[x, y][:3] for y in range(h) for x in range(w) if o[x, y][3]}
print("colours incl. outline:", len(cols))
os.makedirs(f"{NAME}/previews", exist_ok=True)
fps = {"idle": 3, "attack": 10, "hit": 8}
for st, frames in m["frame_layout"]["rows"].items():
    imgs = []
    for f in frames:
        cell = out.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
        bg = Image.new("RGBA", cell.size, (90, 132, 66, 255)); bg.alpha_composite(cell)
        imgs.append(bg.resize((cell.width * 4, cell.height * 4), Image.NEAREST).convert("RGB"))
    imgs[0].save(f"{NAME}/previews/{st}-clean.gif", save_all=True, append_images=imgs[1:], duration=int(1000 / fps.get(st, 8)), loop=0)
