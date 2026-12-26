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

rgb = np.array(Image.open(SRC).convert('RGB')).astype(int)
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
    tile = np.dstack([rgb[ys, xs], mask * 255]).astype(np.uint8)
    if name == 'settings':
        # 오른쪽 아래의 생성 워터마크(반짝이): 타일 폭은 왼쪽 여백 기준, 모서리는 왼쪽 아래를 뒤집어 덮는다
        ref = boxes[4]                                          # 같은 크기의 사각 타일(능력치)
        w, h = ref[1].stop - ref[1].start, ref[0].stop - ref[0].start
        y = ref[0].start
        crop = rgb[y:y + h, x:x + w]
        mask = label[ref] > 0
        tile = np.dstack([crop, mask * 255]).astype(np.uint8)
        c = 96
        tile[h - c:, w - c:] = tile[h - c:, :c][:, ::-1]
    tile[tile[..., 3] == 0] = 0
    side = max(w, h)
    square = np.zeros((side, side, 4), np.uint8)
    square[(side - h) // 2:(side - h) // 2 + h, (side - w) // 2:(side - w) // 2 + w] = tile
    Image.fromarray(square).resize((SIZE, SIZE), Image.NEAREST).save(OUT / (name + '.png'))
    meta[name] = [int(v) for v in (x, y, w, h)]
(OUT / 'icons_v2.3.json').write_text(json.dumps({'source': SRC.name, 'size': SIZE, 'rects': meta}, indent=1))
print(meta)
