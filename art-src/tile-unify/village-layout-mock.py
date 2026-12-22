"""GM-08 layout mock for Zone 1 with the new 32x32 modular pieces and the 64x64 human: central plaza + hall, south-west smithy, south-east farm and barn, north expedition entrance.
Run from the repo root after village-sheet.py and scale-test.py's dependencies: python art-src/tile-unify/village-layout-mock.py"""
import json, random, importlib.util
from PIL import Image, ImageDraw
spec = importlib.util.spec_from_file_location("st", "art-src/tile-unify/scale-test.py"); 
meta = json.load(open("client/src/village-tiles-v2.json")); img = Image.open("client/public/assets/external/village-tiles-v2.png").convert("RGBA")
T = {k: img.crop((v[0], v[1], v[0] + v[2], v[1] + v[3])) for k, v in meta["frames"].items()}
base = json.load(open("client/src/human-parts.json")); st = json.load(open("client/src/human-styles.json"))
parts = Image.open("client/public/assets/external/human-parts.png").convert("RGBA"); sty = Image.open("client/public/assets/external/human-styles.png").convert("RGBA")
crop = lambda im, fr: im.crop((fr[0], fr[1], fr[0] + fr[2], fr[1] + fr[3]))
def human(direction, hair, outfit):
    d = base["directions"][direction]; view = d["view"]; cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); lay = base["layout"][view]
    for m in st["markers"][view]:
        if m == "HAIR": n, x, y = st["hair"][hair][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        elif m in ("OUTFIT", "WEAPON"): n, x, y = st["outfit" if m == "OUTFIT" else "weapon"][outfit][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        else: cell.alpha_composite(crop(parts, base["frames"][f"{view}_{m}"]), tuple(lay["pos"][m]))
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if d["flipX"] else cell
rnd = random.Random(7); TW, TH = 20, 12; scene = Image.new("RGBA", (TW * 32, TH * 32))
grass = [T[k] for k in ("common_01", "common_02", "common_11", "common_12") if k in T]
for y in range(TH):
    for x in range(TW): scene.alpha_composite(rnd.choice(grass), (x * 32, y * 32))
put = lambda k, tx, ty, dx=0, dy=0: scene.alpha_composite(T[k], (tx * 32 + dx, ty * 32 + dy))
for ty in range(4, 12): put("gate_06", 9, ty) if "gate_06" in T else None                   # dirt road from the north entrance down to the plaza
for tx in range(6, 14, 2):
    for ty in (6, 8): put("plaza_01" if (tx + ty) % 4 == 0 else "plaza_18", tx, ty)           # central plaza, 2x2-tile blocks
put("plaza_27", 9, 7, -16, -8)                                                               # well
for r, row in enumerate((("plaza_05", "plaza_08", "plaza_06", "plaza_09", "plaza_07"), ("plaza_13", "plaza_14", "plaza_15", "plaza_16", "plaza_17"), ("plaza_22", "plaza_23", "plaza_24", "plaza_25", "plaza_26"), ("plaza_28", "plaza_29", "plaza_30", "plaza_31", "plaza_32"))):
    for c, k in enumerate(row): put(k, 7 + c, 2 + r)                                         # village hall (5x4 tiles)
put("gate_01", 11, -1, 40, 0) if False else None
scene.alpha_composite(T["gate_01"].resize((T["gate_01"].width * 2 // 3, T["gate_01"].height * 2 // 3), Image.NEAREST), (7 * 32, 0))   # north expedition entrance behind the hall
for c, k in enumerate(("smithy_01", "smithy_02", "smithy_03")): put(k, 1 + c, 7)
for c, k in enumerate(("smithy_05", "smithy_06", "smithy_07")): put(k, 1 + c, 8)           # smithy (south-west)
put("smithy_08", 0, 9, 4, 0); put("smithy_04", 4, 7, 4, -4); put("smithy_09", 3, 10); put("smithy_11", 1, 10, 4, 4)
for tx, k in ((14, "farm_01"), (15, "farm_02"), (16, "farm_03"), (17, "farm_04")): put(k, tx, 9); put(k, tx, 10)       # farm plots (south-east)
put("farm_09", 18, 7, 0, 8); put("farm_16", 14, 7, 0, 8); put("farm_14", 15, 6, 0, 12)
for tx, k in ((17, "farm_08"),): put(k, 17, 5, 0, 20) if False else None
h1 = human("south", "bob", "sword"); h2 = human("southeast", "spiky", "staff"); h3 = human("southwest", "ponytail", "bow")
for hm, cx, fy in ((h1, 304, 330), (h2, 250, 300), (h3, 420, 312)):
    sh = Image.new("RGBA", scene.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse((cx - 11, fy - 4, cx + 11, fy + 3), fill=(0, 0, 0, 95)); scene.alpha_composite(sh); scene.alpha_composite(hm, (cx - 32, fy - 63))
scene.resize((scene.width * 2, scene.height * 2), Image.NEAREST).convert("RGB").save("art-src/tile-unify/village-layout-mock.png"); print("ok")
