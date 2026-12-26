# 태양 세트 그림: 서리·화룡 장비 도트를 금빛으로 다시 칠한다.
import cv2, numpy as np, os, glob
def gold(src, dst):
    im = cv2.imread(src, cv2.IMREAD_UNCHANGED)
    bgr, a = im[..., :3], im[..., 3]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.int16)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    dark = v < 55   # 외곽선은 그대로
    bright = v > 225
    h2 = np.where(bright, 28, np.where(v > 140, 22, 14))
    s2 = np.where(bright, np.minimum(s + 60, 150), np.clip(s + 90, 150, 240))
    v2 = np.clip(v * 1.06, 0, 255)
    out = np.stack([h2, s2, v2], -1).astype(np.uint8)
    out = cv2.cvtColor(out, cv2.COLOR_HSV2BGR)
    out[dark] = bgr[dark]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    cv2.imwrite(dst, np.dstack([out, a]))
base = 'assets/crafted-v1/'
pairs = {'greatsword-frost': 'greatsword-sun', 'longbow-frost': 'longbow-sun', 'ice-frost': 'ice-sun', 'mace-frost': 'mace-sun', 'tome-frost': 'tome-sun'}
for a, b in pairs.items():
    gold(base + a + '.png', base + b + '.png'); gold(base + 'rig/' + a + '.png', base + 'rig/' + b + '.png')
gold(base + 'claw-inferno.png', base + 'claw-sun.png')
gold(base + 'golem-pauldron.png', base + 'sun-armor.png')
# 태양 발톱의 손 그림은 build_dragon_kin_v23.py 가 만든다.
