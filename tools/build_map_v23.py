"""GM-Village-Hunting-Boss-Map-Assets-v2.3.png → assets/map-v2.3-gemini/*.png
마젠타 투명화 + 분홍 테두리 제거. 크기는 원본 그대로(화면에서 2.5px = 논리 1px)."""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Village-Hunting-Boss-Map-Assets-v2.3.png'
OUT = ROOT / 'assets' / 'map-v2.3-gemini'

# 이름: (x, y, w, h) — 시트 좌표
TILES = {
    'grass_0': (25,25,70,71), 'grass_1': (106,25,70,71), 'grass_2': (188,25,70,71),
    'grass_3': (25,107,70,70), 'grass_4': (106,107,70,70), 'grass_5': (188,107,70,71),
    'path_0': (270,25,69,71), 'path_1': (351,25,70,71), 'path_2': (433,25,70,71),
    'path_3': (270,107,70,71), 'path_4': (351,107,70,70), 'path_5': (432,107,70,71),
    'stone_0': (514,25,70,70), 'stone_1': (596,25,70,70), 'stone_2': (514,107,70,70), 'stone_3': (596,107,70,70),
    'plaza': (678,25,147,152),
    'bridge_stone': (837,25,70,70), 'bridge_wood': (918,25,71,70), 'bridge_stone_2': (837,107,70,70), 'water': (919,107,70,70),
    'dark_0': (1000,25,70,70), 'dark_1': (1082,25,70,70), 'dark_2': (1000,107,70,70), 'dark_3': (1082,107,70,70),
    'sigil_0': (1164,25,72,70), 'sigil_1': (1248,25,71,70), 'sigil_2': (1164,107,71,70), 'sigil_3': (1248,107,71,70),
}
OBJECTS = {
    'smithy': (26,195,274,229), 'potion_shop': (328,210,253,215), 'inn': (600,213,226,204),
    'fountain': (850,248,128,123), 'quest_board': (997,271,84,74), 'dummy_0': (1092,221,48,66), 'dummy_1': (1147,214,47,72),
    'targets': (1210,216,104,72), 'signpost': (1105,292,39,54), 'sword_rack': (1163,298,71,48), 'rail': (1237,304,77,41),
    'lamp_0': (959,363,19,60), 'lamp_1': (1060,354,19,69), 'bench_0': (989,379,60,42), 'bench_1': (1088,379,60,42),
    'well': (1155,355,66,68), 'cart': (1241,370,78,53),
    'oak_0': (25,452,89,121), 'oak_1': (126,450,80,123), 'pine_0': (219,446,87,128), 'pine_1': (316,465,66,107),
    'bush_0': (395,468,55,48), 'bush_1': (460,482,42,34), 'bush_2': (395,523,55,49), 'bush_3': (460,535,42,37), 'bush_berry': (905,523,59,49),
    'rock_0': (518,514,62,59), 'rock_1': (593,508,72,62), 'rock_2': (678,476,48,33), 'log': (680,522,73,50),
    'stump_0': (746,481,38,28), 'stump_1': (765,532,57,40), 'mushroom_0': (806,471,36,37), 'mushroom_1': (861,479,29,28), 'mushroom_2': (839,528,47,41),
    'fence': (983,530,80,42), 'arch': (1060,481,104,91), 'fence_gate': (1161,530,153,42),
    'castle_wall': (26,602,318,130), 'pillar_0': (394,609,39,123), 'pillar_1': (451,621,39,111), 'pillar_2': (508,663,38,68),
    'iron_gate': (568,641,135,91), 'iron_gate_open': (723,636,66,96), 'iron_gate_broken': (808,640,67,92),
    'torch_0': (910,618,20,41), 'torch_1': (961,617,19,42), 'brazier_0': (899,684,38,47), 'brazier_1': (956,680,38,51),
    'altar': (1014,634,117,97), 'dungeon_gate': (1148,602,171,130),
}

def is_magenta(a):
    r, g, b = (a[..., i].astype(int) for i in range(3))
    return (r > 150) & (b > 150) & (g < np.minimum(r, b) * 0.5)

def defringe(rgba):
    """투명 영역에 맞닿은 어두운 보라색 테두리를 안쪽 색으로 바꾼다(2겹)."""
    for _ in range(2):
        r, g, b = (rgba[..., i].astype(int) for i in range(3))
        solid = rgba[..., 3] > 0
        edge = solid & ndimage.binary_dilation(~solid)
        bad = edge & (r - g > 35) & (b - g > 35)
        v = np.maximum(g, 24)
        for i, scale in enumerate((1.0, 0.9, 1.0)):
            rgba[..., i][bad] = np.clip(v[bad] * scale + 6, 0, 255)
    return rgba

def main():
    sheet = np.array(Image.open(SRC).convert('RGB'))
    # 던전 입구 위에 겹친 반투명 반짝이 워터마크: 별 모양만큼 흰색 합성을 되돌린다
    big = Image.new('L', (1026, 780), 0)
    ImageDraw.Draw(big).polygon([(455,58),(503,163),(603,203),(503,243),(455,352),(413,243),(312,203),(403,163)], fill=255)
    k = np.array(big.resize((171, 130), Image.LANCZOS), dtype=float)[..., None] / 255 * 0.3
    part = sheet[602:732, 1148:1319].astype(float)
    sheet[602:732, 1148:1319] = np.clip((part - 255 * k) / (1 - k), 0, 255).astype(np.uint8)
    alpha = np.where(is_magenta(sheet), 0, 255).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {'source': SRC.name, 'scale': 2.5, 'sprites': {}}
    for kind, table in (('tile', TILES), ('object', OBJECTS)):
        for name, (x, y, w, h) in table.items():
            rgba = np.dstack([sheet[y:y+h, x:x+w], alpha[y:y+h, x:x+w]]).copy()
            if kind == 'tile':
                rgba = rgba[2:-2, 2:-2]          # 시트 경계의 번짐 제거
            else:
                lab, n = ndimage.label(rgba[..., 3] > 0, structure=np.ones((3, 3)))
                sizes = ndimage.sum(rgba[..., 3] > 0, lab, range(1, n + 1))
                rgba[..., 3][np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 60])] = 0
                rgba = defringe(rgba)
                if name != 'potion_shop':        # 바닥에 남은 분홍 그림자
                    r, g, b = (rgba[..., i].astype(int) for i in range(3))
                    pink = (rgba[..., 3] > 0) & (r - g > 60) & (b - g > 60)
                    rgba[..., 0][pink] = rgba[..., 1][pink] + 14
                    rgba[..., 2][pink] = rgba[..., 1][pink] + 10
            rgba[rgba[..., 3] == 0] = 0
            Image.fromarray(rgba, 'RGBA').save(OUT / (name + '.png'))
            manifest['sprites'][name] = {'kind': kind, 'w': int(rgba.shape[1]), 'h': int(rgba.shape[0])}
    post = Image.open(OUT / 'fence.png').crop((0, 0, 14, 42))
    post.save(OUT / 'fence_post.png')
    manifest['sprites']['fence_post'] = {'kind': 'object', 'w': 14, 'h': 42}
    (OUT / 'map_v2.3.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
    print(len(manifest['sprites']), 'sprites')

if __name__ == '__main__':
    main()
