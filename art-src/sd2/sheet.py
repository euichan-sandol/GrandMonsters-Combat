"""Builds the game sheet client/public/assets/external/human-sd.png from the native warrior views: 8 columns x 48 rows of 64px cells =
8 directions (east, west, north, south, southeast, southwest, northeast, northwest) x 6 motions (idle, walk, attack, hit, dodge, down) x up to 4 frames.
Only whole-pixel moves are used (mirroring and 1px shifts); nothing is ever resized. Step 1 keeps the pose static; walk frames bounce by 1px. Motions come in step 3.
Run from the repo root: python art-src/sd2/sheet.py"""
import sys
sys.path.insert(0, "art-src/sd2")
import numpy as np
from PIL import Image
import rig
DIRS8 = {"east": ("side", False), "west": ("side", True), "north": ("back", False), "south": ("front", False),
         "southeast": ("fdiag", False), "southwest": ("fdiag", True), "northeast": ("bdiag", False), "northwest": ("bdiag", True)}
MOTIONS = {"idle": 2, "walk": 4, "attack": 3, "hit": 2, "dodge": 3, "down": 2}
cells, _ = rig.sheets()
sheet = Image.new("RGBA", (8 * 64, len(DIRS8) * len(MOTIONS) * 64), (0, 0, 0, 0))
for di, (d, (view, flip)) in enumerate(DIRS8.items()):
    base = cells[view].transpose(Image.FLIP_LEFT_RIGHT) if flip else cells[view]
    for mi, (m, n) in enumerate(MOTIONS.items()):
        for f in range(n):
            fr = base
            if m == "walk" and f % 2 == 1:          # 1px bounce: the whole figure moves up one pixel
                fr = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); fr.alpha_composite(base, (0, -1))
            sheet.alpha_composite(fr, (f * 64, (di * len(MOTIONS) + mi) * 64))
sheet.save("client/public/assets/external/human-sd.png"); print(sheet.size)
