# Gemini sheet (assets/human-v2.3-gemini/source-sheet.png) -> 48px atlas, equipment, rig json.
# Needs numpy, opencv-python, Pillow. Positions are measured for this 1344x756 sheet only.
from PIL import Image
from pathlib import Path
HERE=Path(__file__).resolve().parents[1]/'assets'/'human-v2.3-gemini'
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
S=min(46/max(c[2] for c in cells.values()),45/max(c[3] for c in cells.values()))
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
Image.fromarray(atlas).save(HERE/'human_body_48x48.png')
# equipment + vfx
eq=sorted([c for c in comps(645,722,minarea=500)],key=lambda c:c[0])
print('eq',[(c[0],c[1],c[2],c[3]) for c in eq])
names=['offhand_knight_shield','weapon_shortsword','weapon_greatsword','slash_1','slash_2']
sc=[17/eq[0][3], 22/eq[1][2], 34/eq[2][2], 18/eq[3][3], 18/eq[4][3]]
sizes={}
for n,c,s in zip(names,eq,sc):
    im=shrink(crop(c),s); Image.fromarray(im).save(HERE/(n+'.png')); sizes[n]=[im.shape[1],im.shape[0]]
print('S',S,sizes)

import os
D=["down","down-right","right","up-right","up"]
def L(*a): return [list(p) for p in a]
# [mainHand, offHand] per column, read from the aligned frames
front=[((15,37),(32,37)),((15,37),(32,37)),((15,35),(31,36)),((16,37),(32,36)),((15,37),(32,36)),((15,37),(32,35)),((11,31),(30,33)),((11,32),(34,34)),((36,31),(18,31)),((15,37),(32,37)),((14,34),(33,34)),((11,30),(40,28)),((10,30),(35,35)),((15,40),(32,40))]
side=[((25,35),(23,35))]*6+[((11,30),(28,33))]+front[7:]
backr=[((32,36),(16,35))]+[((33,36),(16,35))]*5+[((34,32),(16,35)),((35,34),(16,34)),((35,34),(17,34)),((33,36),(16,34)),((34,34),(16,34)),((40,28),(14,32)),((35,35),(15,35)),((33,40),(14,40))]
back=[((32,36),(15,36))]*13+[((32,40),(15,40))]
HANDS=[front,front,side,backr,back]
ANG={"down":[115]*6+[200,160,0,115,-100,-20,-140,115],"right":[45]*6+[200,160,0,115,-100,-20,-140,45],"up":[65]*6+[30,-10,-30,65,-90,-30,45,65]}
ANG["down-right"]=ANG["down"]; ANG["up-right"]=ANG["up"]
fs={d:[{"mainHand":{"x":HANDS[i][c][0][0],"y":HANDS[i][c][0][1],"angle":ANG[d][c]},"offHand":{"x":HANDS[i][c][1][0],"y":HANDS[i][c][1][1],"angle":0}} for c in range(14)] for i,d in enumerate(D)}
rig={"version":"2.3","source":"Gemini sheet 8b2504322b7a.jpg","frameSize":48,"pivot":{"x":24,"y":46},"directions":D,
"states":{"idle":[0,1],"walk":[2,3,4,5],"attack":[6,7,8,9],"skill":[10,11],"hit":[12],"down":[13]},
"behindBody":{"down":[],"down-right":[],"right":["offHand"],"up-right":["mainHand","offHand"],"up":["mainHand","offHand"]},
"equipment":{"offhand_knight_shield":{"grip":[7,8]},"weapon_shortsword":{"grip":[3,sizes["weapon_shortsword"][1]//2]},"weapon_greatsword":{"grip":[6,sizes["weapon_greatsword"][1]//2]}},
"loadouts":{"tanker":{"mainHand":"weapon_shortsword","offHand":"offhand_knight_shield"},"greatsword":{"mainHand":"weapon_greatsword","offHand":None},"unarmed":{"mainHand":None,"offHand":None}},
"frameSockets":fs}
json.dump(rig,open(HERE/'human_rig_v2.3.json','w'),indent=1)
