# Replace atlas row 2 (down-right, 14f) and row 3 cols 7-14 (right: attack/skill/hit/down) from the standalone strips.
# Run from the project root. Needs numpy, opencv-python, Pillow. Run after build_human_v23_gemini.py.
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
def paste(name,count,row,cols,standing):
    fs=frames(name,count)
    s=height(cell(row,0))/fs[standing].shape[0]
    s=min(s,46/max(f.shape[1] for f in fs),PY/max(f.shape[0] for f in fs))
    st=shrink(fs[standing],s)
    ref=feetx(cell(row,0))-feetx(st)+bluex(st)   # standing frame keeps the previous foot position
    for f,col in zip(fs,cols):
        im=shrink(f,s); h,w=im.shape[:2]
        x=max(0,min(48-w,round(ref-bluex(im)))); y=PY-h
        c=cell(row,col); c[:]=0; c[y:y+h,x:x+w]=im
    print(name,'scale',round(s,3),'max height',max(round(f.shape[0]*s) for f in fs))
paste('GM-Human-Row2-DownRight-14f-v2.3-sidefix.png',14,1,range(14),0)
paste('GM-Human-Row3-Right-Action-8f-v2.3-sidefix.png',8,2,range(6,14),3)
# hand sockets read from the aligned frames: (mainHand, offHand)
# hand sockets read from the aligned frames: (mainHand, offHand); both rows are drawn facing right
DR=[((20,35),(22,35)),((20,35),(22,35)),((20,35),(23,35)),((17,34),(22,35)),((20,35),(23,35)),((16,34),(22,35)),
    ((13,29),(34,32)),((37,36),(20,32)),((36,30),(22,31)),((16,34),(33,34)),((28,39),(21,33)),((39,31),(22,32)),((19,34),(36,30)),((20,40),(30,40))]
R=[((12,29),(31,32)),((42,29),(23,32)),((40,38),(23,32)),((19,36),(30,35)),((29,36),(18,36)),((41,29),(23,32)),((20,33),(33,30)),((16,44),(24,40))]
ANGLE=[45]*6+[200,0,20,45,45,0,200,45]
for row,d,table,cols in ((1,'down-right',DR,range(14)),(2,'right',R,range(6,14))):
    for (m,o),col in zip(table,cols):
        sk=rig['frameSockets'][d][col]
        sk['mainHand'].update(x=m[0],y=m[1],angle=ANGLE[col])
        sk['offHand'].update(x=o[0],y=o[1])
rig['behindBody']['down-right']=['offHand']   # this row is now drawn in profile
Image.fromarray(atlas).save(OUT/'human_body_48x48.png')
(OUT/'human_rig_v2.3.json').write_text(json.dumps(rig,indent=1),encoding='utf-8')
