# 멍충한 SD 상점 NPC 시트(#FF00FF 배경, 2행 x 2열) → 48x48 대기 2프레임씩 (피벗 24,46, 최근접 이웃)
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Shop-NPCs-Derpy-SD-v2.3.png'
OUT = ROOT / 'assets' / 'shop-npcs-derpy-v2.3-gemini'
CELL, PIVOT, TALLEST = 48, (24, 46), 44
NAMES = ['blacksmith', 'potion']   # 행 순서, 열 = 대기 0·1

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
b, g, r = [bgr[..., i].astype(int) for i in range(3)]
solid = cv2.erode((~((r > 205) & (b > 205) & (g < 75))).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
edge = solid & ~cv2.erode(solid.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3).astype(bool)
solid &= ~(edge & (r > 45) & (b > 45) & (g < np.minimum(r, b) * 0.62))
solid[:, 1160:] = False   # 오른쪽 아래 ✦ 표시 제외

H, W = solid.shape
boxes = {}
for row, name in enumerate(NAMES):
    for col in range(2):
        y0, x0 = row * H // 2, (0, W // 2)[col]
        ys, xs = np.nonzero(solid[y0:y0 + H // 2, x0:x0 + W // 2])
        ys, xs = ys + y0, xs + x0
        top, bottom = ys.min(), ys.max() + 1
        feet = xs[ys >= bottom - 20]
        cx = (feet.min() + feet.max() + 1) / 2
        boxes[f'{name}_idle_{col}'] = (xs.min(), top, xs.max() + 1, bottom, cx)

# 네 컷 같은 배율. 발밑을 피벗에 두고 망치·물약이 잘리지 않는 가장 큰 크기
scale = min(min(TALLEST / (bt - tp), PIVOT[0] / (cx - x0), (CELL - PIVOT[0]) / (x1 - cx)) for x0, tp, x1, bt, cx in boxes.values())

OUT.mkdir(parents=True, exist_ok=True)
rgba = np.dstack([bgr, np.where(solid, 255, 0).astype(np.uint8)])
heights = {}
for name, (x0, top, x1, bottom, cx) in boxes.items():
    cut = np.where(solid[top:bottom, x0:x1, None], rgba[top:bottom, x0:x1], 0).astype(np.uint8)
    small = cv2.resize(cut, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    h, w = small.shape[:2]
    left = max(0, min(CELL - w, round(PIVOT[0] - (cx - x0) * scale)))
    out = np.zeros((CELL, CELL, 4), np.uint8)
    out[PIVOT[1] - h:PIVOT[1], left:left + w] = small
    cv2.imencode('.png', out)[1].tofile(OUT / f'{name}.png')
    heights[name] = h

json.dump({'cell': CELL, 'pivot': list(PIVOT), 'frameMs': 600, 'heights': heights,
           'npcs': {n: [f'{n}_idle_0.png', f'{n}_idle_1.png'] for n in NAMES}},
          open(OUT / 'shop_npcs_v2.3.json', 'w'), indent=1)
print(scale, heights)
