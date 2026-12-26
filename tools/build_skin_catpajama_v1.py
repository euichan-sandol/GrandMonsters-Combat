# Cat pajama body skins (Visuals/GM-Skin-*-CatPajama-v1.png, 1344x756) -> 48px 5x14 atlases.
# Each cell is placed on the feet of the matching cell of the base atlas, so sockets and weapons keep working.
# Needs numpy, opencv-python, Pillow.
from PIL import Image
from pathlib import Path
import numpy as np, cv2
ROOT = Path(__file__).resolve().parents[1]
SKINS = [('GM-Skin-Human-CatPajama-v1.png', 'warrior_cat_pajama', 'human-v2.3-gemini/human_body_48x48.png'),
         ('GM-Skin-ElfArcher-CatPajama-v1.png', 'archer_cat_pajama', 'elf-archer-v2.3-gemini/elf_archer_body_48x48.png')]
COLX = [70, 157, 253, 345, 437, 527, 625, 718, 808, 897, 993, 1086, 1183, 1272]
ROWY = [150, 252, 353, 455, 555]
OUTLINE = (40, 21, 24)

def key_out(path):
    src = np.array(Image.open(path).convert('RGB')).astype(int)
    r, g, b = src[..., 0], src[..., 1], src[..., 2]
    key = (r > 140) & (b > 140) & (g < 0.5 * np.minimum(r, b))
    for _ in range(2):  # pink rim left by the magenta
        near = cv2.dilate(key.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        key |= near & (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 90)
    rim = (cv2.dilate(key.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~key
    src[rim & (src.max(2) < 150) & (b > g + 8)] = OUTLINE
    lite = rim & (src.max(2) >= 150) & (b > g + 25) & (r > g + 25)
    src[..., 2][lite] = g[lite] + 10
    return src.astype(np.uint8), (~key).astype(np.uint8)

def cells(rgb, fg):
    # only the 5x14 grid area: the watermark in the lower right is outside it
    y0, y1 = 98, 605
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg[y0:y1], 8)
    found = {}
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 900: continue   # dizzy swirls and hit sparks are not part of the body
        col = min(range(14), key=lambda k: abs(COLX[k] - (x + w / 2)))
        row = min(range(5), key=lambda k: abs(ROWY[k] - (y + y0 + h / 2)))
        if (row, col) not in found or a > found[(row, col)][0]:
            m = (lab[y:y + h, x:x + w] == i)
            found[(row, col)] = (a, np.dstack([rgb[y + y0:y + y0 + h, x:x + w], m * np.uint8(255)]))
    assert len(found) == 70, len(found)
    return {k: v[1] for k, v in found.items()}

def feet(im):
    # lower 12% of the figure: (centre x of the soles, bottom y)
    ys = np.where(im[..., 3].any(1))[0]
    top, bottom = ys[0], ys[-1]
    xs = np.where(im[int(bottom - (bottom - top) * 0.12):bottom + 1, :, 3].any(0))[0]
    return (xs[0] + xs[-1]) / 2, bottom

def outline(im):
    a = im[..., 3] > 0
    inner = cv2.erode(a.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3)), borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0
    im[a & ~inner, :3] = OUTLINE
    return im

for source, name, base_path in SKINS:
    rgb, fg = key_out(ROOT / 'Visuals' / source)
    art = cells(rgb, fg)
    base = np.array(Image.open(ROOT / 'assets' / base_path).convert('RGBA'))
    height = lambda im: np.ptp(np.where(im[..., 3].any(1))[0]) + 1
    # front idle as tall as the base body, +1px for the hood ears; never wider or taller than the cell
    scale = min((height(base[:48, :48]) + 1) / height(art[(0, 0)]),
                46 / max(c.shape[1] for c in art.values()), 46 / max(c.shape[0] for c in art.values()))
    atlas = np.zeros((240, 672, 4), np.uint8)
    for (row, col), im in art.items():
        h, w = im.shape[:2]
        small = outline(cv2.resize(im, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_NEAREST))
        sh, sw = small.shape[:2]
        bx, by = feet(base[row * 48:(row + 1) * 48, col * 48:(col + 1) * 48])
        sx, sy = feet(small)
        x = max(0, min(48 - sw, int(round(bx - sx))))
        y = max(0, min(48 - sh, int(by - sy)))
        atlas[row * 48 + y:row * 48 + y + sh, col * 48 + x:col * 48 + x + sw] = small
    out = ROOT / 'assets' / 'skins' / name
    out.mkdir(parents=True, exist_ok=True)
    Image.fromarray(atlas).save(out / 'body_48x48.png')
    print(name, 'scale', round(float(scale), 3))
