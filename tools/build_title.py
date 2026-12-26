"""타이틀 그림: 오른쪽 아래의 생성 도구 별 표시를 지우고 모바일에서 가벼운 JPEG 로 저장한다.
좌표는 1344x756 원본에 맞춘 값이다. 원본을 새 그림으로 바꾸면 별 위치를 다시 확인해야 한다."""
from pathlib import Path
import numpy as np
import cv2
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals/GM-Title-Screen-v1.png'
OUT = ROOT / 'assets/title-v1/title.jpg'
a = np.array(Image.open(SRC).convert('RGB')).astype(float)
assert a.shape[:2] == (756, 1344), '원본 크기가 달라졌습니다. 별 위치를 다시 맞추세요.'

# 1) 반투명 흰 별: 덧씌운 흰색(불투명도 0.286)을 역산해 밑그림을 되살린다.
x0, y0, n, ss = 1188, 600, 72, 4
yy, xx = np.mgrid[0:n * ss, 0:n * ss]
X = np.abs((xx + .5) / ss + x0 - 1224.0) / 26.2
Y = np.abs((yy + .5) / ss + y0 - 636.0) / 26.5
alpha = (0.286 * (X ** .657 + Y ** .657 <= 1).astype(float).reshape(n, ss, n, ss).mean((1, 3)))[..., None]
a[y0:y0 + n, x0:x0 + n] = np.clip((a[y0:y0 + n, x0:x0 + n] - alpha * 255) / (1 - alpha), 0, 255)
a = a.round().astype(np.uint8)

# 2) 풀밭 위의 진한 별: 밝고 채도 낮은 덩어리를 골라 주변 그림으로 메운다.
x0, y0 = 1256, 676
tile = a[y0:y0 + 54, x0:x0 + 56].copy()
hsv = cv2.cvtColor(tile, cv2.COLOR_RGB2HSV)
count, label, stats, _ = cv2.connectedComponentsWithStats(((hsv[..., 1] < 90) & (hsv[..., 2] > 120)).astype(np.uint8))
star = (label == max(range(1, count), key=lambda i: stats[i, 4])).astype(np.uint8)
mask = cv2.dilate(star, np.ones((3, 3), np.uint8), iterations=2) * 255
a[y0:y0 + 54, x0:x0 + 56] = cv2.inpaint(tile, mask, 4, cv2.INPAINT_TELEA)

OUT.parent.mkdir(parents=True, exist_ok=True)
Image.fromarray(a).save(OUT, quality=90)
