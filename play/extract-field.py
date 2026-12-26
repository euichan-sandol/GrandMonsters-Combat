from PIL import Image, ImageDraw
from pathlib import Path
s=Image.open('Visuals/GM-09.png').convert('RGB')
field=Image.new('RGB',(480,270),s.getpixel((365,535)))
draw=ImageDraw.Draw(field)
draw.line([(240,269),(240,215),(198,160),(230,106),(329,63),(405,0)],fill='#cda66c',width=28)
tree=s.crop((350,4,499,137)).resize((43,38),Image.Resampling.NEAREST)
flowers=s.crop((522,190,609,238)).resize((25,14),Image.Resampling.NEAREST)
for x,y in [(24,10),(83,22),(382,62),(421,140),(32,205),(108,237),(290,196),(347,220)]:
 field.paste(tree,(x,y))
for x,y in [(86,103),(127,176),(270,113),(350,137),(417,213),(295,225)]:
 field.paste(flowers,(x,y))
field.save('play/field.png')
box=(1240,415,1343,531)
monster=s.crop(box).convert('RGBA')
mask=Image.new('L',monster.size)
ImageDraw.Draw(mask).polygon([(35,0),(59,9),(74,6),(92,13),(97,26),(77,36),(92,55),(93,80),(79,90),(67,111),(51,114),(37,105),(27,111),(17,98),(12,79),(4,64),(17,43),(33,34),(25,19)],fill=255)
monster.putalpha(mask)
monster.thumbnail((31,34),Image.Resampling.NEAREST)
monster.save('play/acorn.png')
