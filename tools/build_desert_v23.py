# 태양의 사막(ZONE 5) 시트 4장(#FF00FF 배경) → assets/desert-v1. 상자 좌표는 1344x756 시트 기준.
from pathlib import Path
from PIL import Image
import numpy as np
import cv2

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'desert-v1'

def load(name):
    """마젠타를 알파로 되돌린다. 빛·연기처럼 배경과 섞인 곳은 반투명으로 남긴다."""
    a = np.array(Image.open(OUT / name).convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.clip((np.minimum(r, b) - g) / 235.0, 0, 1)
    alpha = np.clip(1 - (m - 0.22) / 0.68, 0, 1)
    alpha[alpha < 0.12] = 0
    safe = np.maximum(alpha, 0.12)[..., None]
    rgb = np.clip((a - (1 - alpha[..., None]) * np.array([255, 0, 255], np.float32)) / safe, 0, 255)
    edge = (alpha < 1)[..., None]
    spill = np.maximum(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0)[..., None]
    rgb = np.where(edge, rgb - spill * np.array([1, 0, 1], np.float32), rgb)
    return np.dstack([rgb, alpha * 255]).astype(np.uint8)

def cut(img, box, trim=True):
    x0, y0, x1, y1 = box
    piece = img[y0:y1, x0:x1].copy()
    n, lab, st, _ = cv2.connectedComponentsWithStats((piece[..., 3] > 40).astype(np.uint8), 8)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < 8:
            piece[lab == i] = 0
    if not trim:
        return piece
    ys, xs = np.nonzero(piece[..., 3] > 20)
    return piece[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def save(name, piece, height=None, width=None):
    im = Image.fromarray(piece)
    if height or width:
        s = height / im.height if height else width / im.width
        im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    im.save(OUT / (name + '.png'))
    return im.size

tiles = load('source-tiles.png')
for i, name in enumerate(['sand', 'dune', 'cracked', 'grass', 'water', 'brick']):
    x = [105, 300, 495, 691, 886, 1081][i]
    # 바닥 타일: 안쪽만 잘라 64px(화면 32px 의 2배). 이음매가 덜 보이게 화면에서 거울로 번갈아 깐다
    Image.fromarray(tiles[104:246, x + 8:x + 150, :3]).resize((64, 64), Image.LANCZOS).save(OUT / f't_{name}.png')
for name, cx, h in [('palm', 183, 128), ('cactus', 378, 92), ('rocks', 574, 76), ('pillar', 769, 104), ('jars', 964, 66), ('relic', 1172, 92)]:
    save(name, cut(tiles, (cx - 92, 328, cx + 92, 488)), height=h)
for name, cx, h in [('sphinx_head', 183, 96), ('brazier', 379, 80), ('plate_sun', 574, None), ('plate_moon', 769, None), ('plate_star', 965, None)]:
    piece = cut(tiles, (cx - 92, 556, cx + 92, 716))
    save(name, piece, height=h) if h else save(name, piece, width=104)

mobs = load('source-monsters.png')
COLS = [(250, 472), (478, 712), (716, 958), (966, 1192)]
for name, (y0, y1), h in [('mummy', (122, 278), 84), ('scorpion', (282, 432), 80), ('sandworm', (438, 584), 92), ('sand_golem', (588, 744), 108)]:
    pieces = [cut(mobs, (x0, y0, x1, y1)) for x0, x1 in COLS]
    s = h / pieces[0].shape[0]
    w = max(round(p.shape[1] * s) for p in pieces) + 2
    hh = max(round(p.shape[0] * s) for p in pieces) + 2
    for frame, p in zip(['idle0', 'idle1', 'attack', 'hit'], pieces):
        im = Image.fromarray(p).resize((round(p.shape[1] * s), round(p.shape[0] * s)), Image.LANCZOS)
        cell = Image.new('RGBA', (w, hh)); cell.alpha_composite(im, ((w - im.width) // 2, hh - 1 - im.height))
        cell.save(OUT / f'{name}_{frame}.png')
    print(name, w, hh)

boss = load('source-anubis.png')
ROWS = [((80, 233), [172, 421, 671, 921, 1170], ['idle0', 'idle1', 'walk0', 'walk1', 'teleport']),
        ((262, 409), [172, 421, 671, 921, 1170], ['melee0', 'melee1', 'melee2', 'wave', 'thrust']),
        ((438, 598), [172, 421, 671, 921, 1170], ['summon', 'beam', 'storm', 'roar', 'barrier']),
        ((620, 727), [421, 671, 921], ['hit', 'stun', 'down'])]
for (y0, y1), centers, names in ROWS:
    for cx, name in zip(centers, names):
        p = cut(boss, (cx - 124, y0, cx + 124, y1), trim=False)
        ys, xs = np.nonzero(p[..., 3] > 60)
        p = p[ys.min():ys.max() + 1]
        cell = np.zeros((170, 248, 4), np.uint8)   # 발밑 = (124, 168)
        cell[168 - p.shape[0]:168, :] = p
        Image.fromarray(cell).save(OUT / f'anubis_{name}.png')

items = load('source-items.png')
for name, (x0, x1) in zip(['sphinx_idle', 'sphinx_happy', 'sphinx_curse'], [(214, 500), (530, 820), (862, 1140)]):
    save(name, cut(items, (x0, 90, x1, 304)), height=150)
for name, cx in [('item_tear', 325), ('item_relic', 500), ('item_shard', 672), ('item_seal', 840), ('item_stone', 1016)]:
    p = cut(items, (cx - 70, 374, cx + 70, 476))
    side = max(p.shape[:2]) + 4
    sq = Image.new('RGBA', (side, side)); sq.alpha_composite(Image.fromarray(p), ((side - p.shape[1]) // 2, (side - p.shape[0]) // 2))
    sq.resize((96, 96), Image.LANCZOS).save(OUT / (name + '.png'))
for name, cx in [('portal_sealed', 376), ('portal_open', 672), ('tornado', 959)]:
    save(name, cut(items, (cx - 104, 540, cx + 104, 716)), height=128)
