"""Recovers the native pixel grid of an AI pixel-art image that was drawn with chunky, uniform pixels and then enlarged: finds the pixel size and offset that
make every block as uniform as possible, then reads ONE colour per block (median of the block centre). No resampling, no blending: the result is the sprite at its native resolution.
Usage: python art-src/sd2/gridsample.py in.png out.png   (prints the detected pixel size)"""
import sys
import numpy as np
from PIL import Image
def detect(img, lo=6, hi=40, step=0.25):
    a = np.asarray(img.convert("RGB")).astype(np.int16); H, W = a.shape[:2]
    best = None
    gx = np.abs(np.diff(a, axis=1)).sum(axis=2).sum(axis=0).astype(np.float64); gy = np.abs(np.diff(a, axis=0)).sum(axis=2).sum(axis=1).astype(np.float64)   # edge energy per column / row
    def score(g, p, off):
        pos = np.arange(off, len(g), p); idx = np.clip(np.round(pos).astype(int) - 1, 0, len(g) - 1); return g[idx].sum() / (len(idx) ** 0.5)
    out = []
    for g in (gx, gy):
        bs = (0, 0, 0)
        for p in np.arange(lo, hi, step):
            for off in np.arange(0, p, 0.5):
                s = score(g, p, off) / g.sum()
                if s > bs[0]: bs = (s, p, off)
        out.append(bs)
    return out
def detect_square(img, lo=12, hi=32, step=0.1):
    """One pixel size for both axes (the generated sprites use square pixels): the size and offsets where edges line up best."""
    a = np.asarray(img.convert("RGB")).astype(np.int16)
    gx = np.abs(np.diff(a, axis=1)).sum(axis=2).sum(axis=0).astype(np.float64); gy = np.abs(np.diff(a, axis=0)).sum(axis=2).sum(axis=1).astype(np.float64)
    def best_off(g, p):
        bs = (-1, 0)
        for off in np.arange(0, p, 0.5):
            idx = np.clip(np.round(np.arange(off, len(g), p)).astype(int) - 1, 0, len(g) - 1); sc = g[idx].mean()
            if sc > bs[0]: bs = (sc, off)
        return bs
    best = (-1, 0, 0, 0)
    for p in np.arange(lo, hi, step):
        sx, ox = best_off(gx, p); sy, oy = best_off(gy, p); sc = sx / gx.mean() + sy / gy.mean()
        if sc > best[0]: best = (sc, p, ox, oy)
    return best
def sample(img, px, py, ox, oy):
    a = np.asarray(img.convert("RGB")); H, W = a.shape[:2]; nx = int((W - ox) // px); ny = int((H - oy) // py); out = np.zeros((ny, nx, 3), np.uint8)
    for j in range(ny):
        for i in range(nx):
            x0 = int(ox + i * px + px * 0.3); x1 = int(ox + (i + 1) * px - px * 0.3); y0 = int(oy + j * py + py * 0.3); y1 = int(oy + (j + 1) * py - py * 0.3)
            blk = a[y0:max(y1, y0 + 1), x0:max(x1, x0 + 1)].reshape(-1, 3); out[j, i] = np.median(blk, axis=0)
    return Image.fromarray(out, "RGB")
if __name__ == "__main__":
    im = Image.open(sys.argv[1]); (sx, px, ox), (sy, py, oy) = detect(im); print("pixel size", px, py, "offset", ox, oy, "score", sx, sy)
    sample(im, px, py, ox, oy).save(sys.argv[2])
