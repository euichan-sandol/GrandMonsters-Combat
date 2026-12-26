# 상위 신발 아이콘: 꾸르탄 장화 도트를 사막(남색+금)·심해(청록+진주) 색으로 다시 칠하고 보석을 박는다.
import cv2, numpy as np
BASE = 'assets/crafted-v1/'
im = cv2.imread(BASE + 'kkur-boots.png', cv2.IMREAD_UNCHANGED)
bgr, a = im[..., :3], im[..., 3]
hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.int16)
h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
dark = v < 50                        # 외곽선은 그대로
tusk = (s < 110) & (v > 150)         # 뿔 장식
metal = (~tusk) & (h >= 16) & (h <= 35) & (v > 170)   # 버클

def paint(mask, out, hue, sat, val):
    out[..., 0][mask] = hue
    out[..., 1][mask] = np.clip(sat, 0, 255)[mask] if np.ndim(sat) else sat
    out[..., 2][mask] = np.clip(val, 0, 255)[mask]

def build(name, leather, horn, buckle, gem, shine):
    out = hsv.copy()
    paint(~(dark | tusk | metal), out, leather[0], np.full_like(s, leather[1]), v * leather[2])
    paint(tusk & ~dark, out, horn[0], np.full_like(s, horn[1]), v * horn[2])
    paint(metal & ~dark, out, buckle[0], np.full_like(s, buckle[1]), v * buckle[2])
    img = cv2.cvtColor(out.astype(np.uint8), cv2.COLOR_HSV2BGR)
    img[dark] = bgr[dark]
    rgba = np.dstack([img, a])
    # 장화 목의 보석(왼쪽·오른쪽)
    for x, y in ((37, 34), (73, 42)):
        cv2.circle(rgba, (x, y), 6, (28, 14, 32, 255), -1)
        cv2.circle(rgba, (x, y), 4, gem + (255,), -1)
        cv2.rectangle(rgba, (x - 2, y - 2), (x - 1, y - 1), shine + (255,), -1)
    cv2.imwrite(BASE + name + '.png', rgba)

build('sandstorm-boots', (114, 170, 0.95), (22, 210, 1.1), (24, 220, 1.1), (60, 60, 235), (220, 220, 255))
build('tide-boots', (94, 180, 1.05), (92, 90, 1.12), (88, 150, 1.1), (245, 236, 225), (255, 255, 255))
