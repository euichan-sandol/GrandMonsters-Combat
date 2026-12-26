# 빙결 거인 시트(5행 x 4열, 마젠타 배경) → assets/boss-ice-giant-v2.3 의 20컷(300x200, 발 밑 (150,190)).
# 마젠타와 분홍 반짝이 워터마크를 색으로 지우고, 크기는 바꾸지 않는다(원본 도트 그대로).
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'boss-ice-giant-v2.3'
sheet = cv2.imdecode(np.fromfile(ROOT / 'Visuals' / 'GM-Ice-Giant-Boss-5x4-v2.3.png', np.uint8), cv2.IMREAD_COLOR)
b, g, r = [sheet[..., i].astype(int) for i in range(3)]
pink = np.minimum(r, b) - g                       # 마젠타 기운(얼음·수염은 초록이 높아 음수에 가깝다)
solid = (~((r > 150) & (b > 140) & (pink > 45))).astype(np.uint8)
edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(bool)
solid[edge & (pink > 25) & (r > 110)] = 0         # 테두리에 번진 분홍빛
n, labels, stats, centers = cv2.connectedComponentsWithStats(solid, 8)
ROWS, BASE = [0, 208, 413, 620, 825, 1024], None
cell = {}
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] < 6:
        continue
    cx, cy = centers[i]
    row = next(k for k in range(5) if cy < ROWS[k + 1])
    cell.setdefault((row, int(cx // 256)), []).append(i)
NAMES = ['idle', 'walk', 'charge', 'slam', 'down']
OUT.mkdir(parents=True, exist_ok=True)
for row, name in enumerate(NAMES):
    # 같은 줄은 한 바닥선을 써서 뛰어오른 높이를 남긴다
    base = max(int(stats[i, 1] + stats[i, 3]) for col in range(4) for i in cell[(row, col)])
    for col in range(4):
        mask = np.isin(labels, cell[(row, col)])
        ys, xs = np.nonzero(mask)
        body = max(cell[(row, col)], key=lambda i: stats[i, cv2.CC_STAT_AREA])
        mid = round(float(centers[body][0]))       # 가장 큰 덩어리(몸)를 가운데에
        x0, y0 = mid - 150, base - 190
        assert xs.min() >= x0 and xs.max() < x0 + 300 and ys.min() >= y0, (name, col, xs.min() - x0, xs.max() - x0, ys.min() - y0)
        out = np.zeros((200, 300, 4), np.uint8)
        out[ys - y0, xs - x0, :3] = sheet[ys, xs]
        out[ys - y0, xs - x0, 3] = 255
        cv2.imencode('.png', out)[1].tofile(OUT / f'{name}_{col}.png')
(OUT / 'ice_giant_rig_v2.3.json').write_text(json.dumps({'cell': [300, 200], 'pivot': [150, 190]}), encoding='utf-8')
