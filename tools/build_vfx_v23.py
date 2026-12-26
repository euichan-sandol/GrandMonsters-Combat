# 희귀 보물상자(4행x4열)·전투 공용 VFX(4행x5열) 시트 → assets/vfx-v2.3.
# 마젠타 제거, 분홍 테두리 정리, 반짝이 워터마크 제거, 최근접 리샘플. 결과는 칸 크기가 같은 시트 한 장씩이다.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'vfx-v2.3'
OUT.mkdir(parents=True, exist_ok=True)


def read(name):
    return cv2.imdecode(np.fromfile(ROOT / 'Visuals' / name, np.uint8), cv2.IMREAD_COLOR)


def key(sheet):
    b, g, r = [sheet[..., i].astype(int) for i in range(3)]
    pink = np.minimum(r, b) - g
    solid = (~((r > 190) & (b > 190) & (pink > 130))).astype(np.uint8)
    # 테두리에 번진 분홍빛은 두 겹까지 벗긴다
    for _ in range(2):
        edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(bool)
        solid[edge & (pink > 70) & (r > 135) & (b > 135) & (g < 110)] = 0
    rgba = np.dstack([sheet, solid * 255]).astype(np.uint8)
    # 남은 테두리의 분홍 기운은 초록에 맞춰 눌러 준다(보라색 몸통 안쪽은 건드리지 않는다)
    edge = solid.astype(bool) & ~cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(bool)
    fix = edge & (pink > 45) & (r > 120) & (b > 120) & (g < 120)
    for c in (0, 2):
        rgba[..., c][fix] = np.minimum(rgba[..., c][fix].astype(int), g[fix] + 45).astype(np.uint8)
    rgba[solid == 0] = 0
    return rgba


def pack(rgba, cols, rows, src_cell, anchors, out_cell, scale, name):
    """anchors[row] = (cell 안 x, 시트 y): 원본의 이 점이 결과 칸의 pivot 에 온다."""
    pivot = out_cell[2], out_cell[3]
    w, h = out_cell[0], out_cell[1]
    out = np.zeros((h * rows, w * cols, 4), np.uint8)
    for row in range(rows):
        for col in range(cols):
            ax = col * src_cell + anchors[row][0]
            ay = anchors[row][1]
            m = np.float32([[scale, 0, pivot[0] - ax * scale], [0, scale, pivot[1] - ay * scale]])
            x0, x1 = int(col * src_cell), int((col + 1) * src_cell)
            y0, y1 = rows_y[row], rows_y[row + 1]
            part = np.zeros_like(rgba)
            part[y0:y1, x0:x1] = rgba[y0:y1, x0:x1]
            out[row * h:(row + 1) * h, col * w:(col + 1) * w] = cv2.warpAffine(part, m, (w, h), flags=cv2.INTER_NEAREST)
    lost = sum(1 for row in range(rows) for col in range(cols) if out[row * h:(row + 1) * h, col * w:(col + 1) * w, 3].sum() == 0)
    assert not lost, (name, 'empty cells', lost)
    cv2.imencode('.png', out)[1].tofile(OUT / (name + '.png'))


# 보물상자: 칸 256, 줄마다 바닥선 하나(떨어지는 높이를 남긴다). 결과 칸 64x64, 바닥 중앙 (32,60), 상자 폭 약 38px
chest = key(read('GM-Rare-Chest-4x4-v2.3.png'))
rows_y = [0, 256, 505, 760, 1024]
pack(chest, 4, 4, 256, [(128, 233), (128, 485), (128, 741), (128, 996)], (64, 64, 32, 60), 0.232, 'rare-drop-chest')

# 전투 VFX: 칸 204.8, 줄마다 중심 하나. 결과 칸 128x128, 중심 (64,64)
fx = key(read('GM-Combat-VFX-4x5-v2.3.png'))
rows_y = [0, 256, 512, 768, 1024]
# 4행 5번째 칸의 분홍 반짝이 워터마크: 얼음(파랑)이 아닌 붉은 기 있는 점을 지운다
roi = fx[840:970, 860:950]
mark = (roi[..., 3] > 0) & (roi[..., 2].astype(int) > roi[..., 1].astype(int) + 25)
roi[cv2.dilate(mark.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & (roi[..., 2].astype(int) + 8 > roi[..., 0].astype(int))] = 0
pack(fx, 5, 4, 204.8, [(102.4, 130), (102.4, 385), (102.4, 640), (102.4, 898)], (128, 128, 64, 64), 0.6, 'combat-vfx')

(OUT / 'vfx_v2.3.json').write_text(json.dumps({'chest': {'cell': [64, 64], 'pivot': [32, 60], 'cols': 4, 'rows': 4},
                                                'combat': {'cell': [128, 128], 'pivot': [64, 64], 'cols': 5, 'rows': 4}}), encoding='utf-8')
