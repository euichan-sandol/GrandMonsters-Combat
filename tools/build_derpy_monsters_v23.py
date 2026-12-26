# 멍충한 SD 몬스터 시트(#FF00FF 배경, 4행 x 5열) → 몬스터별 5프레임. 화면 논리 px 의 2배 크기, 오른쪽을 본다.
# 프레임은 몬스터마다 같은 캔버스이고 발밑 가운데가 캔버스 아래 가운데다. 크기 조절은 최근접 이웃만 쓴다.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'monsters-derpy-v2.3-gemini'
FRAMES = ['idle_0', 'idle_1', 'attack_0', 'attack_1', 'hit']
# 시트 파일, 행 중심 y, 열 중심 x, 그림이 있는 오른쪽 끝, [(이름, 대기 몸 높이 논리 px, 오른쪽을 보도록 뒤집을 열)]
SHEETS = [
    ('GM-Monsters-Tier1-Tier2-Derpy-SD-v2.3.png', [120, 290, 470, 660], [305, 490, 672, 855, 1040], 1160,
     [('slime', 26, []), ('acorn', 32, []), ('mushroom', 36, []), ('goblin', 38, [])]),
    ('GM-Monsters-Tier3-Tier4-Derpy-SD-v2.3.png', [105, 300, 480, 670], [135, 400, 670, 940, 1215], 10000,
     [('armedGoblin', 44, [0, 1]), ('boar', 40, [0, 1]), ('skeletonKnight', 46, [0, 1]), ('golem', 48, [])]),
]

OUT.mkdir(parents=True, exist_ok=True)
meta = {}
for sheet, row_y, col_x, max_x, rows in SHEETS:
    bgr = cv2.imdecode(np.fromfile(ROOT / 'Visuals' / sheet, np.uint8), cv2.IMREAD_COLOR)
    b, g, r = [bgr[..., i].astype(int) for i in range(3)]
    # 순수 배경색에 가까운 곳만 지운다(룬 골렘의 보라 수정·눈이 뚫리지 않게)
    magenta = (r > 205) & (b > 205) & (g < 75)
    solid = cv2.erode((~magenta).astype(np.uint8), np.ones((3, 3), np.uint8))
    # 가장자리 3px 안에 남은 분홍 섞인 픽셀 제거(보라 눈·수정과 돼지 코는 안쪽이거나 조건 밖)
    edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((3, 3), np.uint8), iterations=3).astype(bool)
    # 어두운 분홍 섞임까지 지운다
    solid = solid.astype(bool) & ~(edge & (r > 45) & (b > 45) & (g < np.minimum(r, b) * 0.62))

    count, label, stats, centers = cv2.connectedComponentsWithStats(solid.astype(np.uint8), 8)
    cells = {}
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 12:
            continue
        x, y = centers[i]
        if x > max_x:   # 시트 오른쪽 아래의 ✦ 표시는 버린다
            continue
        row = min(range(4), key=lambda k: abs(row_y[k] - y))
        col = min(range(5), key=lambda k: abs(col_x[k] - x))
        cells.setdefault((row, col), []).append(i)
    assert len(cells) == 20, sorted(cells)

    rgba = np.dstack([bgr, np.where(solid, 255, 0).astype(np.uint8)])

    for row, (name, height, flips) in enumerate(rows):
        cuts, body_heights = [], []
        for col in range(5):
            mine = np.isin(label, cells[row, col])
            big = max(cells[row, col], key=lambda i: stats[i, cv2.CC_STAT_AREA])
            ys, xs = np.nonzero(mine)
            left, top = xs.min(), ys.min()
            cut = np.where(mine[top:ys.max() + 1, left:xs.max() + 1, None], rgba[top:ys.max() + 1, left:xs.max() + 1], 0).astype(np.uint8)
            # 기준 x = 몸통(가장 큰 덩어리) 가운데
            anchor = int(stats[big, cv2.CC_STAT_LEFT] + stats[big, cv2.CC_STAT_WIDTH] / 2) - left
            if col in flips:
                cut, anchor = cut[:, ::-1], cut.shape[1] - 1 - anchor
            cuts.append((cut, anchor))
            if col < 2:
                body_heights.append(stats[big, cv2.CC_STAT_HEIGHT])
        scale = height * 2 / float(np.mean(body_heights))
        small = [(cv2.resize(c, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST), round(a * scale)) for c, a in cuts]
        half = max(max(a, c.shape[1] - a) for c, a in small) + 1
        h = max(c.shape[0] for c, _ in small) + 1
        for frame, (cut, a) in zip(FRAMES, small):
            out = np.zeros((h, half * 2, 4), np.uint8)
            out[h - cut.shape[0]:, half - a:half - a + cut.shape[1]] = cut
            cv2.imencode('.png', out)[1].tofile(OUT / f'{name}_{frame}.png')
        meta[name] = {'canvas': [half * 2, h], 'logicalWidth': half, 'bodyHeight': height}
json.dump({'facing': 'right', 'frames': FRAMES, 'monsters': meta}, open(OUT / 'monsters_v2.3.json', 'w'), indent=1)
print(meta)
