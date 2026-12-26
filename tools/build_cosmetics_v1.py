#!/usr/bin/env python3
"""Visuals/GM-Cosmetics-v1.png (4x4) → assets/cosmetics-v1/.

1~3행은 4프레임 애니메이션(해파리 등불, 얼음 날개+불꽃, 산호 왕관), 4행은 발자국 4종.
마젠타 키잉과 분홍 테두리 제거. 우측 하단 ✦ 워터마크는 칸 밖이라 잘려 나간다.
애니메이션은 모든 프레임을 같은 기준점에서 잘라 흔들림이 없다. 날개 행은 날개와 불꽃(_top)을 따로 저장한다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-Cosmetics-v1.png'
OUT = ROOT / 'assets/cosmetics-v1'
CENTERS = (420, 588, 756, 924)                 # 열 가운데
OUTLINE = (38, 24, 34, 255)


def keyed():
    rgb = np.array(Image.open(SRC).convert('RGB')).astype(int)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    background = (r > 190) & (b > 190) & (g < 100)
    pinkish = (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 90)
    cross = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
    for _ in range(14):                        # 배경에 닿은 분홍 빛 번짐을 한 겹씩 벗긴다
        background |= cv2.dilate(background.astype(np.uint8), cross).astype(bool) & pinkish
    return np.dstack([rgb, np.where(background, 0, 255)]).astype(np.uint8)


def shrink(rgba, size, outline):
    premul = rgba.astype(np.float32)
    premul[..., :3] *= premul[..., 3:] / 255
    small = cv2.resize(premul, size, interpolation=cv2.INTER_AREA)
    alpha = small[..., 3]
    small[..., :3] *= (255 / np.maximum(alpha, 1))[..., None]
    out = np.clip(small, 0, 255).astype(np.uint8)
    solid = alpha > 110
    out[..., 3] = np.where(solid, 255, 0)
    out[~solid] = 0
    if outline:
        ring = cv2.dilate(solid.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))).astype(bool) & ~solid
        out[ring] = OUTLINE
    return Image.fromarray(out)


def frames(sheet, top, bottom, half, scale):
    size = (round(half * 2 * scale), round((bottom - top) * scale))
    return [shrink(sheet[top:bottom, cx - half:cx + half], size, True) for cx in CENTERS]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = keyed()
    for i, img in enumerate(frames(sheet, 56, 196, 70, 0.24)):
        img.save(OUT / f'back_jelly_{i}.png')
        if i == 0:
            img.crop(img.getbbox()).save(OUT / 'back_jelly_icon.png')
    # 날개 행: 가운데 위의 불꽃 덩어리만 떼어 낸다
    flame = np.zeros(sheet.shape[:2], bool)
    band = sheet[222:345, :, 3] > 0
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(band.astype(np.uint8), connectivity=8)
    for n in range(1, count):
        x, y = centroids[n]
        if min(abs(x - cx) for cx in CENTERS) < 24 and y + 222 < 292:
            flame[222:345][labels == n] = True
    wings, fire = sheet.copy(), sheet.copy()
    wings[flame] = 0
    fire[~flame] = 0
    for i, (w, f) in enumerate(zip(frames(wings, 230, 345, 82, 0.34), frames(fire, 232, 294, 30, 0.26))):
        w.save(OUT / f'wing_ice_flame_{i}.png')
        f.save(OUT / f'wing_ice_flame_top_{i}.png')
    icon = frames(sheet, 232, 345, 82, 0.34)[0]
    icon.crop(icon.getbbox()).save(OUT / 'wing_ice_flame_icon.png')
    for i, img in enumerate(frames(sheet, 420, 512, 66, 0.27)):
        img.save(OUT / f'crown_coral_{i}.png')
        if i == 1:
            img.crop(img.getbbox()).save(OUT / 'crown_coral_icon.png')
    for name, cx in zip(('water', 'snow', 'sakura', 'paw'), CENTERS):
        img = shrink(sheet[590:700, cx - 65:cx + 65], (40, 34), False)
        img.crop(img.getbbox()).save(OUT / f'trail_{name}.png')
        img.crop(img.getbbox()).save(OUT / f'trail_{name}_icon.png')


if __name__ == '__main__':
    main()
