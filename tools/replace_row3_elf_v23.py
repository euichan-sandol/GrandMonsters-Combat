# Replace elf archer row 3 (right), columns 7-14, with the side-view action strip. Columns 1-6 and other rows are kept.
from PIL import Image
from pathlib import Path
import numpy as np, cv2
ROOT=Path(__file__).resolve().parents[1]
ATLAS=ROOT/'assets'/'elf-archer-v2.3-gemini'/'elf_archer_body_48x48.png'
src=np.array(Image.open(ROOT/'Visuals'/'GM-Elf-Row3-Right-Action-8f-v2.3-sidefix.png').convert('RGB')).astype(int)
r,g,b=src[...,0],src[...,1],src[...,2]
key=(r>140)&(b>140)&(g<0.5*np.minimum(r,b))
for _ in range(2):
    near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
    key|=near&(np.minimum(r,b)-g>45)&(np.abs(r-b)<90)
fg=(~key).astype(np.uint8)
rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
dark=rim&(src.max(2)<150)&(b>g+8); src[dark]=(40,21,24)
lite=rim&~dark&(b>g+25)&(r>g+25); src[...,2][lite]=g[lite]+10
n,lab,st,_=cv2.connectedComponentsWithStats(fg,8)
frames=sorted([i for i in range(1,n) if st[i][4]>5000],key=lambda i:st[i][0])   # drops dust specks and the watermark
assert len(frames)==8
atlas=np.array(Image.open(ATLAS).convert('RGBA'))
def headx(mask):   # centre of the top third, i.e. the head
    ys,xs=np.nonzero(mask); top=ys<ys.min()+(ys.max()-ys.min())*0.35
    return xs[top],ys
idle=atlas[96:144,0:48,3]>0
ix,iy=headx(idle); HEAD=(ix.min()+ix.max()+1)/2
S=(iy.max()-iy.min()+1)/st[frames[0]][3]
ground=np.median([st[i][1]+st[i][3] for i in frames])
for k,i in enumerate(frames):
    x,y,w,h=st[i][:4]
    m=lab[y:y+h,x:x+w]==i
    nw,nh=round(w*S),round(h*S)
    a=m.astype(np.float32)[...,None]
    p=cv2.resize(src[y:y+h,x:x+w].astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    im=np.dstack([np.clip(p/np.maximum(al,1e-3),0,255),(al>0.45)*255]).astype(np.uint8)
    hx,_=headx(m); cx=(hx.min()+hx.max()+1)/2*S
    X=max(0,min(48-nw,round(HEAD-cx))); Y=min(48-nh,round(46-(ground-y)*S))
    cell=np.zeros((48,48,4),np.uint8); cell[Y:Y+nh,X:X+nw]=im
    atlas[96:144,(6+k)*48:(7+k)*48]=cell
    print(k+7,'x',X,'y',Y,'size',nw,nh)
Image.fromarray(atlas).save(ATLAS)
print('S',S)

# hand sockets read from the new frames: (mainHand = bow hand, offHand = drawing hand), columns 7-14
import json
RIG=ATLAS.parent/'elf_archer_rig_v2.3.json'
rig=json.load(open(RIG))
HANDS=[((41,28),(27,28)),((43,28),(24,28)),((42,28),(22,27)),((36,36),(26,35)),
       ((36,39),(23,33)),((42,26),(24,27)),((43,31),(27,33)),((14,45),(23,40))]
for k,(m,o) in enumerate(HANDS):
    s=rig['frameSockets']['right'][6+k]
    s['mainHand'].update(x=m[0],y=m[1]); s['offHand'].update(x=o[0],y=o[1])
json.dump(rig,open(RIG,'w'),indent=1)
