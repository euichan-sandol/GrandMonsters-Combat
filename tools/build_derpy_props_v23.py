# 멍충한 SD 보충 소품 시트(#FF00FF 배경) → assets/map-derpy-v2.3-gemini/*.png
# build_derpy_map_v23.py 끝에서 함께 실행된다(따로 실행해도 된다).
import json
from pathlib import Path
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Map-Props-Supplement-Derpy-SD-v2.3.png'
OUT = ROOT / 'assets' / 'map-derpy-v2.3-gemini'

bgr = cv2.imdecode(np.fromfile(SRC, np.uint8), cv2.IMREAD_COLOR)
b, g, r = [bgr[..., i].astype(int) for i in range(3)]
k = np.ones((3, 3), np.uint8)
solid = cv2.erode((~((r > 205) & (b > 205) & (g < 75))).astype(np.uint8), k).astype(bool)
solid &= ~((r > 45) & (b > 45) & (g < np.minimum(r, b) * 0.62))   # 분홍 테두리와 등불의 분홍 번짐
manifest = json.loads((OUT / 'map_v2.3.json').read_text(encoding='utf-8'))

def save(name, img, kind='object'):
    cv2.imencode('.png', np.ascontiguousarray(img))[1].tofile(OUT / f'{name}.png')
    manifest['sprites'][name] = {'kind': kind, 'w': int(img.shape[1]), 'h': int(img.shape[0])}

def rgba(img, mask):
    return np.where(mask[..., None], np.dstack([img, np.full(mask.shape, 255, np.uint8)]), 0).astype(np.uint8)

def cut(x0, y0, x1, y1):
    mask = solid[y0:y1, x0:x1].copy()
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    mask &= np.isin(lab, [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 60])
    ys, xs = np.nonzero(mask)
    box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return rgba(bgr[y0:y1, x0:x1][box], mask[box])

def fit(img, w=None, h=None):
    s = w / img.shape[1] if w else h / img.shape[0]
    return cv2.resize(img, (max(1, round(img.shape[1] * s)), max(1, round(img.shape[0] * s))), interpolation=cv2.INTER_NEAREST)

target = cut(108, 322, 245, 482)
gate, broken = cut(55, 536, 292, 728), cut(385, 536, 622, 728)
save('inn', fit(cut(50, 25, 290, 255), w=222))
save('well', fit(cut(420, 75, 585, 255), w=68))
save('signpost', fit(cut(775, 90, 905, 250), h=60))
save('shop_sign', fit(cut(1115, 110, 1230, 222), w=44)[:, ::-1])   # 걸이쇠가 오른쪽(물약 상점 벽)
save('targets', fit(np.hstack([target, np.zeros((target.shape[0], 6, 4), np.uint8), target[:, ::-1]]), w=112))
save('sword_rack', fit(cut(415, 340, 590, 482), w=72))
save('dummy_1', fit(cut(770, 312, 910, 482), h=72))                # 투구 허수아비(dummy_0 은 유지)
save('iron_gate_broken', fit(broken, h=80))
save('iron_gate_open', fit(broken, h=80)[:, ::-1])
save('shortcut_locked', fit(gate, w=112))                           # 마을 북쪽 숏컷: 잠김
save('shortcut_open', fit(broken, w=112))                           # 해금

# 물: 연못은 두 조각을 이어 붙여 물가 모양대로, 징검다리는 타원으로 오려낸다(둘 다 지나갈 수 있는 바닥)
pond = np.hstack([bgr[605:724, 717:835], bgr[605:724, 846:964]])
outline = np.array([(35,190),(55,155),(100,130),(160,110),(215,70),(300,60),(372,70),(452,75),(532,92),(565,128),(612,148),(672,160),
                    (698,190),(676,232),(632,250),(592,262),(562,292),(530,332),(455,348),(392,346),(300,348),(218,340),(188,300),(128,276),(68,250),(38,224)])
mask = np.zeros(pond.shape[:2], np.uint8)
cv2.fillPoly(mask, [np.round((outline - (30, 12)) / 3).astype(np.int32)], 1)
ys, xs = np.nonzero(mask)
box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
save('pond', rgba(pond[box], mask[box].astype(bool)), 'ground')
stones = bgr[606:723, 1116:1232].copy()
# 맑은 물 바탕에 돌만 옮겨 얹는다(오른쪽 위 ✦ 표시가 걸친 돌은 뺀다)
def calm_water(h, w):
    # 연못 물빛 바탕에 짧은 물결만 흩뿌린다(거울 반복 무늬가 생기지 않게)
    base = np.median(bgr[640:673, 760:793].reshape(-1, 3), axis=0)
    img = np.full((h, w, 3), base, np.uint8)
    rng = np.random.default_rng(7)
    for i in range(h * w // 220):
        y, x, n = int(rng.integers(1, h - 2)), int(rng.integers(0, w - 9)), int(rng.integers(4, 10))
        img[y:y + 2 if i % 3 == 0 else y + 1, x:x + n] = np.clip(base + (30 if i % 2 else -16), 0, 255)
    return img

fill = calm_water(*stones.shape[:2])
rock = (stones[..., 2].astype(int) > stones[..., 0].astype(int) + 8).astype(np.uint8)
n, lab, stats, _ = cv2.connectedComponentsWithStats(rock, 8)
keep = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 25 and not (stats[i, 0] + stats[i, 2] > 92 and stats[i, 1] < 60)]
rock = cv2.dilate(np.isin(lab, keep).astype(np.uint8), k, iterations=3)
stones = np.where(rock[..., None] == 1, stones, fill)
mask = np.zeros(stones.shape[:2], np.uint8)
cv2.ellipse(mask, (58, 58), (57, 57), 0, 0, 360, 1, -1)
save('stepping_stones', rgba(stones, mask.astype(bool)), 'ground')
# 강물: 같은 물빛 바탕 타일
save('water', cv2.cvtColor(calm_water(66, 66), cv2.COLOR_BGR2BGRA), 'tile')

(OUT / 'map_v2.3.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
print('props:', len(manifest['sprites']), 'sprites')
