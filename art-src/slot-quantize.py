"""Reduce a finished slot sheet to at most N opaque colours plus pure black (global palette, alpha untouched).
Usage: python art-src/slot-quantize.py <slot.png> [N=15]"""
import sys
from PIL import Image
import numpy as np
p = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 15
a = np.array(Image.open(p).convert("RGBA")); m = (a[..., 3] > 0) & (a[..., :3].sum(axis=2) > 0)
colours = a[m][:, :3]; uniq, counts = np.unique(colours, axis=0, return_counts=True)
if len(uniq) > n:
    strip = Image.fromarray(np.repeat(uniq, np.maximum(1, np.minimum(counts, 400)), axis=0).reshape(1, -1, 3).astype(np.uint8), "RGB")
    q = strip.quantize(colors=n, method=Image.MEDIANCUT, dither=Image.NONE)
    pal = np.array(q.getpalette()[:n * 3]).reshape(n, 3)
    idx = ((uniq[:, None, :].astype(int) - pal[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
    lut = {tuple(u): tuple(pal[i]) for u, i in zip(uniq, idx)}
    ys, xs = np.where(m)
    for y, x in zip(ys, xs): a[y, x, :3] = lut[tuple(a[y, x, :3])]
Image.fromarray(a, "RGBA").save(p); print("colours now", len({tuple(c) for c in a[(a[..., 3] > 0)][:, :3]}))
