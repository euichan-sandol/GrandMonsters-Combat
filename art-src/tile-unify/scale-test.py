"""In-game proportion test: the 64x64 human (modular base + hair + outfit) standing on the zone 3 dungeon and zone 2 forest tilesets (32x32 tiles),
with a foot shadow, a raid telegraph (red hatch + arrow) and the auto-hunt range (teal dashed circle) to check readability.
Run from the repo root: python art-src/tile-unify/scale-test.py"""
import json, math, random
from PIL import Image, ImageDraw
base = json.load(open("client/src/human-parts.json")); st = json.load(open("client/src/human-styles.json"))
parts = Image.open("client/public/assets/external/human-parts.png").convert("RGBA"); sty = Image.open("client/public/assets/external/human-styles.png").convert("RGBA")
def crop(img, fr): return img.crop((fr[0], fr[1], fr[0] + fr[2], fr[1] + fr[3]))
def human(direction="south", hair="bob", outfit="sword", helm=False):
    d = base["directions"][direction]; view = d["view"]; cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); lay = base["layout"][view]
    for m in st["markers"][view]:
        if m == "HAIR":
            if helm: n, x, y = st["helm"][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
            elif hair != "none": n, x, y = st["hair"][hair][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        elif m in ("OUTFIT", "WEAPON"):
            if outfit != "none": n, x, y = st["outfit" if m == "OUTFIT" else "weapon"][outfit][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        else: cell.alpha_composite(crop(parts, base["frames"][f"{view}_{m}"]), tuple(lay["pos"][m]))
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if d["flipX"] else cell
def atlas(name):
    meta = json.load(open(f"client/src/{name}.json")); img = Image.open(f"client/public/assets/external/{meta['file']}").convert("RGBA")
    return {k: crop(img, v) for k, v in meta["frames"].items()}
def put_human(scene, h, cx, feet_y, shadow=True):
    if shadow:
        sh = Image.new("RGBA", scene.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse((cx - 11, feet_y - 4, cx + 11, feet_y + 3), fill=(0, 0, 0, 95)); scene.alpha_composite(sh)
    scene.alpha_composite(h, (cx - 32, feet_y - 63))
def telegraph(scene, box, arrow):
    ov = Image.new("RGBA", scene.size, (0, 0, 0, 0)); x0, y0, x1, y1 = box
    hatch = Image.new("RGBA", (x1 - x0 + 1, y1 - y0 + 1), (220, 40, 40, 70)); hd = ImageDraw.Draw(hatch)
    for k in range(-(y1 - y0), x1 - x0, 8): hd.line((k, y1 - y0, k + (y1 - y0), 0), fill=(255, 90, 70, 190), width=1)   # hatch lines stay inside the box
    ov.alpha_composite(hatch, (x0, y0)); d = ImageDraw.Draw(ov); d.rectangle(box, outline=(255, 70, 60, 230))
    ax, ay, bx, by = arrow; d.line((ax, ay, bx, by), fill=(255, 235, 120, 255), width=2); ang = math.atan2(by - ay, bx - ax)
    for s in (-0.5, 0.5): d.line((bx, by, bx - 7 * math.cos(ang + s), by - 7 * math.sin(ang + s)), fill=(255, 235, 120, 255), width=2)
    scene.alpha_composite(ov)
def hunt_range(scene, c, r):
    ov = Image.new("RGBA", scene.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for a in range(0, 360, 8):
        d.arc((c[0] - r, c[1] - r, c[0] + r, c[1] + r), a, a + 4, fill=(10, 40, 50, 200), width=3)              # dark under-stroke so the range reads on any floor
        d.arc((c[0] - r, c[1] - r, c[0] + r, c[1] + r), a, a + 4, fill=(70, 240, 230, 255), width=1)
    scene.alpha_composite(ov)
rnd = random.Random(4)
def dungeon():
    T = atlas("dungeon-tiles"); W, H = 12, 7; scene = Image.new("RGBA", (W * 32, H * 32), (0, 0, 0, 255))
    floors = [T[k] for k in ("floor_small", "floor_brick", "floor_cracked", "floor_moss") if k in T]
    for y in range(H):
        for x in range(W): scene.alpha_composite((T.get("wall_front") if y == 0 else rnd.choice(floors)), (x * 32, y * 32))
    for x, k in ((0, "pillar_brick"), (W - 1, "pillar_brick2")):
        if k in T: scene.alpha_composite(T[k], (x * 32 + 6, 0))
    telegraph(scene, (210, 90, 330, 180), (200, 150, 300, 150)); hunt_range(scene, (130, 150), 70)
    put_human(scene, human("southeast", "spiky", "sword"), 130, 190); put_human(scene, human("south", "bob", "staff", helm=False), 70, 200); put_human(scene, human("southwest", "ponytail", "bow"), 190, 205)
    return scene
def forest():
    T = atlas("field-tiles"); W, H = 12, 7; scene = Image.new("RGBA", (W * 32, H * 32), (0, 0, 0, 255))
    g = [T[k] for k in ("grass", "grass_yellow", "grass_white", "grass_tall") if k in T]
    for y in range(H):
        for x in range(W): scene.alpha_composite(T["trail_h"] if y == 4 and "trail_h" in T else rnd.choice(g), (x * 32, y * 32))
    if "tree_big" in T:
        for x, y in ((12, 4), (300, 6), (340, 40)): scene.alpha_composite(T["tree_big"], (x, y))
    telegraph(scene, (210, 100, 330, 190), (200, 150, 300, 150)); hunt_range(scene, (130, 150), 70)
    put_human(scene, human("southeast", "spiky", "sword"), 130, 190); put_human(scene, human("south", "bob", "staff", helm=True), 70, 200); put_human(scene, human("southwest", "ponytail", "bow"), 190, 205)
    return scene
for name, fn in (("zone3-dungeon", dungeon), ("zone2-forest", forest)):
    s = fn(); s.resize((s.width * 3, s.height * 3), Image.NEAREST).convert("RGB").save(f"art-src/tile-unify/scale-test-{name}.png")
print("ok")
