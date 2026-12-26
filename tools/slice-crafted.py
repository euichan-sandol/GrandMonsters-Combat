#!/usr/bin/env python3
"""제작 전용 장비 시트 2장 → 96px 아이콘 9개 + 손 무기 rig 5개. 축소는 모두 최근접 이웃.
사용: python3 tools/slice-crafted.py   (assets/crafted-v1/source-*.png 를 읽는다)
"""
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent / 'assets' / 'crafted-v1'
OUTLINE = (0x14, 0x11, 0x14)   # #141114
# id → (열, 행). 빈 칸(워터마크만 있는 곳)은 적지 않는다.
WEAPONS = {'greatsword-frost': (0, 0), 'longbow-frost': (1, 0), 'ice-frost': (2, 0), 'mace-frost': (0, 1), 'tome-frost': (1, 1)}
GEAR = {'kkur-boots': (0, 0), 'spore-ring': (1, 0), 'golem-pauldron': (0, 1), 'giant-heart': (1, 1)}
LEN = {'greatsword-frost': 45, 'longbow-frost': 37, 'ice-frost': 38, 'mace-frost': 30, 'tome-frost': 18}


def cut(path, cols, rows, cell):
    """한 칸을 BGRA 로. 마젠타는 지우고, 작은 조각(워터마크·얼룩)은 버린다."""
    sheet = cv2.imread(str(path), cv2.IMREAD_COLOR)
    h, w = sheet.shape[:2]
    c, r = cell
    tile = sheet[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
    b, g, red = [tile[:, :, i].astype(int) for i in range(3)]
    # 바탕색(순수 마젠타)에 가까운 곳은 둘러싸인 틈(반지 안·활줄 사이·사슬 고리)까지 지운다
    key = (red > 205) & (b > 205) & (g < 90)
    # 가장자리에 남는 분홍 테두리: 지운 곳에 닿은 마젠타 빛 픽셀만 (보라색 보석은 남긴다)
    spill = (np.minimum(red, b) - g > 70) & (np.abs(red - b) < 60)
    for _ in range(2):
        near = cv2.dilate(key.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        key |= near & spill
    alpha = np.where(key, 0, 255).astype(np.uint8)
    # 윤곽 4px 안에 남은 분홍·보라 번짐은 색만 눌러 준다(투명해지지는 않는다)
    rim = (cv2.dilate(key.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~key & (np.minimum(red, b) - g > 30) & (red > b - 45)
    tile = tile.copy()
    tile[:, :, 2][rim] = np.minimum(red, g + 15)[rim]
    tile[:, :, 0][rim] = np.minimum(b, g + 30)[rim]
    n, labels, stats, _ = cv2.connectedComponentsWithStats(alpha, 8)
    big = stats[1:, cv2.CC_STAT_AREA].max()
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < big * 0.01:
            alpha[labels == i] = 0
    out = np.dstack([tile, alpha])
    out[alpha == 0] = 0
    ys, xs = np.nonzero(alpha)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def icon(art):
    h, w = art.shape[:2]
    side = max(h, w) * 96 // 90
    pad = np.zeros((side, side, 4), np.uint8)
    pad[(side - h) // 2:(side - h) // 2 + h, (side - w) // 2:(side - w) // 2 + w] = art
    return cv2.resize(pad, (96, 96), interpolation=cv2.INTER_NEAREST)


def rig(art, length):
    h, w = art.shape[:2]
    k = (length - 2) / max(h, w)
    small = cv2.resize(art, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_NEAREST)
    alpha = small[:, :, 3]
    rgb = small[:, :, :3]
    b, g, r = [rgb[:, :, i].astype(int) for i in range(3)]
    haze = (np.minimum(r, b) - g > 40)   # 손 무기에는 원래 보라색이 없다: 남은 번짐을 눌러 준다
    rgb[:, :, 2][haze] = np.minimum(r, g + 15)[haze]
    data = rgb[alpha > 0].astype(np.float32)
    _, label, center = cv2.kmeans(data, min(20, len(data)), None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    rgb[alpha > 0] = center[label.ravel()].astype(np.uint8)
    out = np.zeros((small.shape[0] + 2, small.shape[1] + 2, 4), np.uint8)
    out[1:-1, 1:-1] = small
    solid = out[:, :, 3] > 0
    edge = (cv2.dilate(solid.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))) > 0) & ~solid
    out[edge] = (*OUTLINE[::-1], 255)
    return out


def string(out):
    """활줄은 원본에서 3px 남짓이라 축소하면 끊긴다. 양 끝 사이를 한 줄로 다시 잇는다."""
    solid = out[:, :, 3] > 0
    h, w = solid.shape
    x = 2
    rows = np.nonzero(solid[:, :w // 3].any(axis=1))[0]
    for y in range(rows.min(), rows.max() + 1):
        out[y, x] = (235, 225, 200, 255)
        for near in (x - 1, x + 1):
            if not out[y, near, 3]:
                out[y, near] = (*OUTLINE[::-1], 255)
    return out


def grip(wid, out):
    a = out[:, :, 3] > 0
    h, w = a.shape
    if wid.startswith('longbow'):
        band = a[h * 2 // 5:h * 3 // 5]
        return [int(np.nonzero(band.any(axis=0))[0].max()) - 1, h // 2]
    if wid.startswith('tome'):
        return [w // 2, int(h * 0.6)]
    x = int(w * (0.14 if wid.startswith('greatsword') else 0.2))
    return [x, int(round(np.nonzero(a[:, x])[0].mean()))]


grips = {}
for sheet, cols, table in (('source-weapons.png', 3, WEAPONS), ('source-gear.png', 2, GEAR)):
    for wid, cell in table.items():
        art = cut(ROOT / sheet, cols, 2, cell)
        cv2.imwrite(str(ROOT / f'{wid}.png'), icon(art))
        if table is not WEAPONS:
            continue
        hand = rig(art, LEN[wid])
        if wid.startswith('longbow'):
            hand = string(hand)
        cv2.imwrite(str(ROOT / 'rig' / f'{wid}.png'), hand)
        grips[wid] = grip(wid, hand)
print(json.dumps(grips))
