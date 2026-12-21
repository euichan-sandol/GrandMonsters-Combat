"""usage: python species-ref.py <name>  (run from repo root) -> art-src/<name>/ref/<name>-builtin-{4dir,east}.png on magenta"""
import sys, os
from PIL import Image
n = sys.argv[1]; s = Image.open(f'client/public/assets/actors/{n}.png').convert('RGBA')
cells = [s.crop((0, r * 6 * 48, 48, r * 6 * 48 + 48)) for r in range(4)]
os.makedirs(f'art-src/{n}/ref', exist_ok=True); os.makedirs(f'art-src/{n}/base', exist_ok=True); os.makedirs(f'art-src/{n}/run', exist_ok=True)
out = Image.new('RGBA', (48 * 4, 48), (255, 0, 255, 255))
for i, c in enumerate(cells): out.alpha_composite(c, (i * 48, 0))
out.resize((48 * 4 * 8, 48 * 8), Image.NEAREST).convert('RGB').save(f'art-src/{n}/ref/{n}-builtin-4dir.png')
c = Image.new('RGBA', (48, 48), (255, 0, 255, 255)); c.alpha_composite(cells[0]); c.resize((768, 768), Image.NEAREST).convert('RGB').save(f'art-src/{n}/ref/{n}-builtin-east.png')
