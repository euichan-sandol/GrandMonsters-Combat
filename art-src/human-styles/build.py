"""Hair (3 styles) and class outfits (sword / bow / staff) for the modular human, built from two Gemini sheets.
Every piece is cut by grid cell, scaled by one factor per style (taken from its front view), outlined in pure black and placed on the 64x64 cell
using the base layout of client/src/human-parts.json. Output: client/public/assets/external/human-styles.png + client/src/human-styles.json
(per view: x, y of each piece in the 64x64 cell; the page / game draws base layers in order and inserts HAIR, OUTFIT and WEAPON at the markers).
Run from the repo root: python art-src/human-styles/build.py"""
import json
import numpy as np
from PIL import Image
base = json.load(open("client/src/human-parts.json")); pp = base["parts"]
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
# diagonal hair is drawn on the real diagonal head sprites (see diag_hair.py): exact fit, no offset error
import sys; sys.path.insert(0, "art-src/human-styles"); import diag_hair
_old_meta = json.load(open("art-src/human-big/human-parts.json")); _atlas = Image.open("art-src/human-big/human-parts.png").convert("RGBA")
_old_heads = {v: _atlas.crop((f[0], f[1], f[0] + f[2], f[1] + f[3])) for v in ("fdiag", "bdiag") for f in [_old_meta["frames"][v + "_head"]]}
DIAG = diag_hair.extract(_old_heads)
DIAG_OFF = {}
def _scale_rgba(im, k):
    a = np.array(im).astype(np.float32); al = a[:, :, 3:4] / 255.0; size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
    ch = [np.array(Image.fromarray(np.dstack([a[:, :, :3] * al, al * 255.0])[:, :, i], "F").resize(size, Image.BOX)) for i in range(4)]
    big = np.dstack(ch); wa = big[:, :, 3:4] / 255.0; col = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8)
    out = np.dstack([col, ((wa[:, :, 0] >= 0.5) * 255).astype(np.uint8)]); dark = (out[:, :, 3] > 0) & (out[:, :, :3].max(axis=2) < 110); out[dark, :3] = 0
    return Image.fromarray(out, "RGBA")
def _mean(im):
    a = np.array(im); m = (a[:, :, 3] > 0) & (a[:, :, :3].max(axis=2) > 40); return a[m][:, :3].mean(axis=0)
for (style, v), (im, dx, dy) in DIAG.items():      # scale with the head, then match the colour of the front hair so the whole head turns around in one shade
    k = base["parts"][f"{v}_head"][1] / _old_heads[v].height; im = _scale_rgba(im, k); dx, dy = round(dx * k), round(dy * k)
    kc = _mean(pieces[f"hair_{style}_front"]) / _mean(im); a = np.array(im); m = (a[:, :, 3] > 0) & (a[:, :, :3].max(axis=2) > 40)
    a[m, :3] = np.clip(a[m][:, :3] * kc, 0, 255).astype(np.uint8); pieces[f"hair_{style}_{v}"] = Image.fromarray(a, "RGBA"); DIAG_OFF[(style, v)] = (dx, dy)
out_img, out_fg = mask_of("art-src/human-styles/outfit-sheet-gemini-v1.png")
OUT = [("sword", 504 * 0), ("bow", 504), ("staff", 1008)]; XB = [0, 447, 894, 1341, 1788, 2235, 2688]
torso_h = base["parts"]["front_torso"][1]
WEAPON_H = {"sword": 14, "bow": 14, "staff": 24}
for r, (style, _) in enumerate(OUT):
    cells = [cell_piece(out_img, out_fg, XB[c], XB[c + 1], r * 504, (r + 1) * 504) for c in range(6)]
    s = (torso_h - 1) / cells[0][1].shape[0]                                              # garment as tall as the torso (+ the skirt overlap)
    for v, (rgb, m) in zip(VIEWS, cells[:5]): pieces[f"outfit_{style}_{v}"] = scale(rgb, m, s)
    rgb, m = cells[5]
    if style == "bow":     # the sheet puts a quiver next to the bow: keep only the first run of columns (the bow itself)
        cols = np.where(m.any(axis=0))[0]; end = cols[0]
        for c in cols[1:]:
            if c - end > 6: break
            end = c
        rgb, m = rgb[:, :end + 1], m[:, :end + 1]; ys = np.where(m.any(axis=1))[0]; rgb, m = rgb[ys[0]:ys[-1] + 1], m[ys[0]:ys[-1] + 1]
    pieces[f"weapon_{style}"] = scale(rgb, m, WEAPON_H[style] / m.shape[0])
# sword held at an angle: the hilt stays at the hand, the blade swings out of the body (35 degrees; 45 in the side views, leaning forward)
SWORD_ANGLE = {"front": -35, "back": -35, "fdiag": -35, "bdiag": -35, "side": -45}
SWORD_GRIP = {}
def rotated_sword(view):
    im = pieces["weapon_sword"]; w, h = im.size; gx, gy = w // 2, int(h * 0.86); R = max(w, h) + 2
    canvas = Image.new("RGBA", (2 * R, 2 * R), (0, 0, 0, 0)); canvas.alpha_composite(im, (R - gx, R - gy))
    rot = canvas.rotate(SWORD_ANGLE[view], resample=Image.NEAREST, center=(R, R)); bb = rot.getbbox()
    SWORD_GRIP[view] = (R - bb[0], R - bb[1]); return rot.crop(bb)
for _v in VIEWS: pieces[f"weapon_sword_{_v}"] = rotated_sword(_v)
# short bow drawn in code as a clean curve: black outline, brown limb, light string (the sheet's bow was too thin to keep its outline at game size)
def make_bow(h=14, wd=6):
    im = np.zeros((h, wd, 4), np.uint8); mid = (h - 1) / 2.0; prev = None
    for y in range(h):
        t = (y - mid) / mid; x = int(round((1 - t * t) * 2))           # 0..3: the limb bulges to the left
        for dx, col in ((x - 1, (0, 0, 0)), (x, (150, 98, 54)), (x + 1, (150, 98, 54)), (x + 2, (0, 0, 0))):
            if 0 <= dx < wd: im[y, dx, :3] = col; im[y, dx, 3] = 255
        im[y, 4, :3] = (230, 226, 210); im[y, 4, 3] = 255 if 2 <= y <= h - 3 else 0   # string
    return Image.fromarray(im, "RGBA")
pieces["weapon_bow"] = make_bow()
# iron helmet: a dome that covers the crown and the back of the head (drawn in code, 5 views)
def make_helm(view):
    hw, hh = pp[f"{view}_head"]; w = hw + 2; back = view in ("back", "bdiag"); H = int(hh * (0.80 if back else 0.58)) + 2
    im = np.zeros((H, w, 4), np.uint8); cx = (w - 1) / 2.0
    for y in range(H):
        for x in range(w):
            ry = H - 3; dy = (ry - y) / ry if y < ry else 0.0; dx = (x - cx) / (w / 2.0)
            inside = dx * dx + (dy * dy if y < ry else 0) <= 1.0
            if view == "side" and x < 4 and y > H * 0.7: inside = False
            if inside: im[y, x] = (200, 206, 216, 255) if (dx < -0.25 and y < H * 0.45) else ((150, 158, 172, 255) if dx < 0.35 else (104, 112, 130, 255))
    op = im[:, :, 3] > 0; q = np.pad(op, 1); edge = op & ~(q[:-2, 1:-1] & q[2:, 1:-1] & q[1:-1, :-2] & q[1:-1, 2:]); im[edge, :3] = 0
    cxi = int(round(cx)) + (1 if view == "fdiag" else (-1 if view == "bdiag" else 0))
    if view in ("front", "fdiag", "back", "bdiag"):                     # crest ridge
        for y in range(1, H - 2):
            if im[y, cxi, 3] and not edge[y, cxi]: im[y, cxi, :3] = (104, 112, 130) if y > 2 else (60, 66, 80)
    if view in ("front", "fdiag"):                                      # nose guard
        for y in range(H - 6, H + 3):
            if 0 <= y < H and im[y, cxi, 3]: im[y, cxi, :3] = (120, 128, 144)
    if not back: im[H - 2:, :, 3] = np.where(im[H - 2:, :, 3] > 0, 255, 0)
    return Image.fromarray(im, "RGBA")
for v in VIEWS: pieces[f"helm_iron_{v}"] = make_helm(v)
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
    if (style, v) in DIAG_OFF:
        hx, hy = lay[v]["pos"]["head"]; return [hx + DIAG_OFF[(style, v)][0], hy + DIAG_OFF[(style, v)][1]]
    hx, hy = lay[v]["pos"]["head"]; hw, hh = pp[f"{v}_head"]; w, h = pieces[f"hair_{style}_{v}"].size
    x = hx + (hw - w) // 2 + (-1 if v == "side" else 0); yy = hy - (2 if style == "spiky" else 1)
    return [x, yy]
def helm_pos(v):
    hx, hy = lay[v]["pos"]["head"]; hw, hh = pp[f"{v}_head"]; w, h = pieces[f"helm_iron_{v}"].size
    return [hx + (hw - w) // 2 + (-1 if v == "side" else 0), hy - 1]
def outfit_pos(style, v):
    tx, ty = lay[v]["pos"]["torso"]; tw, th = pp[f"{v}_torso"]; w, h = pieces[f"outfit_{style}_{v}"].size
    return [tx + (tw - w) // 2, ty + 2]
GRIP = {"sword": 0.78, "bow": 0.5, "staff": 0.58}
def weapon_pos(style, v):
    ax, ay = lay[v]["pos"]["armB"]; aw, ah = pp[f"{v}_armB"]; w, h = pieces[f"weapon_{style}"].size
    if style == "sword":
        gx, gy = SWORD_GRIP[v]; return [ax + aw // 2 + 1 - gx, ay + ah - 3 - gy]
    x = ax + aw // 2 - w // 2
    if style == "bow": x = (ax + aw - 1) if v in ("front", "back", "fdiag", "bdiag") else x + 1   # bow sits outside the hand, clear of the legs
    return [x, ay + ah - 4 - int(h * GRIP[style])]
styles = {"atlasFrames": frames, "hair": {s: {v: [f"hair_{s}_{v}"] + hair_pos(s, v) for v in VIEWS} for s in HAIR},
          "helm": {v: [f"helm_iron_{v}"] + helm_pos(v) for v in VIEWS},
          "outfit": {s: {v: [f"outfit_{s}_{v}"] + outfit_pos(s, v) for v in VIEWS} for s, _ in OUT},
          "weapon": {s: {v: [f"weapon_{s}_{v}" if s == "sword" else f"weapon_{s}"] + weapon_pos(s, v) for v in VIEWS} for s, _ in OUT},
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
