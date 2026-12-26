#!/usr/bin/env python3
"""Visuals/GM-Fishing-v1.png (4x3 낚시·어종) → assets/fishing-v1/ (64x64).

마젠타는 가장자리에서 이어진 부분과 줄 안쪽의 순수 마젠타만 지운다. ✦ 워터마크는 칸 밖이라 버려진다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-Fishing-v1.png'
OUT = ROOT / 'assets/fishing-v1'
SIZE, OUTLINE = 64, (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
# 1344x756 기준 칸 (x0, y0, x1, y1)
XS, YS = (200, 438, 686, 920, 1160), (60, 270, 500, 700)
NAMES = ('fishing_rod', 'bobber_idle', 'bobber_bite', 'fishing_chest',
         'fish_sardine', 'fish_carp', 'fish_trout', 'fish_puffer',
         'fish_jelly', 'fish_golden_koi', 'fish_angler', 'fish_crystal_shrimp')


def cut(cell):
    v = cell.astype(int)
    r, g, b = v[..., 0], v[..., 1], v[..., 2]
    magenta = ((np.minimum(r, b) - g > 90) & (np.abs(r - b) < 80)).astype(np.uint8)
    pure = (r > 215) & (b > 215) & (g < 60)
    _, labels = cv2.connectedComponents(magenta, connectivity=4)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    solid = (~((np.isin(labels, border[border > 0]) & (magenta > 0)) | pure)).astype(np.uint8)
    n, parts, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = [i for i in range(1, n) if stats[i, 4] >= 14]      # 물방울·느낌표·반짝임은 남기고 점은 버린다
    return np.dstack([cell, np.where(np.isin(parts, keep), 255, 0).astype(np.uint8)])


def finish(rgba):
    ys, xs = np.nonzero(rgba[..., 3])
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3:4]]).astype(np.uint8)
    k = (SIZE - 2) / max(pre.shape[:2])
    w, h = round(pre.shape[1] * k), round(pre.shape[0] * k)
    small = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    solid = small[..., 3] >= 110
    rgb = np.clip(small[..., :3] * 255 / np.maximum(small[..., 3:4], 1), 0, 255)
    out = np.zeros((SIZE, SIZE, 4), np.uint8)
    x, y = (SIZE - w) // 2, (SIZE - h) // 2
    out[y:y + h, x:x + w][solid] = np.dstack([rgb, np.full(solid.shape, 255)])[solid].astype(np.uint8)
    body = (out[..., 3] > 0).astype(np.uint8)
    out[(cv2.dilate(body, CROSS) > 0) & (body == 0)] = OUTLINE
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.open(SRC).convert('RGB')
    if img.size != (1344, 756):
        img = img.resize((1344, 756), Image.LANCZOS)
    rgb = np.array(img)
    for i, name in enumerate(NAMES):
        x, y = i % 4, i // 4
        Image.fromarray(finish(cut(rgb[YS[y]:YS[y + 1], XS[x]:XS[x + 1]]))).save(OUT / f'{name}.png')


if __name__ == '__main__':
    main()
