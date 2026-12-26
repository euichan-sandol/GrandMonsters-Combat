#!/usr/bin/env python3
"""Visuals/GM-ComicSkins-v1.png(4x2) → assets/skins-v1/: 상점 아이콘 <id>.png(64) 와 손에 드는 그림 <id>_rig.png."""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-ComicSkins-v1.png'
OUT = ROOT / 'assets/skins-v1'
OUTLINE = (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
W, H = 1344, 756
STAR = (1224.5, 636.0, 24.0)   # ✦ 워터마크 중심과 반지름(식빵 모서리에 겹친 반투명 흰 별)
# id, 칸(열, 행), 그림의 기운 각(무기: 손잡이→머리, 도), 손에 드는 크기(무기: 눕힌 길이, 방패: 세운 높이)
PARTS = [
    ('skin_wpn_leek', 0, 0, 37, 38), ('skin_wpn_mallet', 1, 0, 46, 36), ('skin_wpn_pan', 2, 0, 43, 36), ('skin_wpn_catpaw', 3, 0, 47, 36),
    ('skin_shd_potlid', 0, 1, None, 19), ('skin_shd_board', 1, 1, None, 21), ('skin_shd_panlid', 2, 1, None, 19), ('skin_shd_toast', 3, 1, None, 20),
]


def unmark(rgb):
    """워터마크는 흰색을 옅게 덮은 것이라, 덮인 비율만큼 되돌린다."""
    cx, cy, r = STAR
    y, x = np.mgrid[0:H * 1, 0:W * 1].astype(np.float32)
    cover = np.zeros((H, W), np.float32)
    for ox in (-.33, 0, .33):
        for oy in (-.33, 0, .33):
            d = (np.abs(x + ox - cx) / r) ** .62 + (np.abs(y + oy - cy) / r) ** .62
            cover += (d <= 1) / 9
    pure = (cover > .99) & (rgb[..., 0] > 245) & (rgb[..., 2] > 245) & (rgb[..., 1] < 150)
    alpha = np.median(rgb[..., 1][pure]) / 255 if pure.any() else .33
    a = (cover * alpha)[..., None]
    return np.clip((rgb.astype(np.float32) - 255 * a) / (1 - a), 0, 255).astype(np.uint8)


def cut(cell):
    v = cell.astype(int)
    r, g, b = v[..., 0], v[..., 1], v[..., 2]
    key = (np.minimum(r, b) - g > 120) & (np.abs(r - b) < 70) & (r > 170)   # 고양이 발의 분홍은 g 가 높아 남는다
    solid = (~key).astype(np.uint8)
    solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, CROSS)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = np.isin(labels, [i for i in range(1, n) if stats[i, 4] >= 30])
    out = cell.copy()
    # 가장자리 마젠타 번짐 제거(경계 3px 안의 보랏빛만)
    edge = keep & (cv2.erode(keep.astype(np.uint8), CROSS, iterations=3) == 0)
    spill = edge & (r - g > 40) & (b - g > 40)
    out[..., 0][spill] = (g + (r - g) // 4)[spill]
    out[..., 2][spill] = (g + (b - g) // 4)[spill]
    return np.dstack([out, np.where(keep, 255, 0).astype(np.uint8)])


def trim(rgba):
    ys, xs = np.nonzero(rgba[..., 3] > 0)
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def shrink(rgba, width, height):
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3:4]]).astype(np.uint8)
    small = cv2.resize(pre, (width, height), interpolation=cv2.INTER_AREA).astype(np.float32)
    solid = small[..., 3] >= 120
    rgb = np.clip(small[..., :3] * 255 / np.maximum(small[..., 3:4], 1), 0, 255)
    out = np.zeros((height + 2, width + 2, 4), np.uint8)
    out[1:-1, 1:-1][solid] = np.dstack([rgb, np.full(solid.shape, 255)])[solid].astype(np.uint8)
    body = (out[..., 3] > 0).astype(np.uint8)
    out[(cv2.dilate(body, CROSS) > 0) & (body == 0)] = OUTLINE
    return out


def main():
    img = Image.open(SRC).convert('RGB')
    if img.size != (W, H):
        img = img.resize((W, H), Image.LANCZOS)
    rgb = unmark(np.array(img))
    OUT.mkdir(parents=True, exist_ok=True)
    for name, col, row, tilt, size in PARTS:
        rgba = trim(cut(rgb[row * H // 2:(row + 1) * H // 2, col * W // 4:(col + 1) * W // 4]))
        # 아이콘: 64x64 가운데
        k = 62 / max(rgba.shape[:2])
        art = shrink(rgba, round(rgba.shape[1] * k) - 2, round(rgba.shape[0] * k) - 2)
        icon = np.zeros((64, 64, 4), np.uint8)
        y, x = (64 - art.shape[0]) // 2, (64 - art.shape[1]) // 2
        icon[y:y + art.shape[0], x:x + art.shape[1]] = art
        Image.fromarray(icon).save(OUT / f'{name}.png')
        # 손에 드는 그림: 무기는 손잡이가 왼쪽, 머리가 +x 를 향하게 눕힌다. 반짝이 같은 떨어진 조각은 뺀다.
        held = rgba
        n, labels, stats, _ = cv2.connectedComponentsWithStats((held[..., 3] > 0).astype(np.uint8), connectivity=8)
        held = held.copy()
        held[labels != 1 + int(np.argmax(stats[1:, 4]))] = 0
        if tilt is not None:
            held = trim(np.array(Image.fromarray(held).rotate(-tilt, Image.BICUBIC, expand=True)))
            k = size / held.shape[1]
        else:
            k = size / held.shape[0]
        held = shrink(held, max(1, round(held.shape[1] * k)), max(1, round(held.shape[0] * k)))
        Image.fromarray(held).save(OUT / f'{name}_rig.png')
        if tilt is not None:   # 손잡이 끝에서 5px 안쪽의 가운데 높이
            ys = np.nonzero(held[:, 3:9, 3])[0]
            print(name, held.shape[1], held.shape[0], 'grip', [6, int(round(ys.mean()))])
        else:
            print(name, held.shape[1], held.shape[0], 'grip', [held.shape[1] // 2, held.shape[0] // 2])


if __name__ == '__main__':
    main()
