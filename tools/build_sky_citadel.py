#!/usr/bin/env python3
"""천공 성채 원본 8장(22~29) → 게임 에셋. 사용: python3 -I tools/build_sky_citadel.py <원본 폴더>
마젠타 제거(번짐 포함) → 원본 조각만 크롭 → nearest 축소 → 색 수 줄이기 → 발바닥(아래 가운데) 정렬. 26·27 은 크로마키 없이 최적화만."""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Visuals/sky-citadel'
OUT = ROOT / 'assets/sky-citadel'
W, H = 1344, 756
STAR = (1224.5, 636.0, 24.0)   # ✦ 워터마크(모든 시트의 같은 자리)
FILES = {22: 'tileset', 23: 'monsters_4x4', 24: 'boss_derpy_5x4', 25: 'rewards', 26: 'parallax_bg', 27: 'loading_banner', 28: 'ui_icons', 29: 'weapons'}


def unmark(rgb):
    cx, cy, r = STAR
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    cover = np.zeros((H, W), np.float32)
    for ox in (-.33, 0, .33):
        for oy in (-.33, 0, .33):
            cover += ((np.abs(x + ox - cx) / r) ** .62 + (np.abs(y + oy - cy) / r) ** .62 <= 1) / 9
    a = (cover * .33)[..., None]
    return np.clip((rgb.astype(np.float32) - 255 * a) / (1 - a), 0, 255).astype(np.uint8)


def load(n):
    im = Image.open(SRC / f'{n}_sky_citadel_{FILES[n]}.png').convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.NEAREST)
    return unmark(np.array(im))


def cut(rgb, box, min_area=12, hard=False):
    """box(x0,y0,x1,y1)를 잘라 마젠타를 투명하게. 남은 가장자리의 분홍 번짐은 g 쪽으로 눌러 뺀다."""
    x0, y0, x1, y1 = box
    cell = rgb[y0:y1, x0:x1].astype(int)
    r, g, b = cell[..., 0], cell[..., 1], cell[..., 2]
    m = np.minimum(r, b) - g
    key = (m > 55) & (np.abs(r - b) < 90)
    solid = (~key).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = np.isin(labels, [i for i in range(1, n) if stats[i, 4] >= min_area])
    edge = keep & (cv2.erode(keep.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3) == 0)
    spill = keep & (m > 0) & (edge | ((m > 30) & (np.abs(r - b) < 90)))
    out = cell.copy()
    out[..., 0] = np.where(spill, r - np.maximum(m, 0), r)
    out[..., 2] = np.where(spill, b - np.maximum(m, 0), b)
    if hard:   # 가장자리에 남는 보랏빛 선(마젠타 번짐)은 색 보정 대신 지운다
        keep &= ~(edge & (b - g > 35) & (r - g > 15) & (r > 90))
    return np.dstack([np.clip(out, 0, 255), np.where(keep, 255, 0)]).astype(np.uint8)


def unblend(rgb, box):
    """빛 번짐이 있는 그림: 칸 배경색을 '색→알파'로 걷어 낸다(번짐에 섞인 보라색까지 빠진다)."""
    x0, y0, x1, y1 = box
    c = rgb[y0:y1, x0:x1].astype(np.float32)
    bg = np.median(np.concatenate([c[:4, :4].reshape(-1, 3), c[:4, -4:].reshape(-1, 3)]), axis=0)
    a = np.where(c > bg, (c - bg) / np.maximum(255 - bg, 1), (bg - c) / np.maximum(bg, 1)).max(axis=2)
    a = np.clip(a, 0, 1)
    f = np.clip((c - (1 - a[..., None]) * bg) / np.maximum(a[..., None], 1e-3), 0, 255)
    return np.dstack([f, np.where(a > .42, 255, 0)]).astype(np.uint8)


def trim(a):
    ys, xs = np.nonzero(a[..., 3])
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def main_part(a):
    """가장 큰 덩어리(몸통)의 (가운데 x, 바닥 y). 발사체·이펙트가 있어도 발 위치가 흔들리지 않는다."""
    n, labels, stats, _ = cv2.connectedComponentsWithStats((a[..., 3] > 0).astype(np.uint8), connectivity=8)
    i = 1 + int(np.argmax(stats[1:, 4]))
    x, y, w, h = stats[i, :4]
    return x + w / 2, y + h


def tone(a, colors=40):
    """16비트 톤: 색 수를 줄이고 알파는 0/255."""
    alpha = np.where(a[..., 3] >= 128, 255, 0).astype(np.uint8)
    q = Image.fromarray(a[..., :3]).quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB')
    out = np.dstack([np.array(q), alpha])
    out[alpha == 0] = 0
    return out


def nearest(a, k):
    w, h = max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))
    smooth = a.copy()
    smooth[..., :3] = cv2.medianBlur(np.ascontiguousarray(a[..., :3]), 3) if k < .6 else a[..., :3]
    return tone(np.array(Image.fromarray(smooth).resize((w, h), Image.NEAREST)))


def fit(a, w, h, bottom=False):
    a = trim(a)
    a = nearest(a, min(w / a.shape[1], h / a.shape[0]))
    out = np.zeros((h, w, 4), np.uint8)
    y = h - a.shape[0] if bottom else (h - a.shape[0]) // 2
    x = (w - a.shape[1]) // 2
    out[y:y + a.shape[0], x:x + a.shape[1]] = a
    return out


def anchored(frames, w, h, pad=1):
    """프레임들을 같은 배율로 줄여 몸통 아래 가운데를 (w/2, h-pad)에 맞춘다."""
    spans = []
    for f in frames:
        cx, by = main_part(f)
        ys, xs = np.nonzero(f[..., 3])
        spans.append((max(cx - xs.min(), xs.max() - cx) * 2, by - ys.min(), ys.max() - by))
    k = min((w - 2) / max(s[0] for s in spans), (h - 2 * pad) / max(s[1] for s in spans))
    result = []
    for f in frames:
        small = nearest(f, k)
        cx, by = main_part(small)
        out = np.zeros((h, w, 4), np.uint8)
        dx, dy = round(w / 2 - cx), round(h - pad - by)
        sx, sy = max(0, -dx), max(0, -dy)
        tx, ty = max(0, dx), max(0, dy)
        cw, ch = min(small.shape[1] - sx, w - tx), min(small.shape[0] - sy, h - ty)
        out[ty:ty + ch, tx:tx + cw] = small[sy:sy + ch, sx:sx + cw]
        result.append(out)
    return result


def save(a, path):
    r, g, b, al = (a[..., i].astype(int) for i in range(4))
    left = (al > 0) & (r > 180) & (b > 180) & (g < 90)   # 남은 마젠타 점은 푸른빛으로 눌러 준다
    if left.any():
        a = a.copy()
        a[..., 0][left] = np.clip(g[left] + 40, 0, 255)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a).save(path)


def tiles():
    img = load(22)
    cols = [(200, 345), (362, 512), (522, 678), (686, 842), (852, 1008), (1012, 1172)]
    rows = [((72, 178), ['marble', 'sun', 'cracked', 'ornate', 'cloud', 'ice']),
            ((196, 304), ['wall', 'capital', 'column', 'balustrade', 'broken', 'fence']),
            ((320, 428), ['rod', 'vent', 'edge', 'beacon', 'trap', 'portal']),
            ((476, 580), ['rune_north', 'rune_south', 'rune_east', 'rune_west', 'chest', 'altar']),
            ((612, 720), ['obelisk', 'brazier', 'isle', 'banner', 'clouds', 'statue'])]
    size = {'column': (32, 80), 'capital': (48, 80), 'rod': (32, 64), 'portal': (64, 64), 'isle': (96, 80), 'clouds': (96, 64), 'statue': (56, 72), 'banner': (32, 64), 'obelisk': (32, 64),
            'rune_north': (40, 64), 'rune_south': (40, 64), 'rune_east': (40, 64), 'rune_west': (40, 64), 'balustrade': (64, 56)}
    for (y0, y1), names in rows:
        for (x0, x1), name in zip(cols, names):
            a = cut(img, (x0, y0, x1, y1), 30, hard=name != 'ice')
            save(fit(a, *size.get(name, (48, 48)), bottom=name not in ('marble', 'sun', 'cracked', 'ornate')), OUT / 'tiles' / f'{name}.png')


def monsters():
    img = load(23)
    cols = [(274, 530), (539, 794), (803, 1058), (1067, 1318)]
    rows = [(114, 264), (272, 421), (429, 576), (585, 731)]
    for (y0, y1), name in zip(rows, ['wind_spirit', 'storm_golem', 'sky_sentinel', 'cloud_harpy']):
        frames = [cut(img, (x0, y0, x1, y1), 20) for x0, x1 in cols]
        for f, pose in zip(anchored(frames, 48, 48), ['idle0', 'idle1', 'attack', 'hit']):
            save(f, OUT / 'monsters' / f'{name}_{pose}.png')


def boss():
    img = load(24)
    cols = [(285, 480), (490, 696), (700, 896), (914, 1100)]
    rows = [((70, 193), 'idle'), ((198, 312), 'strike'), ((314, 431), 'sneeze'), ((435, 548), 'shield'), ((553, 668), 'down')]
    names, frames = [], []
    for (y0, y1), pose in rows:
        for i, (x0, x1) in enumerate(cols):
            names.append(f'{pose}{i}')
            frames.append(cut(img, (x0, y0, x1, y1), 20))
    for name, f in zip(names, anchored(frames, 112, 96)):
        save(f, OUT / 'boss' / f'{name}.png')
    for (x0, x1), name, w in zip([(345, 460), (545, 660), (770, 835), (965, 1045)], ['swoosh', 'bolt', 'bubble', 'spear'], [64, 64, 48, 48]):
        save(fit(cut(img, (x0, 672, x1, 723)), w, 32 if name != 'bubble' else 48), OUT / 'boss' / f'vfx_{name}.png')


def cloud_only(a):
    """탄 사람을 지우고 구름만 남긴다: 밝은 흰·하늘색만 고르고, 발이 가리던 자리는 주변 구름으로 메운다."""
    hsv = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2HSV)
    h, s, v = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    bright = (a[..., 3] > 0) & (v > 185) & ((s < 60) | ((h > 80) & (h < 115) & (s < 170)))
    top = int(a.shape[0] * .54)   # 이 위는 사람
    bright[:top] = False
    mask = bright.astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    big = 1 + int(np.argmax(stats[1:, 4]))
    mask = np.isin(labels, [i for i in range(1, n) if stats[i, 4] >= max(30, stats[big, 4] * .03)]).astype(np.uint8)
    closed = cv2.morphologyEx(cv2.copyMakeBorder(mask, 20, 20, 20, 20, cv2.BORDER_CONSTANT), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))[20:-20, 20:-20]
    hole = ((closed > 0) & (mask == 0)).astype(np.uint8)
    base = np.where(mask[..., None] > 0, a[..., :3], np.array([205, 228, 246], np.uint8)).astype(np.uint8)   # 검은 바탕이 섞여 점이 남지 않게
    rgb = cv2.inpaint(np.ascontiguousarray(base), cv2.dilate(hole, np.ones((3, 3), np.uint8)), 5, cv2.INPAINT_TELEA)
    return np.dstack([rgb, np.where(closed > 0, 255, 0).astype(np.uint8)])


def rewards():
    img = load(25)
    mounts = ROOT / 'assets/mounts-v1'
    views = {}
    for i, name in enumerate(['down', 'down-right', 'right', 'up-right', 'up']):
        x0 = 30 + i * 260.3
        views[name] = trim(cloud_only(cut(img, (round(x0), 100, round(x0) + 242, 264), 6)))
    k = min(70 / max(v.shape[1] for v in views.values()), 30 / max(v.shape[0] for v in views.values()))

    def frame(a, dy=0, squash=1.0):
        small = np.array(Image.fromarray(a).resize((round(a.shape[1] * k), max(1, round(a.shape[0] * k * squash))), Image.NEAREST))
        small = tone(small, 24)[:, ::-1]   # 탈것 그림은 왼쪽을 본다
        out = np.zeros((52, 72, 4), np.uint8)
        x, y = (72 - small.shape[1]) // 2, 50 - small.shape[0] + dy
        out[y:y + small.shape[0], x:x + small.shape[1]] = small
        return out
    side = views['right']
    for pose, dy, squash in [('idle0', 0, 1), ('idle1', 1, .94), ('move0', 0, .96), ('move1', 1, .9)]:
        save(frame(side, dy, squash), mounts / f'mount_cloud_board_{pose}.png')
    for name in ['down', 'down-right', 'up-right', 'up']:
        save(frame(views[name]), mounts / f'mount_cloud_board_{name}.png')
    save(fit(side[:, ::-1], 60, 60), mounts / 'mount_cloud_board_icon.png')

    wear = ROOT / 'assets/cosmetics-v1'
    spans = [(30, 338), (356, 662), (680, 988), (1006, 1314)]

    def wing(i):
        a = cut(img, (spans[i][0] + 6, 345, spans[i][1] - 6, 500), 40)
        n, labels, stats, cent = cv2.connectedComponentsWithStats((a[..., 3] > 0).astype(np.uint8), connectivity=8)
        mid = a.shape[1] / 2
        halo = [j for j in range(1, n) if abs(cent[j][0] - mid) < 25 and cent[j][1] < a.shape[0] * .35]
        a[np.isin(labels, halo)] = 0
        return a
    for f, i in enumerate([1, 2, 1, 0]):   # 펼침 → 깃털 → 펼침 → 접음
        art = fit(wing(i), 52, 30)
        out = np.zeros((39, 56, 4), np.uint8)
        out[9:39, 2:54] = art
        save(out, wear / f'wing_sky_citadel_{f}.png')
    save(fit(cut(img, (362, 345, 656, 500), 40), 56, 56), wear / 'wing_sky_citadel_icon.png')
    for (x0, x1), name in zip([(34, 188), (212, 366), (391, 547)], ['step_star', 'step_flame', 'step_gold']):
        a = unblend(img, (x0, 553, x1, 676))
        save(fit(a, 24, 24), wear / f'{name}.png')
        save(fit(a, 48, 48), wear / f'{name}_icon.png')
    for (x0, x1), name in zip([(1038, 1165), (1185, 1312)], ['sky-plate', 'sky-crown']):
        save(fit(cut(img, (x0, 550, x1, 662), 20), 96, 96), ROOT / 'assets/crafted-v1' / f'{name}.png')


def scenery():
    for n, name in [(26, 'parallax'), (27, 'banner')]:
        OUT.mkdir(parents=True, exist_ok=True)
        Image.fromarray(load(n)).resize((960, 540), Image.NEAREST).save(OUT / f'{name}.webp', quality=84 if name == 'parallax' else 80, method=6, use_sharp_yuv=True)


def icons():
    img = load(28)
    for x0, name in zip([56, 377, 697, 1018], ['spread', 'stack', 'gust', 'break']):
        save(fit(cut(img, (x0, 107, x0 + 268, 376), 20), 64, 64), OUT / 'ui' / f'{name}.png')
    for x0, name in zip([56, 312, 567, 822, 1078], ['feather', 'scroll', 'ticket', 'chest', 'portal']):
        save(fit(cut(img, (x0, 492, x0 + 209, 701), 8), 48, 48), OUT / 'ui' / f'{name}.png')


# id, 상자, 그림의 기운 각(손잡이→머리), 손에 드는 길이(활은 높이), 손잡이 위치(눕힌 그림의 앞에서부터 비율)
WEAPONS = [('warrior', (96, 48, 344, 302), 45, 36, .16), ('bow', (405, 50, 642, 302), None, 34, None), ('claw', (708, 80, 826, 282), -90, 24, .25),
           ('staff', (1032, 52, 1216, 302), 90, 36, .3), ('hammer', (244, 340, 496, 586), 42, 34, .2), ('wand', (548, 340, 796, 586), 50, 30, .18), ('lute', (848, 342, 1088, 586), 47, 32, .3)]


def weapons():
    img = load(29)
    skins = ROOT / 'assets/skins-v1'
    for name, box, tilt, size, grip in WEAPONS:
        a = trim(cut(img, box, 30))
        sid = f'skin_wpn_sky_{name}'
        save(fit(a, 64, 64), skins / f'{sid}.png')
        n, labels, stats, _ = cv2.connectedComponentsWithStats((a[..., 3] > 0).astype(np.uint8), connectivity=8)
        held = a.copy()
        held[labels != 1 + int(np.argmax(stats[1:, 4]))] = 0   # 반짝이 같은 떨어진 조각은 뺀다
        if tilt is not None:
            held = trim(np.array(Image.fromarray(held).rotate(-tilt, Image.NEAREST, expand=True)))
            held = nearest(held, size / held.shape[1])
            x = round(held.shape[1] * grip)
            ys = np.nonzero(held[:, max(0, x - 1):x + 2, 3])[0]
            point = [x, int(round(ys.mean()))]
        else:
            held = trim(held)
            held = nearest(held, size / held.shape[0])
            point = [round(held.shape[1] * .62), held.shape[0] // 2]   # 활: 몸통 손잡이
        save(held, skins / f'{sid}_rig.png')
        print(sid, held.shape[1], held.shape[0], 'grip', point)
    for box, name in [((415, 620, 527, 722), 'slash'), ((548, 620, 662, 722), 'bolt'), ((684, 624, 792, 721), 'gust'), ((813, 638, 927, 707), 'shot')]:
        save(fit(cut(img, box, 6), 32, 32), skins / f'sky_vfx_{name}.png')


if __name__ == '__main__':
    tiles(); monsters(); boss(); rewards(); scenery(); icons(); weapons()
