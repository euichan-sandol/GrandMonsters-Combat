#!/usr/bin/env python3
"""Visuals/GM-Weapons-Abyssal-v1.png (4x2) → assets/abyssal-weapons-v1/<id>.png (96x96, 기존 제작 아이콘 규격).

마젠타 키잉·분홍 테두리 제거, 우측 하단 ✦ 워터마크 되돌린 뒤 함께 제거, 1px 어두운 외곽선, 가운데 정렬.
"""
from pathlib import Path

import numpy as np
from PIL import Image

from build_mounts_v1 import OUTLINE, grow, key, unmark

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/abyssal-weapons-v1'
IDS = ('abyss_sword', 'abyss_greatsword', 'abyss_shield', 'abyss_bow',
       'abyss_staff', 'abyss_gauntlet', 'abyss_lute', 'abyss_cannon')
SIZE, ART = 96, 90      # 캔버스와 그림이 차지하는 최대 변(외곽선 2px 별도)


def fit(rgb, solid):
    """본체에 맞춰 잘라 ART 안에 줄인다. 미리 곱해서 줄여 분홍빛이 섞이지 않게 한다."""
    ys, xs = np.nonzero(solid)
    box = slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1)
    rgb, a = rgb[box], solid[box].astype(np.float32)
    scale = ART / max(a.shape)
    size = (max(1, round(a.shape[1] * scale)), max(1, round(a.shape[0] * scale)))
    resize = lambda c: np.asarray(Image.fromarray(c.astype(np.float32), 'F').resize(size, Image.BOX))
    cover = resize(a)
    color = np.stack([resize(rgb[..., i] * a) for i in range(3)], -1) / np.maximum(cover, 1e-6)[..., None]
    out = np.zeros((SIZE, SIZE), bool)
    x0, y0 = (SIZE - size[0]) // 2, (SIZE - size[1]) // 2
    hard = cover >= 0.38      # 활시위처럼 가는 선이 끊기지 않게 낮게 자른다
    out[y0:y0 + size[1], x0:x0 + size[0]] = hard
    img = np.zeros((SIZE, SIZE, 4), np.uint8)
    img[y0:y0 + size[1], x0:x0 + size[0]][hard, :3] = np.clip(color[hard] + .5, 0, 255)
    img[out, 3] = 255
    img[grow(out) & ~out] = OUTLINE
    return Image.fromarray(img, 'RGBA')


def main():
    rgb = unmark(np.asarray(Image.open(ROOT / 'Visuals/GM-Weapons-Abyssal-v1.png').convert('RGB')).astype(np.float64))
    solid = key(rgb)
    ch, cw = rgb.shape[0] // 2, rgb.shape[1] // 4
    OUT.mkdir(parents=True, exist_ok=True)
    for n, name in enumerate(IDS):
        row, col = divmod(n, 4)
        cell = slice(row * ch, (row + 1) * ch), slice(col * cw, (col + 1) * cw)
        icon = fit(rgb[cell], solid[cell])
        icon.save(OUT / f'{name}.png')
        print(name, icon.getbbox())


if __name__ == '__main__':
    main()
