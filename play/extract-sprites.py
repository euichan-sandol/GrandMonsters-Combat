from PIL import Image
from collections import deque
from pathlib import Path
sheet=Image.open('Visuals/GM-07.png').convert('RGBA')
out=Path('play/sprites');out.mkdir(exist_ok=True)
edges=[0,340,630,965,1300,1672]
for row,(top,bottom) in enumerate([(90,410),(500,814)]):
 for col,(left,right) in enumerate(zip(edges,edges[1:])):
  cell=sheet.crop((left,top,right,bottom))
  w,h=cell.size
  q=deque([(x,y) for x in range(w) for y in (0,h-1)]+[(x,y) for y in range(h) for x in (0,w-1)])
  pix=cell.load()
  while q:
   x,y=q.popleft()
   if not(0<=x<w and 0<=y<h):continue
   r,g,b,a=pix[x,y]
   if not a or not(r>222 and g>209 and b>182 and r>=g>=b):continue
   pix[x,y]=(0,0,0,0)
   q.extend([(x+1,y),(x-1,y),(x,y+1),(x,y-1)])
  cell=cell.crop(cell.getbbox())
  cell.thumbnail((42,42),Image.Resampling.NEAREST)
  cell.save(out/f'{row*5+col}.png')
