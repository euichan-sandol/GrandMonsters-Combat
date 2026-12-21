"""Light touch-up after cleanup.py: idle frames 1 and 2 have olive (129,155,54) shade blotches on the head dome.
Recolour those pixels to the main skin tone; ear shade (74,116,22), outline and all other frames stay as they are.
Usage: python patch-idle0.py   (edits sprite-sheet-alpha.png in place and rebuilds previews/idle-clean.gif)"""
from PIL import Image
import json
OLIVE, SKIN = (129, 155, 54), (167, 216, 39)
HEAD_ROWS = range(0, 28)  # rows above the neck in a 48px cell
im = Image.open("sprite-sheet-alpha.png").convert("RGBA"); px = im.load()
ms = json.load(open("manifest.json"))["frame_layout"]["rows"]["idle"]
n = 0
for m in ms:  # both idle cells, so the idle loop does not flicker between a clean and a blotchy head
    for y in HEAD_ROWS:
        for x in range(m["x"], m["x"] + m["w"]):
            if px[x, m["y"] + y][:3] == OLIVE and px[x, m["y"] + y][3]:
                px[x, m["y"] + y] = (*SKIN, 255); n += 1
im.save("sprite-sheet-alpha.png"); print("recoloured", n)
imgs = []
for f in json.load(open("manifest.json"))["frame_layout"]["rows"]["idle"]:
    cell = im.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])); bg = Image.new("RGBA", cell.size, (90, 132, 66, 255)); bg.alpha_composite(cell)
    imgs.append(bg.resize((cell.width * 6, cell.height * 6), Image.NEAREST).convert("RGB"))
imgs[0].save("previews/idle-clean.gif", save_all=True, append_images=imgs[1:], duration=333, loop=0)
