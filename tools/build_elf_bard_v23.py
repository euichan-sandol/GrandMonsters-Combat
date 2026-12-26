# Elf-bard sheets -> 48px atlas + rig, 10 instruments (icon + hand sprite), note VFX, portrait.
#   python3 tools/build_elf_bard_v23.py
from PIL import Image
from pathlib import Path
import numpy as np, cv2, json
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'Visuals'
HERE=ROOT/'assets'/'elf-bard-v2.3'
for d in (HERE,HERE/'rig',HERE/'icons',HERE/'vfx'): d.mkdir(parents=True,exist_ok=True)

def keyed(name,tone=None):
    """마젠타 바탕과 분홍 테두리를 지운다. tone: 후광 색을 더 지울 때('sun'·'frost')"""
    src=np.array(Image.open(SRC/name).convert('RGB')).astype(int)
    r,g,b=src[...,0],src[...,1],src[...,2]
    key=(r>170)&(b>170)&(g<110)&(abs(r-b)<80)
    if tone=='sun': key|=(r>180)&(b>g+25)          # 금빛 음표의 분홍 후광
    if tone=='frost': key|=(r>150)&(b>150)&(r>g+35)
    spill=(np.minimum(r,b)-g>60)&(abs(r-b)<75)
    for _ in range(2):
        near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
        key|=near&spill
    body=src.copy()
    rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
    pink=rim&(r>g+40)&(b>g+40)
    body[...,0][pink]=np.minimum(r,g+25)[pink]; body[...,2][pink]=np.minimum(b,g+35)[pink]
    return body.astype(np.uint8),(~key).astype(np.uint8)

def strings(name):
    """하프 줄은 마젠타 위의 옅은 분홍 선이라, 테두리 지우기를 하지 않고 바탕색에 아주 가까운 곳만 지운다"""
    src=np.array(Image.open(SRC/name).convert('RGB')).astype(int)
    r,g,b=src[...,0],src[...,1],src[...,2]
    key=(r>190)&(b>190)&(g<75)&(abs(r-b)<70)
    pink=~key&(r>g+45)&(b>g+45)
    body=src.copy(); body[...,0][pink]=np.minimum(r,g+45)[pink]; body[...,2][pink]=np.minimum(b,g+55)[pink]
    return body.astype(np.uint8),(~key).astype(np.uint8)
def rgba(im,m): 
    out=np.dstack([im,m*255]).astype(np.uint8); out[m==0]=0; return out
def nearest(a,w,h): return cv2.resize(a,(max(1,w),max(1,h)),interpolation=cv2.INTER_NEAREST_EXACT)
def cut(body,m,x0,x1,y0,y1,minpx=12):
    sub=m[y0:y1,x0:x1]
    n,l,s,_=cv2.connectedComponentsWithStats(sub,8)
    k=np.isin(l,[i for i in range(1,n) if s[i][4]>=minpx]); ys,xs=np.nonzero(k)
    return rgba(body[y0+ys.min():y0+ys.max()+1,x0+xs.min():x0+xs.max()+1], k[ys.min():ys.max()+1,xs.min():xs.max()+1].astype(np.uint8))

# ---- 몸 아틀라스: 5방향 x 14프레임, 피벗 24,46
D=['down','down-right','right','up-right','up']
COLX=[70,160,257,347,438,528,627,720,810,898,993,1085,1177,1278]
ROWY=[150,251,354,456,558]
PX,PY,IDLE_H=24,46,40
body,fg=keyed('GM-ElfBard-5Dir-Unarmed-v2.3.png')
top=fg.copy(); top[620:]=0; top[:90]=0          # 아래쪽 ✦ 워터마크는 칸 밖이라 버린다
n,lab,st,cen=cv2.connectedComponentsWithStats(top,8)
cells={}
for i in range(1,n):
    if st[i][4]<8: continue
    c=min(range(14),key=lambda k:abs(COLX[k]-cen[i][0])); w=min(range(5),key=lambda k:abs(ROWY[k]-cen[i][1]))
    cells.setdefault((w,c),[]).append(i)
assert len(cells)==70,len(cells)
def cell(k):
    m=np.isin(lab,cells[k]); ys,xs=np.nonzero(m); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    return int(x0),int(y0),body[y0:y1,x0:x1],m[y0:y1,x0:x1].astype(np.uint8)
C={k:cell(k) for k in cells}
S=IDLE_H/C[(0,0)][3].shape[0]
def feetx(c):
    x,y,_,m=c; h=m.shape[0]; xs=np.where(m[int(h*.88):].any(0))[0]; return x+(xs[0]+xs[-1])/2
atlas=np.zeros((240,672,4),np.uint8)
for row in range(5):
    off=np.mean([feetx(C[(row,c)])-COLX[c] for c in (0,1)])
    ground=np.median([C[(row,c)][1]+C[(row,c)][3].shape[0] for c in range(6)])
    for col in range(14):
        x0,y0,im,m=C[(row,col)]; s=min(S,48/m.shape[1],47/m.shape[0])
        out=nearest(rgba(im,m),round(m.shape[1]*s),round(m.shape[0]*s)); h,w=out.shape[:2]
        x=max(0,min(48-w,round(PX-(COLX[col]+off-x0)*s))) if col<13 else (48-w)//2
        y=max(0,min(48-h,round(PY-(ground-y0)*s)))
        atlas[row*48+y:row*48+y+h,col*48+x:col*48+x+w]=out
Image.fromarray(atlas).save(HERE/'elf_bard_body_48x48.png')

# ---- 악기 10종: 96px 아이콘 + 손(등)에 붙이는 작은 그림
OUTLINE=(30,18,30,255)
def icon(art):
    h,w=art.shape[:2]; side=max(h,w)*96//90
    pad=np.zeros((side,side,4),np.uint8); pad[(side-h)//2:(side-h)//2+h,(side-w)//2:(side-w)//2+w]=art
    return nearest(pad,96,96)
def sprite(art,length):
    h,w=art.shape[:2]; k=length/max(h,w)
    small=nearest(art,round(w*k),round(h*k))
    pad=np.zeros((small.shape[0]+2,small.shape[1]+2,4),np.uint8); pad[1:-1,1:-1]=small
    on=(pad[...,3]>0).astype(np.uint8)
    ring=(cv2.dilate(on,cv2.getStructuringElement(cv2.MORPH_CROSS,(3,3)))>0)&(on==0)
    pad[ring]=OUTLINE
    return pad
wb,wf=keyed('GM-ElfBard-Weapons-10-v2.3.png')
wf=wf.copy()
BOX={'lute':[(0,270),(270,540),(540,806),(806,1077),(1077,1344)],'harp':[(0,262),(262,540),(540,810),(810,1065),(1065,1344)]}
TIERS=['t1','t2','t3','frost','sun']
sizes,grips={},{}
for kind,(y0,y1) in (('lute',(0,385)),('harp',(385,756))):
    for tier,(x0,x1) in zip(TIERS,BOX[kind]):
        name=kind+'-'+tier; mask=wf.copy()
        use=wb
        if kind=='harp':
            use,mask=strings('GM-ElfBard-Weapons-10-v2.3.png')
            if tier=='sun':
                r,g,b=[use[...,i].astype(int) for i in range(3)]
                box=np.zeros(mask.shape,bool); box[590:680,1185:1265]=True
                mask[box&(b>g+25)&(r>170)]=0
        art=cut(use,mask,x0,x1,y0,y1,40)
        Image.fromarray(icon(art)).save(HERE/'icons'/(name+'.png'))
        small=sprite(art,24 if kind=='lute' else 21)
        Image.fromarray(small).save(HERE/'rig'/(name+'.png'))
        sizes[name]=[small.shape[1],small.shape[0]]
        # 류트는 울림통(왼쪽 아래) 가운데, 하프는 가운데를 잡는다
        grips[name]=[round(small.shape[1]*(.34 if kind=='lute' else .5)),round(small.shape[0]*(.68 if kind=='lute' else .52))]

# ---- 음표 VFX (등급별: 음표·화음·높은음자리표·폭발)
VFX={'basic':(None,{'note':(250,310,405,480),'chord':(60,135,412,498),'clef':(332,392,398,510),'burst':(300,420,610,715)}),
     'frost':('frost',{'note':(690,752,402,496),'chord':(498,578,412,512),'clef':(774,834,398,512),'burst':(612,732,608,724)}),
     'sun':('sun',{'note':(1122,1190,403,488),'chord':(938,1018,410,498),'clef':(1192,1294,398,512),'burst':(924,1047,604,726)})}
LONG={'note':12,'chord':15,'clef':16,'burst':30}
for tier,(tone,boxes) in VFX.items():
    b,m=keyed('GM-ElfBard-Notes-VFX-v2.3.png',tone)
    for kind,(x0,x1,y0,y1) in boxes.items():
        art=cut(b,m,x0,x1,y0,y1,10)
        h,w=art.shape[:2]; k=LONG[kind]/max(h,w)
        out=nearest(art,round(w*k),round(h*k))
        if kind!='burst': out=sprite(art,LONG[kind])
        Image.fromarray(out).save(HERE/'vfx'/(kind+'_'+tier+'.png'))

# ---- 선택창 일러스트: 별 워터마크 제거, 높이 420
a=np.array(Image.open(SRC/'GM-CharSelect-ElfBard-SD-v2.png').convert('RGBA'))
yy,xx=np.mgrid[0:a.shape[0],0:a.shape[1]]
star=((np.abs(xx-904)/28.0)**.6+(np.abs(yy-904)/28.0)**.6)<=1.12
a[star&(a[...,3]<250),3]=0
rgb=cv2.inpaint(a[...,:3].copy(),((star&(a[...,3]>=250))*255).astype(np.uint8),3,cv2.INPAINT_TELEA)
a[...,:3][star]=rgb[star]
n,l,s,_=cv2.connectedComponentsWithStats((a[...,3]>24).astype(np.uint8),8)
keep=np.isin(l,[i for i in range(1,n) if s[i][4]>=150])
a[~cv2.dilate(keep.astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool),3]=0
card=Image.fromarray(a); card=card.crop(card.getchannel('A').point(lambda v:255 if v>24 else 0).getbbox())
card=card.resize((round(card.width*420/card.height),420),Image.LANCZOS)
card.save(ROOT/'assets'/'charselect-v2'/'elf_bard.png')

# ---- 리그: 몸은 5방향 14프레임. 악기 자리(몸에 붙는 기준점)를 프레임마다 적는다.
def sock(x,y): return {'x':x,'y':y,'angle':0}
# carry: 대기·걷기·피격(어깨 뒤에 메고 목이 위로 나온다) / play: 평타·스킬(턱 아래 허리·배 높이)
CARRY={'down':(31,32),'down-right':(31,32),'right':(19,32),'up-right':(25,33),'up':(24,33)}
PLAY={'down':(23,39),'down-right':(26,39),'right':(29,38),'up-right':(29,37),'up':(24,37)}
def frames(d):
    cx,cy=CARRY[d]; px,py=PLAY[d]
    walk=[(cx,cy),(cx,cy-1),(cx,cy),(cx,cy-1)]
    seq=[(cx,cy),(cx,cy)]+walk+[(px,py),(px,py),(px+1,py),(px,py),(px,py+1),(px+1,py-1),(cx,cy),(cx,cy)]
    return [{'mainHand':sock(*p),'offHand':sock(*p)} for p in seq]
rig={'version':'2.3','character':'elf-bard','frameSize':48,'pivot':{'x':PX,'y':PY},'directions':D,
 'states':{'idle':[0,1],'walk':[2,3,4,5],'attack':[6,7,8,9],'skill':[10,11],'hit':[12],'down':[13]},
 'behindBody':{'down':['mainHand'],'down-right':['mainHand'],'right':['mainHand'],'up-right':[],'up':[]},
 'equipment':{},'loadouts':{'unarmed':{'mainHand':None,'offHand':None}},
 'frameSockets':{d:frames(d) for d in D},'instruments':{n:{'grip':grips[n],'size':sizes[n]} for n in grips}}
assert all(len(v)==14 for v in rig['frameSockets'].values())
(HERE/'elf_bard_rig_v2.3.json').write_text(json.dumps(rig,indent=1))
print('S',round(S,3),'card',card.size,sizes)
