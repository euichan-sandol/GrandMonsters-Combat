# 꾸르탄 보스 시트(마젠타 배경, 5행 x 4열) → 같은 크기 프레임 20장. 기준점은 발밑 가운데.
# 원본 해상도를 그대로 두고, 화면에서 rig json 의 scale 로 줄여 그린다(대기 몸통 너비 약 88px).
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Boss-Kkureutan-Crown-Flame-v2.3.png'
OUT = ROOT / 'assets' / 'boss-kkureutan-v2.3-gemini'
CELL_W, CELL_H, PIVOT = 320, 210, (160, 194)
ROWS, COLS = [100, 270, 440, 610, 785], [140, 425, 715, 1010]
NAMES = ['idle', 'walk', 'charge', 'flop', 'down']
BODY_PX = 104   # 대기 몸통의 화면 너비(논리 px)

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
b, g, r = [bgr[..., i].astype(int) for i in range(3)]
solid = ~((r > 120) & (b > 120) & (g < np.minimum(r, b) * 0.55))
# 오른쪽 아래의 반짝이 워터마크(옅은 분홍) 제거
solid[700:800, 975:1072] &= ~((r > 150) & (b > 140))[700:800, 975:1072]
# 배경과 섞인 분홍 테두리 1px 제거
solid = cv2.erode(solid.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
brown = solid & (r > g) & (g >= b) & (r < 200) & (r > 50)

count, label, stats, centers = cv2.connectedComponentsWithStats(solid.astype(np.uint8), 8)
cells = {}
for i in range(1, count):
    x, y = centers[i]
    if stats[i, cv2.CC_STAT_AREA] < 6 :     # 잡티
        continue
    row = min(range(5), key=lambda k: abs(ROWS[k] - y))
    col = min(range(4), key=lambda k: abs(COLS[k] - x))
    cells.setdefault((row, col), []).append(i)
assert len(cells) == 20, sorted(cells)

OUT.mkdir(parents=True, exist_ok=True)
rgba = np.dstack([bgr, np.full(solid.shape, 255, np.uint8)])
frames, widths = {n: [] for n in NAMES}, []
for (row, col), ids in sorted(cells.items()):
    mine = np.isin(label, ids)
    ys, xs = np.nonzero(mine & brown)
    anchor_x, bottom = int(np.median(xs)), int(np.percentile(np.nonzero(mine)[0], 99.5)) + 1
    full_y, full_x = np.nonzero(mine)
    left, top = anchor_x - PIVOT[0], bottom - PIVOT[1]
    assert full_x.min() >= left and full_x.max() < left + CELL_W and full_y.min() >= top and full_y.max() < top + CELL_H, (row, col, full_x.min() - left, full_x.max() - left, full_y.min() - top, full_y.max() - top)
    out = np.zeros((CELL_H, CELL_W, 4), np.uint8)
    out[full_y - top, full_x - left] = rgba[full_y, full_x]
    name = f'{NAMES[row]}_{col}'
    cv2.imencode('.png', out)[1].tofile(OUT / f'{name}.png')
    frames[NAMES[row]].append(f'{name}.png')
    if row == 0:
        big = max(ids, key=lambda i: stats[i, cv2.CC_STAT_AREA])
        widths.append(stats[big, cv2.CC_STAT_WIDTH])

json.dump({'cell': [CELL_W, CELL_H], 'pivot': list(PIVOT), 'scale': round(BODY_PX / float(np.median(widths)), 4),
           'facing': 'right', 'frames': frames}, open(OUT / 'boss_rig_v2.3.json', 'w'), indent=1)
print('ok', np.median(widths))
