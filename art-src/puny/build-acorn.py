"""Acorn monster drawn by hand in the Puny style (14-16px source, enlarged 2x into 48px cells). Rows: idle (2), attack (3), hit (2).
The free pack has no acorn, so the figure is drawn here as ASCII pixel art. Usage from repo root: python art-src/puny/build-acorn.py"""
import subprocess, sys
from PIL import Image
PAL = {"K": (0, 0, 0), "g": (96, 170, 72), "G": (60, 120, 50), "C": (176, 120, 64), "c": (140, 92, 48), "d": (96, 60, 30),
       "N": (240, 206, 140), "n": (214, 168, 100), "m": (166, 118, 66), "e": (0, 0, 0), "w": (255, 255, 255), "r": (230, 90, 70)}
BASE = """
.......gg.......
......gGK.......
.......K........
....KKKKKKKK....
...KCCCCccccK...
..KCcccccccddK..
..KcddcddcdddK..
..KKKKKKKKKKKK..
..KnNNNnnnnmmK..
.KnNeewnnewemmK.
.KnNeeenneeemmK.
.KnnnnnnnnnnmmK.
..KnnnnnnnnnmK..
...KnnnnnnnmmK..
....KmmmmmmmK...
.....KKKKKKK....
""".strip("\n").split("\n")
W = max(len(r) for r in BASE)
def norm(rows): return [r.ljust(W, ".")[:W] for r in rows]
def dup(rows, i, n=1): return rows[:i + 1] + [rows[i]] * n + rows[i + 1:]
def drop(rows, i, n=1): return rows[:i] + rows[i + n:]
def squash_eyes(rows):   # happy-closed / flinching eyes: a flat line instead of the round eye
    return [r.replace("eew", "KKK").replace("eee", "KKK").replace("wee", "KKK") if "e" in r else r for r in rows]
def wide(rows):          # one pixel wider body rows (flinch squash)
    out = []
    for r in rows: out.append(r if r.strip(".") == "" or r[0] != "." else r)
    return out
idle1 = norm(BASE)
idle2 = norm(dup(BASE, 11))
atk1 = norm(drop(BASE, 11, 2))            # crouch
atk2 = norm(dup(dup(BASE, 11, 2), 9, 0))   # stretch up, mouth-less but taller
atk3 = idle1
hit1 = norm(squash_eyes(drop(BASE, 11)))
hit2 = idle1
ROWS = [[idle1, idle2], [atk1, atk2, atk3], [hit1, hit2]]
F, S = 48, 2
sheet = Image.new("RGBA", (8 * F, 3 * F), (0, 0, 0, 0))
for r, frames in enumerate(ROWS):
    for c, rows in enumerate(frames):
        im = Image.new("RGBA", (W, len(rows)), (0, 0, 0, 0)); px = im.load()
        for y, line in enumerate(rows):
            for x, ch in enumerate(line):
                if ch in PAL: px[x, y] = (*PAL[ch], 255)
        big = im.resize((W * S, len(rows) * S), Image.NEAREST)
        sheet.alpha_composite(big, (c * F + (F - big.width) // 2, r * F + F - big.height))
out = "client/public/assets/external/acorn-sd.png"; sheet.save(out); print("wrote", out, sheet.size)
