"""홈 화면 아이콘: 인간 v2.3 대기 프레임을 최근접 확대해 정사각 배경에 올린다(중앙 80% 안전 영역)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/pwa-icons'
atlas = Image.open(ROOT / 'assets/human-v2.3-gemini/human_body_48x48.png').convert('RGBA')
hero = atlas.crop((0, 0, 48, 48))
hero = hero.crop(hero.getbbox())

base = Image.new('RGBA', (64, 64), '#24402b')
d = ImageDraw.Draw(base)
d.ellipse((12, 12, 51, 51), fill='#ffd76a')
d.ellipse((14, 14, 49, 49), fill='#3f6b46')
scale = 1 if max(hero.size) > 20 else 2
hero = hero.resize((hero.width * scale, hero.height * scale), Image.NEAREST)
k = min(1, 40 / max(hero.size))
if k < 1:
    hero = hero.resize((round(hero.width * k), round(hero.height * k)), Image.NEAREST)
base.alpha_composite(hero, ((64 - hero.width) // 2, (64 - hero.height) // 2))
OUT.mkdir(parents=True, exist_ok=True)
for n in (180, 192, 512):
    base.resize((n, n), Image.NEAREST).convert('RGB').save(OUT / f'icon-{n}.png')
