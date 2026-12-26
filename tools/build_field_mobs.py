# 사냥터 임시 몬스터 그림(48x48, 오른쪽을 봄). 정식 에셋이 오면 같은 이름으로 바꾸면 된다.
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'field-mobs-placeholder'
INK = (38, 28, 30, 255)

def new():
    im = Image.new('RGBA', (48, 48), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)
def blob(d, box, fill): d.ellipse(box, fill=fill, outline=INK)
def rect(d, box, fill): d.rectangle(box, fill=fill, outline=INK)
def eye(d, x, y, c=INK): d.rectangle((x, y, x + 2, y + 3), fill=c)

def slime():
    im, d = new()
    d.chord((6, 14, 42, 62), 180, 360, fill=(84, 178, 232, 255), outline=INK); d.line((6, 38, 42, 38), fill=INK)
    d.ellipse((13, 20, 20, 25), fill=(190, 232, 255, 255)); eye(d, 26, 27); eye(d, 34, 27); d.line((28, 33, 34, 33), fill=INK)
    return im
def mushroom():
    im, d = new()
    rect(d, (16, 25, 34, 44), (240, 222, 190, 255)); d.chord((5, 6, 45, 42), 180, 360, fill=(200, 62, 74, 255), outline=INK); d.line((5, 24, 45, 24), fill=INK)
    for box in [(11, 14, 17, 19), (23, 9, 30, 14), (34, 16, 39, 21)]: d.ellipse(box, fill=(255, 240, 220, 255))
    eye(d, 24, 30); eye(d, 30, 30); d.rectangle((17, 44, 22, 46), fill=INK); d.rectangle((28, 44, 33, 46), fill=INK)
    return im
def goblin(armed=False):
    im, d = new()
    skin = (112, 170, 74, 255)
    d.polygon([(15, 14), (3, 9), (14, 23)], fill=skin, outline=INK); d.polygon([(32, 14), (44, 9), (34, 23)], fill=skin, outline=INK)
    rect(d, (16, 27, 32, 40), (128, 88, 52, 255)); rect(d, (17, 40, 22, 46), skin); rect(d, (27, 40, 32, 46), skin)
    blob(d, (12, 8, 36, 30), skin); eye(d, 24, 16, (250, 220, 60, 255)); eye(d, 31, 16, (250, 220, 60, 255)); d.line((23, 25, 33, 24), fill=INK); d.point((26, 26), fill=(255, 255, 255, 255))
    if armed:
        d.chord((12, 4, 36, 24), 180, 360, fill=(150, 156, 168, 255), outline=INK); rect(d, (16, 29, 32, 36), (132, 138, 150, 255))
        rect(d, (38, 8, 41, 32), (214, 220, 230, 255)); rect(d, (35, 32, 44, 34), (176, 136, 60, 255)); blob(d, (6, 28, 18, 42), (150, 70, 50, 255))
    else:
        d.line((34, 32, 44, 20), fill=(110, 74, 40, 255), width=4)
    return im
def boar():
    im, d = new()
    fur = (116, 84, 66, 255)
    for x in (10, 17, 28, 34): rect(d, (x, 35, x + 4, 45), (84, 60, 48, 255))
    d.polygon([(10, 20), (16, 10), (20, 17), (26, 8), (30, 18)], fill=(64, 46, 40, 255), outline=INK)
    blob(d, (4, 15, 38, 41), fur); blob(d, (27, 17, 46, 37), fur)
    blob(d, (38, 26, 47, 35), (224, 150, 140, 255)); eye(d, 35, 21, (230, 60, 50, 255))
    d.polygon([(38, 34), (44, 39), (45, 30)], fill=(248, 244, 225, 255), outline=INK)
    d.polygon([(28, 19), (29, 9), (35, 17)], fill=fur, outline=INK)
    return im
def golem():
    im, d = new()
    stone = (130, 128, 146, 255)
    rect(d, (13, 36, 21, 46), stone); rect(d, (28, 36, 36, 46), stone)
    rect(d, (11, 17, 38, 37), stone); rect(d, (2, 19, 12, 39), (108, 106, 124, 255)); rect(d, (37, 19, 47, 39), (150, 148, 164, 255))
    rect(d, (16, 3, 34, 19), (150, 148, 164, 255)); d.rectangle((22, 10, 25, 13), fill=(120, 240, 255, 255)); d.rectangle((29, 10, 32, 13), fill=(120, 240, 255, 255))
    d.line((17, 22, 24, 30, 20, 35), fill=INK); d.ellipse((24, 23, 31, 30), fill=(120, 240, 255, 255), outline=INK)
    return im
def wraith():
    im, d = new()
    d.polygon([(12, 22), (36, 22), (40, 46), (33, 40), (27, 47), (21, 40), (13, 46), (8, 40)], fill=(96, 70, 140, 235), outline=INK)
    rect(d, (14, 24, 34, 35), (70, 74, 96, 255)); blob(d, (13, 4, 35, 26), (104, 110, 134, 255))
    rect(d, (21, 13, 35, 19), (20, 14, 30, 255)); d.rectangle((25, 15, 27, 17), fill=(255, 90, 200, 255)); d.rectangle((31, 15, 33, 17), fill=(255, 90, 200, 255))
    d.polygon([(23, 4), (28, 0), (27, 6)], fill=(190, 60, 80, 255))
    d.polygon([(41, 3), (45, 8), (42, 34), (39, 34)], fill=(200, 170, 255, 255), outline=INK); rect(d, (36, 34, 45, 36), (150, 120, 70, 255))
    return im

OUT.mkdir(parents=True, exist_ok=True)
for name, make in {'slime': slime, 'mushroom': mushroom, 'goblin': goblin, 'armedGoblin': lambda: goblin(True), 'boar': boar, 'golem': golem, 'wraith': wraith}.items():
    make().resize((96, 96), Image.NEAREST).save(OUT / f'{name}.png')
