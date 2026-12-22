"""Step 1 rig of the new SD human: splits every native warrior view (64x64 cell, art-src/sd2/warrior/*.png) into parts WITHOUT touching a single pixel's colour or position:
a partition, so stacking the parts reproduces the original exactly. Parts: head (face/skin), hair (hair + headband), body (scarf + torso + clothes), armL / armR (front, back and diagonal views;
in the side view the arm stays with the body), legs (legs + boots), weapon (sword).
Zones (rows): head 22..44, scarf/neck 45..47, torso 48..57, legs 58..63. Arms: torso-zone pixels outside the central columns.
Outputs art-src/sd2/parts/{view}_{part}.png, parts-sheet.png (labelled overview) and assembled-8dir.png."""
import numpy as np
from PIL import Image, ImageDraw
VIEWS = ["front", "back", "side", "fdiag", "bdiag"]; PARTS = ["legs", "body", "armL", "armR", "head", "hair", "weapon"]
HEAD_END, NECK_END, TORSO_END = 44, 47, 57
def load(v): return np.array(Image.open(f"art-src/sd2/warrior/{v}.png").convert("RGBA"))
def classify(a):
    """returns {(y, x): part} for every opaque pixel"""
    H, W = a.shape[:2]; op = a[:, :, 3] > 0; rgb = a[:, :, :3].astype(int); r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    black = op & (rgb.max(axis=2) < 50)
    steel = op & (rgb.min(axis=2) > 105) & (rgb.max(axis=2) - rgb.min(axis=2) < 40)
    gold = op & (r > 190) & (g > 110) & (b < 90) & (r - b > 120)
    skin = op & (r > 190) & (g > 140) & (b > 100) & (r - b < 120) & ~steel
    red = op & (r > 140) & (g < 80) & (b < 80)
    ys, xs = np.where(steel)
    near_steel = np.zeros_like(op)
    for y, x in zip(ys, xs): near_steel[max(0, y - 3):y + 4, max(0, x - 3):x + 4] = True
    cols0 = np.where(op.any(axis=0))[0]; cxm = (cols0.min() + cols0.max()) / 2
    away = (np.arange(H)[:, None] >= 50) | (np.abs(np.arange(W)[None, :] - cxm) >= 9)    # eye glints are white too: steel only below the chest or well off the body axis
    steel &= away
    ys, xs = np.where(steel); near_steel = np.zeros_like(op)
    for y, x in zip(ys, xs): near_steel[max(0, y - 3):y + 4, max(0, x - 3):x + 4] = True
    weapon = steel | (gold & near_steel & (np.arange(H)[:, None] >= 49))
    part = {}
    cols = np.where(op.any(axis=0))[0]; cx = int(round((cols.min() + cols.max()) / 2))
    for y in range(H):
        for x in range(W):
            if not op[y, x]: continue
            if weapon[y, x]: part[(y, x)] = "weapon"; continue
            if y <= HEAD_END:
                hair = (not skin[y, x]) and not black[y, x] and (red[y, x] or (r[y, x] > g[y, x] > b[y, x] and r[y, x] < 235))
                part[(y, x)] = "hair" if hair else "head" if not black[y, x] else "?"
            elif y <= NECK_END: part[(y, x)] = "body" if not black[y, x] else "?"
            elif y <= TORSO_END:
                if black[y, x]: part[(y, x)] = "?"
                else: part[(y, x)] = "body"
            else: part[(y, x)] = "legs" if not black[y, x] else "?"
    return part, cx, op, black
def resolve(part, a, op, black, view, cx):
    """black outline pixels join the part most of their non-black neighbours belong to (sword outline stays with the sword)"""
    H, W = op.shape; out = dict(part)
    for (y, x), p in part.items():
        if p != "?": continue
        votes = {}
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                q = part.get((y + dy, x + dx))
                if q and q != "?": votes[q] = votes.get(q, 0) + 1
        zone = "hair" if y <= HEAD_END - 6 else "head" if y <= HEAD_END else "body" if y <= TORSO_END else "legs"
        if "weapon" in votes and votes["weapon"] >= max(votes.values()) and (len(votes) == 1 or votes["weapon"] >= 3): out[(y, x)] = "weapon"
        elif votes: out[(y, x)] = max(votes, key=lambda k: (votes[k], k == zone))
        else: out[(y, x)] = zone
    # arms: body pixels of the torso rows outside the central columns (front, back and the diagonal views)
    ARM_RECTS = {"side": {"armR": (26, 46, 31, 56)}, "fdiag": {"armL": (22, 46, 29, 56), "armR": (36, 46, 42, 56)}, "bdiag": {"armR": (32, 45, 42, 56), "armL": (23, 48, 27, 55)}}   # x0, y0, x1, y1 per arm, read off the native sprites
    for arm, (x0, y0, x1, y1) in ARM_RECTS.get(view, {}).items():
        for (y, x), p in list(out.items()):
            if p == "body" and x0 <= x <= x1 and y0 <= y <= y1: out[(y, x)] = arm
    if view in ("front", "back"):      # the arms are the outer 4 columns of the torso rows (the side and diagonal views keep the arm with the body for now)
        xs = [x for (y, x), p in out.items() if p == "body" and 49 <= y <= TORSO_END]; lo, hi = min(xs), max(xs)
        for (y, x), p in list(out.items()):
            if p == "body" and NECK_END < y <= TORSO_END:
                if x <= lo + 3: out[(y, x)] = "armL"
                elif x >= hi - 3: out[(y, x)] = "armR"
    return out
def _nearest(color_mask, rgba, y, x, avoid_black=True, rmax=6):
    """colour of the nearest pixel (Chebyshev rings, same row first) inside color_mask; copied exactly, never blended"""
    H, W = color_mask.shape
    for r in range(1, rmax + 1):
        cand = []
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                if max(abs(dy), abs(dx)) != r: continue
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and color_mask[yy, xx] and not (avoid_black and rgba[yy, xx, :3].max() < 50): cand.append((abs(dy) * 2 + abs(dx), dy, dx))
        if cand:
            _, dy, dx = min(cand); return rgba[y + dy, x + dx].copy()
    return None
_SKIN = {}
def fill(view, a, layers):
    """Turns the visible-only cut into independent parts: every part is completed under whatever covered it in the whole sprite (pixels are copied from the part itself; the head gets a skin
    skull with a 1px black outline, the body is closed under the arms and the sword, the arms are closed inside their own shape, the legs reach 2px up under the body)."""
    H, W = a.shape[:2]; whole_op = a[:, :, 3] > 0; out = {k: v.copy() for k, v in layers.items()}
    # --- head: skin skull under the hair, outline included
    F = layers["head"][:, :, 3] > 0; Hh = layers["hair"][:, :, 3] > 0; rgb = a[:, :, :3].astype(int)
    red = (rgb[:, :, 0] > 140) & (rgb[:, :, 1] < 80) & (rgb[:, :, 2] < 80)
    skin_cols = [tuple(layers["head"][y, x, :3]) for y, x in zip(*np.where(F)) if layers["head"][y, x, :3].min() > 140]
    if skin_cols: _SKIN["c"] = max(set(skin_cols), key=skin_cols.count)
    if _SKIN.get("c") and (Hh.any() or F.any()):
        skin = _SKIN["c"]
        ys, xs = np.where(Hh | F); top = ys.min() + 4; chin = np.where(F)[0].max() if F.any() else HEAD_END
        body_rows = (np.arange(H)[:, None] >= 30) & (np.arange(H)[:, None] <= chin)
        core = (Hh & ~red | F) & body_rows; cx_ = np.where(core.any(axis=0))[0]; x0, x1 = cx_.min() + 1, cx_.max() - 1
        ecx, ecy, rx, ry = (x0 + x1) / 2, (top + chin) / 2, (x1 - x0 + 1) / 2, (chin - top + 1) / 2
        U = F.copy()
        for y in range(H):
            for x in range(W):
                if ((x - ecx) / rx) ** 2 + ((y - ecy) / ry) ** 2 <= 1.0 and whole_op[y, x] and not F[y, x]: out["head"][y, x] = (*skin, 255); U[y, x] = True
        pu = np.pad(U, 1)
        edge = U & ~(pu[:-2, 1:-1] & pu[2:, 1:-1] & pu[1:-1, :-2] & pu[1:-1, 2:])
        for y, x in zip(*np.where(edge)):
            if not F[y, x] and whole_op[y, x]: out["head"][y, x] = (0, 0, 0, 255)
    # --- body: close the holes left by the arms and the sword (silhouette of body + arms + sword in the torso rows)
    Bm = layers["body"][:, :, 3] > 0
    for y in range(45, 58):
        occ = [x for x in range(W) if any(layers[k][y, x, 3] > 0 for k in ("body", "armL", "armR", "weapon"))]
        if not occ: continue
        for x in range(min(occ), max(occ) + 1):
            if not Bm[y, x] and whole_op[y, x] and (layers["armL"][y, x, 3] or layers["armR"][y, x, 3] or layers["weapon"][y, x, 3]):   # only under what covered the body
                c = _nearest(Bm, layers["body"], y, x)
                if c is not None: out["body"][y, x] = c
    # --- arms: close gaps inside each arm's own shape, row by row
    for arm in ("armL", "armR"):
        Am = layers[arm][:, :, 3] > 0
        for y in range(H):
            xs = np.where(Am[y])[0]
            if len(xs) < 2: continue
            for x in range(xs.min(), xs.max() + 1):
                if not Am[y, x] and whole_op[y, x] and (layers["weapon"][y, x, 3] or layers["body"][y, x, 3]):
                    c = _nearest(Am, layers[arm], y, x, rmax=3)
                    if c is not None: out[arm][y, x] = c
    # --- side view: the far arm is hidden behind the torso, so it is an exact copy of the near arm placed behind the body (invisible at rest, visible when the arms swing apart)
    if view == "side": out["armL"] = out["armR"].copy()
    # --- legs: reach two pixels up under the body (copies of the first leg row)
    Lm = layers["legs"][:, :, 3] > 0
    if Lm.any():
        top = np.where(Lm.any(axis=1))[0].min()
        for k in (1, 2):
            for x in np.where(Lm[top])[0]: out["legs"][top - k, x] = layers["legs"][top, x]
    return out
def split(view):
    a = load(view); part, cx, op, black = classify(a); part = resolve(part, a, op, black, view, cx); layers = {p: np.zeros_like(a) for p in PARTS}
    for (y, x), p in part.items(): layers[p][y, x] = a[y, x]
    return a, fill(view, a, layers), layers
def stack(layers, order=("legs", "body", "armL", "armR", "head", "hair", "weapon"), shift=None, skip=(), view=None):
    if view == "side": order = ("legs", "armL", "body", "armR", "head", "hair", "weapon")        # the far arm is behind the torso in the side view
    out = np.zeros_like(layers["body"]); shift = shift or {}
    for p in order:
        if p in skip: continue
        dx, dy = shift.get(p, (0, 0)); m = layers[p][:, :, 3] > 0; ys, xs = np.where(m)
        for y, x in zip(ys, xs):
            yy, xx = y + dy, x + dx
            if 0 <= yy < out.shape[0] and 0 <= xx < out.shape[1]: out[yy, xx] = layers[p][y, x]
    return out
def sheets():
    import os; os.makedirs("art-src/sd2/parts", exist_ok=True); S = 4; cw, ch = 40 * S, 46 * S
    sheet = Image.new("RGB", (len(VIEWS) * (cw + 6) + 6 + 60, (len(PARTS) + 1) * (ch + 6) + 6), (50, 50, 80)); d = ImageDraw.Draw(sheet); cells = {}
    verify_rows = ["whole", "parts stacked", "difference", "base body (no hair, arms, sword)", "parts moved apart", "other hair + outfit (colour swap)"]
    verify = Image.new("RGB", (len(VIEWS) * (cw + 6) + 6 + 150, len(verify_rows) * (ch + 6) + 6), (50, 50, 80)); vd = ImageDraw.Draw(verify)
    crop = lambda arr: Image.fromarray(arr, "RGBA").crop((12, 18, 52, 64)).resize((cw, ch), Image.NEAREST)
    magenta = lambda im: (lambda c: (c.alpha_composite(im), c)[1])(Image.new("RGBA", im.size, (255, 0, 255, 255)))
    for vi, v in enumerate(VIEWS):
        a, layers, raw = split(v)
        for p in PARTS: Image.fromarray(layers[p], "RGBA").save(f"art-src/sd2/parts/{v}_{p}.png")
        re = stack(layers, view=v); diff = np.zeros_like(a); same = (re == a).all(axis=2); diff[~same] = (255, 255, 0, 255)
        ys, xs = np.where(~same)
        assert all(a[y, x, 3] == 0 and y in (55, 56, 57) for y, x in zip(ys, xs)), (v, list(zip(ys, xs))[:6])    # only the legs' 2px reach under the body may differ from the whole sprite
        cells[v] = Image.fromarray(a, "RGBA")
        for pi, p in enumerate(["whole"] + PARTS):
            im = crop(a if p == "whole" else layers[p]); sheet.paste(magenta(im).convert("RGB"), (66 + vi * (cw + 6), 6 + pi * (ch + 6)))
            if vi == 0: d.text((4, 6 + pi * (ch + 6) + ch // 2), p, fill=(255, 255, 255))
        base = stack(layers, skip=("hair", "armL", "armR", "weapon"), view=v); moved = stack(layers, view=v, shift={"armL": (-2, 0), "armR": (2, 0), "head": (0, -2), "legs": (0, 1), "weapon": (2, 1)})
        def recolor(layer, f):
            o = layer.copy(); m = (o[:, :, 3] > 0) & (o[:, :, :3].max(axis=2) > 50)
            o[m, :3] = np.clip(f(o[m, :3].astype(float)), 0, 255).astype(np.uint8); return o
        swapped = dict(layers); swapped["hair"] = recolor(layers["hair"], lambda c: np.stack([c[:, 0] * 1.25, c[:, 1] * 1.55, c[:, 2] * 0.8], axis=1))
        for k in ("body", "armL", "armR", "legs"): swapped[k] = recolor(layers[k], lambda c: c[:, ::-1])
        swapped["weapon"] = np.zeros_like(layers["weapon"]); other = stack(swapped, view=v)
        for ri, arr in enumerate([a, re, diff, base, moved, other]):
            im = crop(arr); verify.paste(magenta(im).convert("RGB"), (150 + vi * (cw + 6), 6 + ri * (ch + 6)))
            if vi == 0: vd.text((4, 6 + ri * (ch + 6) + ch // 2), verify_rows[ri], fill=(255, 255, 255))
    sheet.save("art-src/sd2/parts-sheet.png"); verify.save("art-src/sd2/parts-verify.png")
    # eight directions: five drawn views, three mirrored
    order = [("south", "front", False), ("southeast", "fdiag", False), ("east", "side", False), ("northeast", "bdiag", False), ("north", "back", False), ("northwest", "bdiag", True), ("west", "side", True), ("southwest", "fdiag", True)]
    turn = Image.new("RGBA", (8 * 64, 64), (90, 150, 90, 255))
    for i, (n, v, f) in enumerate(order): c = cells[v].transpose(Image.FLIP_LEFT_RIGHT) if f else cells[v]; turn.alpha_composite(c, (i * 64, 0))
    turn.resize((turn.width * 3, turn.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/assembled-8dir.png")
    return cells, order
if __name__ == "__main__":
    sheets(); print("parts ok")
