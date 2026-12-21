"""GM-08-PIXEL 48px direction and combat frames for nine GRAND MONSTERS races."""

import json
from pathlib import Path

from PIL import Image, ImageDraw

FRAME = 48
STYLE_ID = "GM-08-PIXEL"
INK = "#21191f"
SHADOW = "#3d3235"
DIRS = ("east", "west", "north", "south")
MOVES = {
    "idle": (350, 350), "walk": (125, 125, 125, 125),
    "attack": (80, 50, 120), "hit": (80, 140),
    "dodge": (40, 140, 50), "down": (150, 150)
}
RACES = {
    0: ("human", "#ebc19d", "#916947", "#456da9", "#e6bd60"),
    1: ("slime", "#54d4d1", "#218b91", "#e9cb57", "#b9923d"),
    2: ("goblin", "#a6d24a", "#648c39", "#a6643e", "#d8494d"),
    3: ("orc", "#adca59", "#69883b", "#775639", "#e18139"),
    4: ("skeleton", "#eee3cf", "#afa49e", "#715188", "#ddbd62"),
    5: ("ghost", "#dac9ed", "#9b82bb", "#bea7d3", "#ebd377"),
    6: ("mushroom", "#e8cca9", "#b39174", "#c84e49", "#81a64d"),
    7: ("dragon", "#60a4d8", "#356d9b", "#c9a34f", "#e2cd6b"),
    8: ("demon", "#e7a0a2", "#a96576", "#795487", "#cf5c4c"),
    9: ("golem", "#ae9c8e", "#766b67", "#6b6064", "#8faf57"),
}


def goblin(draw, direction, kind, frame, step, lift, reach, blink):
    """Native-grid read of the approved pilot silhouette, drawn for each view."""
    rear = direction == "north"
    side = direction == "east"
    dy = -lift
    skin, dark_skin, wood, scarf = RACES[2][1:]

    # Short boots and a barrel pack sit behind the oversized head.
    for sign in (-1, 1):
        foot = 24 + sign * (6 + step)
        draw.polygon([(foot-4, 40), (foot+3, 40), (foot+5, 45),
                      (foot+3, 47), (foot-4, 47)], fill="#754534", outline=INK)
        draw.line((foot-3, 44, foot+2, 44), fill="#a96b42", width=2)
    draw.rounded_rectangle((9, 7+dy, 23, 29+dy), radius=3, fill=wood, outline=INK, width=2)
    draw.rectangle((10, 12+dy, 22, 15+dy), fill="#d5ad55", outline=INK)
    draw.rectangle((10, 23+dy, 22, 26+dy), fill="#d5ad55", outline=INK)
    draw.ellipse((12, 13+dy, 18, 21+dy), fill="#8c5136", outline=INK)

    draw.polygon([(17, 31+dy), (31, 31+dy), (35, 40), (30, 44),
                  (18, 44), (14, 40)], fill="#685938", outline=INK)
    draw.polygon([(14, 31+dy), (31, 31+dy), (35, 35+dy),
                  (29, 38+dy), (19, 37+dy)], fill=scarf, outline=INK)
    draw.line((19, 39, 31, 39), fill=INK, width=2)
    draw.rectangle((23, 37, 27, 41), fill="#d4b16f", outline=INK)

    # Long stepped ears and a broad, two-shade head carry the pilot identity.
    if rear:
        draw.polygon([(13, 21+dy), (4, 15+dy), (7, 26+dy), (16, 29+dy)], fill=skin, outline=INK)
        draw.polygon([(35, 21+dy), (44, 15+dy), (41, 26+dy), (32, 29+dy)], fill=skin, outline=INK)
    elif side:
        draw.polygon([(13, 22+dy), (3, 16+dy), (6, 28+dy), (17, 30+dy)], fill=skin, outline=INK)
        draw.polygon([(35, 20+dy), (45, 15+dy), (43, 26+dy), (34, 28+dy)], fill=skin, outline=INK)
    else:
        draw.polygon([(13, 22+dy), (3, 16+dy), (6, 28+dy), (17, 29+dy)], fill=skin, outline=INK)
        draw.polygon([(35, 22+dy), (45, 16+dy), (42, 28+dy), (31, 29+dy)], fill=skin, outline=INK)
    draw.rounded_rectangle((11, 10+dy, 37, 32+dy), radius=8,
                           fill=dark_skin if rear else skin, outline=INK, width=2)
    draw.polygon([(14, 14+dy), (20, 9+dy), (29, 9+dy), (35, 14+dy),
                  (31, 16+dy), (18, 16+dy)], fill="#4d9239", outline=INK)
    draw.line((15, 16+dy, 34, 16+dy), fill="#7c4934", width=3)
    if rear:
        draw.line((19, 19+dy, 31, 19+dy), fill="#d2aa52", width=3)
        draw.line((22, 26+dy, 29, 29+dy), fill="#497b36", width=2)
    else:
        eyes = (23, 32) if side else (19, 30)
        for x in eyes:
            draw.ellipse((x-5, 14+dy, x+2, 21+dy), fill="#d7a94c", outline=INK)
            draw.ellipse((x-3, 16+dy, x, 19+dy), fill="#3675ac", outline=INK)
            draw.point((x-2, 16+dy), fill="#d5eef1")
        draw.rectangle((30 if side else 18, 25+dy, 32 if side else 20,
                        25+dy if blink else 27+dy), fill=INK)
        draw.ellipse((32 if side else 13, 27+dy, 35 if side else 16, 29+dy), fill="#dc8281")
        draw.ellipse((23, 27+dy, 29, 31+dy), fill="#a64650", outline=INK)
        draw.line((25, 28+dy, 27, 28+dy), fill="#f5dac5")

    # The raised hammer changes reach during attacks; its head stays distinct.
    hx = min(43, 37 + reach//2)
    hy = 23 + dy - (4 if kind == "attack" and frame == 1 else 0)
    if rear:
        hx = 35 + reach//2
        hy += 2
    draw.line((31, 35+dy, hx, hy+6), fill=INK, width=5)
    draw.line((32, 35+dy, hx, hy+6), fill="#a46d43", width=2)
    draw.ellipse((30, 31+dy, 36, 37+dy), fill=skin, outline=INK)
    draw.rounded_rectangle((hx-6, hy-3, min(47, hx+4), hy+5), radius=2,
                           fill=wood, outline=INK, width=2)
    draw.rectangle((hx-5, hy-2, min(46, hx+3), hy), fill="#d0a25e")
    draw.line((hx-1, hy-3, hx+1, hy+5), fill="#d5ad55", width=2)


def shape(draw, points, fill):
    draw.polygon(points, fill, INK)


def oval(draw, box, fill):
    draw.ellipse(box, fill=fill, outline=INK)


def rock(draw, x, y, width, height, light, dark):
    shape(draw, [(x, y+4), (x+4, y), (x+width-4, y), (x+width, y+4),
                 (x+width, y+height-4), (x+width-4, y+height), (x+3, y+height), (x, y+height-4)], dark)
    draw.polygon([(x+2, y+5), (x+5, y+2), (x+width-5, y+2), (x+width-3, y+5),
                  (x+width-6, y+height-4), (x+3, y+height-4)], light)


def limb(draw, x, y, end_x, end_y, skin, shade, heavy=False):
    width = 9 if heavy else 6
    draw.line((x, y, end_x, end_y), fill=INK, width=width + 2)
    draw.line((x, y, end_x, end_y), fill=shade, width=width)
    oval(draw, (end_x-width//2, end_y-width//2, end_x+width//2, end_y+width//2), skin)
    draw.point((end_x-1, end_y-1), fill="#fff0d2")


def face(draw, x, y, species, direction, blink=False):
    eyes = (x+1, x+7) if direction == "east" else (x-5, x+4)
    if species == "skeleton":
        for eye in eyes:
            draw.rectangle((eye-1, y+8, eye+2, y+11), fill=INK)
        draw.point((x+1, y+13), fill=INK)
        draw.line((x-2, y+15, x+4, y+15), fill=INK)
        return
    for eye in eyes:
        draw.rectangle((eye, y+8, eye+1, y+(8 if blink else 11)), fill=INK)
    draw.rectangle((eyes[0]-2, y+12, eyes[0]-1, y+13), fill="#f1818c")
    draw.rectangle((eyes[1]+2, y+12, eyes[1]+3, y+13), fill="#f1818c")
    oval(draw, (x, y+13, x+5, y+17), "#b14758")
    draw.line((x+2, y+15, x+4, y+15), fill="#f17c83")


def humanoid(draw, name, colors, direction, cx, cy, step, reach, swing, blink):
    skin, shade, cloth, accent = colors
    rear = direction == "north"
    side = direction == "east"
    heavy = name in ("orc", "golem")
    body = 13 if heavy else 10
    for side_index in (-1, 1):
        foot = cx + side_index * (7 if heavy else 5) + step * side_index
        h = max(0, side_index * step)
        shape(draw, [(foot-4, 39-h), (foot+3, 39-h), (foot+5, 45-h),
                     (foot+3, 47-h), (foot-4, 47-h), (foot-5, 45-h)], shade)
        draw.line((foot-3, 44-h, foot+2, 44-h), fill=skin)

    if name in ("human", "skeleton", "mushroom"):
        shape(draw, [(cx-8, cy+23), (cx+10, cy+23), (cx+14, 40),
                     (cx-11, 44), (cx-15, 40)], cloth if name != "mushroom" else accent)
    if name in ("dragon", "demon"):
        wing = accent
        shape(draw, [(cx-6, cy+23), (cx-15, cy+22), (cx-19, cy+31),
                     (cx-15, cy+30), (cx-11, cy+36), (cx-7, cy+32)], wing)
        shape(draw, [(cx+5, cy+23), (cx+14, cy+22), (cx+19, cy+31),
                     (cx+14, cy+31), (cx+11, cy+36), (cx+5, cy+32)], wing)
        draw.line((cx-10, 39, cx-17, 42, cx-20, 38), fill=INK, width=4)
        draw.line((cx-10, 39, cx-17, 42, cx-20, 38), fill=skin, width=2)

    shape(draw, [(cx-body+2, 26+cy//3), (cx+body-3, 26+cy//3), (cx+body, 37),
                 (cx+body-3, 43), (cx-body+3, 43), (cx-body, 37)], shade)
    shape(draw, [(cx-body+4, 28+cy//4), (cx+body-3, 29+cy//4),
                 (cx+body-2, 38), (cx-body+3, 38)], cloth)
    if name in ("human", "orc", "demon", "skeleton"):
        draw.rectangle((cx-7, 37, cx+8, 39), fill=INK)
        draw.rectangle((cx, 36, cx+4, 40), fill=accent, outline=INK)
    if name == "golem":
        rock(draw, cx-10, 26, 20, 16, skin, shade)
        shape(draw, [(cx, 31), (cx+4, 36), (cx, 40), (cx-4, 36)], "#4ce4dd" if not rear else cloth)
    if name == "dragon" and not rear:
        oval(draw, (cx-5, 27, cx+6, 41), accent)
        for ridge in (32, 36):
            draw.line((cx-3, ridge, cx+4, ridge), fill=cloth)
    arm_y = 33 + swing
    if rear:
        limb(draw, cx+body-2, 31, cx+10+reach//2, arm_y-reach, skin, shade, heavy)
    else:
        limb(draw, cx-body+2, 31, cx-body+step, 36+swing, skin, shade, heavy)
    hx = cx + (2 if side else 0)
    if name == "golem":
        rock(draw, hx-12, cy+7, 24, 20, skin, shade)
        draw.rectangle((hx-9, cy+14, hx+9, cy+19), fill=INK)
        if not rear:
            for dx in ((0, 6) if side else (-5, 5)):
                draw.rectangle((hx+dx-1, cy+15, hx+dx+1, cy+17), fill="#62f0e9")
        else:
            draw.line((hx-5, cy+19, hx+6, cy+21), fill=skin, width=2)
        draw.line((hx, cy+10, hx, cy+2), fill=INK, width=3)
        oval(draw, (hx-8, cy+1, hx, cy+7), accent)
        oval(draw, (hx, cy, hx+8, cy+5), accent)
    elif name == "skeleton":
        oval(draw, (hx-11, cy+3, hx+11, cy+27), cloth)
        shape(draw, [(hx-11, cy+10), (hx-5, cy+4), (hx+5, cy+4), (hx+11, cy+11),
                     (hx+8, cy+22), (hx-8, cy+22)], shade if rear else accent)
        if rear:
            draw.line((hx-4, cy+8, hx-6, cy+17, hx-4, cy+22), fill=cloth, width=2)
        else:
            oval(draw, (hx-7, cy+7, hx+8, cy+23), skin)
            face(draw, hx, cy+3, name, direction, blink)
    else:
        if name in ("orc", "demon"):
            shape(draw, [(hx-10, cy+11), (hx-17, cy+10), (hx-14, cy+18), (hx-8, cy+21)], skin)
            shape(draw, [(hx+10, cy+11), (hx+16, cy+9), (hx+14, cy+17), (hx+8, cy+20)], skin)
        oval(draw, (hx-11, cy+7, hx+11, cy+27), shade if rear else skin)
        if name in ("human", "demon", "orc"):
            hair = accent if name == "orc" else cloth if name == "demon" else shade
            shape(draw, [(hx-11, cy+13), (hx-10, cy+6), (hx-5, cy+4),
                         (hx-7, cy+1), (hx, cy+2), (hx-1, cy), (hx+6, cy+2),
                         (hx+11, cy+6), (hx+12, cy+11), (hx+6, cy+9),
                         (hx+2, cy+(23 if rear else 13)), (hx-2, cy+9), (hx-7, cy+(24 if rear else 14))], hair)
            draw.line((hx-7, cy+6, hx-3, cy+4, hx+3, cy+5), fill="#d29e70" if name == "human" else skin)
        if name == "demon":
            for s in (-1, 1):
                shape(draw, [(hx+s*7, cy+10), (hx+s*12, cy+9), (hx+s*15, cy+5),
                             (hx+s*13, cy+1), (hx+s*10, cy), (hx+s*11, cy+4)], "#85555c")
        if name == "mushroom":
            shape(draw, [(hx-15, cy+14), (hx-15, cy+9), (hx-11, cy+4),
                         (hx-4, cy+1), (hx+6, cy+1), (hx+12, cy+5),
                         (hx+15, cy+10), (hx+14, cy+14), (hx+6, cy+16), (hx-9, cy+16)], cloth)
            for spot in ((-10, 7, -6, 10), (-3, 3, 2, 6), (5, 7, 10, 11), (-2, 10, 3, 13)):
                x0, y0, x1, y1 = spot
                draw.ellipse((hx+x0, cy+y0, hx+x1, cy+y1), fill="#ffe8bb")
            if not rear:
                face(draw, hx, cy+8, name, direction, blink)
        elif name == "dragon":
            for dx, dy in ((-8, 5), (-1, 1), (6, 4)):
                shape(draw, [(hx+dx-3, cy+dy+6), (hx+dx, cy+dy-1),
                             (hx+dx+5, cy+dy+6)], accent)
            if not rear:
                oval(draw, (hx-4, cy+15, hx+14, cy+25), skin)
                face(draw, hx, cy+3, name, direction, blink)
        elif not rear:
            face(draw, hx, cy+5, name, direction, blink)
            if name == "orc":
                for dx in (-5, 7):
                    shape(draw, [(hx+dx-1, cy+22), (hx+dx, cy+18), (hx+dx+2, cy+22)], "#fff5dc")
    if not rear:
        limb(draw, cx+body-2, 31, min(42, cx+body-2+(reach if side else reach//3)),
             min(42, arm_y+(reach//2 if not side else 0)), skin, shade, heavy)


def creature(draw, name, colors, direction, x, y, reach, blink):
    skin, shade, cloth, accent = colors
    rear = direction == "north"
    side = direction == "east"
    if name == "slime":
        shape(draw, [(x-17, 43), (x-17, y+23), (x-14, y+15), (x-10, y+9),
                     (x-5, y+6), (x+6, y+6), (x+13, y+10), (x+17, y+18),
                     (x+18, 40), (x+15, 47), (x-12, 47)], shade)
        oval(draw, (x-14, y+7, x+15, 44), skin)
        draw.line((x-9, y+13, x-5, y+10, x-1, y+10), fill="#e8fffc", width=2)
        shape(draw, [(x-17, y+28), (x-7, y+32), (x+6, y+33), (x+16, y+27),
                     (x+18, y+32), (x+9, y+38), (x-7, y+38), (x-17, y+33)], cloth)
        tail = -1 if rear else 1
        shape(draw, [(x+tail*13, y+31), (x+tail*21, y+29), (x+tail*19, y+35),
                     (x+tail*14, y+36)], accent)
        oval(draw, (x+4, y, x+9, y+4), skin)
        if not rear:
            face(draw, x+(4 if side else 0), y+12, name, direction, blink)
    else:
        shape(draw, [(x-17, y+29), (x-13, y+24), (x-13, y+13), (x-9, y+6),
                     (x-3, y+3), (x+7, y+4), (x+12, y+10), (x+15, y+20),
                     (x+17, y+29), (x+11, y+35), (x+3, y+38), (x-4, y+43),
                     (x+2, min(46, y+46)), (x-4, 47), (x-11, min(46, y+45)), (x-11, y+40), (x-7, y+34), (x-16, y+34)], shade)
        oval(draw, (x-12, y+4, x+14, y+34), skin)
        draw.line((x-9, y+12, x-4, y+8), fill="#fdf1ff", width=2)
        if not rear:
            face(draw, x+(3 if side else 0), y+9, name, direction, blink)
        limb(draw, x+10, y+27, min(43, x+14+(reach if side else reach//3)), y+29, skin, cloth)


def effect(draw, name, direction, kind, frame):
    if kind not in ("attack", "dodge") or frame != 1:
        return
    colors = {"slime": "#92fff5", "ghost": "#fbe4ff", "dragon": "#ffd36d",
              "demon": "#ff9376", "orc": "#e0f287", "golem": "#80f2df"}
    light = colors.get(name, "#fff0bf")
    if kind == "attack":
        if direction == "east":
            shape(draw, [(38, 20), (45, 23), (47, 28), (45, 34), (37, 37),
                         (42, 31), (43, 27)], light)
        elif direction == "north":
            shape(draw, [(6, 12), (13, 6), (33, 6), (41, 13),
                         (33, 10), (13, 10)], light)
        else:
            shape(draw, [(6, 39), (15, 43), (33, 43), (41, 38),
                         (35, 45), (28, 47), (15, 47)], light)
    elif direction == "east":
        draw.line((2, 34, 13, 34), fill=light)
        draw.line((0, 38, 10, 38), fill=light)
    else:
        edge = 42 if direction == "north" else 9
        draw.line((5, edge, 13, edge), fill=light)
        draw.line((34, edge+2, 42, edge+2), fill=light)


def pose(species, direction, kind, frame):
    if direction == "west":
        return pose(species, "east", kind, frame).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    name, *colors = RACES[species]
    body = Image.new("RGBA", (FRAME, FRAME))
    draw = ImageDraw.Draw(body)
    # A native-grid anchor stays beneath every pose; effects remain separate layers.
    draw.ellipse((10, 43, 38, 47), fill=SHADOW)
    step = (0, 2, 0, -2)[frame] if kind == "walk" else 0
    shift = (-1, 2, 0)[frame] if kind == "attack" and direction == "east" else 0
    lift = (0, 1, 2, 3)[frame] if kind == "walk" else 0
    lift += 1 if kind == "idle" and frame == 1 else 0
    if kind == "attack" and direction != "east":
        lift += -1 if frame == 0 else 2 if direction == "north" and frame == 1 else 0
    reach = (0, 7, 2)[frame] if kind == "attack" else 0
    swing = -2 if kind == "attack" and frame == 0 else step
    if name == "goblin":
        goblin(draw, direction, kind, frame, step, lift, reach, kind == "idle" and frame == 1)
    elif name in ("slime", "ghost"):
        creature(draw, name, colors, direction, 23+shift, max(0, 3-lift), reach, kind == "idle" and frame == 1)
    else:
        humanoid(draw, name, colors, direction, 23+shift, max(0, 4-lift),
                 step, reach, swing, kind == "idle" and frame == 1)
    if kind in ("hit", "dodge", "down"):
        height = {"hit": (37, 46), "dodge": (37, 32, 45), "down": (34, 18)}[kind][frame]
        width = {"hit": (46, 48), "dodge": (47, 48, 48), "down": (48, 48)}[kind][frame]
        if kind == "down" and frame == 1 and direction == "east":
            body = body.transpose(Image.Transpose.ROTATE_270)
        image = Image.new("RGBA", (FRAME, FRAME))
        image.alpha_composite(body.resize((width, height), Image.Resampling.NEAREST), ((FRAME-width)//2, FRAME-height))
        body = image
    effect(ImageDraw.Draw(body), name, direction, kind, frame)
    return body


def bake(out):
    out.mkdir(parents=True, exist_ok=True)
    for species, (name, *_) in RACES.items():
        sheet = Image.new("RGBA", (FRAME*8, FRAME*len(DIRS)*len(MOVES)))
        for d, direction in enumerate(DIRS):
            for m, (kind, timings) in enumerate(MOVES.items()):
                frames = [pose(species, direction, kind, f) for f in range(len(timings))]
                assert len({im.tobytes() for im in frames}) == len(frames), (name, direction, kind)
                for f, im in enumerate(frames):
                    assert im.getbbox() and set(im.getchannel("A").getdata()) == {0, 255}
                    sheet.paste(im, (f*FRAME, (d*len(MOVES)+m)*FRAME))
        sheet.save(out / (name + ".png"))
    manifest = {
        "styleId": STYLE_ID, "motionDriver": "N6_MOTION",
        "frameSize": FRAME, "columns": 8, "directions": DIRS, "motions": MOVES,
        "species": {species: name + ".png" for species, (name, *_) in RACES.items()},
    }
    (out.parents[2] / "src/combat-actor-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    bake(Path(__file__).resolve().parents[2] / "client/public/assets/actors")
