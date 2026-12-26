# Gemini sheet (assets/goblin-v2.3-gemini/source-sheet.png, 1344x756) -> 48px atlas, rig json, 3 weapons, 2 shockwave arcs, select portrait.
from PIL import Image
from pathlib import Path
import numpy as np, cv2, json
ROOT=Path(__file__).resolve().parents[1]
HERE=ROOT/'assets'/'goblin-v2.3-gemini'
src=np.array(Image.open(HERE/'source-sheet.png').convert('RGB')).astype(int)
r,g,b=src[...,0],src[...,1],src[...,2]
key=(r>190)&(b>170)&(g<110)
# bottom-right sparkle watermark: a pale pink star, only that box
wm=np.zeros(key.shape,bool); wm[575:680,1180:1270]=True
key|=wm&(r>190)&(b>170)&(g<225)&(b>g+20)
for _ in range(2):
    near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
    key|=near&(r>150)&(b>130)&(g<100)&(r-g>90)&(b-g>80)
rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
pink=rim&(r>90)&(b>80)&(g<0.6*np.minimum(r,b))
body=src.copy(); body[pink]=(45,24,30)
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
n,lab,st,cen=cv2.connectedComponentsWithStats(fg[:645],8)
COLX=[62,140,250,335,420,502,610,697,785,870,980,1065,1178,1272]
ROWY=[75,202,328,455,580]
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
S=min(47/max(c[3].shape[1] for c in C.values()),45/max(c[3].shape[0] for c in C.values()),42/C[(0,0)][3].shape[0])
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
# 걷기: 무기 든 팔이 흔들리면 망치가 앞뒤로 튀므로, 상체는 대기 자세를 쓰고 다리만 걷게 한다(1px 들썩임)
WAIST,BOB=38,[-1,0,-1,0]
for row in range(5):
    rest=atlas[row*48:row*48+48,0:48].copy()
    for i,dy in enumerate(BOB):
        x=(2+i)*48; walk=atlas[row*48:row*48+48,x:x+48].copy(); walk[:WAIST+dy]=0
        top=np.zeros_like(rest); top[:WAIST+dy]=rest[-dy:WAIST]
        on=top[...,3]>0; walk[on]=top[on]
        atlas[row*48:row*48+48,x:x+48]=walk
Image.fromarray(atlas).save(HERE/'goblin_body_48x48.png')

# weapons: angle 0 aims right, head on the right
def box(x0,x1,y0=650,y1=745):
    m=fg[y0:y1,x0:x1].astype(bool)
    n,l,s,_=cv2.connectedComponentsWithStats(m.astype(np.uint8),8); m=np.isin(l,[i for i in range(1,n) if s[i][4]>=40])
    ys,xs=np.nonzero(m); return body[y0+ys.min():y0+ys.max()+1,x0+xs.min():x0+xs.max()+1], m[ys.min():ys.max()+1,xs.min():xs.max()+1]
parts={'hammer_wood':box(105,190),'axe_iron':tuple(np.rot90(a,-1).copy() for a in box(370,422)),'hammer_war':box(752,832)}
sizes={}; grips={}
for name,length in [('hammer_wood',30),('axe_iron',33),('hammer_war',40)]:
    im,m=parts[name]; out=shrink(im,m,length/m.shape[1]); Image.fromarray(out).save(HERE/(name+'.png'))
    sizes[name]=[out.shape[1],out.shape[0]]
    ys=np.nonzero(out[:,6,3])[0]; grips[name]=[7,int(round(ys.mean())) if len(ys) else out.shape[0]//2]
for name,x0,x1,width in [('shock_1',1005,1145,64),('shock_2',1155,1325,88)]:
    im,m=box(x0,x1,668,740); out=shrink(im,m,width/m.shape[1]); o=out.astype(int)
    pinkish=(o[...,3]>0)&(o[...,2]>o[...,1]*0.8)&(o[...,0]>150)&(o[...,1]<200)   # magenta-blended tips -> orange
    out[...,2][pinkish]=(o[...,1][pinkish]*0.6).astype(np.uint8)
    Image.fromarray(out).save(HERE/(name+'.png'))
print('S',S,sizes,grips)

# select card portrait: front idle at source resolution with the wooden hammer
x0,y0,im,m=C[(0,0)]
card=Image.new('RGBA',(150,130),(0,0,0,0))
hm,mm=box(33,95)   # upright hammer, resting behind the shoulder
card.alpha_composite(Image.fromarray(np.dstack([hm,mm*255]).astype(np.uint8)).rotate(-28,Image.NEAREST,expand=True),(72,20))
card.alpha_composite(Image.fromarray(np.dstack([im,m*255]).astype(np.uint8)),(40,130-m.shape[0]-4))
card=card.crop(card.getbbox())
side=max(card.size)
sq=Image.new('RGBA',(side,side),(0,0,0,0)); sq.alpha_composite(card,((side-card.width)//2,side-card.height))
# 선택창 초상은 tools/build_charselect.py 가 만든다

# enlarged grid for reading hand sockets by eye
big=Image.new('RGBA',(672,240),(255,0,255,255)); big.alpha_composite(Image.fromarray(atlas))
Image.fromarray(np.array(big)).resize((672*4,240*4),Image.NEAREST).save('/tmp/goblin_grid.png')

D=["down","down-right","right","up-right","up"]
# weapon hand per column (idle 2, walk 4, attack 4, skill 2, hit 1, down 1), read by eye from the built atlas
HANDS=['31,35 31,36 33,34 32,35 32,35 31,34 10,29 11,29 9,16 29,34 21,40 22,42 8,27 24,40',
       '31,35 31,36 32,34 31,34 31,34 32,34 10,29 12,32 33,25 31,30 25,39 26,41 8,27 24,40',
       '19,34 19,34 18,32 18,33 28,34 28,34 10,30 12,29 32,29 32,30 22,40 33,32 9,27 24,40',
       '31,36 31,36 32,34 32,34 31,35 31,35 34,22 31,22 33,19 33,21 23,39 28,40 9,27 24,40',
       '31,35 31,35 31,34 31,34 31,34 31,34 34,22 33,16 32,17 31,17 13,11 13,11 9,27 24,40']
ACT=dict(zip(D,[100,55,15,-35,-80]))        # attack / skill
CARRY=dict(zip(D,[-65,-65,-118,-62,-62]))   # resting: head up, off the face
def angle(d,c): return ACT[d] if 6<=c<=11 else CARRY[d]
fs={}
for i,d in enumerate(D):
    fs[d]=[{"mainHand":{"x":int(p.split(',')[0]),"y":int(p.split(',')[1]),"angle":angle(d,c)},"offHand":{"x":14,"y":35,"angle":0}} for c,p in enumerate(HANDS[i].split())]
    assert len(fs[d])==14
    rest=fs[d][0]["mainHand"]   # 걷는 동안 손은 대기 위치에서 몸과 함께 1px만 움직인다
    for i,dy in enumerate(BOB): fs[d][2+i]["mainHand"]=dict(rest,y=rest["y"]+dy)
rig={"version":"2.3","character":"goblin-crusher","source":"source-sheet.png","frameSize":48,"pivot":{"x":PX,"y":PY},"directions":D,
"states":{"idle":[0,1],"walk":[2,3,4,5],"attack":[6,7,8,9],"skill":[10,11],"hit":[12],"down":[13]},
"behindBody":{"down":[],"down-right":[],"right":[],"up-right":["mainHand"],"up":["mainHand"]},
"equipment":{n:{"grip":grips[n]} for n in grips},
"loadouts":{"crusher":{"mainHand":"hammer_wood","offHand":None},"unarmed":{"mainHand":None,"offHand":None}},
"frameSockets":fs}
json.dump(rig,open(HERE/'goblin_rig_v2.3.json','w'),indent=1)
(HERE/'parts.json').unlink(missing_ok=True)
