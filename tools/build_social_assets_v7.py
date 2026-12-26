#!/usr/bin/env python3
"""마을 소셜 소품과 경제·외형 아이콘 시트를 잘라낸다.
마젠타 배경·분홍 번짐·우측 하단 워터마크를 없애고, 최근접 이웃으로 줄인 뒤 1px 어두운 외곽선을 두른다."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUTLINE = (38, 22, 26, 255)

# 칸 좌표는 시트 폭 1344 기준
PROPS = {  # 이름: (칸, 결과 폭 px). 화면에는 폭의 절반 크기로 그린다
    'circle_chest_0': ((250, 30, 510, 265), 68), 'circle_chest_1': ((540, 30, 805, 270), 70),
    'mailbox_0': ((285, 290, 465, 500), 44), 'mailbox_1': ((560, 290, 760, 500), 54),
    'craft_board': ((825, 280, 1095, 505), 96),
    'wish_fountain_0': ((250, 512, 510, 715), 128), 'wish_fountain_1': ((540, 512, 805, 715), 128),
}
ICONS = {
    'summon_stone': (170, 80, 325, 245),
    'dye_red': (395, 80, 525, 245), 'dye_blue': (600, 80, 745, 245), 'dye_green': (825, 80, 955, 245), 'dye_yellow': (1030, 80, 1165, 245),
    'emote_pack': (170, 295, 325, 455), 'step_flame': (375, 300, 545, 455), 'step_star': (590, 310, 755, 455),
    'step_petal': (800, 300, 965, 455), 'step_gold': (1010, 300, 1185, 455),
    'skin_knight': (385, 505, 535, 690), 'skin_hanbok': (595, 505, 750, 690), 'skin_cat': (815, 505, 960, 690),
}


def keyed(img):
    """마젠타와 그 위의 분홍 번짐을 투명하게"""
    out = img.convert('RGBA')
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if r > 190 and b > 190 and g < 150 and abs(r - b) < 80:
                px[x, y] = (0, 0, 0, 0)
    for _ in range(3):   # 가장자리에 남은 자줏빛 번짐을 한 겹씩 벗긴다
        edge = []
        for y in range(1, out.height - 1):
            for x in range(1, out.width - 1):
                r, g, b, a = px[x, y]
                if a and r > 90 and b > 90 and g < min(r, b) * 0.6 and abs(r - b) < 90 and \
                        not all((px[x + 1, y][3], px[x - 1, y][3], px[x, y + 1][3], px[x, y - 1][3])):
                    edge.append((x, y))
        for x, y in edge:
            px[x, y] = (0, 0, 0, 0)
    return out


def fit(cell, width=None, box=None):
    cell = cell.crop(cell.getbbox())
    scale = (width - 2) / cell.width if width else (box - 2) / max(cell.size)
    size = (max(1, round(cell.width * scale)), max(1, round(cell.height * scale)))
    small = cell.resize(size, Image.NEAREST)
    canvas = Image.new('RGBA', (box, box) if box else (size[0] + 2, size[1] + 2))
    canvas.paste(small, ((canvas.width - size[0]) // 2, (canvas.height - size[1]) // 2))
    src, dst = canvas.load(), canvas.copy()
    d = dst.load()
    for y in range(canvas.height):
        for x in range(canvas.width):
            if src[x, y][3] < 128:
                near = any(0 <= x + i < canvas.width and 0 <= y + j < canvas.height and src[x + i, y + j][3] >= 128
                           for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                d[x, y] = OUTLINE if near else (0, 0, 0, 0)
    return dst


def sheet(name):
    img = Image.open(ROOT / 'Visuals' / name).convert('RGBA')
    if img.width != 1344:
        img = img.resize((1344, round(img.height * 1344 / img.width)), Image.NEAREST)
    return keyed(img)


def main():
    village, vanity = ROOT / 'assets' / 'village_social', ROOT / 'assets' / 'vanity'
    village.mkdir(parents=True, exist_ok=True)
    vanity.mkdir(parents=True, exist_ok=True)
    props = sheet('GM-Village-Social-Props-v1.png')
    for name, (cell, width) in PROPS.items():
        out = fit(props.crop(cell), width=width)
        out.save(village / (name + '.png'))
        print('village_social/' + name, out.size)
    icons = sheet('GM-Economy-Vanity-Icons-v1.png')
    for name, cell in ICONS.items():
        fit(icons.crop(cell), box=48).save(vanity / (name + '.png'))
    fit(icons.crop(ICONS['skin_cat']), width=48).save(village / 'vanity_sign.png')   # 마을의 외형 상점 표지
    fit(icons.crop(ICONS['skin_cat']), width=120).save(village / 'vanity_stand.png')   # 남쪽 쉼터의 큰 외형 상점
    print('vanity icons', len(ICONS))


if __name__ == '__main__':
    main()
