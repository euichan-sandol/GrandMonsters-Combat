# 컴팩트 2x2 NPC 시트(마젠타 배경, 8px 도트) → 48x48 네 컷(피벗 24,46, 키 44, 최근접 이웃)
#   python3 tools/build_npc_compact_v23.py
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'shop-npcs-derpy-v2.3-gemini'
CELL, PIVOT, TALL, DOT = 48, (24, 46), 44, 8


def frames(path):
    rgb = np.array(Image.open(path).convert('RGB'))
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    solid = ~((r > 150) & (b > 150) & (g < 90))
    solid &= ~((r > 200) & (b > 200) & (g < 200))     # 오른쪽 아래 반짝이 표식
    out = []
    for q in range(4):
        y0, x0 = (q // 2) * 512, (q % 2) * 512
        ys, xs = np.nonzero(solid[y0:y0 + 512, x0:x0 + 512])
        top, left = ys.min() + y0, xs.min() + x0
        h, w = round((ys.max() + 1 - ys.min()) / DOT), round((xs.max() + 1 - xs.min()) / DOT)
        yy, xx = top + np.arange(h) * DOT + DOT // 2, left + np.arange(w) * DOT + DOT // 2
        rgba = np.dstack([rgb[np.ix_(yy, xx)], solid[np.ix_(yy, xx)] * 255]).astype(np.uint8)
        rgba[rgba[..., 3] == 0] = 0
        out.append(rgba)
    return out


def feet_center(f):
    xs = np.nonzero(f[-3:, :, 3])[1]
    return int(round((xs.min() + xs.max() + 1) / 2))


def shrink(src, drop_rows):
    """키를 줄일 때 최근접 이웃으로 뭉개면 감은 눈 같은 1px 선이 사라진다.
    네 컷을 발 기준으로 겹친 뒤, 이웃과 가장 비슷한 줄·칸을 네 컷에서 똑같이 뺀다."""
    h = src[0].shape[0]
    assert all(f.shape[0] == h for f in src)
    cs = [feet_center(f) for f in src]
    left, right = max(cs), max(f.shape[1] - c for f, c in zip(src, cs))
    stack = np.zeros((4, h, left + right, 4), int)
    for i, (f, c) in enumerate(zip(src, cs)):
        stack[i, :, left - c:left - c + f.shape[1]] = f
    for axis, count in ((1, drop_rows), (2, round(drop_rows * (left + right) / h))):
        gone = []
        for _ in range(count):
            diff = np.abs(np.diff(stack, axis=axis)).sum(axis=tuple(a for a in range(4) if a != axis))
            order = [i + 1 for i in np.argsort(diff)]
            pick = next(i for i in order if all(abs(i - g) > 2 for g in gone))
            stack = np.delete(stack, pick, axis=axis)
            gone = [g - (g > pick) for g in gone] + [pick]
    out = []
    for f in stack.astype(np.uint8):
        xs = np.nonzero(f[..., 3].any(axis=0))[0]
        out.append(f[:, xs.min():xs.max() + 1])
    return out


def despeckle(cell):
    """배경 마젠타가 섞여 혼자 떠 있는 분홍·보라 점은 이웃의 가장 어두운 색으로 바꾼다."""
    a = cell.astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    tint = (a[..., 3] > 0) & (b >= 90) & (g < 120) & (b > g * 1.4)
    for y, x in zip(*np.nonzero(tint)):
        near = [(y + dy, x + dx) for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        if not any(tint[p] for p in near):
            solid = [cell[p] for p in near if cell[p][3]]
            cell[y, x] = min(solid, key=lambda c: int(c[:3].sum()))


def cells(path):
    src = frames(path)
    if src[0].shape[0] > TALL:
        src = shrink(src, src[0].shape[0] - TALL)
    assert max(f.shape[0] for f in src) == TALL, [f.shape for f in src]
    fit = [(f, feet_center(f)) for f in src]
    # 네 컷 모두 같은 발 위치. 가장 넓은 컷이 잘리지 않을 만큼만 옮긴다
    left, right = max(c for _, c in fit), max(f.shape[1] - c for f, c in fit)
    px = min(max(PIVOT[0], left), CELL - right)
    out = []
    for f, c in fit:
        cell = np.zeros((CELL, CELL, 4), np.uint8)
        y, x = PIVOT[1] - f.shape[0], px - c
        assert x >= 0 and x + f.shape[1] <= CELL and y >= 0, (x, y, f.shape)
        cell[y:y + f.shape[0], x:x + f.shape[1]] = f
        despeckle(cell)
        out.append(Image.fromarray(cell))
    return out


cat = cells(ROOT / 'Visuals' / 'GM-Blacksmith-Cat-2x2-compact-v2.3.png')
sheet = Image.new('RGBA', (CELL * 2, CELL * 2))
for i, c in enumerate(cat):
    sheet.paste(c, ((i % 2) * CELL, (i // 2) * CELL))
sheet.save(OUT / 'blacksmith-cat.png')
for name, c in zip(['potion_idle_0', 'potion_idle_1', 'potion_wink', 'potion_cheer'],
                   cells(ROOT / 'Visuals' / 'GM-Potion-NPC-2x2-compact-v2.3.png')):
    c.save(OUT / f'{name}.png')
