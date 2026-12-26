# 화산 고대 유적 타일셋과 골렘 로드 시트(마젠타 배경) → 게임 에셋.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
read = lambda n: cv2.imdecode(np.fromfile(ROOT / 'Visuals' / n, np.uint8), cv2.IMREAD_COLOR)

def cut_magenta(bgr):
    b, g, r = [bgr[..., i].astype(int) for i in range(3)]
    bg = (r > 170) & (b > 150) & (g < np.minimum(r, b) * 0.45)
    solid = (~bg).astype(np.uint8)
    # 테두리 2px 안에서 분홍·보라빛이 남은 점을 지운다
    edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((5, 5), np.uint8)).astype(bool)
    solid[edge & (np.minimum(r, b) - g > 45) & (b > 90)] = 0
    return solid.astype(bool)

def rgba(bgr, mask):
    out = np.dstack([bgr, np.where(mask, 255, 0).astype(np.uint8)])
    out[~mask] = 0
    return out

def save(path, img):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imencode('.png', img)[1].tofile(path)

# ── 타일셋 ──
sheet = read('GM-Tileset-Volcano-Ruins-v2.3.png')
MAP = ROOT / 'assets' / 'volcano-v2.3'
tile = lambda x, y: cv2.resize(sheet[y + 2:y + 73, x + 2:x + 73], (32, 32), interpolation=cv2.INTER_AREA)
for i, (x, y) in enumerate([(25, 26), (106, 26), (186, 26), (25, 107), (106, 107), (186, 107)]):
    save(MAP / f'v_floor_{i}.png', tile(x, y))
for i, x in enumerate([353, 433, 514]):
    save(MAP / f'v_cobble_{i}.png', tile(x, 26))
for i, (x, y) in enumerate([(594, 26), (675, 107), (756, 26)]):
    save(MAP / f'v_crack_{i}.png', tile(x, y))
for i, (x, y) in enumerate([(25, 205), (106, 205), (25, 286), (106, 286)]):
    save(MAP / f'v_lava_{i}.png', tile(x, y))
for i, (x, y) in enumerate([(842, 26), (922, 107), (1003, 26)]):
    save(MAP / f'v_sigil_{i}.png', tile(x, y))
whole = cut_magenta(sheet)
def crop(name, x0, y0, x1, y1, width=None):
    m = whole[y0:y1, x0:x1]
    ys, xs = np.nonzero(m)
    img = rgba(sheet[y0:y1, x0:x1], m)[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    if width:
        img = cv2.resize(img, (width, round(img.shape[0] * width / img.shape[1])), interpolation=cv2.INTER_AREA)
    save(MAP / f'{name}.png', img)
# 돌다리(가로로 건너는 것)
crop('v_bridge', 842, 205, 1030, 361)
# 벽: 위·아래 두 조각 사이의 마젠타 줄을 빼고 붙인다
for name, x in [('v_wall', 25), ('v_wall_rune', 676), ('v_wall_lava', 920)]:
    part = np.vstack([sheet[386:457, x + 4:x + 69], sheet[466:537, x + 4:x + 69]])
    save(MAP / f'{name}.png', rgba(part, cut_magenta(part)))
for name, box in {'v_pillar': (30, 565, 95, 735), 'v_pillar_broken': (110, 610, 175, 735), 'v_portal': (200, 560, 420, 735),
                  'v_gate': (436, 588, 560, 735), 'v_brazier': (596, 600, 668, 735), 'v_torch': (690, 620, 735, 712),
                  'v_crystal': (752, 645, 830, 735), 'v_chest': (838, 660, 915, 735), 'v_rubble': (918, 662, 1000, 735),
                  'v_rock': (1084, 662, 1160, 730), 'v_tomb': (1166, 661, 1236, 730), 'v_mound': (1240, 650, 1320, 735)}.items():
    crop(name, *box)

# ── 골렘 로드 5행 x 4열 ──
boss = read('GM-Boss-Golem-Lord-v2.3.png')
mask = cut_magenta(boss)
b, g, r = [boss[..., i].astype(int) for i in range(3)]
# 별 모양 워터마크(옅은 분홍)
box = np.zeros(mask.shape, bool); box[712:778, 995:1062] = True
mask &= ~(box & (r > 170) & (b > 150))
# 내려찍기 마지막 칸 아래의 사각 바닥 띠를 지운다(띠 색과 비슷한 칙칙한 갈색)
ref = np.median(boss[655:690, 868:885].reshape(-1, 3), axis=0)
band = np.zeros(mask.shape, bool); band[645:696, 860:1152] = True
mask &= ~(band & (np.abs(boss.astype(int) - ref).max(axis=2) < 34))
count, label, stats, centers = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
ROWS, COLS = [95, 265, 435, 600, 785], [145, 430, 718, 1005]
cells = {}
for i in range(1, count):
    if stats[i, cv2.CC_STAT_AREA] < 8:
        continue
    x, y = centers[i]
    cells.setdefault((min(range(5), key=lambda k: abs(ROWS[k] - y)), min(range(4), key=lambda k: abs(COLS[k] - x))), []).append(i)
assert len(cells) == 20, sorted(cells)
NAMES = ['idle', 'walk', 'roar', 'slam', 'down']
FLOORS = [168, 340, 514, 684, 858]     # 행마다 발이 닿는 높이
CELL_W, CELL_H, PIVOT = 300, 200, (150, 190)
OUT = ROOT / 'assets' / 'boss-golem-lord-v2.3'
full = rgba(boss, mask)
for (row, col), ids in sorted(cells.items()):
    mine = np.isin(label, ids)
    ys, xs = np.nonzero(mine)
    left, top = COLS[col] - PIVOT[0], FLOORS[row] - PIVOT[1]
    out = np.zeros((CELL_H, CELL_W, 4), np.uint8)
    keep = (xs - left >= 0) & (xs - left < CELL_W) & (ys - top >= 0) & (ys - top < CELL_H)
    assert keep.mean() > 0.98, (row, col, keep.mean())
    out[ys[keep] - top, xs[keep] - left] = full[ys[keep], xs[keep]]
    save(OUT / f'{NAMES[row]}_{col}.png', out)
json.dump({'cell': [CELL_W, CELL_H], 'pivot': list(PIVOT)}, open(OUT / 'golem_rig_v2.3.json', 'w'))
print('ok')
