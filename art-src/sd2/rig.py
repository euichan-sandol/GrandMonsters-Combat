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
    steel = op & (rgb.min(axis=2) > 140) & (rgb.max(axis=2) - rgb.min(axis=2) < 45)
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
    weapon = steel | (gold & near_steel & (np.arange(H)[:, None] >= 52))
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
    if view in ("front", "back"):      # the arms are the outer 4 columns of the torso rows (the side and diagonal views keep the arm with the body for now)
        xs = [x for (y, x), p in out.items() if p == "body" and 49 <= y <= TORSO_END]; lo, hi = min(xs), max(xs)
        for (y, x), p in list(out.items()):
            if p == "body" and NECK_END < y <= TORSO_END:
                if x <= lo + 3: out[(y, x)] = "armL"
                elif x >= hi - 3: out[(y, x)] = "armR"
    return out
def split(view):
    a = load(view); part, cx, op, black = classify(a); part = resolve(part, a, op, black, view, cx); layers = {p: np.zeros_like(a) for p in PARTS}
    for (y, x), p in part.items(): layers[p][y, x] = a[y, x]
    return a, layers
def sheets():
    import os; os.makedirs("art-src/sd2/parts", exist_ok=True); S = 4; cw, ch = 40 * S, 46 * S
    sheet = Image.new("RGB", (len(VIEWS) * (cw + 6) + 6 + 60, (len(PARTS) + 1) * (ch + 6) + 6), (50, 50, 80)); d = ImageDraw.Draw(sheet); cells = {}
    for vi, v in enumerate(VIEWS):
        a, layers = split(v); rebuilt = np.zeros_like(a)
        for p in PARTS:
            m = layers[p][:, :, 3] > 0; rebuilt[m] = layers[p][m]; Image.fromarray(layers[p], "RGBA").save(f"art-src/sd2/parts/{v}_{p}.png")
        assert (rebuilt == a).all(), v          # a partition: the parts stack back to the exact original
        cells[v] = Image.fromarray(a, "RGBA")
        for pi, p in enumerate(["whole"] + PARTS):
            im = Image.fromarray(a if p == "whole" else layers[p], "RGBA").crop((12, 18, 52, 64)).resize((cw, ch), Image.NEAREST)
            cell = Image.new("RGBA", (cw, ch), (255, 0, 255, 255)); cell.alpha_composite(im); sheet.paste(cell.convert("RGB"), (66 + vi * (cw + 6), 6 + pi * (ch + 6)))
            if vi == 0: d.text((4, 6 + pi * (ch + 6) + ch // 2), p, fill=(255, 255, 255))
    sheet.save("art-src/sd2/parts-sheet.png")
    # eight directions: five drawn views, three mirrored
    order = [("south", "front", False), ("southeast", "fdiag", False), ("east", "side", False), ("northeast", "bdiag", False), ("north", "back", False), ("northwest", "bdiag", True), ("west", "side", True), ("southwest", "fdiag", True)]
    turn = Image.new("RGBA", (8 * 64, 64), (90, 150, 90, 255))
    for i, (n, v, f) in enumerate(order): c = cells[v].transpose(Image.FLIP_LEFT_RIGHT) if f else cells[v]; turn.alpha_composite(c, (i * 64, 0))
    turn.resize((turn.width * 3, turn.height * 3), Image.NEAREST).convert("RGB").save("art-src/sd2/assembled-8dir.png")
    return cells, order
if __name__ == "__main__":
    sheets(); print("parts ok")
