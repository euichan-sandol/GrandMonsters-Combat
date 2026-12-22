"""Step 1 of the modular (paper-doll) human: cuts the Gemini parts sheet (6 parts x 3 views), scales every part by ONE factor to game size,
writes the parts atlas + spec, a labelled parts diagram and the assembled standing base body in four directions.
Parts (columns): head (bald), torso (neck + chest + shorts), arm A, arm B, leg A, leg B. Views (rows): front, back, side (facing right; west = mirrored).
Outputs: client/public/assets/external/human-parts.png, client/src/human-parts.json, art-src/human-parts/{parts-diagram.png,assembled-4dir.png}.
Usage from repo root: python art-src/human-parts/build.py"""
import json
from collections import deque
from PIL import Image, ImageDraw
import numpy as np
SRC = "art-src/human-parts/parts-sheet-gemini-v1.png"; ATLAS = "client/public/assets/external/human-parts.png"; META = "client/src/human-parts.json"
PARTS = ["head", "torso", "armA", "armB", "legA", "legB"]; VIEWS = ["front", "back", "side"]
SCALE = 0.0667            # one factor for every part: head width about 28 px in the 64 px cell
CELL = 64                 # FINAL canvas: 64x64 integer pixels (head about 26, torso 22, legs 20)
img = np.array(Image.open(SRC).convert("RGB")).astype(int)
mag = (img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50)
fg = ~mag
def erode(m, n=1):
    for _ in range(n):
        p = np.pad(m, 1); m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m
fg = erode(fg, 2); fg[1380:, 2400:] = False          # blended edge, corner watermark
h, w = fg.shape; lab = np.zeros((h // 4, w // 4), int); small = fg[::4, ::4]; n = 0
for y in range(small.shape[0]):
    for x in range(small.shape[1]):
        if small[y, x] and lab[y, x] == 0:
            n += 1; q = deque([(y, x)]); lab[y, x] = n
            while q:
                cy, cx = q.popleft()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < lab.shape[0] and 0 <= nx < lab.shape[1] and small[ny, nx] and lab[ny, nx] == 0: lab[ny, nx] = n; q.append((ny, nx))
boxes = []
for i in range(1, n + 1):
    ys, xs = np.where(lab == i)
    if len(ys) < 120: continue
    boxes.append((xs.min() * 4 - 2, ys.min() * 4 - 2, xs.max() * 4 + 6, ys.max() * 4 + 6))
boxes.sort(key=lambda b: ((b[1] + b[3]) // 2 // 500, b[0])); print(len(boxes), "components")
assert len(boxes) == 18, len(boxes)
def scale_part(box):
    x0, y0, x1, y1 = box; rgb = Image.fromarray(img[y0:y1, x0:x1].astype(np.uint8), "RGB"); al = Image.fromarray((fg[y0:y1, x0:x1] * 255).astype(np.uint8), "L")
    bb = al.getbbox(); rgb, al = rgb.crop(bb), al.crop(bb); W, H = rgb.size; size = (max(1, round(W * SCALE)), max(1, round(H * SCALE)))
    A = np.array(al).astype(np.float32)[:, :, None] / 255.0; pm = np.array(rgb).astype(np.float32) * A
    ch = [Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize(size, Image.BOX) for i in range(4)]
    big = np.dstack([np.array(c) for c in ch]); wa = big[:, :, 3:4] / 255.0
    a = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8); m = wa[:, :, 0] >= 0.5
    out = np.dstack([a, (m * 255).astype(np.uint8)]); dark = (out[:, :, 3] > 0) & (out[:, :, :3].max(axis=2) < 110); out[dark, :3] = 0
    # the outer ring of every part (opaque pixels touching transparency) becomes the 1px pure black outline
    op = out[:, :, 3] > 0; pp = np.pad(op, 1); edge = op & ~(pp[:-2, 1:-1] & pp[2:, 1:-1] & pp[1:-1, :-2] & pp[1:-1, 2:]); out[edge, :3] = 0
    return Image.fromarray(out, "RGBA")
parts = {}
for i, box in enumerate(boxes): parts[f"{VIEWS[i // 6]}_{PARTS[i % 6]}"] = scale_part(box)
# side view back leg: the sheet's copy sits under the corner watermark and was cut short, so it reuses the full side front leg (same 10x20 with the foot)
parts["side_legB"] = parts["side_legA"].copy()
# joints: the outline near the shoulder and hip ends is a dark skin shadow instead of pure black, so limbs do not look cut off
def skin_shadow(im):
    a = np.array(im); op = a[:, :, 3] > 0; non_black = op & (a[:, :, :3].max(axis=2) > 0)
    cols = a[non_black][:, :3]; lum = cols.astype(int).sum(axis=1); order = np.argsort(lum); return tuple(int(v) for v in cols[order[len(order) // 6]])
SHADOW = skin_shadow(parts["front_armA"])
def soften_joint(key, inner):  # inner: "left" / "right" / None, the side that touches the torso
    a = np.array(parts[key]); H, W = a.shape[:2]; black = (a[:, :, 3] > 0) & (a[:, :, :3].max(axis=2) == 0)
    sel = np.zeros_like(black); sel[:3, :] = True                      # top end (pivot)
    if inner == "left": sel[: int(H * 0.6), :2] = True
    if inner == "right": sel[: int(H * 0.6), W - 2:] = True
    a[black & sel, :3] = SHADOW; parts[key] = Image.fromarray(a)
for v in ("front", "back"):
    soften_joint(f"{v}_armA", "right"); soften_joint(f"{v}_armB", "left"); soften_joint(f"{v}_legA", None); soften_joint(f"{v}_legB", None)
for k in ("armA", "armB", "legA", "legB"): soften_joint(f"side_{k}", None)
# side torso: the dark brown shoulder blotch becomes the plain skin tone
def clean_side_torso():
    a = np.array(parts["side_torso"]); H, W = a.shape[:2]; op = a[:, :, 3] > 0; rgb = a[:, :, :3].astype(int)
    skin = rgb[op & (rgb.max(axis=2) > 200) & (rgb[:, :, 0] > rgb[:, :, 2] + 25)]; base = tuple(int(v) for v in np.median(skin, axis=0)) if len(skin) else (240, 200, 170)
    lum = rgb.sum(axis=2); blotch = op & (rgb.max(axis=2) > 0) & (lum < 520) & (rgb[:, :, 0] > rgb[:, :, 2]) & (np.arange(H)[:, None] < int(H * 0.72))
    edge = np.zeros_like(blotch); edge[:, :2] = True; edge[:, W - 2:] = True; edge[:2, :] = True; blotch &= ~edge
    a[blotch, :3] = base; parts["side_torso"] = Image.fromarray(a)
clean_side_torso()
# shared palette (<= 16 colours + black outline)
frames = {}; x = y = rowh = 0; W = 128
for k, im in list(parts.items()):
    if x + im.width > W: x = 0; y += rowh + 1; rowh = 0
    frames[k] = [x, y, im.width, im.height]; x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new("RGBA", (W, y + rowh), (0, 0, 0, 0))
for k, im in parts.items(): atlas.paste(im, tuple(frames[k][:2]))
q = atlas.convert("RGB").quantize(colors=15, method=Image.Quantize.MEDIANCUT).convert("RGB"); aa = np.array(atlas)[:, :, 3]
qa = np.dstack([np.array(q), aa]); black = (aa > 0) & (np.array(atlas)[:, :, :3].max(axis=2) == 0); qa[black, :3] = 0; qa[aa == 0, :3] = 0
atlas = Image.fromarray(qa.astype(np.uint8), "RGBA")
for k, im in parts.items(): parts[k] = atlas.crop((frames[k][0], frames[k][1], frames[k][0] + frames[k][2], frames[k][1] + frames[k][3]))

# ---- assembly (all coordinates in the 64x64 cell, feet on row 63, figure centred on column 32) ----
OVERLAP = {"neck_into_head": 4, "leg_into_shorts": 5, "arm_below_neck": 5, "arm_into_torso": 2}
def layout(view):
    P = {p: parts[f"{view}_{p}"] for p in PARTS}; sz = {p: P[p].size for p in PARTS}
    leg_y = CELL - sz["legA"][1]; torso_y = leg_y + OVERLAP["leg_into_shorts"] - sz["torso"][1]; head_y = torso_y - sz["head"][1] + OVERLAP["neck_into_head"]
    arm_y = torso_y + OVERLAP["arm_below_neck"]; cx = CELL // 2
    pos = {"head": (cx - sz["head"][0] // 2, head_y), "torso": (cx - sz["torso"][0] // 2, torso_y)}
    if view == "side":
        pos["armA"] = (cx - sz["armA"][0] // 2 - 1, arm_y); pos["armB"] = (cx - sz["armB"][0] // 2 + 1, arm_y)
        pos["legA"] = (cx - sz["legA"][0] // 2 - 1, leg_y); pos["legB"] = (cx - sz["legB"][0] // 2 + 1, leg_y)
        order = ["legB", "armB", "torso", "legA", "armA", "head"]
    else:
        tw = sz["torso"][0]; tx = cx - tw // 2
        pos["armA"] = (tx - sz["armA"][0] + OVERLAP["arm_into_torso"], arm_y); pos["armB"] = (tx + tw - OVERLAP["arm_into_torso"], arm_y)
        pos["legA"] = (cx - sz["legA"][0], leg_y); pos["legB"] = (cx, leg_y)
        order = ["legA", "legB", "torso", "armA", "armB", "head"]
    return P, pos, order
def assemble(view, flip=False):
    P, pos, order = layout(view); cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    for p in order: cell.alpha_composite(P[p], pos[p])
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if flip else cell
dirs = {"south": ("front", False), "north": ("back", False), "east": ("side", False), "west": ("side", True)}
sheet = Image.new("RGBA", (CELL * 4, CELL), (0, 0, 0, 0))
for i, (d, (v, f)) in enumerate(dirs.items()): sheet.alpha_composite(assemble(v, f), (i * CELL, 0))
bg = Image.new("RGBA", sheet.size, (90, 150, 90, 255)); bg.alpha_composite(sheet); bg.resize((sheet.width * 4, sheet.height * 4), Image.NEAREST).convert("RGB").save("art-src/human-parts/assembled-4dir.png")
# diagram: every part per view at 6x with its size; red dot = the joint where the part attaches (head: chin/neck, others: top edge)
sp = 6; cw, ch = 36 * sp, 36 * sp + 22
dia = Image.new("RGB", (6 * cw + 10, 3 * ch + 10), (40, 40, 60)); d = ImageDraw.Draw(dia)
for vi, v in enumerate(VIEWS):
    for pi, p in enumerate(PARTS):
        im = parts[f"{v}_{p}"]; big = im.resize((im.width * sp, im.height * sp), Image.NEAREST); ox, oy = 10 + pi * cw, 10 + vi * ch
        cell = Image.new("RGBA", big.size, (255, 0, 255, 255)); cell.alpha_composite(big); dia.paste(cell.convert("RGB"), (ox, oy))
        d.text((ox, oy + big.height + 3), f"{v} {p} {im.width}x{im.height}", fill=(255, 255, 255))
        jx, jy = (im.width // 2, im.height - 2) if p == "head" else (im.width // 2, 1)
        d.ellipse((ox + jx * sp - 4, oy + jy * sp - 4, ox + jx * sp + 4, oy + jy * sp + 4), fill=(255, 40, 40))
dia.save("art-src/human-parts/parts-diagram.png")
# spec table (markdown)
rows = ["| part | front | back | side | joint (red dot) |", "|---|---|---|---|---|"]
joints = {"head": "chin centre -> neck top (neck goes 4 px up into the head)", "torso": "neck top centre; shoulder at y+5; hips = bottom edge (legs go 5 px up into the shorts)",
          "armA": "shoulder = top centre, 5 px below the torso top, 2 px into the torso edge", "armB": "same, mirrored side", "legA": "hip = top centre, 5 px into the shorts", "legB": "same"}
for p in PARTS: rows.append(f"| {p} | {'x'.join(map(str, parts['front_' + p].size))} | {'x'.join(map(str, parts['back_' + p].size))} | {'x'.join(map(str, parts['side_' + p].size))} | {joints[p]} |")
rows += ["", "| view | z-order, bottom to top | placement (x, y of the part's top-left in the 64x64 cell) |", "|---|---|---|"]
for v in VIEWS: rows.append(f"| {v} | {' < '.join(layout(v)[2])} | " + ", ".join(f"{k} {tuple(map(int, vv))}" for k, vv in layout(v)[1].items()) + " |")
open("art-src/human-parts/SPEC.md", "w", encoding="utf8").write("# Human base parts (step 1)\n\nFINAL canvas: 64x64 integer pixels (confirmed), feet on row 63, figure centred on column 32; every part scaled by one factor (" + str(SCALE) + ") from the Gemini sheet; outline pure black 1px except the shoulder and hip ends, which use a dark skin shadow; west = east mirrored.\n\n" + "\n".join(rows) + "\n")
spec = {"cell": CELL, "scale": SCALE, "overlaps": OVERLAP, "frames": frames, "parts": {k: [v.width, v.height] for k, v in parts.items()},
        "layout": {v: {"pos": layout(v)[1], "order": layout(v)[2]} for v in VIEWS}, "directions": {k: {"view": v, "flipX": f} for k, (v, f) in dirs.items()}}
atlas.save(ATLAS); json.dump(spec, open(META, "w"), indent=1)
print("atlas", atlas.size, "colours", len(set(map(tuple, np.array(atlas).reshape(-1, 4)[np.array(atlas)[:, :, 3].reshape(-1) > 0][:, :3].tolist()))))
for v in VIEWS: print(v, {p: parts[f"{v}_{p}"].size for p in PARTS}, layout(v)[1])
