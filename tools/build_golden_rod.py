#!/usr/bin/env python3
"""Visuals/GM-GoldenRod-v1.png → assets/fishing-v1/fishing_golden_rod.png(96), bobber_golden.png(64)."""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-GoldenRod-v1.png'
OUT = ROOT / 'assets/fishing-v1'
OUTLINE = (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
# 1024x1024 기준 칸 (x0, y0, x1, y1), 결과 크기, 남길 알파 문턱(낚싯줄이 가늘어 낮게 둔다). ✦ 워터마크는 칸 밖이다.
PARTS = {'fishing_golden_rod': ((110, 310, 530, 720), 96, 60), 'bobber_golden': ((590, 420, 920, 680), 64, 110)}


def cut(cell):
    v = cell.astype(int)
    r, g, b = v[..., 0], v[..., 1], v[..., 2]
    magenta = ((np.minimum(r, b) - g > 90) & (np.abs(r - b) < 80)).astype(np.uint8)
    pure = (r > 205) & (b > 205) & (g < 80)
    _, labels = cv2.connectedComponents(magenta, connectivity=4)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    solid = (~((np.isin(labels, border[border > 0]) & (magenta > 0)) | pure)).astype(np.uint8)
    n, parts, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = [i for i in range(1, n) if stats[i, 4] >= 14]
    # 마젠타 번짐 제거: 붉고 파랑이 초록보다 센 분홍 기운만 누른다(하늘색 물결은 r < g 라 그대로)
    cell = cell.copy()
    pink = (v[..., 0] > v[..., 1]) & (v[..., 2] > v[..., 1])
    cell[..., 2][pink] = cell[..., 1][pink]
    cell[..., 1][pink] = np.maximum(v[..., 1], v[..., 0] * 7 // 10)[pink]
    return np.dstack([cell, np.where(np.isin(parts, keep), 255, 0).astype(np.uint8)])


def finish(rgba, size, threshold):
    ys, xs = np.nonzero(rgba[..., 3])
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3:4]]).astype(np.uint8)
    k = (size - 2) / max(pre.shape[:2])
    w, h = round(pre.shape[1] * k), round(pre.shape[0] * k)
    small = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    solid = small[..., 3] >= threshold
    rgb = np.clip(small[..., :3] * 255 / np.maximum(small[..., 3:4], 1), 0, 255)
    out = np.zeros((size, size, 4), np.uint8)
    x, y = (size - w) // 2, (size - h) // 2
    out[y:y + h, x:x + w][solid] = np.dstack([rgb, np.full(solid.shape, 255)])[solid].astype(np.uint8)
    body = (out[..., 3] > 0).astype(np.uint8)
    out[(cv2.dilate(body, CROSS) > 0) & (body == 0)] = OUTLINE
    return out


def main():
    img = Image.open(SRC).convert('RGB')
    if img.size != (1024, 1024):
        img = img.resize((1024, 1024), Image.LANCZOS)
    rgb = np.array(img)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, ((x0, y0, x1, y1), size, threshold) in PARTS.items():
        Image.fromarray(finish(cut(rgb[y0:y1, x0:x1]), size, threshold)).save(OUT / f'{name}.png')


if __name__ == '__main__':
    main()
