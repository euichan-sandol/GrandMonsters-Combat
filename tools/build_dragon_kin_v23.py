# Dragon-kin sheets (human/dragon form 1024x576, gauntlet sheet, illustration) -> 48px atlases, gauntlets, VFX, portrait.
from PIL import Image
from pathlib import Path
import numpy as np, cv2, json
ROOT=Path(__file__).resolve().parents[1]
HERE=ROOT/'assets'/'dragon-kin-v2.3'

def keyed(name,wm):
    src=np.array(Image.open(HERE/name).convert('RGB')).astype(int)
    r,g,b=src[...,0],src[...,1],src[...,2]
    key=(r>170)&(b>170)&(g<110)&(abs(r-b)<80)
    x0,x1,y0,y1=wm; box=np.zeros(key.shape,bool); box[y0:y1,x0:x1]=True
    key|=box&(r>170)&(b>170)&(b>g+15)
    for _ in range(2):
        near=cv2.dilate(key.astype(np.uint8),np.ones((3,3),np.uint8))>0
        key|=near&(r>140)&(b>130)&(g<100)&(r-g>80)&(b-g>80)
    rim=(cv2.dilate(key.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~key
    pink=rim&(r>90)&(b>90)&(g<0.6*np.minimum(r,b))&(b>0.75*r)
    body=src.copy(); body[pink]=(40,24,40)
    # JPEG 마젠타 번짐: 가장자리 3px 안의 분홍기는 외곽선 색으로
    rim=(cv2.dilate(key.astype(np.uint8),np.ones((7,7),np.uint8))>0)&~key
    spill=rim&(body[...,0]>body[...,1]+55)&(body[...,2]>body[...,1]+25)
    body[spill]=(52,28,36)
    return body,(~key).astype(np.uint8)

def shrink(im,m,s):
    h,w=m.shape; nw,nh=max(1,round(w*s)),max(1,round(h*s))
    a=m.astype(np.float32)[...,None]
    p=cv2.resize(im.astype(np.float32)*a,(nw,nh),interpolation=cv2.INTER_AREA)
    al=cv2.resize(a,(nw,nh),interpolation=cv2.INTER_AREA).reshape(nh,nw,1)
    col=np.clip(p/np.maximum(al,1e-3),0,255)
    return np.dstack([col,(al[...,0]>0.45)*255]).astype(np.uint8)

def cut(body,m,x0,x1,y0,y1,minpx=20):
    sub=m[y0:y1,x0:x1]
    n,l,s,_=cv2.connectedComponentsWithStats(sub,8)
    k=np.isin(l,[i for i in range(1,n) if s[i][4]>=minpx]); ys,xs=np.nonzero(k)
    return body[y0+ys.min():y0+ys.max()+1,x0+xs.min():x0+xs.max()+1], k[ys.min():ys.max()+1,xs.min():xs.max()+1]

D=['down','down-right','right','up-right','up']
COLX=[52,118,187,255,323,394,470,538,606,680,752,830,899,970]
ROWY=[105,187,268,345,423]
PX,PY=24,46
def atlas(src,out_name,idle_h):
    body,fg=keyed(src,(900,975,455,520))
    top=fg.copy(); top[465:]=0; top[:72]=0
    # white divider lines are thin: drop them
    r,g,b=body[...,0],body[...,1],body[...,2]
    for x in range(top.shape[1]):
        col=(r[:,x]>180)&(g[:,x]>100)&(b[:,x]>180)&(top[:,x]>0)
        if col[72:465].sum()>250: top[:,max(0,x-1):x+2]=0
    n,lab,st,cen=cv2.connectedComponentsWithStats(top,8)
    cells={}
    for i in range(1,n):
        if st[i][4]<12: continue
        c=min(range(14),key=lambda k:abs(COLX[k]-cen[i][0])); w=min(range(5),key=lambda k:abs(ROWY[k]-cen[i][1]))
        cells.setdefault((w,c),[]).append(i)
    assert len(cells)==70,len(cells)
    def cell(k):
        m=np.isin(lab,cells[k]); ys,xs=np.nonzero(m); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
        return int(x0),int(y0),body[y0:y1,x0:x1],m[y0:y1,x0:x1]
    C={k:cell(k) for k in cells}
    S=idle_h/C[(0,0)][3].shape[0]
    def feetx(c):
        x,y,_,m=c; h=m.shape[0]; xs=np.where(m[int(h*.9):].any(0))[0]; return x+(xs[0]+xs[-1])/2
    img=np.zeros((240,672,4),np.uint8)
    for row in range(5):
        off=np.mean([feetx(C[(row,c)])-COLX[c] for c in (0,1)])
        ground=np.median([C[(row,c)][1]+C[(row,c)][3].shape[0] for c in range(6)])
        for col in range(14):
            x0,y0,im,m=C[(row,col)]; s=min(S,48/m.shape[1],47/m.shape[0])
            out=shrink(im,m,s); h,w=out.shape[:2]
            x=max(0,min(48-w,round(PX-(COLX[col]+off-x0)*s))) if col<13 else (48-w)//2
            y=max(0,min(48-h,round(PY-(ground-y0)*s)))
            img[row*48+y:row*48+y+h,col*48+x:col*48+x+w]=out
    Image.fromarray(img).save(HERE/out_name)
    print(out_name,'S',round(S,3),'idle',C[(0,0)][3].shape)
    big=Image.new('RGBA',(672,240),(60,110,70,255)); big.alpha_composite(Image.fromarray(img))
    big.resize((672*3,240*3),Image.NEAREST).save('/tmp/'+out_name)
    return body,fg

hb,hf=atlas('source-human.jpg','dragon_kin_body_48x48.png',39)
db,df=atlas('source-dragon.jpg','dragon_kin_dragon_48x48.png',43)

def save(name,im,m,width=None,height=None):
    s=width/m.shape[1] if width else height/m.shape[0]
    out=shrink(im,m,s); Image.fromarray(out).save(HERE/(name+'.png')); return [out.shape[1],out.shape[0]]
sizes={}
# VFX: slashes point right (the direction of travel)
for name,(body,fg),box,w in [('claw_slash',(hb,hf),(455,535,495,545),30),
        ('dragon_slash',(db,df),(18,90,495,545),34),
        ('breath_1',(db,df),(228,300,505,545),28),('breath_2',(db,df),(308,398,500,545),38),('breath_3',(db,df),(405,490,495,545),40),
        ('molten',(db,df),(518,570,505,545),22)]:
    sizes[name]=save(name,*cut(body,fg,*box),width=w)

# gauntlets: claws point down
gb,gf=keyed('source-gauntlets.png',(1190,1250,600,670))
grips={}
# 손에 낀 그림: 원화에서 한 짝을 잘라 캐릭터 도트 밀도로 줄이고 1px 차콜 갈색 외곽선을 두른다.
OUTLINE=(42,24,28,255); HAND_H=9
def hand_art(im,m):
    # 팔뚝은 버리고 손등~발톱 부분만 쓴다. 발톱 세 갈래는 줄이면 뭉개지므로 원화의 발톱색으로 살려 둔다.
    top=int(m.shape[0]*.42); hand=int(m.shape[0]*.76)
    body=shrink(im[top:hand],m[top:hand],1)
    body=cv2.resize(body,(7,6),interpolation=cv2.INTER_AREA)
    body[...,3]=np.where(body[...,3]>90,255,0)
    tipmask=m[hand:]>0; tip=im[hand:][tipmask].astype(np.float32); lum=tip@[.3,.59,.11]
    claw=tip[lum>=np.percentile(lum,70)].mean(0); end=np.clip(claw*1.25+25,0,255)
    out=np.zeros((9,7,4),np.uint8); out[:6]=body
    for x in (0,3,6): out[6,x]=(*claw.astype(int),255); out[7,x]=(*end.astype(int),255)
    for x in (1,4): out[6,x]=(*(claw*.7).astype(int),255)
    rgb=out[...,:3].astype(np.float32); mean=rgb.mean(-1,keepdims=True)
    out[...,:3]=np.clip((mean+(rgb-mean)*1.2)*1.12+6,0,255)
    out=out[:8]
    pad=np.zeros((out.shape[0]+2,out.shape[1]+2,4),np.uint8); pad[1:-1,1:-1]=out
    on=(pad[...,3]>0).astype(np.uint8)
    ring=(cv2.dilate(on,cv2.getStructuringElement(cv2.MORPH_CROSS,(3,3)))>0)&(on==0)
    pad[ring]=OUTLINE
    return pad
def gauntlet(name,l,r=None):
    art=hand_art(*l)
    for side,o in (('l',art),('r',art[:,::-1])):
        Image.fromarray(o.copy()).save(HERE/(name+'_'+side+'.png')); sizes[name+'_'+side]=[o.shape[1],o.shape[0]]
        grips[name+'_'+side]=[o.shape[1]//2,3]
def icon(path,l,r):
    im=Image.new('RGBA',(96,96),(0,0,0,0))
    for x,(a,m) in ((2,l),(49,r)):
        p=Image.fromarray(np.dstack([a,m*255]).astype(np.uint8)); p.thumbnail((45,92),Image.LANCZOS)
        im.alpha_composite(p,(x+(45-p.width)//2,(96-p.height)//2))
    im.save(path)
for name,icon_id,boxes in [('claw_iron','claw-iron',((30,150),(172,285))),('claw_obsidian','claw-obsidian',((355,490),(500,630))),
        ('claw_molten','claw-molten',((690,825),(830,965))),('claw_inferno','claw-inferno',((1000,1158),(1160,1320)))]:
    l,r=[cut(gb,gf,x0,x1,200,540,60) for x0,x1 in boxes]
    gauntlet(name,l,r); icon(ROOT/'assets'/'crafted-v1'/(icon_id+'.png'),l,r)
# base claw from the human sheet lies sideways (claws left): turn it to point down
def turned(box):
    im,m=cut(hb,hf,*box)
    return np.rot90(im,1).copy(), np.rot90(m,1).copy()
l=turned((30,118,500,545)); r=(l[0][:,::-1].copy(), l[1][:,::-1].copy())
gauntlet('claw_base',l,r); icon(HERE/'claw_base_icon.png',l,r)

def recolor(src,dst,lo,hi,glow):
    im=np.array(Image.open(src).convert('RGBA')).astype(np.float32)
    lum=(im[...,:3]@[.3,.59,.11])[...,None]
    t=np.clip((lum-40)/170,0,1)
    col=np.array(lo)*(1-t)+np.array(hi)*t
    col=np.where(lum>185,np.array(glow),col)
    col=np.where(lum<38,im[...,:3],col)
    Image.fromarray(np.dstack([col,im[...,3]]).astype(np.uint8)).save(dst)
for side in 'lr':
    recolor(HERE/('claw_obsidian_'+side+'.png'),HERE/('claw_frost_'+side+'.png'),(88,150,205),(205,240,255),(255,255,255))
    recolor(HERE/('claw_inferno_'+side+'.png'),HERE/('claw_sun_'+side+'.png'),(190,120,20),(255,215,70),(255,248,190))
    for n in ('frost','sun'): sizes['claw_%s_%s'%(n,side)]=sizes['claw_%s_%s'%('obsidian' if n=='frost' else 'inferno',side)]; grips['claw_%s_%s'%(n,side)]=grips['claw_%s_%s'%('obsidian' if n=='frost' else 'inferno',side)]
for side in 'lr':   # 서리 발톱 끝은 은빛
    im=np.array(Image.open(HERE/('claw_frost_'+side+'.png')))
    for row,color in ((7,(214,232,245,255)),(8,(255,255,255,255))):
        lit=(im[row,:,3]>0)&(im[row,:,:3].sum(-1)>180); im[row,lit]=color
    xs=(5,4,3) if side=='l' else (3,4,5)   # 얼음 결정 반짝임
    for row,x in zip((2,3,4),xs): im[row,x]=(236,250,255,255)
    Image.fromarray(im).save(HERE/('claw_frost_'+side+'.png'))
recolor(ROOT/'assets'/'crafted-v1'/'claw-obsidian.png',ROOT/'assets'/'crafted-v1'/'claw-frost.png',(70,130,190),(200,238,255),(255,255,255))

# select portrait: the sitting illustration, watermark removed
a=np.array(Image.open(HERE/'source-illust.png').convert('RGBA'))
a[860:960,860:945,3]=0
card=Image.fromarray(a); card=card.crop(card.getchannel('A').point(lambda v:255 if v>24 else 0).getbbox())
side=max(card.size); sq=Image.new('RGBA',(side,side),(0,0,0,0)); sq.alpha_composite(card,((side-card.width)//2,side-card.height))
ref=Image.open(ROOT/'assets'/'charselect-v2'/'human.png')
sq.resize((max(ref.size),)*2,Image.LANCZOS).save(ROOT/'assets'/'charselect-v2'/'dragon_kin.png')
json.dump({'sizes':sizes,'grips':grips},open('/tmp/dk_sizes.json','w'))
print(sizes,ref.size)

# 손 위치(읽어서 적음): mainHand(화면 오른손), offHand. 열 = idle 2, walk 4, attack 4, skill 2, hit 1, down 1
def row(idle,a6,a7,a8,s11,side=None):
    walk=side or [idle,((idle[0][0],idle[0][1]-1),(idle[1][0],idle[1][1]-1))]*2
    if side: walk=[idle]*4
    hit=((33,33),(14,33)); down=((32,40),(17,40)); s10=((idle[0][0]+1,35),(idle[1][0]-1,35))
    return [idle,idle,*walk[:4],a6,a7,a8,idle,s10,s11,hit,down]
HANDS={
 'down':row(((30,36),(17,36)),((34,33),(15,33)),((36,35),(16,34)),((37,33),(17,31)),((34,29),(9,30))),
 'down-right':row(((30,36),(17,36)),((34,33),(15,33)),((34,35),(16,32)),((37,32),(18,31)),((34,29),(9,30))),
 'right':row(((26,35),(22,35)),((31,33),(16,32)),((35,35),(16,33)),((38,32),(19,31)),((34,29),(9,30)),side=True),
 'up-right':row(((29,35),(18,36)),((33,34),(18,36)),((34,35),(18,36)),((33,34),(19,35)),((36,30),(17,35))),
 'up':row(((30,36),(17,36)),((31,35),(16,36)),((31,35),(16,36)),((31,35),(16,36)),((31,34),(16,36))),
}
AIM=dict(zip(D,[0,-45,-90,-135,180]))
def sockets(d,c,p):
    ang=AIM[d] if c in (7,8,11) else 0
    return {'mainHand':{'x':p[0][0],'y':p[0][1],'angle':ang},'offHand':{'x':p[1][0],'y':p[1][1],'angle':ang}}
base={'version':'2.3','frameSize':48,'pivot':{'x':PX,'y':PY},'directions':D,
 'states':{'idle':[0,1],'walk':[2,3,4,5],'attack':[6,7,8,9],'skill':[10,11],'hit':[12],'down':[13]},
 'frameSockets':{d:[sockets(d,c,p) for c,p in enumerate(HANDS[d])] for d in D}}
assert all(len(v)==14 for v in base['frameSockets'].values())
claws={n:{'grip':grips[n]} for n in grips}
json.dump({**base,'character':'dragon-kin','source':'source-human.jpg',
 'behindBody':{'down':[],'down-right':[],'right':[],'up-right':['mainHand'],'up':['mainHand']},
 'clawHand':{'down':'offHand','down-right':'offHand','right':'mainHand','up-right':'mainHand','up':'mainHand'},
 'equipment':claws,'loadouts':{'claw':{'mainHand':'claw_base_r','offHand':'claw_base_l'},'unarmed':{'mainHand':None,'offHand':None}}},
 open(HERE/'dragon_kin_rig_v2.3.json','w'),indent=1)
json.dump({**base,'character':'dragon-kin-dragon','source':'source-dragon.jpg','behindBody':{d:[] for d in D},'equipment':{},
 'loadouts':{'unarmed':{'mainHand':None,'offHand':None}}},open(HERE/'dragon_kin_dragon_rig_v2.3.json','w'),indent=1)
