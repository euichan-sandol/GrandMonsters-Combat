# Gemini sheet (assets/slime-nun-v2.3-gemini/source-sheet.png, 1344x756) -> 48px atlas, rig json, 3 crosses, 2 holy VFX, select portrait.
from PIL import Image
from pathlib import Path
import numpy as np, cv2, json
ROOT=Path(__file__).resolve().parents[1]
HERE=ROOT/'assets'/'slime-nun-v2.3-gemini'
src=np.array(Image.open(HERE/'source-sheet.png').convert('RGB')).astype(int)
r,g,b=src[...,0],src[...,1],src[...,2]
key=(r>190)&(b>170)&(g<110)
# bottom-right sparkle watermark: a pale pink star, only that box
wm=np.zeros(key.shape,bool); wm[595:680,1185:1265]=True
key|=wm&(r>190)&(b>170)&(g<225)&(b>g+20)
for _ in range(2):
    near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
    key|=near&(r>150)&(b>130)&(g<100)&(r-g>90)&(b-g>80)
rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
pink=rim&(r>90)&(b>80)&(g<0.6*np.minimum(r,b))
body=src.copy(); body[pink]=(24,30,58)
fg=(~key).astype(np.uint8)

def shrink(im,m,s,interp='area'):
    h,w=m.shape; nw,nh=max(1,round(w*s)),max(1,round(h*s))
    a=m.astype(np.float32)[...,None]
    p=cv2.resize(im.astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    col=np.clip(p/np.maximum(al,1e-3),0,255)
    if interp=='nearest':
        col=cv2.resize(im.astype(np.uint8),(nw,nh),interpolation=cv2.INTER_NEAREST_EXACT).astype(np.float32)
        al=cv2.resize(m.astype(np.uint8),(nw,nh),interpolation=cv2.INTER_NEAREST_EXACT).reshape(nh,nw,1).astype(np.float32)
    return np.dstack([col,(al>0.45)*255]).astype(np.uint8)

# 5 rows x 14 frames: every blob goes to the nearest cell
n,lab,st,cen=cv2.connectedComponentsWithStats(fg[:640],8)
COLX=[66,148,262,347,433,520,630,715,800,885,985,1072,1178,1277]
ROWY=[80,205,330,455,580]
cells={}
for i in range(1,n):
    if st[i][4]<60: continue
    col=min(range(14),key=lambda c:abs(COLX[c]-cen[i][0])); row=min(range(5),key=lambda k:abs(ROWY[k]-cen[i][1]))
    cells.setdefault((row,col),[]).append(i)
assert len(cells)==70, len(cells)
def cell(k):
    m=np.isin(lab,cells[k]); ys,xs=np.nonzero(m); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    return int(x0),int(y0),body[y0:y1,x0:x1],m[y0:y1,x0:x1]
C={k:cell(k) for k in cells}
PX,PY=24,46
S=min(47/max(c[3].shape[1] for c in C.values()),45/max(c[3].shape[0] for c in C.values()),39/C[(0,0)][3].shape[0])
atlas=np.zeros((240,672,4),np.uint8)
def feetx(c):
    x,y,_,m=c; h=m.shape[0]; xs=np.where(m[int(h*.92):].any(0))[0]; return x+(xs[0]+xs[-1])/2
for row in range(5):
    colc=[COLX[c] for c in range(14)]
    off=np.mean([feetx(C[(row,c)])-colc[c] for c in (0,1)])
    ground=np.median([C[(row,c)][1]+C[(row,c)][3].shape[0] for c in range(6)])
    for col in range(14):
        x0,y0,im,m=C[(row,col)]; out=shrink(im,m,S); h,w=out.shape[:2]
        x=max(0,min(48-w,round(PX-(colc[col]+off-x0)*S))) if col<13 else (48-w)//2
        y=max(0,min(48-h,round(PY-(ground-y0)*S)))
        atlas[row*48+y:row*48+y+h,col*48+x:col*48+x+w]=out
Image.fromarray(atlas).save(HERE/'slime_nun_body_48x48.png')

# crosses: angle 0 aims right, head on the right
def box(x0,x1,y0=652,y1=745):
    m=fg[y0:y1,x0:x1].astype(bool)
    n,l,s,_=cv2.connectedComponentsWithStats(m.astype(np.uint8),8); m=np.isin(l,[i for i in range(1,n) if s[i][4]>=30])
    ys,xs=np.nonzero(m); return body[y0+ys.min():y0+ys.max()+1,x0+xs.min():x0+xs.max()+1], m[ys.min():ys.max()+1,xs.min():xs.max()+1]
sizes={}; grips={}
for name,(x0,x1),length in [('cross_wood',(100,180),22),('cross_silver',(428,510),25),('cross_gold',(758,842),28)]:
    im,m=box(x0,x1); out=shrink(im,m,length/m.shape[1]); Image.fromarray(out).save(HERE/(name+'.png'))
    sizes[name]=[out.shape[1],out.shape[0]]
    ys=np.nonzero(out[:,5,3])[0]; grips[name]=[5,int(round(ys.mean())) if len(ys) else out.shape[0]//2]
for name,x0,x1,width in [('holy_ring',1010,1100,80),('holy_wave',1110,1180,56)]:
    im,m=box(x0,x1); out=shrink(im,m,width/m.shape[1]); Image.fromarray(out).save(HERE/(name+'.png'))
    sizes[name]=[out.shape[1],out.shape[0]]
print('S',S,sizes,grips)

# select card portrait: front idle at source resolution with the wooden cross
x0,y0,im,m=C[(0,0)]
card=Image.new('RGBA',(150,130),(0,0,0,0))
hm,mm=box(195,240)
card.alpha_composite(Image.fromarray(np.dstack([hm,mm*255]).astype(np.uint8)).rotate(-18,Image.NEAREST,expand=True),(94,44))
card.alpha_composite(Image.fromarray(np.dstack([im,m*255]).astype(np.uint8)),(40,130-m.shape[0]-4))
card=card.crop(card.getbbox())
side=max(card.size)
sq=Image.new('RGBA',(side,side),(0,0,0,0)); sq.alpha_composite(card,((side-card.width)//2,side-card.height))
big=Image.new('RGBA',(672,240),(255,0,255,255)); big.alpha_composite(Image.fromarray(atlas))
big.resize((672*4,240*4),Image.NEAREST).save('/tmp/nun_grid.png')
big.crop((0,0,672,240)).resize((672*4,240*4),Image.NEAREST).save('/tmp/nun_grid.png')

D=['down', 'down-right', 'right', 'up-right', 'up']
# cross hand per column (idle 2, walk 4, attack 4, skill 2, hit 1, down 1), read by eye from the built atlas
HANDS=['31,35 31,36 31,35 31,33 31,34 31,37 38,27 37,30 38,25 34,31 36,32 36,32 31,30 34,43', '31,35 31,36 31,35 31,33 31,34 31,37 38,30 37,32 38,26 38,30 36,32 36,32 31,30 34,43', '26,35 27,35 37,35 37,31 37,32 37,36 38,28 37,27 40,28 42,25 35,32 35,32 31,30 34,43', '35,35 35,36 35,35 34,33 34,34 34,37 39,23 40,20 39,19 38,21 34,32 34,32 31,30 34,43', '35,36 35,36 35,35 35,34 35,35 35,37 38,21 39,17 38,14 37,20 35,32 35,32 31,30 34,43']
ACT=dict(zip(D,[80,40,0,-40,-80])); CARRY=dict(zip(D,[-72,-72,-70,-72,-72]))
def angle(d,c): return ACT[d] if 6<=c<=9 else -90 if c in (10,11) else CARRY[d]
fs={}
for i,d in enumerate(D):
    fs[d]=[{"mainHand":{"x":int(p.split(',')[0]),"y":int(p.split(',')[1]),"angle":angle(d,c)},"offHand":{"x":14,"y":35,"angle":0}} for c,p in enumerate(HANDS[i].split())]
    assert len(fs[d])==14
rig={"version":"2.3","character":"slime-nun","source":"source-sheet.png","frameSize":48,"pivot":{"x":PX,"y":PY},"directions":D,
"states":{"idle":[0,1],"walk":[2,3,4,5],"attack":[6,7,8,9],"skill":[10,11],"hit":[12],"down":[13]},
"behindBody":{"down":[],"down-right":[],"right":[],"up-right":["mainHand"],"up":["mainHand"]},
"equipment":{n:{"grip":grips[n]} for n in grips},
"loadouts":{"nun":{"mainHand":"cross_wood","offHand":None},"unarmed":{"mainHand":None,"offHand":None}},
"frameSockets":fs}
json.dump(rig,open(HERE/'slime_nun_rig_v2.3.json','w'),indent=1)
