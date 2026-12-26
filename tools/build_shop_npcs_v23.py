# 상점 NPC 시트(마젠타 배경) → 48x48 대기 2프레임씩 (피벗 24,46, 최근접 이웃)
import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'Visuals' / 'GM-Shop-NPCs-Blacksmith-Potion-v2.3.png'
OUT = ROOT / 'assets' / 'shop-npcs-v2.3-gemini'
CELL, PIVOT, TALLEST = 48, (24, 46), 44
FRAMES = {'blacksmith_idle_0': (0, 350), 'blacksmith_idle_1': (350, 672),
          'potion_idle_0': (672, 1000), 'potion_idle_1': (1000, 1344)}

rgb = np.array(Image.open(SRC).convert('RGB')).astype(int)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
# 마젠타와 배경이 섞인 분홍 테두리까지 투명 처리
solid = ~((r > 120) & (b > 120) & (g < np.minimum(r, b) * 0.55))
solid[620:] = False   # 오른쪽 아래 반짝이 표식 제외

def defringe(img):
    """외곽 2px 안의 어두운 보라색(배경 번짐)을 외곽선 갈색으로 바꾼다."""
    alpha = img[..., 3] > 0
    pad = np.pad(alpha, 2)
    near = np.zeros_like(alpha)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            near |= ~pad[2 + dy:2 + dy + CELL, 2 + dx:2 + dx + CELL]
    c = img[..., :3].astype(int)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    bad = alpha & near & (b > g * 1.2 + 6) & (b > r * 0.55) & (r > g) & (c.max(-1) < 185)
    img[bad, 0] = np.minimum(r, g * 1.6 + 20)[bad]
    img[bad, 2] = g[bad]


boxes = {}
for name, (x0, x1) in FRAMES.items():
    ys, xs = np.nonzero(solid[:, x0:x1])
    top, bottom = ys.min(), ys.max() + 1
    feet = xs[ys >= bottom - 30] + x0
    boxes[name] = (top, bottom, (feet.min() + feet.max() + 1) / 2)
scale = TALLEST / max(bt - tp for tp, bt, _ in boxes.values())   # 두 NPC 같은 배율

OUT.mkdir(parents=True, exist_ok=True)
for name, (top, bottom, cx) in boxes.items():
    x0, x1 = FRAMES[name]
    out = np.zeros((CELL, CELL, 4), np.uint8)
    for y in range(CELL):
        sy = int(bottom + (y + 0.5 - PIVOT[1]) / scale)
        for x in range(CELL):
            sx = int(cx + (x + 0.5 - PIVOT[0]) / scale)
            if 0 <= sy < rgb.shape[0] and x0 <= sx < x1 and solid[sy, sx]:
                out[y, x] = (*rgb[sy, sx], 255)
    defringe(out)
    Image.fromarray(out).save(OUT / f'{name}.png')

json.dump({'cell': CELL, 'pivot': list(PIVOT), 'frameMs': 600,
           'npcs': {'blacksmith': ['blacksmith_idle_0.png', 'blacksmith_idle_1.png'],
                    'potion': ['potion_idle_0.png', 'potion_idle_1.png']}},
          open(OUT / 'shop_npcs_v2.3.json', 'w'), indent=1)
