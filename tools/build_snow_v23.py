# 서리바람 고개 타일셋과 겨울 몬스터 2종(#FF00FF 배경) → 게임 에셋. 최근접 이웃, ✦ 표시 제외.
# 몬스터 프레임은 종류마다 같은 캔버스, 발밑 가운데가 캔버스 아래 가운데, 화면 논리 px 의 2배.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
read = lambda n: cv2.imdecode(np.fromfile(ROOT / 'Visuals' / n, np.uint8), cv2.IMREAD_COLOR)
MAP, MOBS = ROOT / 'assets' / 'snow-v2.3', ROOT / 'assets' / 'snow-mobs-v2.3'

def mask(bgr, watermark=None):
    b, g, r = [bgr[..., i].astype(int) for i in range(3)]
    bg = (r > 170) & (b > 150) & (g < np.minimum(r, b) * 0.55)
    if watermark:   # ✦ 는 옅은 분홍: 그 상자 안에서만 지운다
        x0, y0, x1, y1 = watermark
        box = np.zeros(bg.shape, bool); box[y0:y1, x0:x1] = True
        bg |= box & (r > 190) & (b > 180) & (r - g > 30) & (np.abs(r - b) < 60)
    solid = (~bg).astype(np.uint8)
    edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((5, 5), np.uint8)).astype(bool)
    solid[edge & (np.minimum(r, b) - g > 45) & (b > 90)] = 0
    return solid.astype(bool)

def save(path, img):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imencode('.png', img)[1].tofile(path)

def cut(bgr, solid, box):
    x0, y0, x1, y1 = box
    m = solid[y0:y1, x0:x1]
    ys, xs = np.nonzero(m)
    img = np.dstack([bgr[y0:y1, x0:x1], np.where(m, 255, 0)]).astype(np.uint8)
    img[~m] = 0
    return img[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

# ── 타일과 소품 ──
sheet = read('GM-Tileset-Snow-v2.3.png')
for name, (x, y) in {'snow': (25, 26), 'tracks': (224, 26), 'ice': (423, 26), 'road': (622, 26), 'water': (622, 224)}.items():
    piece = sheet[y + 6:y + 172, x + 6:x + 172]
    if name == 'road':
        piece = sheet[y + 66:y + 118, x + 62:x + 114]   # 가운데 흙길만
    if name == 'water':
        piece = sheet[y + 96:y + 168, x + 96:x + 168]
    size = 24 if name in ('road', 'water') else 48
    save(MAP / f's_{name}.png', cv2.resize(piece, (size, size), interpolation=cv2.INTER_NEAREST))
solid = mask(sheet, (855, 860, 945, 945))
PROPS = {'pine_big': ((24, 428, 206, 700), 44), 'pine_mid': ((240, 472, 390, 690), 36), 'pine_small': ((450, 450, 572, 585), 26),
         'rock': ((625, 436, 795, 592), 40), 'crystal': ((845, 440, 975, 590), 30), 'fence': ((415, 628, 606, 794), 46),
         'sign': ((645, 632, 776, 800), 28), 'fire': ((855, 648, 962, 795), 28), 'arch': ((26, 728, 320, 1002), 76),
         'stones': ((634, 852, 786, 996), 30), 'crate': ((820, 896, 912, 1000), 22), 'barrel': ((913, 862, 998, 980), 20)}
widths = {}
for name, (box, width) in PROPS.items():
    img = cut(sheet, solid, box)
    size = (width * 2, round(img.shape[0] * width * 2 / img.shape[1]))
    save(MAP / f's_{name}.png', cv2.resize(img, size, interpolation=cv2.INTER_NEAREST))
    widths[name] = width

# ── 몬스터 ──
art = read('GM-Monsters-Snow-v2.3.png')
body = mask(art)
n, lab, st, cen = cv2.connectedComponentsWithStats(body.astype(np.uint8), 8)
COLS, ROWS = [130, 385, 640, 885], [400, 645]
cells = {}
for i in range(1, n):
    if st[i][4] < 20 or not 250 < cen[i][1] < 800:
        continue
    key = (min(range(2), key=lambda r: abs(ROWS[r] - cen[i][1])), min(range(4), key=lambda c: abs(COLS[c] - cen[i][0])))
    cells.setdefault(key, []).append(i)
assert len(cells) == 8, sorted(cells)

def extract(row, col):
    ids = cells[row, col]
    mine = np.isin(lab, ids)
    ys, xs = np.nonzero(mine)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    big = max(ids, key=lambda i: st[i][4])
    foot = np.nonzero((lab == big)[y1 - 24:y1].any(axis=0))[0]
    anchor = (foot.min() + foot.max() + 1) / 2 if len(foot) else st[big][0] + st[big][2] / 2
    img = np.dstack([art[y0:y1, x0:x1], np.where(mine[y0:y1, x0:x1], 255, 0)]).astype(np.uint8)
    img[img[..., 3] == 0] = 0
    return img, anchor - x0, int(st[big][3])

meta = {}
for row, (kind, height, names) in enumerate([
        ('frost_slime', 36, {'idle_0': 0, 'idle_1': 0, 'walk_0': 1, 'walk_1': 0, 'attack_0': 2, 'attack_1': 3, 'hit': 0}),
        ('snow_charger', 44, {'idle_0': 0, 'idle_1': 0, 'walk_0': 0, 'walk_1': 0, 'attack_0': 1, 'attack_1': 2, 'hit': 0, 'groggy': 3})]):
    frames = {name: extract(row, col) for name, col in names.items()}
    scale = height * 2 / frames['idle_0'][2]
    small = {k: (cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST), round(a * scale)) for k, (img, a, _) in frames.items()}
    half = max(max(a, c.shape[1] - a) for c, a in small.values()) + 1
    h = max(c.shape[0] for c, _ in small.values()) + 1
    for name, (img, a) in small.items():
        out = np.zeros((h, half * 2, 4), np.uint8)
        out[h - img.shape[0]:, half - a:half - a + img.shape[1]] = img
        save(MOBS / f'{kind}_{name}.png', out)
    meta[kind] = {'canvas': [half * 2, h], 'logicalWidth': half}
bolt = cut(art, body, (942, 380, 1012, 445))
save(MOBS / 'frost_bolt.png', cv2.resize(bolt, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_NEAREST))
json.dump({'mobs': meta, 'props': widths}, open(MAP / 'snow_v2.3.json', 'w'), indent=1)
print(meta)
