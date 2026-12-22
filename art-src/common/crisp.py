"""Crisp pixel-art downscale: no blended colours.
The source is shrunk with a box filter to TWICE the target size, its colours are snapped to a small palette, and every 2x2 block then becomes one pixel:
opaque when at least 2 of the 4 are opaque, pure black when at least 2 are black (outlines and eyes keep their weight), otherwise the most common palette colour.
Result: the same one-colour-per-pixel look and 1px black outlines as hand-drawn dots, instead of soft grey mixes."""
import numpy as np
from PIL import Image
def _box(rgb, alpha, size):
    A = np.asarray(alpha, np.float32)[:, :, None] / 255.0; pm = np.asarray(rgb, np.float32) * A
    ch = [np.array(Image.fromarray(np.dstack([pm, A * 255.0])[:, :, i], "F").resize(size, Image.BOX)) for i in range(4)]
    big = np.dstack(ch); wa = big[:, :, 3:4] / 255.0
    col = np.clip(np.where(wa > 0.02, big[:, :, :3] / np.maximum(wa, 0.02), 0), 0, 255).astype(np.uint8)
    return col, wa[:, :, 0]
def crisp_resize(rgb, alpha, size, colors=12, black_max=64):
    w, h = size; col, wa = _box(rgb, alpha, (w * 2, h * 2)); opaque = wa >= 0.5
    black = opaque & (col.max(axis=2) < black_max)
    pal_src = Image.fromarray(np.where(opaque[:, :, None], col, 0).astype(np.uint8), "RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
    q = np.array(pal_src.convert("RGB"))
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        for x in range(w):
            o = opaque[2 * y:2 * y + 2, 2 * x:2 * x + 2]
            if o.sum() < 2: continue
            if black[2 * y:2 * y + 2, 2 * x:2 * x + 2].sum() >= 2: out[y, x] = (0, 0, 0, 255); continue
            cols = [tuple(q[2 * y + j, 2 * x + i]) for j in (0, 1) for i in (0, 1) if o[j, i] and not black[2 * y + j, 2 * x + i]]
            if not cols: out[y, x] = (0, 0, 0, 255); continue
            best = max(set(cols), key=lambda c: (cols.count(c), -sum(c)))     # most common, darker wins ties
            out[y, x] = (*best, 255)
    # speckle cleanup: a non-black pixel whose four neighbours (3 of 4 or more) share one other colour takes that colour
    ref = out.copy()
    for y in range(h):
        for x in range(w):
            if ref[y, x, 3] == 0 or not ref[y, x, :3].any(): continue
            nb = [tuple(ref[ny, nx, :3]) for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)) if 0 <= ny < h and 0 <= nx < w and ref[ny, nx, 3] and any(ref[ny, nx, :3])]
            if len(nb) >= 3:
                top = max(set(nb), key=nb.count)
                if nb.count(top) >= 3 and top != tuple(ref[y, x, :3]): out[y, x, :3] = top
    return Image.fromarray(out, "RGBA")
