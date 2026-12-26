# 남쪽 쉼터 2차 그림: Visuals/GM-Shore-*.png(마젠타 배경 시트) → assets/shore-events-v1/*.png
# 사용: python3 tools/build_shore_events.py
from pathlib import Path
import numpy as np, cv2
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT/'Visuals', ROOT/'assets/shore-events-v1'
OUT.mkdir(parents=True, exist_ok=True)

def key(name):
    rgb = np.array(Image.open(SRC/name).convert('RGB')).astype(np.float32)
    m = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]          # 마젠타 정도
    a = np.clip((170 - m) / 110, 0, 1)
    bg = np.array([253, 4, 253], np.float32)
    safe = np.maximum(a, 0.08)[..., None]
    fg = np.clip((rgb - (1 - a[..., None]) * bg) / safe, 0, 255)    # 반투명 빛에서 분홍을 걷어 낸다
    a[a < 0.12] = 0
    return np.dstack([fg, a * 255]).astype(np.uint8)

def cells(img, rows):
    """rows: [(y0, y1, [x 중심…])]. 덩어리를 가장 가까운 칸에 넣고 칸별 외곽 상자를 돌려준다."""
    n, lab, stats, cent = cv2.connectedComponentsWithStats((img[..., 3] > 40).astype(np.uint8), 8)
    out = []
    for y0, y1, xs in rows:
        boxes = [None] * len(xs)
        for i in range(1, n):
            x, y, w, h, area = stats[i]; cx, cy = cent[i]
            if area < 4 or not y0 <= cy < y1: continue
            k = int(np.argmin([abs(cx - c) for c in xs]))
            b = boxes[k]
            boxes[k] = (x, y, x+w, y+h) if b is None else (min(b[0], x), min(b[1], y), max(b[2], x+w), max(b[3], y+h))
        out.append(boxes)
    return out

def resize(a, scale):
    h, w = a.shape[:2]
    pre = a.astype(np.float32); pre[..., :3] *= pre[..., 3:] / 255      # 가장자리 색 번짐을 막는다
    s = cv2.resize(pre, (max(1, round(w*scale)), max(1, round(h*scale))), interpolation=cv2.INTER_AREA)
    s[..., :3] *= 255 / np.maximum(s[..., 3:], 1)
    return np.clip(s, 0, 255).astype(np.uint8)

def save(img, box, name, size, scale=None):
    """size 정사각 칸에 넣는다. scale 을 주면 같은 배율로 밑변을 맞춘다(움직이는 그림용)."""
    x0, y0, x1, y1 = box
    part = img[y0:y1, x0:x1]
    if scale and (x1-x0)*scale > size - 2: scale = (size - 2) / (x1-x0)
    s = resize(part, scale or (size - 2) / max(x1-x0, y1-y0))
    canvas = np.zeros((size, size, 4), np.uint8)
    h, w = s.shape[:2]; h, w = min(h, size), min(w, size)
    top = size - h - 1 if scale else (size - h) // 2
    left = (size - w) // 2
    canvas[max(top, 0):max(top, 0)+h, left:left+w] = s[:h, :w]
    Image.fromarray(canvas, 'RGBA').save(OUT/(name + '.png'))

# 낚시 아이템
img = key('GM-Shore-FishingItems.png')
r = cells(img, [(0, 260, [97, 262, 425, 591, 756, 914, 1081, 1245]),
                (260, 500, [97, 261, 425, 590, 755, 918, 1081, 1245]),
                (500, 756, [100, 260, 428, 590, 745, 875, 1033, 1221])])
for row, names, size in [(r[0], ['rod', 'rod_cast', 'bite', 'bait_worm', 'bait_glow', 'lure', 'trophy', 'skewer'], 64),
                         (r[1], ['fish_minnow', 'fish_carp', 'fish_perch', 'fish_trout', 'fish_catfish', 'fish_goldtrout', 'fish_star', 'fish_ancient'], 64),
                         (r[2][:7], ['junk_boot', 'junk_weed', 'junk_can', 'pouch_wet', 'pouch_coin', 'pouch', 'pouch_full'], 64)]:
    for box, name in zip(row, names): save(img, box, name, size)
for name, box in [('bobber', (1125, 538, 1218, 612)), ('bobber_bite', (1125, 615, 1215, 678))]: save(img, box, name, 48)

# 상자·왕관·폭죽
img = key('GM-Shore-ChestCrownFirework.png')
r = cells(img, [(0, 270, [113, 272, 432, 592, 753, 910, 1070, 1228]),
                (270, 480, [170, 336, 503, 672, 837, 1002, 1168]),
                (480, 756, [108, 262, 423, 583, 763, 946, 1100, 1233])])
for box, name in zip(r[0], ['chest', 'chest_shake', 'chest_open', 'chest_gold', 'chest_empty', 'chest_sun', 'chest_magic', 'chest_sun_gold']): save(img, box, name, 64)
for box, name in zip(r[1], ['crown_small', 'crown_shine', 'crown_laurel', 'crown', 'crown_gem', 'crown_badge', 'crown_star']): save(img, box, name, 48)
for box, name in zip(r[2][:7], ['rocket', 'firework_red', 'firework_blue', 'firework_green', 'firework_rainbow', 'confetti', 'clap']): save(img, box, name, 96)

# 모닥불 3단계 × 6컷 (셋째 줄 마지막 컷은 워터마크가 겹쳐 다섯째 컷을 쓴다)
img = key('GM-Shore-Campfire.png')
xs = [113, 336, 560, 783, 1008, 1229]
r = cells(img, [(0, 230, xs), (230, 480, xs), (480, 756, xs)])
scale = 94 / max(max(b[2]-b[0], b[3]-b[1]) for row in r for b in row)
for stage, row in enumerate(r, 1):
    for i, box in enumerate(row):
        if stage == 3 and i == 5: box = row[4]
        save(img, box, f'fire{stage}_{i}', 96, scale)

# 닭 낚시꾼 · 곰 요리사
img = key('GM-Shore-AnglerChefNPC.png')
xs = [134, 401, 668, 938, 1205]
r = cells(img, [(0, 195, xs), (195, 385, xs), (385, 570, xs), (570, 756, xs)])
for who, front, act in [('angler', r[0], r[1]), ('chef', r[2], r[3])]:
    scale = 94 / max(b[3]-b[1] for b in front + act if b)
    for i, name in enumerate(['front', 'side_a', 'side_b', 'back_a', 'back']): save(img, front[i], f'{who}_{name}', 96, scale)
    for i, name in enumerate(['wave', 'work', 'show', 'busy', 'happy']):
        if who == 'chef' and i == 4: continue      # 워터마크가 겹친 컷
        save(img, act[i], f'{who}_{name}', 96, scale)

files = sorted(OUT.glob('*.png'))
sheet = Image.new('RGBA', (12*100, ((len(files)+11)//12)*100), (90, 130, 90, 255))
for i, f in enumerate(files):
    im = Image.open(f); sheet.alpha_composite(im, ((i % 12)*100 + (100-im.width)//2, (i//12)*100 + (100-im.height)//2))
sheet.save('/tmp/shore_sheet.png')
print(len(files))
