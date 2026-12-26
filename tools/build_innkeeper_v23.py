# 고양이 여관주인 시트(#FF00FF 배경, 2행 x 2열) → 48x48 4컷 (피벗 24,46, 최근접 이웃). 상점 NPC 규격과 같다.
# 1행 = 대기 0·1, 2행 = 국자·눈웃음. 오른쪽 아래 ✦ 표시는 같은 자세인 1행 오른쪽 컷의 그림으로 덮어 지운다.
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-NPC-Innkeeper-Cat-Derpy-SD-v2.3.png'
OUT = ROOT / 'assets' / 'shop-npcs-derpy-v2.3-gemini'
CELL, PIVOT, TALLEST = 48, (24, 46), 44
NAMES = ['idle_0', 'idle_1', 'ladle', 'smile']

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
H, W = bgr.shape[:2]
# 워터마크 지우기: 네 번째 컷의 그 자리를 두 번째 컷의 같은 자리(세로 이동만)로 바꾼다. 두 컷의 꼬리는 같은 그림이다.
def key(img):
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
x0, y0, x1, y1 = 868, 868, 945, 945                      # ✦ 를 감싸는 칸
probe = key(bgr[y0 - 40:y1 + 40, 600:860])                # 워터마크 밖의 몸 부분으로 세로 어긋남을 찾는다
match = cv2.matchTemplate(key(bgr[y0 - 40 - H // 2 - 12:y1 + 40 - H // 2 + 12, 600:860]), probe, cv2.TM_SQDIFF)
dy = H // 2 + 12 - cv2.minMaxLoc(match)[2][1]
bgr[y0:y1, x0:x1] = bgr[y0 - dy:y1 - dy, x0:x1]

b, g, r = [bgr[..., i].astype(int) for i in range(3)]
solid = cv2.erode((~((r > 205) & (b > 205) & (g < 75))).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
edge = solid & ~cv2.erode(solid.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3).astype(bool)
solid &= ~(edge & (r > 45) & (b > 45) & (g < np.minimum(r, b) * 0.62))
solid &= ~((r > 150) & (b > 150) & (g < np.minimum(r, b) * 0.62))   # 국자 손잡이 안쪽처럼 둘러싸인 배경색

boxes = {}
for k, name in enumerate(NAMES):
    qy, qx = (k // 2) * H // 2, (k % 2) * W // 2
    ys, xs = np.nonzero(solid[qy:qy + H // 2, qx:qx + W // 2])
    ys, xs = ys + qy, xs + qx
    top, bottom = ys.min(), ys.max() + 1
    feet = xs[ys >= bottom - 20]
    boxes[name] = (xs.min(), top, xs.max() + 1, bottom, (feet.min() + feet.max() + 1) / 2)
scale = min(min(TALLEST / (bt - tp), PIVOT[0] / (cx - a), (CELL - PIVOT[0]) / (z - cx)) for a, tp, z, bt, cx in boxes.values())

OUT.mkdir(parents=True, exist_ok=True)
rgba = np.dstack([bgr, np.where(solid, 255, 0).astype(np.uint8)])
heights = {}
for name, (a, top, z, bottom, cx) in boxes.items():
    cut = np.where(solid[top:bottom, a:z, None], rgba[top:bottom, a:z], 0).astype(np.uint8)
    small = cv2.resize(cut, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    h, w = small.shape[:2]
    left = max(0, min(CELL - w, round(PIVOT[0] - (cx - a) * scale)))
    out = np.zeros((CELL, CELL, 4), np.uint8)
    out[PIVOT[1] - h:PIVOT[1], left:left + w] = small
    cv2.imencode('.png', out)[1].tofile(OUT / f'innkeeper_{name}.png')
    heights[name] = h
json.dump({'cell': CELL, 'pivot': list(PIVOT), 'frameMs': 600, 'heights': heights,
           'idle': ['innkeeper_idle_0.png', 'innkeeper_idle_1.png'], 'ladle': 'innkeeper_ladle.png', 'smile': 'innkeeper_smile.png'},
          open(OUT / 'innkeeper_v2.3.json', 'w'), indent=1)
print(scale, dy, heights)
