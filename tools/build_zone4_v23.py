# 어두운 숲 시트 전처리: 일반 몬스터(2행 x 6칸: idle 2, walk 2, attack 1, hit 1), 버섯킹(5행 x 4칸).
# 프레임은 종류마다 같은 캔버스이고 발밑 가운데가 캔버스 아래 가운데다. 화면 논리 px 의 2배 크기.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / 'assets' / 'zone4-v2.3-gemini'

def load(name, watermark):
    bgr = cv2.imread(str(HERE / name))
    b, g, r = [bgr[..., i].astype(int) for i in range(3)]
    key = (r > 190) & (b > 170) & (g < 110)
    # 오른쪽 아래 별 표시(옅은 분홍)는 그 상자 안에서만 지운다
    x0, y0, x1, y1 = watermark
    box = np.zeros(key.shape, bool); box[y0:y1, x0:x1] = True
    key |= box & (r > 190) & (b > 180) & (g < 235) & (np.abs(r - b) < 60) & (r - g > 35)
    for _ in range(3):   # 배경이 섞인 어두운 테두리
        near = cv2.dilate(key.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        key |= near & (r > 110) & (b > 110) & (g < 0.5 * np.minimum(r, b))
    rim = (cv2.dilate(key.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~key
    pink = rim & (r > 80) & (b > 80) & (g < 0.6 * np.minimum(r, b))
    body = bgr.copy(); body[pink] = (45, 24, 40)
    # 발밑의 진한 자홍 그림자는 어두운 색으로
    b2, g2, r2 = [body[..., i].astype(int) for i in range(3)]
    shadow = ~key & (r2 > 80) & (b2 > 80) & (g2 < 0.35 * np.minimum(r2, b2)) & (np.abs(r2 - b2) < 45)
    body[shadow] = (40, 26, 34)
    return body, ~key

def cells_of(fg, cols, rows):
    n, lab, st, cen = cv2.connectedComponentsWithStats(fg.astype(np.uint8), 8)
    out = {}
    for i in range(1, n):
        if st[i][4] < 20:
            continue
        col = min(range(len(cols)), key=lambda c: abs(cols[c] - cen[i][0]))
        row = min(range(len(rows)), key=lambda k: abs(rows[k] - cen[i][1]))
        out.setdefault((row, col), []).append(i)
    assert len(out) == len(cols) * len(rows), len(out)
    return lab, st, out

def extract(body, lab, st, ids, anchor_x=None):
    mine = np.isin(lab, ids)
    ys, xs = np.nonzero(mine)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    big = max(ids, key=lambda i: st[i][4])
    a = anchor_x if anchor_x is not None else st[big][0] + st[big][2] / 2
    cut = np.dstack([body[y0:y1, x0:x1], np.where(mine[y0:y1, x0:x1], 255, 0)]).astype(np.uint8)
    cut[cut[..., 3] == 0] = 0
    return cut, a - x0, int(st[big][3])

def save(frames, names, prefix, height, body_px):
    scale = height * 2 / body_px
    small = []
    for cut, a, _ in frames:
        small.append((cv2.resize(cut, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST), round(a * scale)))
    half = max(max(a, c.shape[1] - a) for c, a in small) + 1
    h = max(c.shape[0] for c, _ in small) + 1
    for name, (cut, a) in zip(names, small):
        out = np.zeros((h, half * 2, 4), np.uint8)
        out[h - cut.shape[0]:, half - a:half - a + cut.shape[1]] = cut
        cv2.imwrite(str(HERE / f'{prefix}_{name}.png'), out)
    return {'canvas': [half * 2, h], 'logicalWidth': half}

meta = {}
body, fg = load('source-mobs.png', (1180, 600, 1270, 670))
cols = [125, 345, 560, 790, 1005, 1220]
lab, st, cells = cells_of(fg, cols, [270, 540])
for row, (name, height) in enumerate([('poison_slime', 30), ('moss_goblin', 44)]):
    f = [extract(body, lab, st, cells[row, c]) for c in range(6)]
    i0, i1, w0, w1, atk, hit = f
    meta[name] = save([i0, i1, w0, w1, i0, atk, hit], ['idle_0', 'idle_1', 'walk_0', 'walk_1', 'attack_0', 'attack_1', 'hit'], name, height, (i0[2] + i1[2]) / 2)

body, fg = load('source-boss.png', (990, 715, 1075, 790))
cols = [140, 430, 715, 1000]
lab, st, cells = cells_of(fg, cols, [95, 265, 440, 610, 785])
ROWS = ['idle', 'walk', 'breath', 'slam', 'down']
frames, names = [], []
# 기준 x: 첫 대기 컷의 몸 가운데가 칸 중심에서 벗어난 만큼을 모든 칸에 같이 쓴다
first = max(cells[0, 0], key=lambda i: st[i][4])
shift = st[first][0] + st[first][2] / 2 - cols[0]
for row, key in enumerate(ROWS):
    for c in range(4):
        frames.append(extract(body, lab, st, cells[row, c], cols[c] + shift)); names.append(f'{key}_{c}')
meta['mush_king'] = save(frames, names, 'mush_king', 74, frames[0][2])
json.dump(meta, open(HERE / 'zone4_v2.3.json', 'w'), indent=1)
print(meta)
