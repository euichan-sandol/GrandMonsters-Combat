"""Hair (3 styles) and class outfits (sword / bow / staff) for the modular human, built from two Gemini sheets.
Every piece is cut by grid cell, scaled by one factor per style (taken from its front view), outlined in pure black and placed on the 64x64 cell
using the base layout of client/src/human-parts.json. Output: client/public/assets/external/human-styles.png + client/src/human-styles.json
(per view: x, y of each piece in the 64x64 cell; the page / game draws base layers in order and inserts HAIR, OUTFIT and WEAPON at the markers).
Run from the repo root: python art-src/human-styles/build.py"""
import json
import numpy as np
from PIL import Image
base = json.load(open("client/src/human-parts.json"))
VIEWS = ["front", "back", "side", "fdiag", "bdiag"]
def mask_of(path):
    img = np.array(Image.open(path).convert("RGB")).astype(int)
    fg = ~((img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50))
    for _ in range(2):
        p = np.pad(fg, 1); fg = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    fg[1330:, 2500:] = False
    return img, fg
def cell_piece(img, fg, x0, x1, y0, y1):
    m = fg[y0:y1, x0:x1]; ys, xs = np.where(m)
    bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return img[y0:y1, x0:x1][by0:by1, bx0:bx1], m[by0:by1, bx0:bx1]
def scale(rgb, m, s):
    H, W = m.shape; size = (max(1, round(W * s)), max(1, round(H * s)))
    A = m.astype(np.float32)[:, :, None]; pm = rgb.astype(np.float32) * A
    ch = [np.array(Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize(size, Image.BOX)) for i in range(4)]
    big = np.dstack(ch); wa = big[:, :, 3:4] / 255.0
    col = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8); mm = wa[:, :, 0] >= 0.5
    out = np.dstack([col, (mm * 255).astype(np.uint8)]); op = out[:, :, 3] > 0; pp = np.pad(op, 1)
    edge = op & ~(pp[:-2, 1:-1] & pp[2:, 1:-1] & pp[1:-1, :-2] & pp[1:-1, 2:]); out[edge, :3] = 0   # 1px pure black outline
    return Image.fromarray(out, "RGBA")
pieces = {}   # name -> RGBA image
hair_img, hair_fg = mask_of("art-src/human-styles/hair-sheet-gemini-v1.png")
HAIR = ["spiky", "bob", "ponytail"]
for r, style in enumerate(HAIR):
    cells = [cell_piece(hair_img, hair_fg, int(c * 537.6), int((c + 1) * 537.6), r * 504, (r + 1) * 504) for c in range(5)]
    head_w = base["parts"]["front_head"][0]; s = (head_w + 4) / cells[0][1].shape[1]     # front hair is 4 px wider than the bald head
    for v, (rgb, m) in zip(VIEWS, cells): pieces[f"hair_{style}_{v}"] = scale(rgb, m, s)
out_img, out_fg = mask_of("art-src/human-styles/outfit-sheet-gemini-v1.png")
OUT = [("sword", 504 * 0), ("bow", 504), ("staff", 1008)]; XB = [0, 447, 894, 1341, 1788, 2235, 2688]
torso_h = base["parts"]["front_torso"][1]
WEAPON_H = {"sword": 22, "bow": 28, "staff": 38}
for r, (style, _) in enumerate(OUT):
    cells = [cell_piece(out_img, out_fg, XB[c], XB[c + 1], r * 504, (r + 1) * 504) for c in range(6)]
    s = (torso_h - 1) / cells[0][1].shape[0]                                              # garment as tall as the torso (+ the skirt overlap)
    for v, (rgb, m) in zip(VIEWS, cells[:5]): pieces[f"outfit_{style}_{v}"] = scale(rgb, m, s)
    rgb, m = cells[5]; pieces[f"weapon_{style}"] = scale(rgb, m, WEAPON_H[style] / m.shape[0])
# atlas
W = 192; frames = {}; x = y = rowh = 0
for k, im in pieces.items():
    if x + im.width > W: x = 0; y += rowh + 1; rowh = 0
    frames[k] = [x, y, im.width, im.height]; x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new("RGBA", (W, y + rowh), (0, 0, 0, 0))
for k, im in pieces.items(): atlas.paste(im, tuple(frames[k][:2]))
rgb = atlas.convert("RGB").quantize(colors=40, method=Image.Quantize.MEDIANCUT).convert("RGB"); a = np.array(atlas)[:, :, 3]
q = np.dstack([np.array(rgb), a]); blk = (a > 0) & (np.array(atlas)[:, :, :3].max(axis=2) == 0); q[blk, :3] = 0; q[a == 0, :3] = 0
Image.fromarray(q.astype(np.uint8), "RGBA").save("client/public/assets/external/human-styles.png")
# placements in the 64x64 cell
lay = base["layout"]; pp = base["parts"]
def hair_pos(style, v):
    hx, hy = lay[v]["pos"]["head"]; hw, hh = pp[f"{v}_head"]; w, h = pieces[f"hair_{style}_{v}"].size
    x = hx + (hw - w) // 2 + (-1 if v == "side" else 0); yy = hy - (3 if style == "spiky" else 2)
    return [x, yy]
def outfit_pos(style, v):
    tx, ty = lay[v]["pos"]["torso"]; tw, th = pp[f"{v}_torso"]; w, h = pieces[f"outfit_{style}_{v}"].size
    return [tx + (tw - w) // 2, ty + 3]
GRIP = {"sword": 0.78, "bow": 0.5, "staff": 0.58}
def weapon_pos(style, v):
    ax, ay = lay[v]["pos"]["armB"]; aw, ah = pp[f"{v}_armB"]; w, h = pieces[f"weapon_{style}"].size
    return [ax + aw // 2 - w // 2, ay + ah - 4 - int(h * GRIP[style])]
styles = {"atlasFrames": frames, "hair": {s: {v: [f"hair_{s}_{v}"] + hair_pos(s, v) for v in VIEWS} for s in HAIR},
          "outfit": {s: {v: [f"outfit_{s}_{v}"] + outfit_pos(s, v) for v in VIEWS} for s, _ in OUT},
          "weapon": {s: {v: [f"weapon_{s}"] + weapon_pos(s, v) for v in VIEWS} for s, _ in OUT},
          "markers": {"front": ["legA", "legB", "torso", "armA", "armB", "OUTFIT", "WEAPON", "head", "HAIR"], "back": ["legA", "legB", "WEAPON", "torso", "armA", "armB", "OUTFIT", "head", "HAIR"],
                      "side": ["legB", "armB", "torso", "legA", "armA", "OUTFIT", "WEAPON", "head", "HAIR"],
                      "fdiag": ["legA", "legB", "armA", "torso", "armB", "OUTFIT", "WEAPON", "head", "HAIR"], "bdiag": ["legA", "legB", "armB", "WEAPON", "torso", "armA", "OUTFIT", "head", "HAIR"]},
          "rule": "helmet on -> skip the HAIR layer (and keep OUTFIT only if no body armor is worn)"}
json.dump(styles, open("client/src/human-styles.json", "w"), indent=1)
# hair sheet for review
sheet = Image.new("RGBA", (5 * 60, 3 * 52), (255, 0, 255, 255))
for r, s in enumerate(HAIR):
    for c, v in enumerate(VIEWS): sheet.alpha_composite(pieces[f"hair_{s}_{v}"], (c * 60 + 4, r * 52 + 2))
sheet.resize((sheet.width * 4, sheet.height * 4), Image.NEAREST).convert("RGB").save("art-src/human-styles/hair-sheet-parts.png")
print("atlas", atlas.size, len(pieces), {k: im.size for k, im in pieces.items() if k.endswith("front") or k.startswith("weapon")})
