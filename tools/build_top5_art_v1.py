# TOP 5 도트 에셋: 마젠타 제거 → 칸 분리 → 규격화. 원본: assets/top5-v1/source/ (구글 드라이브 GrandMonsters Visual 2026-12-26)
import os
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'top5-v1')
WEAPONS = ['training-weapon', 'iron-sword', 'greatsword', 'knight-shield', 'iron-shield', 'elf-longbow', 'flame-staff', 'axe_iron', 'hammer_war', 'cross_silver', 'cross_gold']
SKILLS = ['bash', 'whirl', 'volley', 'pierce', 'frost', 'meteor', 'venom', 'leap', 'cross', 'pillar', 'lute', 'lock']
MARKS = ['rb1', 'rb2', 'rb3', 'aw']
HUD = ['party', 'dex', 'emote', 'map', 'recall', 'quest']

def load(name):
    a = np.array(Image.open(os.path.join(ROOT, 'source', name + '.png')).convert('RGB')).astype(np.float32)
    bg = np.median(np.concatenate([a[:6, :6].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3)]), axis=0)
    return a, bg

def magenta(c):   # 마젠타 성분: R·B 가 G 보다 함께 높은 만큼
    return np.minimum(c[..., 0], c[..., 2]) - c[..., 1]

def key(c, bg, flood=105, purple=False):
    """불투명 도트용: 배경과 배경에 이어진 분홍 번짐을 지우고, 남은 가장자리의 마젠타 기를 뺀다."""
    d = np.sqrt(((c - bg) ** 2).sum(-1))
    hard = d < 75
    soft = hard | ((magenta(c) > flood) & (c[..., 0] > 205))
    n, lab = cv2.connectedComponents(soft.astype(np.uint8), connectivity=4)
    clear = np.isin(lab, np.unique(lab[hard])) & soft
    out = c.copy()
    # 자주색 그림은 외곽 3px 만, 나머지는 번진 빛(보라·분홍)까지 넓게 뺀다
    size = 7 if purple else 15
    near = cv2.dilate(clear.astype(np.uint8), np.ones((size, size), np.uint8)).astype(bool) & ~clear
    spill = near & (magenta(c) > 25)
    if purple:
        spill &= c[..., 2] < c[..., 0] + 45
    ex = np.where(spill, magenta(c), 0)
    out[..., 0] -= ex
    out[..., 2] -= ex
    return np.dstack([np.clip(out, 0, 255), np.where(clear, 0, 255)]).astype(np.float32)

def glow(c, bg, low, high, full):
    """반투명 빛(오라)용: 배경의 G 는 0 이므로 G 로 불투명도를 정하고, 색은 G 밝기에 따라 두 색 사이로 다시 칠한다."""
    g = np.clip(c[..., 1] - bg[1] - 6, 0, None)
    al = np.clip(g / full, 0, 1)
    al[al < 0.09] = 0
    t = np.clip((g - full * 0.6) / (255 - full * 0.6), 0, 1)[..., None]
    col = np.array(low, np.float32) * (1 - t) + np.array(high, np.float32) * t
    col = col * (al > 0)[..., None]
    return np.dstack([col, al * 255]).astype(np.float32)

def bbox(rgba, at=40):
    # 먼지 같은 외톨이 점은 범위에서 뺀다
    m = (rgba[..., 3] > at).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    keep = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= 12]
    x0 = min(st[i, 0] for i in keep); y0 = min(st[i, 1] for i in keep)
    x1 = max(st[i, 0] + st[i, 2] for i in keep); y1 = max(st[i, 1] + st[i, 3] for i in keep)
    return rgba[y0:y1, x0:x1]

def place(art, w, h, scale, binary=True, bottom=False):
    """곱한 알파로 면적 축소 → 도트 외곽은 0/255 로 끊는다."""
    nw, nh = max(1, round(art.shape[1] * scale)), max(1, round(art.shape[0] * scale))
    pm = art.copy()
    pm[..., :3] *= pm[..., 3:] / 255
    small = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA)
    al = small[..., 3:]
    col = np.where(al > 0, small[..., :3] * 255 / np.maximum(al, 1), 0)
    if binary:
        al = np.where(al >= 115, 255, 0)
        col = np.where(al > 0, col, 0)
    img = np.clip(np.dstack([col, al]), 0, 255).round().astype(np.uint8)
    canvas = np.zeros((h, w, 4), np.uint8)
    x, y = (w - nw) // 2, (h - nh) if bottom else (h - nh) // 2
    canvas[y:y + nh, x:x + nw] = img
    return Image.fromarray(canvas, 'RGBA')

def save(img, folder, name):
    os.makedirs(os.path.join(ROOT, folder), exist_ok=True)
    img.save(os.path.join(ROOT, folder, name + '.png'))

def cells(a, cols, rows, inset=8):
    h, w = a.shape[0] // rows, a.shape[1] // cols
    for r in range(rows):
        for c in range(cols):
            yield a[r * h + inset:(r + 1) * h - inset, c * w + inset:(c + 1) * w - inset]

# ① 무기·방패: 시트 안의 크기 비율을 지키려고 같은 배율로 줄인다
a, bg = load('01_weapons_shields_sheet_4x3')
arts = [bbox(key(c, bg, 105, True)) for c, _ in zip(cells(a, 4, 3), WEAPONS)]
k = 92 / max(max(x.shape[:2]) for x in arts)
for name, art in zip(WEAPONS, arts):
    save(place(art, 96, 96, k), 'weapons', name)

# ② 제단: 우하단 반짝이 워터마크를 배경색으로 덮고 자른다
a, bg = load('02_awakening_altar')
a[860:950, 860:950] = bg
art = bbox(key(a, bg, 105, True))
k = 192 / art.shape[1]
save(place(art, 192, round(art.shape[0] * k), k), '.', 'altar')

# ③ 스킬·잠금
a, bg = load('03_skill_icons_sheet_4x3')
for name, c in zip(SKILLS, cells(a, 4, 3, 4)):
    art = bbox(key(c, bg, 60 if name in ('cross', 'pillar') else 105, name in ('leap', 'lute')))
    save(place(art, 96, 96, 92 / max(art.shape[:2])), 'skills', name)

# ④ 마크·오라
a, bg = load('04_rebirth_awakening_aura_marks_4x2')
a[715:780, 1002:1064] = bg
all_cells = list(cells(a, 4, 2, 2))
for name, c in zip(MARKS, all_cells[:4]):
    art = bbox(key(c, bg, 70, name == 'aw'), 120)
    save(place(art, 32, 32, 32 / max(art.shape[:2])), 'marks', name)
auras = [bbox(glow(c, bg, (168, 92, 240), (238, 214, 255), 150) if n == 'aw' else glow(c, bg, (255, 164, 36), (255, 244, 184), 180), 30) for n, c in zip(MARKS, all_cells[4:])]
k = min(96 / max(x.shape[1] for x in auras), 48 / max(x.shape[0] for x in auras))
for name, art in zip(MARKS, auras):
    save(place(art, 96, 48, k, binary=False, bottom=True), 'aura', name)

# ⑤ HUD
a, bg = load('05_hud_buttons_sheet_3x2')
a[715:780, 1002:1064] = bg
for name, c in zip(HUD, cells(a, 3, 2)):
    art = bbox(key(c, bg, 45 if name == 'quest' else 105))
    save(place(art, 64, 64, 62 / max(art.shape[:2])), 'hud', name)
print('ok')
