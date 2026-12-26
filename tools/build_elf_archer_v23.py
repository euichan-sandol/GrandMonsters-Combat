# Gemini sheet (assets/elf-archer-v2.3-gemini/source-sheet.png) -> 48px atlas, bow/arrow/smear, rig json.
# Needs numpy, opencv-python, Pillow. Positions are measured for this 1344x756 sheet only.
from PIL import Image
from pathlib import Path
HERE=Path(__file__).resolve().parents[1]/'assets'/'elf-archer-v2.3-gemini'
import numpy as np, cv2, json
src=np.array(Image.open(HERE/'source-sheet.png').convert('RGB')).astype(int)
r,g,b=src[...,0],src[...,1],src[...,2]
key=(r>140)&(b>140)&(g<0.5*np.minimum(r,b))
for _ in range(2):  # magenta-tinted rim
    near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
    key|=near&(np.minimum(r,b)-g>45)&(np.abs(r-b)<90)
fg=(~key).astype(np.uint8)
rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
dark=rim&(src.max(2)<150)&(b>g+8)
src[dark]=(40,21,24)
lite=rim&~dark&(b>g+25)&(r>g+25)
src[...,2][lite]=g[lite]+10
rgba=np.dstack([src.astype(np.uint8),fg*255])
def comps(y0,y1,x0=0,x1=1344,minarea=300):
    n,lab,st,cen=cv2.connectedComponentsWithStats(fg[y0:y1,x0:x1],8)
    out=[]
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if a>=minarea and w>8: out.append((x+x0,y+y0,w,h,a,(lab==i),y0,x0))
    return out
def crop(c):
    x,y,w,h,a,m,y0,x0=c
    im=rgba[y:y+h,x:x+w].copy()
    im[...,3]=m[y-y0:y-y0+h,x-x0:x-x0+w]*255
    return im
COLX=[67,157,251,341,431,521,626,716,806,896,990,1080,1180,1272]
ROWY=[152,253,354,455,554]
cells={}
for c in comps(98,605,minarea=900):
    x,y,w,h=c[:4]
    col=min(range(14),key=lambda i:abs(COLX[i]-(x+w/2))); row=min(range(5),key=lambda i:abs(ROWY[i]-(y+h/2)))
    if (row,col) not in cells or c[4]>cells[(row,col)][4]: cells[(row,col)]=c
print('cells',len(cells),'max w/h',max(c[2] for c in cells.values()),max(c[3] for c in cells.values()))
print([(k,v[2],v[3]) for k,v in cells.items() if v[3]>105 or v[2]>95])
HUMAN_H=44
# front idle height matches the human knight (43px incl. hair), capped so every frame fits the cell
S=min(46/max(c[2] for c in cells.values()),45/max(c[3] for c in cells.values()),HUMAN_H/cells[(0,0)][3])
def shrink(im,s):
    h,w=im.shape[:2]; nw,nh=max(1,round(w*s)),max(1,round(h*s))
    a=im[...,3:].astype(np.float32)/255
    p=cv2.resize(im[...,:3].astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    rgb=np.clip(p/np.maximum(al,1e-3),0,255)
    return np.dstack([rgb,(al>0.45)*255]).astype(np.uint8)
PX,PY=24,46
def feetx(c):
    im=crop(c);h=im.shape[0]; xs=np.where(im[int(h*.88):,:,3].any(0))[0]
    return c[0]+(xs[0]+xs[-1])/2
colc=[cells[(4,c)][0]+cells[(4,c)][2]/2 for c in range(14)]
atlas=np.zeros((240,672,4),np.uint8)
for row in range(5):
    off=(feetx(cells[(row,0)])-colc[0]+feetx(cells[(row,1)])-colc[1])/2
    for col in range(14):
        c=cells[(row,col)]; im=shrink(crop(c),S)
        h,w=im.shape[:2]
        x=round(PX-(colc[col]+off-c[0])*S); x=max(0,min(48-w,x)); y=PY-h
        atlas[row*48+y:row*48+y+h,col*48+x:col*48+x+w]=im
Image.fromarray(atlas).save(HERE/'elf_archer_body_48x48.png')
# separated parts: bow is turned so that, like the weapons, angle 0 aims right
eq=sorted([c for c in comps(645,722,minarea=300) if c[0]<600],key=lambda c:c[0])
print('parts',[(c[0],c[1],c[2],c[3],c[4]) for c in eq])
assert len(eq)==3
sizes={}
for n,c,length in zip(['bow','arrow','smear'],eq,[24,18,27]):
    im=shrink(crop(c),length/c[2])
    if n=='bow':
        im=np.ascontiguousarray(np.rot90(im))
        # the 1px string disappears when scaled down: draw it back between the two limb tips
        ys,xs=np.nonzero(im[...,3]); top,bot=ys.min(),ys.max()
        x=int(round((xs[ys==top].mean()+xs[ys==bot].mean())/2))
        for y in range(top+1,bot):
            if not im[y,x,3]: im[y,x]=(172,160,132,255)
    Image.fromarray(im).save(HERE/(n+'.png')); sizes[n]=[im.shape[1],im.shape[0]]
print('S',S,sizes)
D=["down","down-right","right","up-right","up"]
# [bow hand (mainHand), draw hand (offHand)] per column, read from the aligned frames
def hands(idle,walk,rest): return [idle]*2+[walk]*4+rest
HANDS=[
 hands(((34,37),(15,37)),((34,37),(15,37)),[((30,30),(23,32)),((35,33),(19,28)),((37,32),(23,30)),((34,37),(15,37)),((34,35),(14,34)),((42,27),(23,31)),((35,35),(11,29)),((34,38),(15,38))]),
 hands(((34,37),(15,37)),((34,37),(15,37)),[((29,30),(22,32)),((35,34),(19,28)),((39,30),(23,30)),((34,37),(15,37)),((35,35),(15,34)),((43,27),(23,31)),((36,34),(12,29)),((34,38),(15,38))]),
 hands(((28,34),(24,33)),((28,34),(24,33)),[((32,30),(16,30)),((34,34),(19,29)),((42,31),(26,30)),((35,36),(19,36)),((37,34),(18,34)),((44,27),(24,31)),((33,34),(14,29)),((34,38),(20,38))]),
 hands(((34,36),(30,33)),((34,36),(30,33)),[((36,32),(29,30)),((36,34),(28,30)),((35,34),(29,30)),((34,36),(29,31)),((35,34),(29,31)),((39,26),(28,29)),((36,35),(28,31)),((34,38),(28,34))]),
 hands(((35,36),(15,36)),((35,36),(15,36)),[((35,36),(15,36))]*7+[((35,39),(15,39))]),
]
AIM=dict(zip(D,[90,45,0,-45,-90]))
def angle(d,c):   # bow: upright while moving, turned to the aim while shooting, tipped when hit
    return AIM[d] if 6<=c<=8 or c in (10,11) else -20 if c==12 else 0
fs={d:[{"mainHand":{"x":HANDS[i][c][0][0],"y":HANDS[i][c][0][1],"angle":angle(d,c)},"offHand":{"x":HANDS[i][c][1][0],"y":HANDS[i][c][1][1],"angle":0}} for c in range(14)] for i,d in enumerate(D)}
rig={"version":"2.3","character":"elf-archer","source":"GM-Elf-Archer-5Dir-MicroAnim-v2.3.png","frameSize":48,"pivot":{"x":24,"y":46},"directions":D,
"states":{"idle":[0,1],"walk":[2,3,4,5],"attack":[6,7,8,9],"skill":[10,11],"hit":[12],"down":[13]},
"behindBody":{"down":[],"down-right":[],"right":["offHand"],"up-right":["mainHand","offHand"],"up":["mainHand","offHand"]},
"equipment":{"bow":{"grip":[sizes["bow"][0]-2,sizes["bow"][1]//2]},"arrow":{"grip":[sizes["arrow"][0]//2,sizes["arrow"][1]//2]}},
"ranged":{"weapon":"bow","projectile":"arrow","vfx":"smear","aim":AIM,"speed":0.16},
"loadouts":{"archer":{"mainHand":"bow","offHand":None},"unarmed":{"mainHand":None,"offHand":None}},
"frameSockets":fs}
json.dump(rig,open(HERE/'elf_archer_rig_v2.3.json','w'),indent=1)
# side-idle reference for regenerating the right-facing action frames
ref=Image.new('RGBA',(480,480),(255,0,255,255))
cell=Image.fromarray(atlas[96:144,0:48]).resize((480,480),Image.NEAREST)
ref.alpha_composite(cell)
out=HERE.parents[1]/'Visuals'; out.mkdir(exist_ok=True)
ref.convert('RGB').save(out/'elf_right_idle_ref.png')
