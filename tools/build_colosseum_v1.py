#!/usr/bin/env python3
"""Visuals/GM-Colosseum-v1.png (3x2) → assets/colosseum-v1/.

윗줄 바닥 타일 3종(모래는 이음매 없게), 아랫줄 소품 3종(마젠타 키잉, 밑변 가운데 기준, 1px 어두운 외곽선).
소품 그림 폭 / 2.5 가 화면의 논리 px 다. 게이트 오른쪽의 ✦ 워터마크는 좌우 대칭인 왼쪽 그림으로 메운다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-Colosseum-v1.png'
OUT = ROOT / 'assets/colosseum-v1'
OUTLINE = (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
TILES = {'tile_sand': (106, 61), 'tile_border': (515, 61), 'tile_emblem': (922, 61)}   # 왼쪽 위, 316x315
PROPS = {'prop_pillar': ((186, 425, 165, 290), 50), 'prop_fence': ((512, 462, 318, 242), 105),
         'prop_gate': ((925, 422, 305, 292), 145)}                                    # (원본 상자, 저장 폭)
GATE_AXIS = 2159          # 게이트 좌우 대칭: 오른쪽 x 의 짝은 GATE_AXIS - x
FENCE_SLOPE = 0.347       # 원본 울타리가 오른쪽으로 올라가는 기울기


def keyed(rgb):
    v = rgb.astype(int)
    r, g, b = v[..., 0], v[..., 1], v[..., 2]
    background = (r > 190) & (b > 190) & (g < 100)
    pinkish = (np.minimum(r, b) - g > 60) & (np.abs(r - b) < 90)
    for _ in range(8):
        background |= cv2.dilate(background.astype(np.uint8), CROSS).astype(bool) & pinkish
    background |= (r > 110) & (b > 110) & (g < 75) & (np.abs(r - b) < 70)
    return np.dstack([rgb, np.where(background, 0, 255).astype(np.uint8)])


def patch_watermark(rgb):
    out = rgb.copy()
    for y in range(600, 672):
        for x in range(1198, 1256):
            if abs(x - 1227) + abs(y - 636) <= 34:
                out[y, x] = rgb[y, GATE_AXIS - x]
    return out


def seamless(tile, band=40):
    """가장자리를 반 칸 밀어 둔 복사본과 섞어 이어 붙여도 티가 안 나게 한다."""
    h, w = tile.shape[:2]
    rolled = np.roll(tile, (h // 2, w // 2), axis=(0, 1))
    y, x = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)).astype(np.float32)
    a = np.clip(edge / band, 0, 1)[..., None]
    return (tile * a + rolled * (1 - a)).astype(np.uint8)


def finish(rgba, width):
    ys, xs = np.nonzero(rgba[..., 3])
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3:4]]).astype(np.uint8)
    h = round(pre.shape[0] * (width - 2) / pre.shape[1])
    small = cv2.resize(pre, (width - 2, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    solid = small[..., 3] >= 128
    rgb = np.clip(small[..., :3] * 255 / np.maximum(small[..., 3:4], 1), 0, 255)
    out = np.zeros((h + 2, width, 4), np.uint8)
    out[1:-1, 1:-1][solid] = np.dstack([rgb, np.full(solid.shape, 255)])[solid].astype(np.uint8)
    body = (out[..., 3] > 0).astype(np.uint8)
    out[(cv2.dilate(body, CROSS) > 0) & (body == 0)] = OUTLINE
    return out


def save(name, array):
    Image.fromarray(array).save(OUT / (name + '.png'))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rgb = patch_watermark(np.array(Image.open(SRC).convert('RGB')))
    for name, (x, y) in TILES.items():
        tile = rgb[y:y + 315, x:x + 316]
        if name == 'tile_sand':
            tile = seamless(tile)
        save(name, cv2.resize(tile, (256, 256), interpolation=cv2.INTER_AREA))
    # 테두리 타일의 윗변 돌띠: 타원을 따라 이어 붙일 긴 조각
    strip = rgb[62:114, 558:788]
    half = np.roll(strip, strip.shape[1] // 2, axis=1)
    x = np.arange(strip.shape[1])
    a = np.clip(np.minimum(x, x[::-1]) / 24, 0, 1)[None, :, None]
    save('border_strip', cv2.resize((strip * a + half * (1 - a)).astype(np.uint8), (144, 32), interpolation=cv2.INTER_AREA))
    cut = keyed(rgb)
    for name, ((x, y, w, h), width) in PROPS.items():
        piece = cut[y:y + h, x:x + w]
        save(name, finish(piece, width))
        if name == 'prop_fence':   # 위·아래 담에 쓰는 수평 울타리(세로로 밀어 기울기 제거)
            m = np.float32([[1, 0, 0], [FENCE_SLOPE, 1, 0]])
            flat = cv2.warpAffine(piece, m, (w, h + round(FENCE_SLOPE * w)), flags=cv2.INTER_NEAREST)
            save('prop_fence_flat', finish(flat, width))


if __name__ == '__main__':
    main()
