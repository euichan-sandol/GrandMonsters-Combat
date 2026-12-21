"""Touch-up after mob-cleanup.py human-s: the dodge/down rows drew orange (the buckle colour) highlights on the hair.
Orange pixels in the upper part of each frame (hair/head, before the belt) become the hair mid brown. Run from the repo root."""
from PIL import Image
import json
ORANGE, BROWN = (238, 163, 58), (140, 107, 83)
im = Image.open("art-src/human-s/sprite-sheet-alpha.png").convert("RGBA"); px = im.load()
rows = json.load(open("art-src/human-s/manifest.json"))["frame_layout"]["rows"]; n = 0
for st, frames in rows.items():
    for f in frames:
        ys = [y for y in range(f["y"], f["y"] + f["h"]) for x in range(f["x"], f["x"] + f["w"]) if px[x, y][3]]
        top = min(ys); limit = top + (20 if st != "down" else 18)
        for y in range(f["y"], min(f["y"] + f["h"], limit)):
            for x in range(f["x"], f["x"] + f["w"]):
                if px[x, y][3] and px[x, y][:3] == ORANGE: px[x, y] = (*BROWN, 255); n += 1
im.save("art-src/human-s/sprite-sheet-alpha.png"); print("recoloured", n)
