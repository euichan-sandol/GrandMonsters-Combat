# 06~14번 도트 시트: 워터마크 역합성 제거 → 마젠타 제거 → 칸 분리 → 규격화(nearest). 원본: assets/pack2-v1/source/
import os, sys
import numpy as np
import cv2
from PIL import Image
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'build_top5_art_v1.py'), encoding='utf-8').read().split('# ① 무기')[0].replace("'top5-v1'", "'pack2-v1'"))

# 반짝이 워터마크는 모든 시트에서 (W-120, H-120) 자리의 반투명 흰색이다. 빈 칸이 있는 09번에서 불투명도 틀을 뜬다.
def raw(name):
    return load(name)
t, tbg = raw('09_consumables_sheet_3x2')
R = 30
def window(a):
    cx, cy = a.shape[1] - 120, a.shape[0] - 120
    return a[cy - R:cy + R, cx - R:cx + R]
ALPHA = np.clip((window(t)[..., 1] - tbg[1] - 4) / (255 - tbg[1]), 0, 0.9)
ALPHA[ALPHA < 0.015] = 0

def clean(name):
    a, bg = load(name)
    w = window(a)
    al = ALPHA[..., None]
    w[:] = np.clip((w - al * 255) / (1 - al), 0, 255)
    return a, bg

def nearest(art, w, h, scale, bottom=False):
    nw, nh = max(1, round(art.shape[1] * scale)), max(1, round(art.shape[0] * scale))
    small = cv2.resize(art, (nw, nh), interpolation=cv2.INTER_NEAREST)
    al = np.where(small[..., 3:] >= 128, 255, 0)
    img = np.dstack([np.where(al > 0, small[..., :3], 0), al]).clip(0, 255).astype(np.uint8)
    canvas = np.zeros((h, w, 4), np.uint8)
    x, y = (w - nw) // 2, (h - nh) if bottom else (h - nh) // 2
    canvas[y:y + nh, x:x + nw] = img
    return Image.fromarray(canvas, 'RGBA')

def defringe(art, at=12):   # 자주색이 없어야 하는 그림은 남은 분홍 기를 전부 뺀다
    ex = np.clip(magenta(art) - at, 0, None)
    art[..., 0] -= ex
    art[..., 2] -= ex
    return art

def sheet(name, cols, rows, names, folder, size, common=False, inset=6, purple=True, flood=105, bottom=False, plain=()):
    a, bg = clean(name)
    arts = [bbox(key(c, bg, flood, purple)) for c, _ in zip(cells(a, cols, rows, inset), names)]
    k = (size - 2) / max(max(x.shape[:2]) for x in arts)
    arts = [defringe(x) if n in plain else x for n, x in zip(names, arts)]
    for n, art in zip(names, arts):
        save(nearest(art, size, size, k if common else (size - 2) / max(art.shape[:2]), bottom), folder, n)

sheet('06_abyssal_weapons_sheet_3x1', 3, 1, ['harp', 'hammer', 'tome'], 'weapons', 96)
sheet('07_crafting_materials_sheet_3x2', 3, 2, ['iron', 'log', 'leather', 'cloth', 'fang', 'core'], 'mats', 48, plain=('iron', 'log', 'leather', 'fang', 'core'))
sheet('08_gems_sheet_4x2', 4, 2, ['ruby', 'sapphire', 'emerald', 'topaz', 'amethyst', 'diamond', 'onyx', 'aquamarine'], 'gems', 48, common=True)
sheet('09_consumables_sheet_3x2', 3, 2, ['hp', 'mp', 'shard', 'meat', 'bread'], 'food', 48)
sheet('11_boss_portraits_sheet_3x1', 3, 1, ['frost', 'abyss', 'volcano'], 'boss', 96, common=True, plain=('volcano', 'frost'))
sheet('12_quick_pings_sheet_3x2', 3, 2, ['attack', 'heal', 'warn', 'gather', 'ok'], 'pings', 48, inset=14, purple=False, plain=('attack', 'warn', 'ok'))

# ⑩ 관중·소품
a, bg = clean('10_shelter_npcs_props_sheet_4x2')
c10 = list(cells(a, 4, 2, 6))
fans = [bbox(key(c, bg, 105, True)) for c in c10[:4]]
k = 46 / max(x.shape[0] for x in fans)
for n, art in zip(['fan_a0', 'fan_a1', 'fan_b0', 'fan_b1'], fans):
    save(nearest(art, 48, 48, k, True), 'shelter', n)
for n, c in zip(['banner', 'stall', 'bunting', 'sign'], c10[4:]):
    art = bbox(key(c, bg, 105, True))
    k = 96 / max(art.shape[:2])
    save(nearest(art, round(art.shape[1] * k), round(art.shape[0] * k), k), 'shelter', n)

# ⑭ 화산 소품
a, bg = clean('14_volcanic_floor_props_sheet_4x2')
for (n, size), c in zip([('crack', 96), ('obsidian', 72), ('basalt', 72), ('rubble', 72), ('pool', 96), ('pillar', 80), ('ash', 64), ('chain', 80)], cells(a, 4, 2, 6)):
    art = defringe(bbox(key(c, bg, 105, False)))
    k = size / max(art.shape[:2])
    save(nearest(art, round(art.shape[1] * k), round(art.shape[0] * k), k), 'volcano', n)

# ⑬ 빛 효과: G 로 불투명도, 따뜻한 빛/찬 빛은 R-B 로 갈라 다시 칠한다. 4프레임을 가로로 이어 붙인다.
a, bg = clean('13_vfx_ult_recall_sheet_4x2')
def light(c):
    g = np.clip(c[..., 1] - bg[1] - 10, 0, None)
    al = np.clip(g / 165, 0, 1)
    al[al < 0.1] = 0
    t = np.clip((g - 110) / 140, 0, 1)[..., None]
    warm = np.array((255, 170, 40), np.float32) * (1 - t) + np.array((255, 248, 200), np.float32) * t
    cold = np.array((40, 160, 255), np.float32) * (1 - t) + np.array((225, 252, 255), np.float32) * t
    col = np.where((c[..., 0] >= c[..., 2] - 4)[..., None], warm, cold) * (al > 0)[..., None]
    return np.dstack([col, al * 255]).astype(np.float32)
W = a.shape[1] // 4
for name, top, bot in (('ult', 30, 376), ('recall', 379, 735)):
    strip = Image.new('RGBA', (128 * 4, 128))
    for i in range(4):
        cell = light(a[top:bot, i * W + 2:(i + 1) * W - 2])
        strip.paste(place(cell, 128, 128, 128 / max(cell.shape[:2]), binary=False, bottom=True), (i * 128, 0))
    save(strip, 'vfx', name)
print('ok')
