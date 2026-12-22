"""Side by side: the earlier tall human (art-src/human-big) and the chibi human on the zone 1 village and zone 2 forest tiles (32x32 tiles, 3x enlargement).
Run from the repo root: python art-src/tile-unify/compare-scale.py"""
import json, random
from PIL import Image, ImageDraw
def load(parts_json, parts_png, styles_json, styles_png):
    return json.load(open(parts_json)), Image.open(parts_png).convert("RGBA"), json.load(open(styles_json)), Image.open(styles_png).convert("RGBA")
crop = lambda im, fr: im.crop((fr[0], fr[1], fr[0] + fr[2], fr[1] + fr[3]))
def human(rig, direction, hair, outfit):
    base, parts, st, sty = rig; d = base["directions"][direction]; view = d["view"]; cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); lay = base["layout"][view]
    for m in st["markers"][view]:
        if m == "HAIR": n, x, y = st["hair"][hair][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        elif m in ("OUTFIT", "WEAPON"): n, x, y = st["outfit" if m == "OUTFIT" else "weapon"][outfit][view]; cell.alpha_composite(crop(sty, st["atlasFrames"][n]), (x, y))
        else: cell.alpha_composite(crop(parts, base["frames"][f"{view}_{m}"]), tuple(lay["pos"][m]))
    return cell.transpose(Image.FLIP_LEFT_RIGHT) if d["flipX"] else cell
big = load("art-src/human-big/human-parts.json", "art-src/human-big/human-parts.png", "art-src/human-big/human-styles.json", "art-src/human-big/human-styles.png")
new = load("client/src/human-parts.json", "client/public/assets/external/human-parts.png", "client/src/human-styles.json", "client/public/assets/external/human-styles.png")
def atlas(name):
    meta = json.load(open(f"client/src/{name}.json")); img = Image.open(f"client/public/assets/external/{meta['file']}").convert("RGBA"); return {k: crop(img, v) for k, v in meta["frames"].items()}
def scene(tiles_kind):
    W, H = 10, 5; sc = Image.new("RGBA", (W * 32, H * 32)); rnd = random.Random(2)
    if tiles_kind == "village":
        T = atlas("village-tiles-v2"); g = [Image.open(f"client/public/assets/external/village-grass-seamless-{i}.png").convert("RGBA") for i in (1, 2, 3, 4)]
        for y in range(H):
            for x in range(W): sc.alpha_composite(g[(x * 7 + y * 13) % 4], (x * 32, y * 32))
        for x in range(W): sc.alpha_composite(T["plaza_11"], (x * 32, 64)); sc.alpha_composite(T["plaza_11"], (x * 32, 96))
        sc.alpha_composite(T["gate_06"], (128, 128)) if False else None
    else:
        T = atlas("field-tiles"); g = [T[k] for k in ("grass", "grass_yellow", "grass_white", "grass_tall")]
        for y in range(H):
            for x in range(W): sc.alpha_composite(T["trail_h"] if y == 3 else rnd.choice(g), (x * 32, y * 32))
        sc.alpha_composite(T["tree_big"], (4, 2)); sc.alpha_composite(T["tree_big"], (280, 6))
    return sc
out = []
for kind in ("village", "forest"):
    sc = scene(kind)
    for label, rig, x0 in (("tall (before)", big, 0), ("chibi (new)", new, 160)):
        for hair, outfit, dr, cx in (("spiky", "sword", "south", 40), ("bob", "staff", "southeast", 80), ("ponytail", "bow", "south", 120)):
            hm = human(rig, dr, hair, outfit); sh = Image.new("RGBA", sc.size, (0, 0, 0, 0)); fy = 138; xx = x0 + cx
            ImageDraw.Draw(sh).ellipse((xx - 9, fy - 3, xx + 9, fy + 3), fill=(0, 0, 0, 95)); sc.alpha_composite(sh); sc.alpha_composite(hm, (xx - 32, fy - 63))
        ImageDraw.Draw(sc).text((x0 + 4, 3), label, fill=(255, 255, 255))
    out.append(sc.resize((sc.width * 3, sc.height * 3), Image.NEAREST).convert("RGB"))
c = Image.new("RGB", (out[0].width, out[0].height * 2 + 6), (20, 20, 30)); c.paste(out[0], (0, 0)); c.paste(out[1], (0, out[0].height + 6)); c.save("art-src/tile-unify/compare-scale.png"); print(c.size)
