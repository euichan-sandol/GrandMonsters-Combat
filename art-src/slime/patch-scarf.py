"""Touch-up after mob-cleanup.py: the walk and attack rows drew the scarf in tan (217,166,67) instead of the yellow (255,255,83) of
the other rows. Large tan regions (> 14 px) in those two rows become yellow; small tan blobs (hands) stay.
Usage (from art-src/): python slime/patch-scarf.py"""
from PIL import Image
import json
TAN, YEL = (217, 166, 67), (255, 255, 83)
im = Image.open("slime/sprite-sheet-alpha.png").convert("RGBA"); px = im.load()
rows = json.load(open("slime/manifest.json"))["frame_layout"]["rows"]
n = 0
for st in ("walk", "attack"):
    for f in rows[st]:
        x0, y0, w, h = f["x"], f["y"], f["w"], f["h"]; seen = set()
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                if (x, y) in seen or px[x, y][3] == 0 or px[x, y][:3] != TAN: continue
                comp, stack = [], [(x, y)]; seen.add((x, y))
                while stack:
                    cx, cy = stack.pop(); comp.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if x0 <= nx < x0 + w and y0 <= ny < y0 + h and (nx, ny) not in seen and px[nx, ny][3] and px[nx, ny][:3] == TAN:
                            seen.add((nx, ny)); stack.append((nx, ny))
                if len(comp) > 14:
                    for p in comp: px[p] = (*YEL, 255); n += 1
im.save("slime/sprite-sheet-alpha.png"); print("recoloured", n)
