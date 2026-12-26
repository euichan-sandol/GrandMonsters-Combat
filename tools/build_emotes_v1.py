#!/usr/bin/env python3
"""Visuals/GM-Emotes-v1.png (4x3 말풍선) → assets/emotes-v1/ (48x48).

마젠타는 가장자리에서 이어진 부분만 지운다(하트·화남 그림의 분홍·보라는 남긴다). ✦ 워터마크는 칸 밖이라 버려진다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-Emotes-v1.png'
OUT = ROOT / 'assets/emotes-v1'
SIZE, OUTLINE = 48, (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
XS, YS = (357, 567, 776, 986), (176, 381, 587)      # 칸 가운데
HALF = (80, 78)
NAMES = ('exclaim', 'question', 'heart', 'smile', 'sweat', 'angry', 'thumbs', 'zzz', 'crown', 'dizzy', 'fire', 'duel')


def cut(cell):
    v = cell.astype(int)
    r, g, b = v[..., 0], v[..., 1], v[..., 2]
    magenta = ((np.minimum(r, b) - g > 60) & (np.abs(r - b) < 90)).astype(np.uint8)
    _, labels = cv2.connectedComponents(magenta, connectivity=4)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    solid = (~(np.isin(labels, border[border > 0]) & (magenta > 0))).astype(np.uint8)
    n, parts, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    main = 1 + int(np.argmax(stats[1:, 4]))
    return np.dstack([cell, np.where(parts == main, 255, 0).astype(np.uint8)])


def finish(rgba):
    ys, xs = np.nonzero(rgba[..., 3])
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3:4]]).astype(np.uint8)
    k = (SIZE - 2) / max(pre.shape[:2])
    w, h = round(pre.shape[1] * k), round(pre.shape[0] * k)
    small = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    solid = small[..., 3] >= 128
    rgb = np.clip(small[..., :3] * 255 / np.maximum(small[..., 3:4], 1), 0, 255)
    out = np.zeros((SIZE, SIZE, 4), np.uint8)
    x, y = (SIZE - w) // 2, (SIZE - h) // 2
    out[y:y + h, x:x + w][solid] = np.dstack([rgb, np.full(solid.shape, 255)])[solid].astype(np.uint8)
    body = (out[..., 3] > 0).astype(np.uint8)
    out[(cv2.dilate(body, CROSS) > 0) & (body == 0)] = OUTLINE
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rgb = np.array(Image.open(SRC).convert('RGB'))
    for i, name in enumerate(NAMES):
        x, y = XS[i % 4], YS[i // 4]
        Image.fromarray(finish(cut(rgb[y - HALF[1]:y + HALF[1], x - HALF[0]:x + HALF[0]]))).save(OUT / f'emote_{name}.png')


if __name__ == '__main__':
    main()
