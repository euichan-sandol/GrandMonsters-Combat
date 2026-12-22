"""Step 1 of the modular (paper-doll) human: cuts the Gemini parts sheet (6 parts x 3 views), scales every part by ONE factor to game size,
writes the parts atlas + spec, a labelled parts diagram and the assembled standing base body in four directions.
Parts (columns): head (bald), torso (neck + chest + shorts), arm A, arm B, leg A, leg B. Views (rows): front, back, side (facing right; west = mirrored).
Outputs: client/public/assets/external/human-parts.png, client/src/human-parts.json, art-src/human-parts/{parts-diagram.png,assembled-4dir.png}.
Usage from repo root: python art-src/human-parts/build.py"""
import json
from collections import deque
from PIL import Image, ImageDraw
import numpy as np
SRCS = [("art-src/human-parts/parts-sheet-gemini-v1.png", ["front", "back", "side"]), ("art-src/human-parts/parts-sheet-diag-gemini-v1.png", ["fdiag", "bdiag"])]
ATLAS = "client/public/assets/external/human-parts.png"; META = "client/src/human-parts.json"
PARTS = ["head", "torso", "armA", "armB", "legA", "legB"]; VIEWS = ["front", "back", "side", "fdiag", "bdiag"]
SCALE_HEAD, SCALE_BODY = 0.052, 0.043   # chibi (SD) proportions: a big round head on a short, chubby body; the figure is about 36 px tall in the 64 px cell (the earlier tall version is kept in art-src/human-big)
SCALE = SCALE_BODY
CELL = 64                 # FINAL canvas: 64x64 integer pixels (head about 26, torso 22, legs 20)
def erode(m, n=1):
    for _ in range(n):
        p = np.pad(m, 1); m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m
def extract(src, views, ref=None):
    img = np.array(Image.open(src).convert("RGB")).astype(int)
    fg = ~((img[:, :, 0] - img[:, :, 1] > 70) & (img[:, :, 2] - img[:, :, 1] > 50))
    fg = erode(fg, 2); fg[1380:, 2400:] = False          # blended edge, corner watermark
    h, w = fg.shape; small = fg[::4, ::4]; lab = np.zeros(small.shape, int); n = 0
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
    boxes.sort(key=lambda b: ((b[1] + b[3]) // 2 // 500, b[0])); print(src, len(boxes), "components")
    assert len(boxes) == 6 * len(views), len(boxes)
    out = {}
    for i, box in enumerate(boxes): out[f"{views[i // 6]}_{PARTS[i % 6]}"] = scale_part(img, fg, box, ref[PARTS[i % 6]] if ref else None, PARTS[i % 6])
    return out
def scale_part(img, fg, box, target_h=None, part="torso"):
    x0, y0, x1, y1 = box; rgb = Image.fromarray(img[y0:y1, x0:x1].astype(np.uint8), "RGB"); al = Image.fromarray((fg[y0:y1, x0:x1] * 255).astype(np.uint8), "L")
    bb = al.getbbox(); rgb, al = rgb.crop(bb), al.crop(bb); W, H = rgb.size; sc = (target_h / H) if target_h else (SCALE_HEAD if part == "head" else SCALE_BODY); wx = 1.0 if part == "head" else 1.3   # chubby: the body parts are 30% wider than tall-scaled
    size = (max(1, round(W * sc * wx)), max(1, round(H * sc)))
    A = np.array(al).astype(np.float32)[:, :, None] / 255.0; pm = np.array(rgb).astype(np.float32) * A
    ch = [Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize(size, Image.BOX) for i in range(4)]
    big = np.dstack([np.array(c) for c in ch]); wa = big[:, :, 3:4] / 255.0
    a = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8); m = wa[:, :, 0] >= 0.5
    out = np.dstack([a, (m * 255).astype(np.uint8)]); dark = (out[:, :, 3] > 0) & (out[:, :, :3].max(axis=2) < 110); out[dark, :3] = 0
    # the outer ring of every part (opaque pixels touching transparency) becomes the 1px pure black outline
    op = out[:, :, 3] > 0; pp = np.pad(op, 1); edge = op & ~(pp[:-2, 1:-1] & pp[2:, 1:-1] & pp[1:-1, :-2] & pp[1:-1, 2:]); out[edge, :3] = 0
    return Image.fromarray(out, "RGBA")
parts = {}
parts.update(extract(*SRCS[0]))
# the diagonal sheet was drawn larger: every diagonal part is scaled to the height of the same part in the front view
parts.update(extract(SRCS[1][0], SRCS[1][1], {p: parts[f"front_{p}"].height for p in PARTS}))
# side view back leg: the sheet's copy sits under the corner watermark and was cut short, so it reuses the full side front leg (same 10x20 with the foot)
parts["side_legB"] = parts["side_legA"].copy()
# joints: the outline near the shoulder and hip ends is a dark skin shadow instead of pure black, so limbs do not look cut off
def skin_shadow(im):
    a = np.array(im); op = a[:, :, 3] > 0; non_black = op & (a[:, :, :3].max(axis=2) > 0)
    cols = a[non_black][:, :3]; lum = cols.astype(int).sum(axis=1); order = np.argsort(lum); return tuple(int(v) for v in cols[order[len(order) // 6]])
SHADOW = skin_shadow(parts["front_armA"])
def soften_joint(key, inner):  # inner: "left" / "right" / None, the side that touches the torso
    a = np.array(parts[key]); H, W = a.shape[:2]; black = (a[:, :, 3] > 0) & (a[:, :, :3].max(axis=2) == 0)
    sel = np.zeros_like(black); sel[:2, :] = True                      # top end (pivot)
    if inner == "left": sel[: int(H * 0.6), :1] = True
    if inner == "right": sel[: int(H * 0.6), W - 1:] = True
    a[black & sel, :3] = SHADOW; parts[key] = Image.fromarray(a)
for v in ("front", "back", "fdiag", "bdiag"):
    soften_joint(f"{v}_armA", "right"); soften_joint(f"{v}_armB", "left"); soften_joint(f"{v}_legA", None); soften_joint(f"{v}_legB", None)
for k in ("armA", "armB", "legA", "legB"): soften_joint(f"side_{k}", None)
# torso: the dark brown shoulder blotch (arm-joint mark in the art) becomes the plain skin tone
def clean_torso(key, thresh):
    a = np.array(parts[key]); H, W = a.shape[:2]; op = a[:, :, 3] > 0; rgb = a[:, :, :3].astype(int)
    skin = rgb[op & (rgb.max(axis=2) > 200) & (rgb[:, :, 0] > rgb[:, :, 2] + 25)]; base = tuple(int(v) for v in np.median(skin, axis=0)) if len(skin) else (240, 200, 170)
    lum = rgb.sum(axis=2); blotch = op & (rgb.max(axis=2) > 0) & (lum < thresh) & (rgb[:, :, 0] > rgb[:, :, 2]) & (np.arange(H)[:, None] < int(H * 0.72))
    edge = np.zeros_like(blotch); edge[:, :2] = True; edge[:, W - 2:] = True; edge[:2, :] = True; blotch &= ~edge
    a[blotch, :3] = base; parts[key] = Image.fromarray(a)
clean_torso("side_torso", 520); clean_torso("fdiag_torso", 500); clean_torso("bdiag_torso", 500)
# shared atlas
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
OVERLAP = {"neck_into_head": 3, "leg_into_shorts": 3, "arm_below_neck": 3, "arm_into_torso": 1}
# z-order, bottom to top, per original view (the other three directions are these mirrored left-right)
ORDER = {"front": ["legA", "legB", "torso", "armA", "armB", "head"], "back": ["legA", "legB", "torso", "armA", "armB", "head"],
         "side": ["legB", "armB", "torso", "legA", "armA", "head"],
         "fdiag": ["legA", "legB", "armA", "torso", "armB", "head"], "bdiag": ["legA", "legB", "armB", "torso", "armA", "head"]}
def layout(view):
    P = {p: parts[f"{view}_{p}"] for p in PARTS}; sz = {p: P[p].size for p in PARTS}
    leg_y = CELL - sz["legA"][1]; torso_y = leg_y + OVERLAP["leg_into_shorts"] - sz["torso"][1]; head_y = torso_y - sz["head"][1] + OVERLAP["neck_into_head"]
    arm_y = torso_y + OVERLAP["arm_below_neck"]; cx = CELL // 2; tw = sz["torso"][0]; tx = cx - tw // 2
    pos = {"head": (cx - sz["head"][0] // 2 + (1 if view in ("fdiag", "bdiag") else 0), head_y), "torso": (tx, torso_y)}
    if view == "side":
        pos["armA"] = (cx - sz["armA"][0] // 2 - 1, arm_y); pos["armB"] = (cx - sz["armB"][0] // 2 + 1, arm_y)
        pos["legA"] = (cx - sz["legA"][0] // 2 - 1, leg_y); pos["legB"] = (cx - sz["legB"][0] // 2 + 1, leg_y)
    else:
        pos["armA"] = (tx - sz["armA"][0] + OVERLAP["arm_into_torso"], arm_y); pos["armB"] = (tx + tw - OVERLAP["arm_into_torso"], arm_y)
        gap = 0 if view in ("front", "back") else -2     # three-quarter legs overlap a little
        pos["legA"] = (cx - sz["legA"][0] - gap // 2, leg_y); pos["legB"] = (cx + gap // 2 * -1 - (0 if gap == 0 else 0), leg_y)
    return P, pos, ORDER[view]
def assemble(view, flip=False):
    P, pos, order = layout(view); cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    for p in order: cell.alpha_composite(P[p], pos[p])
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if flip else cell
# 8 directions: 5 drawn, 3 mirrored
DIRS = {"south": ("front", False), "southeast": ("fdiag", False), "east": ("side", False), "northeast": ("bdiag", False), "north": ("back", False),
        "northwest": ("bdiag", True), "west": ("side", True), "southwest": ("fdiag", True)}
sheet = Image.new("RGBA", (CELL * 8, CELL), (0, 0, 0, 0))
for i, (d, (v, f)) in enumerate(DIRS.items()): sheet.alpha_composite(assemble(v, f), (i * CELL, 0))
bg = Image.new("RGBA", sheet.size, (90, 150, 90, 255)); bg.alpha_composite(sheet); bg.resize((sheet.width * 3, sheet.height * 3), Image.NEAREST).convert("RGB").save("art-src/human-parts/assembled-8dir.png")
# diagram: every part per view at 6x with its size; red dot = the joint where the part attaches (head: chin/neck, others: top edge)
def diagram(views, path, sp=6):
    cw, ch = 36 * sp, 36 * sp + 22
    dia = Image.new("RGB", (6 * cw + 10, len(views) * ch + 10), (40, 40, 60)); d = ImageDraw.Draw(dia)
    for vi, v in enumerate(views):
        for pi, p in enumerate(PARTS):
            im = parts[f"{v}_{p}"]; big = im.resize((im.width * sp, im.height * sp), Image.NEAREST); ox, oy = 10 + pi * cw, 10 + vi * ch
            cell = Image.new("RGBA", big.size, (255, 0, 255, 255)); cell.alpha_composite(big); dia.paste(cell.convert("RGB"), (ox, oy))
            d.text((ox, oy + big.height + 3), f"{v} {p} {im.width}x{im.height}", fill=(255, 255, 255))
            jx, jy = (im.width // 2, im.height - 2) if p == "head" else (im.width // 2, 1)
            d.ellipse((ox + jx * sp - 4, oy + jy * sp - 4, ox + jx * sp + 4, oy + jy * sp + 4), fill=(255, 40, 40))
    dia.save(path)
diagram(VIEWS, "art-src/human-parts/parts-diagram.png"); diagram(["fdiag", "bdiag"], "art-src/human-parts/parts-diagram-diagonal.png")
# slot anchors for the nine equipment slots, per ORIGINAL view (mirrored directions use x -> 63 - x)
def anchors(view):
    P, pos, order = layout(view); sz = {p: P[p].size for p in PARTS}; px = lambda p, fx, fy: (pos[p][0] + int(sz[p][0] * fx), pos[p][1] + int(sz[p][1] * fy))
    return {"head (helmet)": px("head", .5, .0), "body (armor)": px("torso", .5, .35), "necklace": px("torso", .5, .12), "gloves/ring (hand A)": px("armA", .5, .92),
            "mainhand (hand B)": px("armB", .5, .92), "offhand (hand A)": px("armA", .5, .92), "boots (feet)": px("legA", .5, .95), "species-only (back/tail)": px("torso", .5, .75)}
rows = ["| part | front | back | side | fdiag (right-down) | bdiag (right-up) | joint (red dot) |", "|---|---|---|---|---|---|---|"]
joints = {"head": "chin centre -> neck top (neck goes 4 px up into the head)", "torso": "neck top centre; shoulders 5 px below the top; hips = bottom edge (legs go 5 px up into the shorts)",
          "armA": "shoulder = top centre, 5 px below the torso top, 2 px into the torso edge", "armB": "same, other side", "legA": "hip = top centre, 5 px into the shorts", "legB": "same"}
for p in PARTS: rows.append(f"| {p} | " + " | ".join("x".join(map(str, parts[f"{v}_{p}"].size)) for v in VIEWS) + f" | {joints[p]} |")
z = ["| direction | drawn from | flip | z-order, bottom to top |", "|---|---|---|---|"] + [f"| {d} | {v} | {'mirrored' if f else '-'} | {' < '.join(ORDER[v])} |" for d, (v, f) in DIRS.items()]
pl = ["| view | " + " | ".join(PARTS) + " |", "|---|" + "---|" * 6] + [f"| {v} | " + " | ".join(str(tuple(map(int, layout(v)[1][p]))) for p in PARTS) + " |" for v in VIEWS]
an = None
slot_names = list(anchors("front").keys()); ah = ["| slot | " + " | ".join(VIEWS) + " |", "|---|" + "---|" * 5] + [f"| {n} | " + " | ".join(str(anchors(v)[n]) for v in VIEWS) + " |" for n in slot_names]
doc = f"""# CHARACTER_RIG_SPEC: master template for all ten species

The human is the master rig. Every species is built from the same six parts, the same 64x64 canvas, the same joints and the same eight directions, so equipment layers, animation code and tools can be shared. Copy this table, redraw the parts for the new species, keep the sizes close and the joints exactly where they are.

## 1. Canvas and conventions
- **Canvas 64x64 integer pixels**, feet on row 63, body centred on column 32. Chibi proportions: head scale {SCALE_HEAD}, body scale {SCALE_BODY} (sheet to game), so the figure is about 36 px tall (1.1x a 32 px tile) with a big round head (head : body about 1.6 heads tall).
- Outline: 1px pure black on the outside of every part. Exception: the shoulder and hip ends of arms and legs use a dark skin shadow instead of black, so limbs read as attached.
- Background of the source sheets: solid #FF00FF magenta, removed by `art-src/human-parts/build.py`. Palette of the base body: 15 colours.
- **Directions: 5 drawn + 3 mirrored = 8.** Drawn: front (south), back (north), side (east), front-diagonal right-down (southeast), back-diagonal right-up (northeast). Mirrored left-right: west, southwest, northwest.

## 2. Part sizes (px, width x height)
{chr(10).join(rows)}

Parts: head (bald, ears and jaw, no neck), torso (neck + chest + plain shorts, the neck extends up into the head), armA / armB, legA / legB (bare feet, tops extend up into the shorts). The side view of legB reuses legA (full 10x20 with the foot).

## 3. Overlaps and joints (the red dots on `parts-diagram.png`)
- Head attaches at the chin centre: the torso's neck goes **{OVERLAP['neck_into_head']} px up into the head** and the head is drawn last, so the join is covered by the chin.
- Arms attach at the top centre, **{OVERLAP['arm_below_neck']} px below the torso top**, and overlap the torso edge by **{OVERLAP['arm_into_torso']} px** (front, back, diagonals); in the side view they sit on the torso centre.
- Legs attach at the top centre and go **{OVERLAP['leg_into_shorts']} px up into the shorts** (torso is drawn after the legs).

## 4. Placement of every part (top-left of the part in the 64x64 cell)
{chr(10).join(pl)}

## 5. Layer order per direction (which arm and leg is in front of or behind the torso)
{chr(10).join(z)}

Front and back: both legs behind the torso, both arms in front of it, head on top. Side: the far leg and far arm are behind the torso, the near leg and near arm in front. Front-diagonal: the far arm (A) is behind the torso, the near arm (B) in front. Back-diagonal: the far arm (B) is behind the torso, the near arm (A) in front. Equipment layers go between these parts and the head: body armor over the torso (below the arms' top ends), the helmet over the head, hand items with the arm they are held by.

## 6. Equipment slot anchors (x, y in the 64x64 cell, original views; mirrored directions use x -> 63 - x)
The nine slots are the game's existing ones: mainhand, offhand, head, body, gloves, boots, necklace, ring, species-only.
{chr(10).join(ah)}

## 7. How to make a new species from this template
1. Generate a parts sheet with the same layout (6 parts x front/back/side and the two diagonals), same scale, magenta background.
2. Run `build.py` with the new sheets; check the sizes against section 2 and the overlaps against section 3.
3. Keep the joints, the z-order table and the anchors. Species that need extra parts (tail, wings, ears) add a layer after `torso` with its own anchor from the species-only row.
"""
open("CHARACTER_RIG_SPEC.md", "w", encoding="utf8").write(doc)
spec = {"cell": CELL, "scale": SCALE_BODY, "scaleHead": SCALE_HEAD, "overlaps": OVERLAP, "frames": frames, "parts": {k: [v.width, v.height] for k, v in parts.items()},
        "layout": {v: {"pos": layout(v)[1], "order": layout(v)[2]} for v in VIEWS}, "directions": {k: {"view": v, "flipX": f} for k, (v, f) in DIRS.items()}}
atlas.save(ATLAS); json.dump(spec, open(META, "w"), indent=1)
print("atlas", atlas.size, "parts", len(parts))
