# 손에 든 낚싯대: 아이콘(rod.png)에서 줄·바늘·물보라를 지우고 대와 릴만 남긴다. 줄은 화면에서 찌까지 따로 그린다.
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
root = Path(__file__).resolve().parent.parent / 'assets' / 'shore-events-v1'
rod = Image.open(root / 'rod.png').convert('RGBA')
keep = Image.new('L', rod.size, 0)
ImageDraw.Draw(keep).polygon([(0, 64), (0, 46), (10, 34), (22, 20), (38, 9), (56, 0), (62, 0), (62, 6), (48, 10), (36, 18), (26, 28), (24, 34), (32, 42), (32, 56), (20, 54), (12, 64)], fill=255)
rod.putalpha(ImageChops.multiply(rod.getchannel('A'), keep))
rod.save(root / 'rod_hold.png')
