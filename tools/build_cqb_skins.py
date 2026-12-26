# ROK CQB body skins (Visuals/15..21_cqb_skin_*.png) -> 48px atlases + rifle/smear/gear parts.
# Every frame is anchored on its soles: centre x=24, bottom on y=46 (the rig pivot).
# Needs numpy, opencv-python, Pillow.
from PIL import Image
from pathlib import Path
import numpy as np, cv2
ROOT = Path(__file__).resolve().parents[1]
OUTLINE = (40, 21, 24)

def read(name):
    return np.array(Image.open(ROOT / 'Visuals' / (name + '.png')).convert('RGB'))

def key_out(rgb):
    src = rgb.astype(int)
    r, g, b = src[..., 0], src[..., 1], src[..., 2]
    key = (r > 185) & (b > 185) & (g < 95) & (np.abs(r - b) < 70)   # tight: keeps purple goggles
    for _ in range(2):   # anti-aliased magenta rim
        near = cv2.dilate(key.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        key |= near & (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 90)
    rim = (cv2.dilate(key.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~key
    src[rim & (src.max(2) < 150) & (b > g + 8) & (r > g + 8)] = OUTLINE
    lite = rim & (src.max(2) >= 150) & (b > g + 25) & (r > g + 25)
    src[..., 2][lite] = g[lite] + 10
    return src.astype(np.uint8), (~key).astype(np.uint8)

def despill(im, purple=False):   # no magenta-tinted pixel survives the resize; purple=True keeps violet art (mage goggles)
    c = im[..., :3].astype(int)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    bad = (r > 180) & (b > 180) & (g < 100) & (np.abs(r - b) < 70)
    if not purple: bad |= (r > g + 70) & (b > g + 70) & (np.abs(r - b) < 45)
    bad &= im[..., 3] > 0
    im[bad, :3] = OUTLINE
    return im

# Cell centres in sheet pixels of a 1344x756 sheet (scaled for other sizes).
def grid(cols, rows, pitch_x, size=1344):
    return dict(cols=cols, rows=rows, size=size, pitch=pitch_x)
X14 = [70, 160, 256, 346, 436, 527, 625, 717, 809, 899, 992, 1083, 1183, 1275]
SHEETS = {
    'elf': ('15_cqb_skin_male_elf_archer', 'archer_cqb', grid(X14, [153, 254, 355, 456, 555], 90), (103, 603), []),
    'human': ('16_cqb_skin_human_knight', 'warrior_cqb', grid([68, 157, 254, 345, 434, 524, 625, 717, 808, 898, 991, 1082, 1180, 1275], [151, 252, 354, 454, 555], 90), (105, 603), []),
    'bard': ('18_cqb_skin_elf_bard', 'bard_cqb', grid([60, 150, 247, 342, 434, 530, 626, 717, 812, 904, 998, 1093, 1190, 1283], [163, 268, 369, 473, 574], 90), (110, 620), []),
    'nun': ('19_cqb_skin_slime_nun_fixed', 'nun_cqb', grid([46, 143, 240, 335, 431, 529, 624, 718, 814, 910, 1012, 1105, 1198, 1291], [181, 274, 369, 465, 562], 92), (128, 608), []),
    'goblin': ('20_cqb_skin_goblin_crusher_fixed', 'goblin_cqb', grid([65, 149, 249, 331, 415, 497, 607, 691, 776, 868, 977, 1066, 1178, 1265], [147, 256, 367, 478, 590], 84), (95, 640), [(1198, 610, 1250, 662)]),
    'skeleton': ('21_cqb_skin_skeleton_mage_winter', 'mage_cqb', grid([143, 239, 334, 428, 527, 622, 716, 815, 912, 1005, 1105, 1204, 1296], [187, 283, 377, 476, 570], 92), (135, 618), []),
}

def cells(rgb, fg, g, band, marks, rows_n=5):
    k = rgb.shape[1] / g['size']
    fg = fg.copy()
    for x0, y0, x1, y1 in marks:   # watermark: pale pink star
        box = rgb[int(y0 * k):int(y1 * k), int(x0 * k):int(x1 * k)].astype(int)
        pale = (box[..., 0] > 200) & (box[..., 2] > 200) & (box[..., 1] > 70)
        fg[int(y0 * k):int(y1 * k), int(x0 * k):int(x1 * k)][pale] = 0
    cols, rows = [c * k for c in g['cols']], [r * k for r in g['rows']]
    y0, y1 = int(band[0] * k), int(band[1] * k)
    part = fg[y0:y1].copy()
    part[:, :max(0, int(cols[0] - g['pitch'] * k * 0.55))] = 0   # row labels
    n, lab, st, cen = cv2.connectedComponentsWithStats(part, 8)
    pitch_y = rows[1] - rows[0]
    owner = {}
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if (h > pitch_y * 1.4 and w < 14 * k) or a < 30: continue   # divider lines, specks
        col = min(range(len(cols)), key=lambda c: abs(cols[c] - cen[i][0]))
        row = min(range(rows_n), key=lambda r: abs(rows[r] - (cen[i][1] + y0)))
        owner.setdefault((row, col), []).append((a, i))
    out = {}
    for row in range(rows_n):
        for col in range(len(cols)):
            found = owner.get((row, col))
            assert found, ('empty cell', row, col)
            big = max(a for a, _ in found)
            keep = [i for a, i in found if a >= big * 0.12]   # drop dust puffs, sparkles, dizzy swirls
            mask = np.isin(lab, keep)
            ys, xs = np.where(mask)
            m = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            art = rgb[y0 + ys.min():y0 + ys.max() + 1, xs.min():xs.max() + 1]
            out[(row, col)] = np.dstack([art, m * np.uint8(255)])
    return out

def outline(im):
    a = im[..., 3] > 0
    inner = cv2.erode(a.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3)), borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0
    im[a & ~inner, :3] = OUTLINE
    return im

def soles(im, down):
    a = im[..., 3] > 0
    h, w = a.shape
    if down: return w / 2
    dark = a & (im[..., :3].max(2) < 170)   # bright skill effects do not move the anchor
    low = dark[int(h * 0.65):]
    if low.sum() < 12: low = a[int(h * 0.65):]
    xs = np.where(low.any(0))[0]
    return (xs[0] + xs[-1] + 1) / 2

def atlas(art, ncols, scale, purple=False):
    out = np.zeros((240, 48 * ncols, 4), np.uint8)
    for (row, col), im in art.items():
        h, w = im.shape[:2]
        fit = min(scale, 46 / w, 45 / h)
        small = cv2.resize(im, (max(1, round(w * fit)), max(1, round(h * fit))), interpolation=cv2.INTER_NEAREST)
        small = outline(despill(small, purple))
        sh, sw = small.shape[:2]
        x = max(0, min(48 - sw, int(round(24 - soles(small, col == ncols - 1)))))
        y = 46 - sh
        out[row * 48 + y:row * 48 + 46, col * 48 + x:col * 48 + x + sw] = small
    return out

def save(path, image):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(image).save(path)

def base_height(path):
    a = np.array(Image.open(ROOT / 'assets' / path).convert('RGBA'))[:48, :48, 3]
    ys = np.where(a.any(1))[0]
    return ys.max() - ys.min() + 1

def part(rgb, box, k, width):
    x0, y0, x1, y1 = [int(v * k) for v in box]
    crop, fg = key_out(rgb[y0:y1, x0:x1])
    ys, xs = np.where(fg)
    im = np.dstack([crop, fg * np.uint8(255)])[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = im.shape[:2]
    return despill(cv2.resize(im, (width, max(1, round(h * width / w))), interpolation=cv2.INTER_NEAREST))

def glow(rgb, box, k, width):   # soft effect: alpha from the distance to the magenta background
    x0, y0, x1, y1 = [int(v * k) for v in box]
    c = rgb[y0:y1, x0:x1].astype(np.float32)
    bg = np.median(np.concatenate([c[0], c[-1]]), 0)
    alpha = np.clip((np.linalg.norm(c - bg, axis=2) - 40) / 160, 0, 1)
    col = np.clip((c - bg * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.25), 0, 255)
    im = np.dstack([col, alpha * 255]).astype(np.uint8)
    ys, xs = np.where(alpha > 0.12)
    im = im[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = im.shape[:2]
    im = cv2.resize(im, (width, max(1, round(h * width / w))), interpolation=cv2.INTER_NEAREST)
    r, g, b = [im[..., i].astype(int) for i in range(3)]
    pink = (r > g + 50) & (b > g + 50)
    im[pink, 3] = 0
    return im

# rifle, gear, smear boxes (1344x756 coordinates)
PARTS = {
    'elf': ((20, 660, 190, 718), (205, 655, 310, 718), (340, 650, 485, 718)),
    'human': ((20, 655, 200, 720), (225, 655, 310, 720), (340, 660, 470, 715)),
    'bard': ((18, 668, 160, 720), (180, 672, 260, 718), (284, 672, 365, 715)),
    'nun': ((15, 668, 170, 722), (195, 662, 250, 722), (280, 668, 405, 720)),
    'goblin': ((415, 665, 580, 722), (610, 660, 755, 722), (790, 668, 935, 718)),
    'skeleton': ((460, 665, 610, 722), (632, 668, 745, 718), (765, 668, 885, 720)),
}
BASES = {
    'elf': 'elf-archer-v2.3-gemini/elf_archer_body_48x48.png',
    'human': 'human-v2.3-gemini/human_body_48x48.png',
    'bard': 'elf-bard-v2.3/elf_bard_body_48x48.png',
    'nun': 'slime-nun-v2.3-gemini/slime_nun_body_48x48.png',
    'goblin': 'goblin-v2.3-gemini/goblin_body_48x48.png',
    'skeleton': 'skeleton-mage-v2.3-gemini/skeleton_mage_body_48x48.png',
}

for key, (sheet, folder, g, band, marks) in SHEETS.items():
    rgb = read(sheet)
    keyed, fg = key_out(rgb)
    art = cells(keyed, fg, g, band, marks)
    ncols = len(g['cols'])
    scale = (base_height(BASES[key]) + 1) / art[(0, 0)].shape[0]
    out = ROOT / 'assets' / 'skins' / folder
    save(out / 'body_48x48.png', atlas(art, ncols, scale, key == 'skeleton'))
    k = rgb.shape[1] / 1344
    rifle, gear, smear = PARTS[key]
    save(out / 'rifle.png', part(rgb, rifle, k, 24))
    save(out / 'gear.png', part(rgb, gear, k, 16))
    save(out / 'smear.png', glow(rgb, smear, k, 28))
    print(folder, 'scale', round(float(scale), 3))

# Dragon-kin: two 5x13 grids (attack has 3 frames) on an 864x1152 sheet
XD = [47, 108, 175, 236, 298, 361, 427, 489, 550, 617, 678, 748, 814]
rgb = read('17_cqb_skin_dragon_kin_fighter')
keyed, fg = key_out(rgb)
out = ROOT / 'assets' / 'skins' / 'dragon_cqb'
for file, rows, band, base in [
        ('body_48x48.png', [160, 242, 318, 390, 462], (135, 497), 'dragon-kin-v2.3/dragon_kin_body_48x48.png'),
        ('dragon_48x48.png', [718, 790, 862, 937, 1005], (678, 1040), 'dragon-kin-v2.3/dragon_kin_dragon_48x48.png')]:
    art = cells(keyed, fg, dict(cols=XD, rows=rows, size=864, pitch=64), band, [])
    if file.startswith('dragon'):
        art[(4, 11)] = art[(4, 0)]   # the sheet's watermark sits on the back-view hit frame
    scale = (base_height(base) + 1) / art[(0, 0)].shape[0]
    save(out / file, atlas(art, 13, scale))
    print('dragon_cqb', file, 'scale', round(float(scale), 3))
save(out / 'rifle.png', part(rgb, (390, 1083, 492, 1125), 1, 24))
save(out / 'gear.png', part(rgb, (510, 1083, 590, 1125), 1, 16))
save(out / 'smear.png', glow(rgb, (15, 535, 190, 585), 1, 28))
save(out / 'claw.png', glow(rgb, (15, 1078, 190, 1125), 1, 30))
