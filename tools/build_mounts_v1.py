#!/usr/bin/env python3
"""Visuals/GM-Mounts-v1.png (4x4: 행=탈것, 열=idle0·idle1·move0·move1) → assets/mounts-v1/.

마젠타 키잉과 분홍 테두리 제거, 반투명 ✦ 워터마크 되돌리기, 도트 크기로 줄이고 1px 어두운 외곽선,
모든 프레임은 같은 크기(72x52)에서 아래 가운데가 접지점이다.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/mounts-v1'
IDS = ('mount_cat', 'mount_anubis', 'mount_abyssal', 'mount_slime')
FRAMES = ('idle0', 'idle1', 'move0', 'move1')
W, H, GROUND = 72, 52, 50          # 프레임 크기와 접지선
SCALE = 0.235
OUTLINE = (38, 24, 34, 255)


def unmark(rgb):
    """우측 하단 ✦(흰색 29% 덧칠, 네 갈래 별)를 걷어 낸다."""
    cx, cy, radius, alpha = 1224, 636, 25, 0.29
    ys, xs = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    star = (np.abs((xs - cx) / radius) ** 0.62 + np.abs((ys - cy) / radius) ** 0.62) <= 1
    rgb[star] = np.clip((rgb[star] - alpha * 255) / (1 - alpha), 0, 255)
    return rgb


def grow(mask):
    out = mask.copy()
    out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
    return out


def key(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    background = (r > 190) & (b > 190) & (g < 100)
    pinkish = (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 90)
    for _ in range(3):             # 배경에 닿은 분홍 번짐을 한 겹씩 벗긴다
        background |= grow(background) & pinkish
    return ~background


def biggest(mask):
    """가장 큰 덩어리(본체)의 범위. 물방울·반짝이는 접지점 계산에서 뺀다."""
    seen = np.zeros_like(mask)
    best = []
    for y, x in zip(*np.nonzero(mask)):
        if seen[y, x]:
            continue
        stack, found = [(y, x)], []
        seen[y, x] = True
        while stack:
            cy, cx = stack.pop()
            found.append((cy, cx))
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        if len(found) > len(best):
            best = found
    ys, xs = zip(*best)
    return min(xs), max(xs) + 1, max(ys) + 1


def shrink(rgb, solid):
    """투명 부분의 색이 섞이지 않게 미리 곱해서 줄이고, 알파는 0/255 로 자른다."""
    size = (round(solid.shape[1] * SCALE), round(solid.shape[0] * SCALE))
    a = solid.astype(np.float32)
    resize = lambda c: np.asarray(Image.fromarray(c.astype(np.float32), 'F').resize(size, Image.BOX))
    cover = resize(a)
    color = np.stack([resize(rgb[..., i] * a) for i in range(3)], -1) / np.maximum(cover, 1e-6)[..., None]
    out = np.zeros((size[1], size[0], 4), np.uint8)
    hard = cover >= 0.45
    out[hard, :3] = np.clip(color[hard] + .5, 0, 255)
    out[hard, 3] = 255
    out[grow(hard) & ~hard] = OUTLINE
    return out


def main():
    rgb = unmark(np.asarray(Image.open(ROOT / 'Visuals/GM-Mounts-v1.png').convert('RGB')).astype(np.float64))
    solid = key(rgb)
    ch, cw = rgb.shape[0] // 4, rgb.shape[1] // 4
    OUT.mkdir(parents=True, exist_ok=True)
    for row, name in enumerate(IDS):
        for col, frame in enumerate(FRAMES):
            cell = slice(row * ch, (row + 1) * ch), slice(col * cw, (col + 1) * cw)
            m = solid[cell]
            x0, x1, bottom = biggest(m)
            small = Image.fromarray(shrink(rgb[cell], m), 'RGBA')
            canvas = Image.new('RGBA', (W, H))
            canvas.alpha_composite(small, (W // 2 - round((x0 + x1) / 2 * SCALE), GROUND - round(bottom * SCALE)))
            canvas.save(OUT / f'{name}_{frame}.png')
            if col == 0:
                box = canvas.getbbox()
                art = canvas.crop(box)
                side = max(art.size) + 4
                icon = Image.new('RGBA', (side, side))
                icon.alpha_composite(art, ((side - art.width) // 2, (side - art.height) // 2))
                icon.save(OUT / f'{name}_icon.png')
            print(name, frame, canvas.getbbox())


if __name__ == '__main__':
    main()
