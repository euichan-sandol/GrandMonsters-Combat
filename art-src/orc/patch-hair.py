"""Touch-up after mob-cleanup.py: orc hair from orange to brown (user request).
Orange (255,152,54) regions > 14 px become brown (143,92,46); small orange specks on the head (cell rows < 30, the cheeks)
become pink (240,150,160); the small belt buckle (lower body) stays orange.
Usage (from art-src/): python orc/patch-hair.py   then rebuild the slot (g1-to-forge-input + sprite-forge-convert)."""
from PIL import Image
import json
ORANGE, BROWN, PINK = (255, 152, 54), (143, 92, 46), (240, 150, 160)
im = Image.open("orc/sprite-sheet-alpha.png").convert("RGBA"); px = im.load()
rows = json.load(open("orc/manifest.json"))["frame_layout"]["rows"]
hair = cheek = 0
for st, frames in rows.items():
    for f in frames:
        x0, y0, w, h = f["x"], f["y"], f["w"], f["h"]; seen = set()
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                if (x, y) in seen or px[x, y][3] == 0 or px[x, y][:3] != ORANGE: continue
                comp, stack = [], [(x, y)]; seen.add((x, y))
                while stack:
                    cx, cy = stack.pop(); comp.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if x0 <= nx < x0 + w and y0 <= ny < y0 + h and (nx, ny) not in seen and px[nx, ny][3] and px[nx, ny][:3] == ORANGE:
                            seen.add((nx, ny)); stack.append((nx, ny))
                if len(comp) > 14:
                    for p in comp: px[p] = (*BROWN, 255); hair += 1
                elif min(p[1] for p in comp) - y0 < 30:
                    for p in comp: px[p] = (*PINK, 255); cheek += 1
im.save("orc/sprite-sheet-alpha.png"); print("hair px", hair, "cheek px", cheek)
