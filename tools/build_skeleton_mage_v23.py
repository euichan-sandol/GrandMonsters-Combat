# Gemini sheet (assets/skeleton-mage-v2.3-gemini/source-sheet.png, 1344x756) -> 48px atlas and staff/magic_orb/smear.
# The robe is purple, so the magenta key is much tighter than the one used for the other characters.
from PIL import Image
from pathlib import Path
import numpy as np, cv2
ROOT=Path(__file__).resolve().parents[1]
HERE=ROOT/'assets'/'skeleton-mage-v2.3-gemini'
src=np.array(Image.open(HERE/'source-sheet.png').convert('RGB')).astype(int)
r,g,b=src[...,0],src[...,1],src[...,2]
key=(r>190)&(b>190)&(g<100)
for _ in range(2):   # magenta-blended rim
    near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
    key|=near&(r>165)&(b>165)&(g<90)
fg=(~key).astype(np.uint8)
rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
pink=rim&(r>90)&(b>90)&(np.abs(r-b)<70)&(g<0.5*np.minimum(r,b))&(np.maximum(r,b)-g>75)
body_src=src.copy(); body_src[pink]=(45,24,40)
def comps(y0,y1,minarea):
    n,lab,st,_=cv2.connectedComponentsWithStats(fg[y0:y1],8)
    return [(st[i][0],st[i][1]+y0,st[i][2],st[i][3],st[i][4],lab==i,y0) for i in range(1,n) if st[i][4]>=minarea]
def crop(c,img):
    x,y,w,h,a,m,y0=c
    return img[y:y+h,x:x+w].copy(), m[y-y0:y-y0+h,x:x+w]
def shrink(im,m,s,interp):
    h,w=m.shape; nw,nh=max(1,round(w*s)),max(1,round(h*s))
    if interp=='nearest':
        rgb=cv2.resize(im.astype(np.uint8),(nw,nh),interpolation=cv2.INTER_NEAREST_EXACT)
        al=cv2.resize(m.astype(np.uint8),(nw,nh),interpolation=cv2.INTER_NEAREST_EXACT)
        return np.dstack([rgb,al*255]).astype(np.uint8)
    a=m.astype(np.float32)[...,None]
    p=cv2.resize(im.astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    return np.dstack([np.clip(p/np.maximum(al,1e-3),0,255),(al>0.4)*255]).astype(np.uint8)
ROWY=[68,195,320,447,572]
all_=comps(0,640,1500)
assert len(all_)==70, len(all_)
cells={}
for c in all_:
    row=min(range(5),key=lambda i:abs(ROWY[i]-(c[1]+c[3]/2))); cells.setdefault(row,[]).append(c)
cells={(row,col):c for row,l in cells.items() for col,c in enumerate(sorted(l,key=lambda c:c[0]))}
PX,PY=24,46
S=min(46/max(c[2] for c in cells.values()),45/max(c[3] for c in cells.values()),44/cells[(0,0)][3])
colc=[cells[(4,c)][0]+cells[(4,c)][2]/2 for c in range(14)]   # back view is symmetric: column centres
def feetx(c):
    _,m=crop(c,body_src); h=m.shape[0]; xs=np.where(m[int(h*.9):].any(0))[0]; return c[0]+(xs[0]+xs[-1])/2
atlas=np.zeros((240,672,4),np.uint8)
for row in range(5):
    off=np.mean([feetx(cells[(row,c)])-colc[c] for c in (0,1)])
    ground=np.median([cells[(row,c)][1]+cells[(row,c)][3] for c in range(6)])
    for col in range(14):
        c=cells[(row,col)]; im=shrink(*crop(c,body_src),S,'nearest'); h,w=im.shape[:2]
        x=max(0,min(48-w,round(PX-(colc[col]+off-c[0])*S)))
        y=max(0,min(48-h,round(PY-(ground-c[1])*S)))
        atlas[row*48+y:row*48+y+h,col*48+x:col*48+x+w]=im
for row in (0,1):   # walk dust at the feet picked up the magenta background: make it grey
    d=atlas[row*48+41:row*48+48,5*48:5*48+24].astype(int)
    m=(d[...,3]>0)&(d[...,0]>150)&(d[...,2]>150)&(d[...,0]-d[...,1]>20)&(d[...,2]-d[...,1]>10)
    atlas[row*48+41:row*48+48,5*48:5*48+24][m]=(196,186,190,255)
Image.fromarray(atlas).save(HERE/'skeleton_mage_body_48x48.png')
parts=sorted([c for c in comps(640,756,1000)],key=lambda c:c[0])
assert len(parts)==3, [(p[0],p[2],p[3],p[4]) for p in parts]
# staff: rotate the diagonal drawing so that, like the other weapons, angle 0 aims right
im,m=crop(parts[0],src); ys,xs=np.nonzero(m)
v=np.linalg.eigh(np.cov(np.stack([xs,ys])))[1][:,-1]; v=v if v[0]>0 else -v
deg=np.degrees(np.arctan2(v[1],v[0]))
h,w=m.shape; D=int(np.hypot(w,h))+4
M=cv2.getRotationMatrix2D((w/2,h/2),deg,1); M[:,2]+=((D-w)/2,(D-h)/2)
rim_=cv2.warpAffine(im.astype(np.uint8),M,(D,D),flags=cv2.INTER_NEAREST)
rm=cv2.warpAffine(m.astype(np.uint8),M,(D,D),flags=cv2.INTER_NEAREST)
ys,xs=np.nonzero(rm); rim_=rim_[ys.min():ys.max()+1,xs.min():xs.max()+1]; rm=rm[ys.min():ys.max()+1,xs.min():xs.max()+1]>0
sizes={}
for name,(pi,pm),length in [('staff',(rim_,rm),32),('magic_orb',crop(parts[1],src),18),('smear',crop(parts[2],src),24)]:
    out=shrink(pi,pm,length/pm.shape[1],'area')   # area filter: nearest breaks the thin shaft and glow
    Image.fromarray(out).save(HERE/(name+'.png')); sizes[name]=[out.shape[1],out.shape[0]]
print('S',S,'staff deg',deg,sizes)

import json
D=["down","down-right","right","up-right","up"]
def P(s): return [tuple(map(int,p.split(','))) for p in s.split()]
# (mainHand = staff hand, offHand) per column, read by eye from the built atlas
def row(idle_main,idle_off,walk_main,walk_off,rest_main,rest_off):
    return list(zip(P(idle_main)*2+P(walk_main)+P(rest_main), P(idle_off)*2+P(walk_off)+P(rest_off)))
front=row('35,34','16,35','34,34 34,35 34,34 34,34','16,34 16,35 16,35 16,34',
          '41,25 40,26 41,28 36,34 36,35 41,25 39,33 30,40','11,25 16,32 11,33 16,34 25,37 25,27 11,27 12,42')
HANDS=[front,front,
 row('23,35','30,33','23,35 23,35 23,35 23,35','30,33 30,33 30,33 30,33',
     '30,31 40,27 40,29 33,34 35,34 40,26 40,29 14,44','30,33 33,29 30,32 30,32 31,34 30,27 19,33 30,40'),
 row('35,35','14,33','35,35 35,35 35,35 35,35','14,33 14,33 14,33 14,33',
     '39,25 39,26 40,28 37,33 36,33 39,22 39,27 33,42','11,25 14,33 14,33 14,33 14,33 14,33 14,33 14,42'),
 row('36,34','11,34','36,34 36,34 36,34 36,34','11,34 11,34 11,34 11,34',
     '40,25 36,34 36,34 36,34 36,34 38,27 38,27 33,43','10,25 11,34 11,34 11,34 11,34 10,27 10,27 14,43')]
AIM=dict(zip(D,[90,45,0,-45,-90]))
CAST=dict(zip(D,[70,20,-20,-55,-90]))   # staff angle while casting
CARRY=dict(zip(D,[-72,-72,-108,-80,-80]))   # keeps the staff head off the face
def angle(d,c): return CAST[d] if 6<=c<=8 or c in (10,11) else (-60 if d in ('down','down-right') else -115) if c==12 else -140 if (d,c)==('right',9) else CARRY[d]
fs={d:[{"mainHand":{"x":m[0],"y":m[1],"angle":angle(d,c)},"offHand":{"x":o[0],"y":o[1],"angle":0}} for c,(m,o) in enumerate(HANDS[i])] for i,d in enumerate(D)}
staff=np.array(Image.open(HERE/'staff.png'))
GX=12; ys=np.nonzero(staff[:,GX,3])[0]; GY=int(round(ys.mean())) if len(ys) else staff.shape[0]//2
rig={"version":"2.3","character":"skeleton-mage","source":"GM-Skeleton-Mage-5Dir-MicroAnim-v2.3.png","frameSize":48,"pivot":{"x":PX,"y":PY},"directions":D,
"states":{"idle":[0,1],"walk":[2,3,4,5],"attack":[6,7,8,9],"skill":[10,11],"hit":[12],"down":[13]},
"behindBody":{"down":[],"down-right":[],"right":["offHand"],"up-right":["mainHand","offHand"],"up":["mainHand","offHand"]},
"equipment":{"staff":{"grip":[GX,GY]},"magic_orb":{"grip":[sizes["magic_orb"][0]//2,sizes["magic_orb"][1]//2]}},
"ranged":{"weapon":"staff","projectile":"magic_orb","vfx":"smear","aim":AIM,"speed":0.12,"muzzle":sizes["staff"][0]-GX-3,"charge":0.6},
"loadouts":{"mage":{"mainHand":"staff","offHand":None},"unarmed":{"mainHand":None,"offHand":None}},
"frameSockets":fs}
json.dump(rig,open(HERE/'skeleton_mage_rig_v2.3.json','w'),indent=1)
# side-idle reference (row 3, column 1) for regenerating right-facing frames
ref=Image.new('RGBA',(480,480),(255,0,255,255))
ref.alpha_composite(Image.fromarray(atlas[96:144,0:48]).resize((480,480),Image.NEAREST))
ref.convert('RGB').save(ROOT/'Visuals'/'skeleton_right_idle_ref.png')
