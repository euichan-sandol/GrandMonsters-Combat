#!/usr/bin/env python3
"""Visuals/GM-CampProps-v1.png (2x2) → assets/campprops-v1/.

마젠타 키잉, 우측 하단 ✦ 워터마크는 소품 밖이라 버려진다. 화면은 그림 폭 / 2.5 를 논리 px 로 쓴다.
모닥불 세트는 앞뒤로 가려지게 조각(화덕·통나무 의자·삼각대·꼬치·장작)을 따로, 텐트 세트는 천막·팻말·돗자리를 따로 저장한다.
모든 조각은 밑변 가운데가 배치 기준점이다. 1px 어두운 외곽선을 두른다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/GM-CampProps-v1.png'
OUT = ROOT / 'assets/campprops-v1'
SCALE = 0.82                       # 원본 → 저장 (논리 px 는 여기서 다시 2.5 로 나눈다)
OUTLINE = (38, 24, 34, 255)
CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
# 조각 이름 → 원본에서의 (x, y, w, h). 같은 상자 안의 다른 조각은 polygon 으로 지운다
PIECES = {
    'prop_campfire': (278, 160, 240, 196),   # 화덕 불꽃 + 앞쪽 마시멜로 꼬치
    'prop_stump_l': (232, 204, 78, 76),
    'prop_stump_r': (536, 204, 78, 76),
    'prop_tripod': (290, 108, 95, 110),
    'prop_stick': (462, 140, 92, 78),
    'prop_logs': (484, 287, 82, 62),
    'prop_twig': (338, 317, 55, 28),
    'prop_aquarium': (760, 46, 327, 320),
    'prop_pedestal': (220, 405, 410, 302),
}
# 텐트 세트: 돗자리(바닥에 깔림)를 다각형으로 떼어 낸다
MAT = np.array([(735, 652), (772, 626), (772, 590), (844, 590), (848, 608), (884, 628), (912, 634), (975, 640), (975, 700), (866, 716)])
SIGN = (716, 532, 78, 100)
TENT = (770, 404, 362, 254)


def keyed():
    rgb = np.array(Image.open(SRC).convert('RGB')).astype(int)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    background = (r > 190) & (b > 190) & (g < 100)
    pinkish = (np.minimum(r, b) - g > 60) & (np.abs(r - b) < 90)
    for _ in range(8):             # 배경에 닿은 분홍 번짐을 한 겹씩 벗긴다
        background |= cv2.dilate(background.astype(np.uint8), CROSS).astype(bool) & pinkish
    # 바닥에 깔린 짙은 자홍 그림자·번짐도 배경이다
    background |= (r > 110) & (b > 110) & (g < 75) & (np.abs(r - b) < 70)
    return np.dstack([rgb, np.where(background, 0, 255)]).astype(np.uint8)


def biggest_parts(rgba, box, small=20):
    """상자 안에서 상자 가장자리에 걸친 이웃 조각을 지운다(가장 큰 덩어리와 그 안의 작은 것만 남김)."""
    x, y, w, h = box
    piece = rgba[y:y + h, x:x + w].copy()
    n, labels, stats, _ = cv2.connectedComponentsWithStats((piece[..., 3] > 0).astype(np.uint8), connectivity=8)
    if n <= 1:
        return piece
    main = 1 + int(np.argmax(stats[1:, 4]))
    for i in range(1, n):
        cx, cy, cw, ch, area = stats[i]
        edge = cx == 0 or cy == 0 or cx + cw == w or cy + ch == h
        if i != main and (edge or area < small):
            piece[labels == i] = 0
    return piece


def save(piece, name):
    ys, xs = np.nonzero(piece[..., 3])
    piece = piece[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    size = (round(piece.shape[1] * SCALE), round(piece.shape[0] * SCALE))
    premul = piece.astype(np.float32)
    premul[..., :3] *= premul[..., 3:] / 255
    small = cv2.resize(premul, size, interpolation=cv2.INTER_AREA)
    alpha = small[..., 3]
    small[..., :3] *= (255 / np.maximum(alpha, 1))[..., None]
    out = np.pad(np.clip(small, 0, 255).astype(np.uint8), ((1, 1), (1, 1), (0, 0)))
    solid = out[..., 3] > 120
    out[..., 3] = np.where(solid, 255, 0)
    out[~solid] = 0
    out[cv2.dilate(solid.astype(np.uint8), CROSS).astype(bool) & ~solid] = OUTLINE
    Image.fromarray(out).save(OUT / f'{name}.png')


def flames(rgba):
    """화덕의 불꽃(밝은 주황·노랑)만 떼어 흔들리는 6프레임을 만든다."""
    crop = rgba[150:262, 378:466].copy()
    r, g, b = (crop[..., i].astype(int) for i in range(3))
    fire = (crop[..., 3] > 0) & (r > 215) & (r - b > 90) & (g > 80)
    fire = cv2.morphologyEx(fire.astype(np.uint8), cv2.MORPH_OPEN, CROSS)
    # 흰 속불까지 채운다
    outline, _ = cv2.findContours(fire, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(fire, outline, -1, 1, cv2.FILLED)
    # 돌의 주황빛 반사가 섞여 들면 흔들릴 때 따로 논다: 가장 큰 불꽃과 그 위의 불티만 남긴다
    n, labels, stats, mid = cv2.connectedComponentsWithStats(fire, connectivity=8)
    main = 1 + int(np.argmax(stats[1:, 4]))
    left, right = stats[main, 0], stats[main, 0] + stats[main, 2]
    for k in range(1, n):
        if k != main and not (left <= mid[k][0] <= right and mid[k][1] < stats[main, 1] + stats[main, 3] * 0.45):
            fire[labels == k] = 0
    crop[fire == 0] = 0
    h, w = crop.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    for i in range(6):
        phase = i / 6 * 2 * np.pi
        lift = (ys - h) / h                       # 밑은 고정, 끝일수록 많이 흔들린다
        map_x = xs + np.sin(phase + ys / 14) * 4 * -lift
        map_y = h - (h - ys) / (1 + 0.08 * np.sin(phase * 2))
        frame = cv2.remap(crop, map_x.astype(np.float32), map_y.astype(np.float32), cv2.INTER_NEAREST)
        size = (round(w * SCALE), round(h * SCALE))
        Image.fromarray(cv2.resize(frame, size, interpolation=cv2.INTER_NEAREST)).save(OUT / f'flame_{i}.png')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = keyed()
    for name, box in PIECES.items():
        x, y, w, h = box
        save(sheet[y:y + h, x:x + w] if name in ('prop_pedestal', 'prop_aquarium') else biggest_parts(sheet, box), name)
    # 랜턴 둘레에 남는 분홍 빛 번짐을 지운다
    glow = sheet[470:570, 790:860]
    rgb = glow[..., :3].astype(int)
    glow[(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1] > 60)] = 0
    mat_area = np.zeros(sheet.shape[:2], np.uint8)
    cv2.fillPoly(mat_area, [MAT], 1)
    mat, rest = sheet.copy(), sheet.copy()
    mat[mat_area == 0] = 0
    rest[mat_area > 0] = 0
    save(mat, 'prop_mat')
    save(biggest_parts(rest, SIGN), 'prop_sign')
    tent = rest.copy()
    x, y, w, h = SIGN
    tent[y:y + h, x:x + w - 6] = 0
    save(biggest_parts(tent, TENT, 600), 'prop_tent')
    flames(sheet)


if __name__ == '__main__':
    main()
