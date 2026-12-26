"""모바일 HUD 아이콘 8종: 마젠타 제거 → 2행×4열 분리 → 176×176(최근접) 저장."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals/GM-Mobile-UI-Icons-Simple-v2.3.png'
OUT = ROOT / 'assets/ui-icons-v2.3-gemini'
NAMES = ['attack', 'skill', 'dash', 'potion', 'stat', 'inventory', 'equip', 'settings']
SIZE = 176

rgb = np.array(Image.open(SRC).convert('RGB')).astype(float)
# 설정 아이콘 모서리에 겹친 생성 도구 별 표시(반투명 흰색, 불투명도 0.286)를 역산해 되돌린다.
yy, xx = np.mgrid[0:72 * 4, 0:72 * 4]
star = (np.abs((xx + .5) / 4 + 1188 - 1224.0) / 26.2) ** .657 + (np.abs((yy + .5) / 4 + 600 - 636.0) / 26.5) ** .657 <= 1
alpha = (0.286 * star.astype(float).reshape(72, 4, 72, 4).mean((1, 3)))[..., None]
rgb[600:672, 1188:1260] = np.clip((rgb[600:672, 1188:1260] - alpha * 255) / (1 - alpha), 0, 255)
rgb = rgb.round().astype(int)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
solid = ~((r > 190) & (b > 190) & (g < 110))                    # 마젠타 배경
# 가장자리의 분홍·보라 번짐 픽셀을 바깥에서부터 벗긴다
pinkish = (r - g > 35) & (b - g > 35)
for _ in range(4):
    edge = solid & ~ndimage.binary_erosion(solid)
    solid &= ~(edge & pinkish)
label, _ = ndimage.label(solid, structure=np.ones((3, 3)))
boxes = [s for i, s in enumerate(ndimage.find_objects(label), 1) if (label[s] == i).sum() > 10000]
assert len(boxes) == 8, len(boxes)
boxes.sort(key=lambda s: (s[0].start > rgb.shape[0] // 2, s[1].start))

OUT.mkdir(parents=True, exist_ok=True)
meta = {}
for name, (ys, xs) in zip(NAMES, boxes):
    x, y, w, h = xs.start, ys.start, xs.stop - xs.start, ys.stop - ys.start
    mask = ndimage.binary_fill_holes(label[ys, xs] == label[ys, xs][h // 2, w // 2])
    if name == 'settings':
        mask = ndimage.binary_opening(mask, structure=np.ones((3, 3)))   # 윗변의 낱개 번짐 픽셀 제거
    tile = np.dstack([rgb[ys, xs], mask * 255]).astype(np.uint8)
    tile[tile[..., 3] == 0] = 0
    side = max(w, h)
    square = np.zeros((side, side, 4), np.uint8)
    square[(side - h) // 2:(side - h) // 2 + h, (side - w) // 2:(side - w) // 2 + w] = tile
    Image.fromarray(square).resize((SIZE, SIZE), Image.NEAREST).save(OUT / (name + '.png'))
    meta[name] = [int(v) for v in (x, y, w, h)]
(OUT / 'icons_v2.3.json').write_text(json.dumps({'source': SRC.name, 'size': SIZE, 'rects': meta}, indent=1))
print(meta)
