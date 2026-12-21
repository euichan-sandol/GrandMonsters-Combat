"""Part-rig trial (human). parts-1.png (AI parts sheet) -> parts/*.png (block-grid, transparent) -> frames at 96x96 -> sheet + GIFs.
Usage (from art-src/human-rig): python rig.py"""
from PIL import Image
import numpy as np, math, os
BLOCK = 12
src = Image.open("base/parts-1.png").convert("RGB"); a = np.array(src).astype(int)
mag = (abs(a[..., 0] - 255) < 40) & (a[..., 1] < 60) & (abs(a[..., 2] - 255) < 40)
cols = (~mag).any(axis=0); segs = []; start = None
for x, v in enumerate(cols):
    if v and start is None: start = x
    if not v and start is not None:
        if x - start > 20: segs.append((start, x))
        start = None
objs = []
for x0, x1 in segs:
    rows = np.where((~mag[:, x0:x1]).any(axis=1))[0]
    objs.append((slice(rows[0], rows[-1] + 1), slice(x0, x1)))
names = ["head", "torso", "cape", "arm", "leg", "sword"]
assert len(objs) == 6, len(objs)
os.makedirs("parts", exist_ok=True); parts = {}
for name, o in zip(names, objs):
    crop = src.crop((o[1].start, o[0].start, o[1].stop, o[0].stop))
    w, h = max(1, round(crop.width / BLOCK)), max(1, round(crop.height / BLOCK))
    small = crop.resize((w, h), Image.NEAREST)
    arr = np.array(small).astype(int); m = (abs(arr[..., 0] - 255) < 60) & (arr[..., 1] < 80) & (abs(arr[..., 2] - 255) < 60)
    rgba = np.dstack([arr, np.where(m, 0, 255)]).astype(np.uint8)
    fr = (rgba[..., 0] > 120) & (rgba[..., 2] > 120) & (rgba[..., 1] < 140) & (rgba[..., 0] - rgba[..., 1] > 60) & (rgba[..., 2] - rgba[..., 1] > 40)
    rgba[fr, 3] = 0
    # outline colour -> pure black, alpha 0/255
    dark = (rgba[..., :3].sum(axis=2) < 150) & (rgba[..., 3] > 0); rgba[dark, :3] = 0
    img = Image.fromarray(rgba, "RGBA"); img.save(f"parts/{name}.png"); parts[name] = img
    print(name, img.size)
C = 96
def rot(img, deg):
    if abs(deg) < 0.5: return img
    big = img.resize((img.width * 4, img.height * 4), Image.NEAREST)
    r = big.rotate(deg, resample=Image.NEAREST, expand=True)
    return r.resize((max(1, round(r.width / 4)), max(1, round(r.height / 4))), Image.NEAREST)
def put(canvas, img, pivot, at, deg=0, flip=False):
    """pivot: point in the part image that lands on `at` (canvas coords)."""
    if flip: img = img.transpose(Image.FLIP_LEFT_RIGHT); pivot = (img.width - pivot[0], pivot[1])
    cx, cy = pivot[0] - img.width / 2, pivot[1] - img.height / 2
    th = math.radians(-deg); ox = cx * math.cos(th) - cy * math.sin(th); oy = cx * math.sin(th) + cy * math.cos(th)
    r = rot(img, deg)
    canvas.alpha_composite(r, (round(at[0] - ox - r.width / 2), round(at[1] - oy - r.height / 2)))
P = {k: v.size for k, v in parts.items()}
PIV = {"head": (P["head"][0] * .55, P["head"][1] * .92), "torso": (P["torso"][0] * .5, P["torso"][1] * .1),
       "cape": (P["cape"][0] * .8, P["cape"][1] * .05), "arm": (P["arm"][0] * .5, P["arm"][1] * .08),
       "leg": (P["leg"][0] * .5, P["leg"][1] * .05), "sword": (P["sword"][0] * .5, P["sword"][1] * .85)}
def frame(dx=0, dy=0, body=0, head=0, armF=0, armB=0, legF=0, legB=0, sword=None, cape=0, squash=0, lift=0):
    cv = Image.new("RGBA", (C, C), (0, 0, 0, 0)); base_y = 92 - lift
    hip = (48 + dx, base_y - P["leg"][1] + 2 + squash); sh = (hip[0] + 1, hip[1] - P["torso"][1] + 6)
    put(cv, parts["cape"], PIV["cape"], (sh[0] - 4, sh[1] + 2), cape + body)
    put(cv, parts["leg"], PIV["leg"], (hip[0] - 4, hip[1]), legB)
    put(cv, parts["arm"], PIV["arm"], (sh[0] - 3, sh[1] + 3), armB)
    put(cv, parts["torso"], PIV["torso"], (hip[0], hip[1] - P["torso"][1] + 3 + 0), body)
    put(cv, parts["leg"], PIV["leg"], (hip[0] + 2, hip[1]), legF)
    nk = (sh[0] + 1, sh[1] + 1 + squash // 2)
    put(cv, parts["head"], PIV["head"], (nk[0], nk[1] + 1), head)
    put(cv, parts["arm"], PIV["arm"], (sh[0] + 3, sh[1] + 3), armF)
    if sword is not None:
        hand = (sh[0] + 3 - math.sin(math.radians(armF)) * 19, sh[1] + 3 + math.cos(math.radians(armF)) * 19)
        put(cv, parts["sword"], PIV["sword"], hand, sword)
    return cv
S = math.sin
ANIMS = {
 "idle": [frame(), frame(dy=1, head=1, armF=3, armB=-3, squash=-1)],
 "walk": [frame(dx=0, legF=28, legB=-28, armF=-22, armB=22, body=2, dy=-1), frame(legF=8, legB=-8, armF=-6, armB=6),
          frame(legF=-28, legB=28, armF=22, armB=-22, body=2, dy=-1), frame(legF=-8, legB=8, armF=6, armB=-6)],
 "attack": [frame(dx=-3, body=-8, head=-4, armF=-110, sword=-30, legF=-10, legB=10, squash=2),
            frame(dx=6, body=12, head=6, armF=-70, sword=75, legF=24, legB=-24),
            frame(dx=2, body=4, armF=-20, sword=40, legF=6, legB=-6)],
 "hit": [frame(dx=-5, body=-14, head=-14, armF=-40, armB=-30, legF=-14, legB=10, dy=-2), frame(dx=-2, body=-6, head=-6, armF=-10, armB=-10)],
 "dodge": [frame(dx=-4, body=-10, squash=5, armF=30, armB=30), frame(dx=-12, lift=14, body=-14, legF=22, legB=-12, armF=50, armB=40),
           frame(dx=-8, body=-4, squash=3)],
 "down": [frame(dx=-3, body=-30, head=-20, armF=-30, armB=-20, squash=8, legF=-20, legB=-10),
          frame(dx=0, body=-86, head=-70, squash=24, armF=-50, armB=-30, legF=-80, legB=-70, cape=40, lift=-2)],
}
order = ["idle", "walk", "attack", "hit", "dodge", "down"]
sheet = Image.new("RGBA", (C * 4, C * 6), (0, 0, 0, 0))
for r, k in enumerate(order):
    for i, f in enumerate(ANIMS[k]): sheet.alpha_composite(f, (i * C, r * C))
sheet.save("rig-sheet-96.png")
bg = Image.new("RGBA", sheet.size, (90, 132, 66, 255)); bg.alpha_composite(sheet); bg.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).convert("RGB").save("rig-sheet-preview.png")
os.makedirs("previews", exist_ok=True)
for k in ("walk", "attack", "idle"):
    fr = [Image.alpha_composite(Image.new("RGBA", (C, C), (90, 132, 66, 255)), f).resize((C * 3, C * 3), Image.NEAREST).convert("P", palette=Image.ADAPTIVE) for f in ANIMS[k]]
    fr[0].save(f"previews/{k}.gif", save_all=True, append_images=fr[1:], duration=130 if k != "idle" else 400, loop=0, disposal=2)
