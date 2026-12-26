# 심해 신전(6단계) 시트 3장(Visuals/, #FF00FF 배경 1344x756) → assets/abyssal-v1.
from pathlib import Path
from PIL import Image
import numpy as np
import cv2

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'abyssal-v1'
OUT.mkdir(parents=True, exist_ok=True)
MARK = (1190, 600, 1255, 672)   # 오른쪽 아래 ✦ 워터마크

def load(name, mark=False):
    """마젠타를 알파로 되돌리고 분홍 테두리를 걷는다. 빛·물보라처럼 섞인 곳은 반투명으로 남긴다."""
    a = np.array(Image.open(ROOT / 'Visuals' / name).convert('RGB')).astype(np.float32)
    if mark:
        x0, y0, x1, y1 = MARK
        box = a[y0:y1, x0:x1]
        box[(box[..., 0] > 190) & (box[..., 2] > 190) & (box[..., 0] - box[..., 1] > 20)] = (255, 0, 255)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.clip((np.minimum(r, b) - g) / 235.0, 0, 1)
    alpha = np.clip(1 - (m - 0.22) / 0.68, 0, 1)
    alpha[alpha < 0.12] = 0
    safe = np.maximum(alpha, 0.12)[..., None]
    rgb = np.clip((a - (1 - alpha[..., None]) * np.array([255, 0, 255], np.float32)) / safe, 0, 255)
    near = cv2.dilate((alpha < 1).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)[..., None]
    spill = np.maximum(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0)[..., None]
    rgb = np.where(near, rgb - spill * np.array([1, 0, 1], np.float32), rgb)
    return np.dstack([rgb, alpha * 255]).astype(np.uint8)

def cells(img, xs, ys):
    """덩어리마다 무게중심이 든 칸에 넣는다(칸 경계를 넘는 창·물보라가 잘리지 않게)."""
    n, lab, st, cen = cv2.connectedComponentsWithStats((img[..., 3] > 30).astype(np.uint8), 8)
    owner = {}
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < 8:
            continue
        cx, cy = cen[i]
        col = next((c for c in range(len(xs) - 1) if xs[c] <= cx < xs[c + 1]), None)
        row = next((r for r in range(len(ys) - 1) if ys[r] <= cy < ys[r + 1]), None)
        if col is not None and row is not None:
            owner.setdefault((row, col), []).append(i)
    def get(row, col):
        ids = owner[(row, col)]
        keep = np.isin(lab, ids)
        yy, xx = np.nonzero(keep)
        piece = np.where(keep[..., None], img, 0)[yy.min():yy.max() + 1, xx.min():xx.max() + 1]
        return piece.astype(np.uint8), int(xx.min()), int(yy.min())
    return get

def sized(piece, height=None, width=None):
    im = Image.fromarray(piece)
    s = height / im.height if height else width / im.width if width else 1
    return im if s == 1 else im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)

# ── 타일·소품 ──
tiles = load('GM-Tileset-Abyssal-v2.3.png')
for name, x in zip(['slab', 'sand', 'cracked', 'moss', 'water', 'rune'], [26, 247, 468, 689, 910, 1132]):
    Image.fromarray(tiles[50:222, x + 8:x + 180, :3]).resize((64, 64), Image.LANCZOS).save(OUT / f't_{name}.png')
get = cells(tiles, [0, 224, 448, 672, 892, 1112, 1344], [0, 240, 496, 756])
for row, col, name, h, w in [(1, 0, 'coral', 96, None), (1, 1, 'jars', 84, None), (1, 2, 'obelisk', 132, None), (1, 3, 'lamp', 88, None),
                             (1, 4, 'altar', 100, None), (1, 5, 'vortex_disk', None, 112), (2, 0, 'plate_tide', None, 112), (2, 1, 'plate_sun', None, 112),
                             (2, 2, 'plate_moon', None, 112), (2, 3, 'door_sealed', 150, None), (2, 4, 'portal_open', 150, None), (2, 5, 'whirl', None, 112)]:
    piece = get(row, col)[0]
    if name == 'whirl':   # ✦ 워터마크가 가운데에 겹쳐 있다: 밝은 점을 둘레 색으로 메운다
        yy, xx = np.mgrid[0:piece.shape[0], 0:piece.shape[1]]
        cx, cy = piece.shape[1] * 0.49, piece.shape[0] * 0.6
        spot = (((xx - cx) / (piece.shape[1] * 0.17)) ** 2 + ((yy - cy) / (piece.shape[0] * 0.17)) ** 2 <= 1) & (piece[..., :3].max(-1) > 105)
        mask = cv2.dilate(spot.astype(np.uint8), np.ones((5, 5), np.uint8))
        piece = piece.copy()
        piece[..., :3] = cv2.inpaint(piece[..., :3].copy(), mask, 7, cv2.INPAINT_TELEA)
    sized(piece, h, w).save(OUT / f'{name}.png')

# ── 일반 몬스터 4종: 대기 2 · 회피 잔상 · 공격(카운터) ──
mobs = load('GM-Mobs-Abyssal-v2.3.png', mark=True)
get = cells(mobs, [222, 448, 672, 896, 1190], [0, 206, 382, 562, 756])
for row, (name, h) in enumerate([('abyss_scout', 92), ('abyss_squid', 88), ('coral_golem', 108), ('abyss_jelly', 84)]):
    pieces = [get(row, c)[0] for c in range(4)]
    s = h / pieces[0].shape[0]
    ims = [sized(p, height=round(p.shape[0] * s)) for p in pieces]
    w, hh = max(i.width for i in ims) + 2, max(i.height for i in ims) + 2
    for frame, im in zip(['idle0', 'idle1', 'dodge', 'attack'], ims):
        cell = Image.new('RGBA', (w, hh))
        cell.alpha_composite(im, ((w - im.width) // 2, hh - 1 - im.height))   # 발밑 접지
        cell.save(OUT / f'{name}_{frame}.png')

# ── 심해 감시자 10x5 ──
boss = load('GM-Boss-Abyssal-Warden-v2.3.png', mark=True)
get = cells(boss, [round(i * 134.4) for i in range(11)], [0, 158, 308, 462, 612, 756])
ROWS = [['idle0', 'idle1', 'idle2', 'idle3', 'walk0', 'walk1', 'turn', 'ready0', 'ready1', 'ready2'],
        ['stand', 'thrust0', 'thrust1', 'thrust2', 'cast0', 'cast1', 'cast2', 'cast3', 'shell0', 'shell1'],
        ['stun0', 'stun1', 'stun2', 'stun3', 'charge', 'beam0', 'beam1', 'jump0', 'jump1', 'land'],
        ['hit0', 'hit1', 'hit2', 'hit3', 'fall0', 'fall1', 'fall2', 'down0', 'down1', 'down2']]
CW, CH = 200, 160   # 모든 동작이 같은 칸. 발밑 = (100, 158)
for row, names in enumerate(ROWS):
    for col, name in enumerate(names):
        piece, x, _ = get(row, col)
        h, w = piece.shape[:2]
        cell = Image.new('RGBA', (CW, CH))
        left = CW // 2 + x - round((col + 0.5) * 134.4)   # 시트 칸 가운데 기준(흔들림 방지)
        cell.paste(Image.fromarray(piece), (max(0, min(CW - w, left)), CH - 2 - h))
        cell.save(OUT / f'warden_{name}.png')
for col, name in enumerate(['slash0', 'slash1', 'slash2', 'ring0', 'ring1', 'splash', 'bolt0', 'bolt1', 'core0', 'core1']):
    sized(get(4, col)[0]).save(OUT / f'vfx_{name}.png')
for frame, src in [('idle0', 'core0'), ('idle1', 'core1'), ('dodge', 'core0'), ('attack', 'core1')]:   # 2페이즈 촉수 코어
    sized(get(4, 8 if src == 'core0' else 9)[0], height=72).save(OUT / f'abyss_core_{frame}.png')
print('ok', len(list(OUT.glob('*.png'))))
