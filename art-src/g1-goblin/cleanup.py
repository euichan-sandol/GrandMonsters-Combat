"""G1 cleanup: binary alpha + <=16 colours (15 + outline) for the extracted sheet. Deterministic.
Usage: python cleanup.py  (reads run/goblin/sprite-sheet-alpha.png, writes sprite-sheet-alpha.png, previews/*-clean.gif)"""
import json
from PIL import Image
SRC = "run/goblin/sprite-sheet-alpha.png"
im = Image.open(SRC).convert("RGBA")
w, h = im.size
px = im.load()
opaque = [(x, y) for y in range(h) for x in range(w) if px[x, y][3] >= 128]
dark = {p for p in opaque if sum(px[p][:3]) / 3 < 62}          # outline and deepest shade -> pure black
light = [p for p in opaque if p not in dark]
strip = Image.new("RGB", (len(light), 1))
strip.putdata([px[p][:3] for p in light])
q = strip.quantize(colors=15, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE).convert("RGB")
out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
o = out.load()
for p in dark:
    o[p] = (0, 0, 0, 255)
for p, c in zip(light, q.get_flattened_data()):
    o[p] = (*c, 255)
out.save("sprite-sheet-alpha.png")
cols = {o[x, y][:3] for y in range(h) for x in range(w) if o[x, y][3]}
print("colours incl. outline:", len(cols))
m = json.load(open("run/goblin/manifest.json"))
json.dump(m, open("manifest.json", "w"), indent=2)
GREEN = (90, 132, 66, 255)
import os
os.makedirs("previews", exist_ok=True)
fps = {"idle": 4, "walk": 8, "attack": 8, "hit": 6, "down": 6}
for st, frames in m["frame_layout"]["rows"].items():
    imgs = []
    for f in frames:
        cell = out.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
        bg = Image.new("RGBA", cell.size, GREEN); bg.alpha_composite(cell)
        imgs.append(bg.resize((cell.width * 6, cell.height * 6), Image.NEAREST).convert("RGB"))
    imgs[0].save(f"previews/{st}-clean.gif", save_all=True, append_images=imgs[1:], duration=int(1000 / fps[st]), loop=0)
