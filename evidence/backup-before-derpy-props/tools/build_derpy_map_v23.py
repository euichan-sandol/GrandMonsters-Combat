# 멍충한 SD 맵 타일셋(#FF00FF 배경) → assets/map-derpy-v2.3-gemini/*.png
# 시트에 없는 소품(여관·우물·표지판 등)은 예전 map-v2.3-gemini 그림을 그대로 복사한다.
# 물체 크기는 예전 그림과 비슷하게 맞춘다(화면에서 2.5px = 논리 1px). 크기 조절은 최근접 이웃만 쓴다.
import json, shutil
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Map-Tileset-Derpy-SD-v2.3.png'
OLD = ROOT / 'assets' / 'map-v2.3-gemini'
OUT = ROOT / 'assets' / 'map-derpy-v2.3-gemini'

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
b, g, r = [bgr[..., i].astype(int) for i in range(3)]
solid = cv2.erode((~((r > 205) & (b > 205) & (g < 75))).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
edge = solid & ~cv2.erode(solid.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3).astype(bool)
solid &= ~(edge & (r > 45) & (b > 45) & (g < np.minimum(r, b) * 0.62))
star = np.zeros_like(solid); star[605:665, 1190:1252] = True     # ✦ 표시(분홍빛)
solid &= ~(star & (r > 190) & (b > 190) & (g < 200))

OUT.mkdir(parents=True, exist_ok=True)
manifest = json.loads((OLD / 'map_v2.3.json').read_text(encoding='utf-8'))
# 시트에 없지만 게임이 쓰는 예전 그림만 가져온다
KEEP = ['inn', 'well', 'signpost', 'targets', 'sword_rack', 'iron_gate_broken', 'iron_gate_open', 'water']
manifest['sprites'] = {name: manifest['sprites'][name] for name in KEEP}
for name in KEEP:
    shutil.copyfile(OLD / f'{name}.png', OUT / f'{name}.png')

def save(name, img, kind):
    cv2.imencode('.png', img)[1].tofile(OUT / f'{name}.png')
    manifest['sprites'][name] = {'kind': kind, 'w': int(img.shape[1]), 'h': int(img.shape[0])}

# 32x32 바닥 타일: 이름 → (x, y). 시트의 칸은 42px 이고 가장자리 1px 는 버린다.
TILES = {
    **{f'grass_{i}': (x, y) for i, (x, y) in enumerate([(26, 137), (74, 137), (122, 137), (26, 185), (74, 185), (122, 185)])},
    **{f'stone_{i}': (x, y) for i, (x, y) in enumerate([(188, 137), (236, 137), (188, 185), (283, 185)])},
    'path_1': (397, 137), 'bridge_wood': (511, 137),
    'meadow_0': (26, 332), 'meadow_1': (74, 332), 'meadow_2': (122, 332),
    'flower_0': (26, 380), 'flower_1': (122, 380), 'flower_2': (122, 428),
    'dirt': (236, 380),
    'forest_0': (397, 380), 'forest_1': (349, 380), 'forest_2': (445, 380),
    'ruins_0': (511, 332), 'ruins_1': (559, 332), 'ruins_2': (511, 380), 'ruins_3': (559, 428),
    'dark_0': (26, 575), 'dark_1': (74, 575), 'dark_2': (188, 623), 'dark_3': (74, 672),
}
tiles = {name: cv2.resize(bgr[y + 1:y + 41, x + 1:x + 41], (32, 32), interpolation=cv2.INTER_NEAREST) for name, (x, y) in TILES.items()}
# 같은 바닥에 섞어 쓰는 타일은 바탕색(중앙값)을 맞춰 바둑판 무늬를 줄인다
for group in (('grass',), ('stone',), ('meadow', 'flower'), ('forest',), ('ruins',), ('dark',)):
    names = [n for n in tiles if n.split('_')[0] in group]
    medians = {n: np.median(tiles[n].reshape(-1, 3), axis=0) for n in names}
    target = np.mean(list(medians.values()), axis=0)
    for n in names:
        tiles[n] = np.clip(tiles[n] + (target - medians[n]), 0, 255).round().astype(np.uint8)
for name, tile in tiles.items():
    save(name, cv2.cvtColor(tile, cv2.COLOR_BGR2BGRA), 'tile')

def cut(box, keep=None):
    x0, y0, x1, y1 = box
    mask = solid[y0:y1, x0:x1].copy()
    if keep is not None:
        yy, xx = np.mgrid[y0:y1, x0:x1]
        mask &= keep(xx, yy)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    mask &= np.isin(lab, [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 40])
    ys, xs = np.nonzero(mask)
    mask = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    img = bgr[y0:y1, x0:x1][ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return np.where(mask[..., None], np.dstack([img, np.full(mask.shape, 255, np.uint8)]), 0).astype(np.uint8)

def fit(img, w=None, h=None):
    s = w / img.shape[1] if w else h / img.shape[0]
    return cv2.resize(img, (max(1, round(img.shape[1] * s)), max(1, round(img.shape[0] * s))), interpolation=cv2.INTER_NEAREST)

flip = lambda img: img[:, ::-1]
pine_b = lambda x, y: (x >= 848) & (y >= 350) & ~((x < 863) & (y < 420))
fountain, smithy, potion = cut((672, 70, 778, 186)), cut((780, 40, 928, 196)), cut((934, 45, 1080, 194))
fence = cut((682, 196, 794, 246))
apple, pine_a = cut((672, 328, 783, 484)), cut((784, 310, 878, 441), lambda x, y: ~pine_b(x, y))
pine2 = cut((846, 348, 927, 484), pine_b)
berry, leaf, tuft = cut((1162, 436, 1222, 486)), cut((1110, 448, 1150, 484)), cut((1280, 442, 1319, 483))
rock_a, rock_b = cut((936, 412, 1016, 484)), cut((1027, 428, 1096, 487))
mush = cut((1226, 442, 1272, 485))
log, arch = cut((927, 325, 1042, 400)), cut((1035, 306, 1180, 436))
broken, wall = cut((1185, 325, 1245, 433)), cut((1236, 345, 1320, 433))
square, column = cut((674, 562, 730, 718)), cut((761, 563, 815, 718))
gate, medallion = cut((824, 560, 981, 716)), cut((993, 569, 1182, 718))
brazier, rubble = cut((1262, 547, 1317, 636)), cut((1190, 640, 1320, 716))

OBJECTS = {
    'fountain': fit(fountain, w=128), 'smithy': fit(smithy, w=274), 'potion_shop': fit(potion, w=253),
    'quest_board': fit(cut((1090, 87, 1180, 176)), w=84),
    'dummy_0': fit(cut((1190, 72, 1259, 165)), h=66), 'dummy_1': fit(cut((1253, 54, 1322, 146)), h=72),
    'lamp_0': fit(cut((1268, 145, 1319, 248)), h=60), 'lamp_1': fit(cut((1268, 145, 1319, 248)), h=69),
    'barrels': fit(cut((1170, 179, 1267, 248)), w=70),
    'bench_0': fit(cut((1084, 189, 1161, 245)), w=60), 'bench_1': fit(cut((1084, 189, 1161, 245)), w=60),
    'fence': fit(fence, w=80), 'fence_post': fit(fence[:, :15], h=36),
    'oak_0': fit(apple, h=121), 'oak_1': fit(flip(apple), h=116), 'pine_0': fit(pine_a, h=128), 'pine_1': fit(pine2, h=110),
    'bush_0': fit(berry, w=55), 'bush_2': fit(flip(berry), w=50), 'bush_berry': fit(berry, w=59), 'bush_1': fit(leaf, w=42), 'bush_3': fit(tuft, w=40),
    'rock_0': fit(rock_a, w=64), 'rock_1': fit(rock_b, w=70), 'rock_2': fit(flip(rock_b), w=48),
    'mushroom_0': fit(mush, w=36), 'mushroom_1': fit(flip(mush), w=29), 'mushroom_2': fit(mush, w=44),
    'log': fit(log, w=73), 'log_long': fit(log, w=140),
    'arch': fit(arch, w=104), 'stone_arch': fit(arch, w=220),
    'pillar_0': fit(square, h=123), 'pillar_1': fit(column, h=111), 'pillar_2': fit(broken, h=78),
    'castle_wall': fit(np.hstack([wall, wall]), w=300),
    'dungeon_gate': fit(gate, w=171), 'brazier_0': fit(brazier, h=50), 'brazier_1': fit(flip(brazier), h=51),
    'torch_0': fit(brazier, h=42), 'torch_1': fit(flip(brazier), h=42),
    'rubble': fit(rubble, w=117), 'medallion': fit(medallion, w=230),
}
for name, img in OBJECTS.items():
    save(name, np.ascontiguousarray(img), 'object')
manifest['source'] = SRC.name
(OUT / 'map_v2.3.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
print(len(manifest['sprites']), 'sprites,', len(OBJECTS), 'objects,', len(TILES), 'tiles')
