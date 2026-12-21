"""usage: python species-cands.py <name>  (from art-src/) -> <name>/run/candidates.png of base/<name>-1/2"""
import sys
from PIL import Image
n = sys.argv[1]; ims = [Image.open(f"{n}/base/{n}-{i}.png").convert("RGB") for i in (1, 2)]
W = 600; th = [i.resize((W, int(i.height * W / i.width)), Image.NEAREST) for i in ims]
s = Image.new("RGB", (W * 2, max(t.height for t in th)), "white")
for k, t in enumerate(th): s.paste(t, (k * W, 0))
s.save(f"{n}/run/candidates.png"); print([i.size for i in ims])
