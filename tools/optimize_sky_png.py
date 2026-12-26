#!/usr/bin/env python3
"""천공 성채 계열 PNG 정리(PIL 만 필요, python -I 없이 실행): 메타데이터 제거 + 색 256 이하면 팔레트 PNG. 픽셀(RGBA)이 완전히 같을 때만 덮어쓴다.
크기·여백은 바꾸지 않는다(발바닥 정렬과 그리기 배율이 캔버스 크기에 맞춰져 있다). tools/build_sky_citadel.py 를 다시 돌린 뒤 실행."""
import io
from pathlib import Path

from PIL import Image

A = Path(__file__).resolve().parent.parent / 'assets'
PATTERNS = ['sky-citadel/**/*.png', 'mounts-v1/mount_cloud_board_*.png', 'cosmetics-v1/wing_sky_citadel_*.png', 'cosmetics-v1/step_star*.png',
            'cosmetics-v1/step_flame*.png', 'cosmetics-v1/step_gold*.png', 'crafted-v1/sky-*.png', 'skins-v1/skin_wpn_sky_*.png', 'skins-v1/sky_vfx_*.png']


def pack(rgba):
    raw = rgba.tobytes()
    pixels = [raw[i:i + 4] for i in range(0, len(raw), 4)]
    colors = sorted(set(pixels), key=lambda c: c[3])   # 반투명을 앞에 두면 tRNS 가 짧다
    out = io.BytesIO()
    if len(colors) <= 256:
        index = {c: i for i, c in enumerate(colors)}
        im = Image.new('P', rgba.size)
        im.putdata([index[p] for p in pixels])
        im.putpalette(b''.join(c[:3] for c in colors))
        im.save(out, 'PNG', optimize=True, transparency=bytes(c[3] for c in colors))
    else:
        rgba.save(out, 'PNG', optimize=True)
    return out.getvalue()


def main():
    files = sorted({p for pattern in PATTERNS for p in A.glob(pattern)})
    before = after = changed = 0
    for path in files:
        old = path.read_bytes()
        rgba = Image.open(io.BytesIO(old)).convert('RGBA')
        new = pack(rgba)
        check = Image.open(io.BytesIO(new)).convert('RGBA')
        assert check.size == rgba.size and check.tobytes() == rgba.tobytes(), path
        before += len(old)
        after += min(len(old), len(new))
        if len(new) < len(old):
            path.write_bytes(new)
            changed += 1
    print(f'{len(files)} files, {changed} rewritten, {before} -> {after} bytes')


if __name__ == '__main__':
    main()
