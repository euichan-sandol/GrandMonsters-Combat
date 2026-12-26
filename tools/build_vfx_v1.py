#!/usr/bin/env python3
"""Visuals/GM-VFX-v1.png (4x4: 베기·물보라·화염·번개, 4프레임) → assets/vfx-v1/.

마젠타 키잉(번짐 제거), 오른쪽 ✦ 워터마크는 4칸 밖이라 잘라 낸다. 프레임마다 가운데를 맞추고
(물보라만 바닥 물결이 흔들리지 않게 밑변 정렬) 1px 어두운 외곽선을 두른다.
결과: vfx-v1.png (128px 칸, 가로 4프레임 x 세로 4종) 와 종류별 vfx_*.png.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-VFX-v1.png'
OUT = ROOT / 'assets/vfx-v1'
CELL = 128
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
NAMES = ['vfx_slash', 'vfx_water', 'vfx_fire', 'vfx_lightning']
EDGE = [(16, 32, 72), (14, 44, 82), (74, 24, 14), (30, 36, 96)]
# 원본 1344x756 기준 칸 경계(비율). 오른쪽 끝(워터마크)은 버린다
XS = [230, 450, 680, 910, 1145]
YS = [0, 200, 390, 560, 756]


def keyed():
    rgb = np.array(Image.open(SRC).convert('RGB')).astype(int)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    background = (r > 180) & (b > 180) & (g < 90)
    pinkish = (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 110)
    for _ in range(6):
        background |= cv2.dilate(background.astype(np.uint8), CROSS).astype(bool) & pinkish
    background |= (r > 140) & (b > 140) & (g < 60)
    # 남은 가장자리의 분홍 기운은 색만 눌러 준다
    near = cv2.dilate(background.astype(np.uint8), CROSS, iterations=2).astype(bool) & ~background & pinkish
    rgb[..., 0][near] = np.minimum(r[near], g[near] + 30)
    return np.dstack([rgb, np.where(background, 0, 255)]).astype(np.uint8)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.open(SRC)
    sx, sy = img.width / 1344, img.height / 756
    sheet = keyed()
    out = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
    for row, name in enumerate(NAMES):
        frames = []
        for col in range(4):
            cell = sheet[int(YS[row] * sy):int(YS[row + 1] * sy), int(XS[col] * sx):int(XS[col + 1] * sx)]
            ys, xs = np.nonzero(cell[..., 3])
            frames.append(cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
        scale = (CELL - 4) / max(max(f.shape[:2]) for f in frames)   # 한 줄은 같은 배율(커지는 흐름 유지)
        floor = (CELL + round(max(f.shape[0] for f in frames) * scale)) // 2
        for col, f in enumerate(frames):
            w, h = max(1, round(f.shape[1] * scale)), max(1, round(f.shape[0] * scale))
            premul = f.astype(np.float32)
            premul[..., :3] *= premul[..., 3:] / 255
            small = cv2.resize(premul, (w, h), interpolation=cv2.INTER_AREA)
            alpha = small[..., 3]
            small[..., :3] *= (255 / np.maximum(alpha, 1))[..., None]
            cell = np.zeros((CELL, CELL, 4), np.uint8)
            x = (CELL - w) // 2
            y = floor - h if name == 'vfx_water' else (CELL - h) // 2
            cell[y:y + h, x:x + w] = np.clip(small, 0, 255).astype(np.uint8)
            solid = cell[..., 3] > 100
            cell[..., 3] = np.where(solid, 255, 0)
            cell[~solid] = 0
            cell[cv2.dilate(solid.astype(np.uint8), CROSS).astype(bool) & ~solid] = (*EDGE[row], 255)
            out[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL] = cell
        Image.fromarray(out[row * CELL:(row + 1) * CELL]).save(OUT / f'{name}.png')
    Image.fromarray(out).save(OUT / 'vfx-v1.png')


if __name__ == '__main__':
    main()
