# Replace atlas row 2 (down-right, 14f) only, from the 3/4 strip. Run from the project root. Needs numpy, opencv-python, Pillow.
import json
from pathlib import Path
import numpy as np, cv2
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets'/'human-v2.3-gemini'
def frames(name,count):
    src=np.array(Image.open(ROOT/'Visuals'/name).convert('RGB')).astype(int)
    r,g,b=src[...,0],src[...,1],src[...,2]
    key=(r>140)&(b>140)&(g<0.5*np.minimum(r,b))
    for _ in range(2):
        near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
        key|=near&(np.minimum(r,b)-g>45)&(np.abs(r-b)<90)
    rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
    dark=rim&(src.max(2)<150)&(b>g+8); src[dark]=(40,21,24)
    lite=rim&~dark&(b>g+25)&(r>g+25); src[...,2][lite]=g[lite]+10
    n,lab,st,_=cv2.connectedComponentsWithStats((~key).astype(np.uint8),8)
    # the characters are the largest components; the watermark sparkle sits below them
    ids=[i for i in range(1,n) if st[i,1]<450 and st[i,3]>60]
    ids=sorted(sorted(ids,key=lambda i:-st[i,4])[:count],key=lambda i:st[i,0])
    assert len(ids)==count,(name,len(ids))
    out=[]
    for i in ids:
        x,y,w,h=st[i,:4]
        im=np.dstack([src[y:y+h,x:x+w],(lab[y:y+h,x:x+w]==i)*255]).astype(np.uint8)
        out.append(im)
    return out
def shrink(im,s):
    h,w=im.shape[:2]; nw,nh=max(1,round(w*s)),max(1,round(h*s))
    a=im[...,3:].astype(np.float32)/255
    p=cv2.resize(im[...,:3].astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    return np.dstack([np.clip(p/np.maximum(al,1e-3),0,255),(al>0.45)*255]).astype(np.uint8)
def bluex(im):
    r,g,b,a=[im[...,i].astype(int) for i in range(4)]
    xs=np.nonzero((a>0)&(b>r+30)&(b>70))[1]
    return float(np.median(xs))
rig=json.loads((OUT/'human_rig_v2.3.json').read_text(encoding='utf-8'))
atlas=np.array(Image.open(OUT/'human_body_48x48.png').convert('RGBA'))
PY=rig['pivot']['y']
def cell(row,col): return atlas[row*48:row*48+48,col*48:col*48+48]
def height(c):
    ys=np.nonzero(c[...,3])[0]; return ys.max()-ys.min()+1
def feetx(im):
    a=im[...,3]; ys=np.nonzero(a)[0]; top,bot=ys.min(),ys.max()+1
    xs=np.nonzero(a[bot-max(1,round((bot-top)*.12)):bot])[1]
    return (xs.min()+xs.max())/2
NAME='GM-Human-Row2-DownRight-14f-v2.3-bright45.png'
fs=frames(NAME,14)
keep=atlas.copy()
# size and foot position follow the front row (row 1), so turning does not jump
s=min(height(cell(0,0))/fs[0].shape[0],46/max(f.shape[1] for f in fs),PY/max(f.shape[0] for f in fs))
st=shrink(fs[0],s); ref=feetx(cell(0,0))-feetx(st)+bluex(st)
for col,f in enumerate(fs):
    im=shrink(f,s); h,w=im.shape[:2]
    x=max(0,min(48-w,round(ref-bluex(im)))); y=PY-h
    c=cell(1,col); c[:]=0; c[y:y+h,x:x+w]=im
assert np.array_equal(keep[:48],atlas[:48]) and np.array_equal(keep[96:],atlas[96:])
print(NAME,'scale',round(s,3),'max height',max(round(f.shape[0]*s) for f in fs))
Image.fromarray(atlas).save(OUT/'human_body_48x48.png')
# hand sockets read from the aligned frames: (mainHand, offHand); angles follow the front row
H=[((15,36),(32,36)),((14,37),(31,37)),((15,36),(33,35)),((15,36),(32,35)),((15,37),(33,37)),((14,37),(31,37)),
   ((10,30),(29,34)),((12,31),(35,33)),((37,32),(24,31)),((15,37),(32,37)),((14,34),(34,35)),((42,28),(12,29)),((12,29),(35,34)),((15,40),(32,40))]
ANGLE=[115]*6+[200,160,0,115,-100,-20,-140,115]
for sk,(m,o),a in zip(rig['frameSockets']['down-right'],H,ANGLE):
    sk['mainHand'].update(x=m[0],y=m[1],angle=a); sk['offHand'].update(x=o[0],y=o[1])
rig['behindBody']['down-right']=[]   # 3/4 front art: shield and sword in front of the body
(OUT/'human_rig_v2.3.json').write_text(json.dumps(rig,indent=1),encoding='utf-8')
