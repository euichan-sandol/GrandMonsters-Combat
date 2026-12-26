# 운영자(GM) → 48x48 아틀라스 4칸 x 10줄 (피벗 24,46, 최근접 이웃).
# 줄 0~7: 8방향 시트(GM-Admin-Skin-8Dir, 8행 x 4열)의 S, SE, E, NE, N, NW, W, SW 대기·걷기 4컷.
# 줄 8~9: 처음 시트(GM-Admin-Skin-4x4)의 망치 공격 / 피격·기절·KO. 오른쪽을 보는 그림이고 왼쪽은 게임에서 뒤집는다.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Admin-Skin-4x4-v2.3.png'
OUT = ROOT / 'assets' / 'gm-v2.3'
CELL, PIVOT, IDLE_HEIGHT = 48, (24, 46), 44   # 인간 기사 대기 컷의 키(44px)에 맞춘다

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
H, W = bgr.shape[:2]
b, g, r = [bgr[..., i].astype(int) for i in range(3)]
solid = (~((r > 175) & (b > 175) & (g < 100))).astype(np.uint8)
# 분홍 테두리 제거: 배경과 닿는 3px 안의 분홍 섞인 색, 그리고 둘러싸인 배경색
edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((3, 3), np.uint8), iterations=3).astype(bool)
pinkish = (r > 60) & (b > 60) & (g < np.minimum(r, b) * 0.66)
solid = solid.astype(bool) & ~(edge & pinkish) & ~((r > 140) & (b > 140) & pinkish)

# 덩어리를 중심이 속한 칸에 나눠 준다(왕관·별·깃발이 칸 경계를 넘어도 잘리지 않게)
count, labels, stats, centers = cv2.connectedComponentsWithStats(solid.astype(np.uint8), 8)
cells = {}
for i in range(1, count):
    if stats[i, cv2.CC_STAT_AREA] < 12: continue
    cx, cy = centers[i]
    cells.setdefault((int(cy * 4 // H), int(cx * 4 // W)), []).append(i)
frames = []
for row in range(4):
    for col in range(4):
        ids = cells[(row, col)]
        mask = np.isin(labels, ids)
        body = max(ids, key=lambda i: stats[i, cv2.CC_STAT_AREA])
        ys, xs = np.nonzero(mask)
        top, bottom, left, right = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        by, bx = np.nonzero(labels == body)
        feet = bx[by >= by.max() - 22]
        # 누운 KO 컷은 발 대신 그림 가운데를 피벗에 둔다
        pivot_x = (left + right) / 2 if (row, col) == (3, 3) else (feet.min() + feet.max() + 1) / 2
        frames.append((mask, left, top, right, bottom, pivot_x))
idle_h = np.median([f[4] - f[2] for f in frames[:4]])
# 모든 컷이 48칸에 들어가도록 같은 배율
scale = min([IDLE_HEIGHT / idle_h] + [min(PIVOT[1] / (bt - tp), CELL / (rt - lf)) for _, lf, tp, rt, bt, _ in frames])

atlas = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
heights = []
for n, (mask, left, top, right, bottom, px) in enumerate(frames):
    cut = np.dstack([bgr[top:bottom, left:right], np.where(mask[top:bottom, left:right], 255, 0).astype(np.uint8)])
    cut[cut[..., 3] == 0] = 0
    small = cv2.resize(cut, (max(1, round((right - left) * scale)), max(1, round((bottom - top) * scale))), interpolation=cv2.INTER_NEAREST)
    h, w = small.shape[:2]
    x = max(0, min(CELL - w, round(PIVOT[0] - (px - left) * scale)))
    y = PIVOT[1] - h
    oy, ox = (n // 4) * CELL, (n % 4) * CELL
    atlas[oy + y:oy + y + h, ox + x:ox + x + w] = small
    heights.append(h)

# ---- 8방향 시트 ----
def eight():
    src = cv2.imdecode(np.fromfile(ROOT / 'Visuals' / 'GM-Admin-Skin-8Dir-8x4-v2.3.png', np.uint8), cv2.IMREAD_COLOR)
    H, W = src.shape[:2]
    cw, ch = W // 4, H // 8
    # 8행 4열 머리 위의 반투명 별: 같은 행 3열의 같은 자리를 얼굴 아래쪽에 맞춰 덮는다
    x0, y0, x1, y1 = 714, 1002, 776, 1060
    src[y0:y1, x0:x1] = src[y0:y1, x0 - cw:x1 - cw].copy()   # 옆 컷과 가로 216px 간격, 같은 높이
    b, g, r = [src[..., i].astype(int) for i in range(3)]
    solid = ~((r > 175) & (b > 175) & (g < 100))
    edge = solid & ~cv2.erode(solid.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=2).astype(bool)
    pinkish = (r > 60) & (b > 60) & (g < np.minimum(r, b) * 0.66)
    solid = solid & ~(edge & pinkish) & ~((r > 140) & (b > 140) & pinkish)
    count, labels, stats, centers = cv2.connectedComponentsWithStats(solid.astype(np.uint8), 8)
    cells = {}
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 12: continue
        cells.setdefault((int(centers[i][1] // ch), int(centers[i][0] // cw)), []).append(i)
    rows = []
    for row in range(8):
        cut = []
        for col in range(4):
            mask = np.isin(labels, cells[(row, col)])
            ys, xs = np.nonzero(mask)
            top, bottom, left, right = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            feet = xs[ys >= bottom - 22]
            cut.append((mask, left, top, right, bottom, (feet.min() + feet.max() + 1) / 2 - col * cw))
        rows.append(cut)
    scale = IDLE_HEIGHT / np.median([f[4] - f[2] for f in rows[0]])
    atlas = np.zeros((CELL * 8, CELL * 4, 4), np.uint8)
    for row, cut in enumerate(rows):
        anchor = np.median([f[5] for f in cut])   # 줄마다 같은 기준점: 걷는 동안 좌우로 떨지 않는다
        xs0 = [round(PIVOT[0] - (anchor + col * cw - f[1]) * scale) for col, f in enumerate(cut)]
        ws = [round((f[3] - f[1]) * scale) for f in cut]
        # 망치·망토가 넓은 줄은 잘리지 않을 만큼만 네 컷을 함께 옮긴다
        shift = max(0, -min(xs0)) - max(0, max(x + w for x, w in zip(xs0, ws)) - CELL)
        for col, (mask, left, top, right, bottom, _) in enumerate(cut):
            part = np.dstack([src[top:bottom, left:right], np.where(mask[top:bottom, left:right], 255, 0).astype(np.uint8)])
            part[part[..., 3] == 0] = 0
            small = cv2.resize(part, (round((right - left) * scale), round((bottom - top) * scale)), interpolation=cv2.INTER_NEAREST)
            h, w = small.shape[:2]
            x, y = xs0[col] + shift, PIVOT[1] - h
            assert 0 <= x and x + w <= CELL and y >= 0, (row, col, x, y, w, h)
            if shift and col == 0: print('row', row, 'shift', shift)
            atlas[row * CELL + y:row * CELL + y + h, col * CELL + x:col * CELL + x + w] = small
    return atlas


def defringe(img):
    """외곽 2px 안의 보랏빛(마젠타 배경 번짐)을 갈색 외곽선으로 바꾼다."""
    solid = img[..., 3] > 0
    near = solid & ~cv2.erode(solid.astype(np.uint8), np.ones((5, 5), np.uint8), borderValue=0).astype(bool)
    b, g, r = [img[..., i].astype(int) for i in range(3)]
    bad = near & (r > g) & (b > g * 1.1 + 4) & (b > r * 0.3) & (np.maximum(r, b) < 190)
    img[..., 0][bad] = (g[bad] * 0.8).astype(np.uint8)
    img[..., 2][bad] = np.minimum(r[bad], g[bad] * 1.6 + 24).astype(np.uint8)
    return img


full = defringe(np.vstack([eight(), atlas[CELL * 2:]]))
OUT.mkdir(parents=True, exist_ok=True)
cv2.imencode('.png', full)[1].tofile(OUT / 'gm_body_48x48.png')
json.dump({'cell': CELL, 'pivot': list(PIVOT), 'rows': ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw', 'attack', 'hurt']}, open(OUT / 'gm_v2.3.json', 'w'))
