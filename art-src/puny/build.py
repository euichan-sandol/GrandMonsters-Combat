"""Build a 64px-frame combat slot from a Puny Characters sheet (CC0, by Shade, opengameart.org/content/puny-characters).
Source: 768x256, 32px cells, 24 columns x 8 direction rows. Each cell is enlarged 2x (nearest) into a 64px cell.
Our layout: 4 directions (east, west, north, south) x 6 motions (idle2 walk4 attack3 hit2 dodge3 down2), 8 columns.
Usage: python art-src/puny/build.py <Puny-sheet.png> <out.png> [east_row] [colour_map.json]"""
import sys, json
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
EAST = int(sys.argv[3]) if len(sys.argv) > 3 else 6
cmap = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}
im = Image.open(src).convert("RGBA")
for a, b in cmap.items():
    pa = tuple(int(a[i:i + 2], 16) for i in (1, 3, 5)); pb = tuple(int(b[i:i + 2], 16) for i in (1, 3, 5))
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if px[x, y][3] and px[x, y][:3] == pa: px[x, y] = (*pb, 255)
MOTION_COLS = {"idle": [0, 1], "walk": [1, 2, 3, 4], "attack": [5, 6, 8], "hit": [21, 22], "dodge": [2, 3, 1], "down": [22, 23]}
ORDER = ["idle", "walk", "attack", "hit", "dodge", "down"]
# row order in the pack (south-first): 0 S, 1 SE, 2 E?, ... 4 N, 6 side view with the face visible, 7 SW. east uses the visible-face side row.
ROWS = {"east": EAST, "west": EAST, "north": 4, "south": 0}
F = 64; sheet = Image.new("RGBA", (8 * F, 24 * F), (0, 0, 0, 0))
def cell(row, col):
    c = im.crop((col * 32, row * 32, col * 32 + 32, row * 32 + 32)).resize((F, F), Image.NEAREST)
    return c
for di, d in enumerate(["east", "west", "north", "south"]):
    for mi, m in enumerate(ORDER):
        for k, col in enumerate(MOTION_COLS[m]):
            c = cell(ROWS[d], col)
            if d == "west": c = c.transpose(Image.FLIP_LEFT_RIGHT)
            sheet.alpha_composite(c, (k * F, (di * 6 + mi) * F))
sheet.save(out); print("wrote", out, sheet.size)
