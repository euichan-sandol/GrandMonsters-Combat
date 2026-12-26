# 5행×4열 무기 시트(#FF00FF 배경) → 아이콘 96px + 손에 드는 그림(+x 방향)
import json, numpy as np, cv2
from PIL import Image
ROOT = 'assets/weapons-t2t3'
IDS = ['sword-t2','sword-t3','greatsword-t2','greatsword-t3','shortbow-t2','shortbow-t3','longbow-t2','longbow-t3',
       'fire-t2','fire-t3','ice-t2','ice-t3','mace-t2','mace-t3','axe-t2','axe-t3','tome-t2','tome-t3','wand-t2','wand-t3']
# 손에 들 때의 길이(리그 px)
LEN = {'sword':(30,32),'greatsword':(42,45),'shortbow':(26,28),'longbow':(34,37),'fire':(34,38),'ice':(34,38),
       'mace':(25,28),'axe':(27,30),'tome':(16,17),'wand':(24,26)}
OUTLINE = (0x14, 0x11, 0x14)
HALO = ('sword-t3','greatsword-t3','fire-t3','longbow-t3')   # 불꽃 계열: 원본의 분홍·붉은 빛 번짐을 걷어 낸다

def dehalo(cell, wid):
    a = cell[..., 3] > 0
    near = a & (cv2.distanceTransform(np.pad(a, 1).astype(np.uint8), cv2.DIST_L2, 3)[1:-1, 1:-1] <= 6)
    r, g, b = [cell[..., i].astype(np.int16) for i in range(3)]
    halo = near & (r > 150) & (b > g + 18) & (r > b + 25)
    if wid == 'longbow-t3':                 # 시위까지 분홍이라 지우지 않고 금색으로
        cell[halo] = (255, 190, 80, 255)
    else:
        cell[halo, 3] = 0
    return cell

def pixel(img, size, tall, thin):
    # 면적 평균 축소 → 알파를 딱 자르고 색 수를 줄인 뒤 1px 어두운 외곽선
    a = np.array(img).astype(np.float32); al = a[..., 3:] / 255
    k = (size - 2) / (a.shape[0] if tall else a.shape[1])
    wh = (max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k)))
    pm = cv2.resize(a[..., :3] * al, wh, interpolation=cv2.INTER_AREA); am = cv2.resize(al[..., 0], wh, interpolation=cv2.INTER_AREA)
    solid = am > (0.28 if thin else 0.45)
    rgb = (pm / np.maximum(am, 1e-3)[..., None]).clip(0, 255).astype(np.uint8)
    rgb = np.array(Image.fromarray(rgb).quantize(20, dither=Image.NONE).convert('RGB'))
    rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0))); solid = np.pad(solid, 1)
    cross = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], np.uint8)
    edge = solid & ~(cv2.erode(solid.astype(np.uint8), cross) > 0)
    dark = rgb @ np.array([0.3, 0.59, 0.11]) < 85
    rgb[edge & dark] = OUTLINE
    ring = (cv2.dilate((solid & ~(edge & dark)).astype(np.uint8), cross) > 0) & ~solid
    rgb[ring] = OUTLINE
    return Image.fromarray(np.dstack([rgb, np.where(solid | ring, 255, 0).astype(np.uint8)]), 'RGBA')

XS = [0, 372, 668, 965, 1196]          # 오른쪽 끝 1196: 별 모양 워터마크(x≥1198)는 잘려 나간다
YS = [0, 152, 305, 455, 606, 756]
rgb = np.array(Image.open(ROOT + '/source-sheet.png').convert('RGB')).astype(np.int16)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
spill = np.minimum(r, b) - g                       # 마젠타가 섞인 정도
key = (spill > 45) & (np.abs(r - b) < 75)
# 바깥 배경과 이어진 곳, 또는 순수한 마젠타(활 안쪽 빈틈)만 지운다
_, lab = cv2.connectedComponents(key.astype(np.uint8), connectivity=4)
edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
pure = set(np.unique(lab[(spill > 185) & (np.abs(r - b) < 40)])) - {0}
clear = np.isin(lab, list(edge | pure))
alpha = np.where(clear, 0, 255).astype(np.uint8)
# 테두리 정리: 투명한 곳에 닿은 마젠타 물든 점은 R·B 를 낮춘다
rim = (cv2.dilate(clear.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=2) > 0) & ~clear & (spill > 15) & (np.abs(r - b) < 75)
out = rgb.copy()
for c in (0, 2): out[..., c] = np.where(rim, np.minimum(out[..., c], g + 15 + spill // 5), out[..., c])
# 빛 번짐이 남긴 분홍 테두리(불꽃 계열)는 파랑을 낮춰 주황·빨강으로
pink = (cv2.dilate(clear.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=4) > 0) & ~clear & (r > 200) & (b > g + 30) & (r > b + 40)
out[..., 2] = np.where(pink, np.minimum(out[..., 2], g + 20), out[..., 2])
rgba = np.dstack([out.clip(0, 255).astype(np.uint8), alpha])
grips = {}
for i, wid in enumerate(IDS):
    row, col = divmod(i, 4)
    cell = rgba[YS[row]:YS[row + 1], XS[col]:XS[col + 1]].copy()
    n, comp, st, _ = cv2.connectedComponentsWithStats((cell[..., 3] > 0).astype(np.uint8), connectivity=8)
    big = max(range(1, n), key=lambda k: st[k, cv2.CC_STAT_AREA])
    cell[..., 3] = np.where(np.isin(comp, [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] >= 6]), cell[..., 3], 0)
    if wid in HALO: cell = dehalo(cell, wid)
    img = Image.fromarray(cell, 'RGBA'); img = img.crop(img.getbbox())
    side = max(img.size) + 8
    sq = Image.new('RGBA', (side, side)); sq.alpha_composite(img, ((side - img.width) // 2, (side - img.height) // 2))
    sq.resize((96, 96), Image.LANCZOS).save(f'{ROOT}/{wid}.png')
    kind, tier = wid.rsplit('-', 1)
    held = cell.copy()
    if wid == 'shortbow-t2': held[..., 3] = np.where(comp == big, held[..., 3], 0)   # 아이콘의 화살은 손에 들지 않는다
    held = Image.fromarray(held, 'RGBA'); held = held.crop(held.getbbox())
    turn = {'shortbow': -135, 'longbow': -135, 'tome': 0}.get(kind, -45)   # PIL: 음수 = 시계 방향
    held = held.rotate(turn, resample=Image.BICUBIC, expand=True); held = held.crop(held.getbbox())
    held = pixel(held, LEN[kind][0 if tier == 't2' else 1], kind in ('shortbow', 'longbow', 'tome'), kind in ('shortbow', 'longbow'))
    held = held.crop(held.getbbox()); held.save(f'{ROOT}/rig/{wid}.png'); a = np.array(held)
    op = a[..., 3] > 0
    if kind in ('shortbow', 'longbow'):
        band = op[int(held.height * .44):int(held.height * .56)]
        x = int(np.nonzero(band.any(0))[0].max()) - 1; grips[wid] = [x, round(held.height * .5)]
    elif kind == 'tome':
        grips[wid] = [held.width // 2, round(held.height * .6)]
    else:
        x = round(held.width * (.14 if kind in ('sword', 'greatsword') else .2))
        ys = np.nonzero(op[:, x])[0]; grips[wid] = [x, int(round(ys.mean())) if len(ys) else held.height // 2]
print(json.dumps(grips))
