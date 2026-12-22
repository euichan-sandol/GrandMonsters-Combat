"""Diagonal hair layers drawn ON the real diagonal head sprites. Gemini was given the head sprites (art-src/human-styles/diag-underlay.png) and asked to
add hair; every sprite pixel of its answer is compared with the head sprite under it: pixels that equal the head are dropped, everything else is the hair layer.
Because the head sprite is the underlay, the layer fits the face, ear and chin outline with no offset error. Returns {(style, view): (RGBA image, dx, dy)}
where dx, dy is the position of the layer's top-left relative to the head sprite's top-left."""
import json
import numpy as np
from PIL import Image
def extract(head_sprites, gen_path="art-src/human-styles/diag-hair-on-head-gemini-v1.png"):
    G = np.array(Image.open(gen_path).convert("RGB")).astype(int); S = 14
    sheets = {"fdiag": 0, "bdiag": 1}; styles = ["spiky", "bob", "ponytail"]
    def pos(r, c, w, h): return 40 + c * 490 + (450 - w * S) // 2, 30 + r * 480 + (440 - h * S) // 2
    def cell_color(ux, uy, s, dx, dy):
        gx = int(ux * s + dx); gy = int(uy * s + dy)
        if not (4 <= gx < G.shape[1] - 4 and 4 <= gy < G.shape[0] - 4): return None
        return np.median(G[gy - 3:gy + 4, gx - 3:gx + 4].reshape(-1, 3), axis=0)
    def score(s, dx, dy):
        ok = tot = 0
        for v, r in sheets.items():
            sp = np.array(head_sprites[v]); h, w = sp.shape[:2]
            for c in range(3):
                ox, oy = pos(r, c, w, h)
                for j in range(0, h, 2):
                    for i in range(0, w, 2):
                        if sp[j, i, 3] == 0 or sp[j, i, :3].max() < 60: continue
                        col = cell_color(ox + (i + .5) * S, oy + (j + .5) * S, s, dx, dy)
                        if col is None: continue
                        tot += 1; ok += np.abs(col - sp[j, i, :3]).sum() < 60
        return ok / max(tot, 1)
    best = (0, 1.63, 8, 0)
    for s in (1.62, 1.63, 1.64):
        for dy in range(-6, 7, 2):
            for dx in range(2, 15, 2):
                sc = score(s, dx, dy)
                if sc > best[0]: best = (sc, s, dx, dy)
    _, s, dx, dy = best; print("registration", best)
    out = {}; M = 8
    for v, r in sheets.items():
        sp = np.array(head_sprites[v]); h, w = sp.shape[:2]
        for c, style in enumerate(styles):
            ox, oy = pos(r, c, w, h); W, H = w + 2 * M, h + 2 * M + 4; layer = np.zeros((H, W, 4), np.uint8)
            for j in range(-M, h + M + 4):
                for i in range(-M, w + M):
                    col = cell_color(ox + (i + .5) * S, oy + (j + .5) * S, s, dx, dy)
                    if col is None or (col[0] - col[1] > 60 and col[2] - col[1] > 40): continue                 # magenta background, including blended edge pixels
                    if (ox + (i + .5) * S) * s + dx > 2300 and (oy + (j + .5) * S) * s + dy > 1380: continue  # corner watermark
                    inside = 0 <= i < w and 0 <= j < h and sp[j, i, 3] > 0
                    if inside and np.abs(col - sp[j, i, :3]).sum() < 60: continue                    # same as the head: not hair
                    layer[j + M, i + M] = (*[int(round(x)) for x in col], 255)
            # a lone hair pixel inside the head that is just noise: drop pixels with no hair neighbour
            a = layer[:, :, 3] > 0; p = np.pad(a, 1); nb = sum(p[1 + dy_:1 + dy_ + H, 1 + dx_:1 + dx_ + W] for dy_ in (-1, 0, 1) for dx_ in (-1, 0, 1)) - a
            layer[a & (nb == 0), 3] = 0
            ys, xs = np.where(layer[:, :, 3] > 0); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            out[(style, v)] = (Image.fromarray(layer[y0:y1, x0:x1], "RGBA"), int(x0 - M), int(y0 - M))
    return out
if __name__ == "__main__":
    base = json.load(open("client/src/human-parts.json")); a = Image.open("client/public/assets/external/human-parts.png").convert("RGBA")
    heads = {v: a.crop((f[0], f[1], f[0] + f[2], f[1] + f[3])) for v in ("fdiag", "bdiag") for f in [base["frames"][v + "_head"]]}
    res = extract(heads); sheet = Image.new("RGBA", (6 * 44, 48), (90, 150, 90, 255))
    for k, ((style, v), (im, dx, dy)) in enumerate(res.items()):
        cell = Image.new("RGBA", (44, 48), (0, 0, 0, 0)); hh = heads[v]; cell.alpha_composite(hh, (8, 8)); cell.alpha_composite(im, (8 + dx, 8 + dy)); sheet.alpha_composite(cell, (k * 44, 0))
    sheet.resize((sheet.width * 5, sheet.height * 5), Image.NEAREST).convert("RGB").save("tmp/diag-hair-check.png")
