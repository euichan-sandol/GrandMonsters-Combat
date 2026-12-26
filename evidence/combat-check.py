from playwright.sync_api import sync_playwright
import subprocess,time,os,json
if os.path.exists('/tmp/gmc.sqlite'): os.remove('/tmp/gmc.sqlite')
srv=subprocess.Popen(['node','server.mjs'],cwd='w',env={**os.environ,'GM_DB':'/tmp/gmc.sqlite','GM_PORT':'18790'},stdout=subprocess.PIPE,stderr=subprocess.STDOUT);time.sleep(1.5)
U='http://127.0.0.1:18790/'
def travel(pg,key,axis,target):
    sign=-1 if key in('ArrowUp','ArrowLeft') else 1
    pg.keyboard.down(key)
    try: pg.wait_for_function('([a,t,s])=>s*parseFloat(document.querySelector(".mine").style[a])>=s*t',arg=[axis,target,sign],timeout=20000)
    finally: pg.keyboard.up(key)
try:
  with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/google-chrome');errs=[];P={}
    for name,opt in [('PC기사',dict(viewport={'width':1100,'height':900})),('폰기사',dict(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True))]:
        pg=b.new_context(**opt).new_page()
        pg.on('response',lambda r:r.status>=400 and errs.append(r.url));pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:m.type=='error' and errs.append(m.text))
        pg.goto(U);pg.fill('#nickname',name);pg.select_option('#species','0');pg.click('#entry button');pg.locator('.mine canvas').wait_for();P[name]=pg
    a,m=P['PC기사'],P['폰기사']
    def equip(pg,label):
        pg.click('#equip-open');pg.get_by_role('button',name=label).click();pg.wait_for_timeout(250);pg.click('#equip-close')
    equip(a,'주무기 수련용 주무기 장착');equip(a,'보조무기 방패 장착');equip(m,'주무기 대검 장착')
    m.click('#equip-open');m.screenshot(path='w/evidence/combat-equip-mobile.png');m.click('#equip-close')
    m.click('#inventory-open');m.screenshot(path='w/evidence/combat-inventory-mobile.png');m.click('#inventory-close')
    for pg in (a,m):
        pg.bring_to_front();pg.locator('h1').click()
        travel(pg,'ArrowLeft','left',40.4);travel(pg,'ArrowUp','top',16);travel(pg,'ArrowRight','left',49.3)
        pg.keyboard.down('ArrowUp');pg.locator('#world.field').wait_for();pg.keyboard.up('ArrowUp')
        travel(pg,'ArrowUp','top',74)
        if pg is m: travel(pg,'ArrowRight','left',54)
    time.sleep(.6)
    def seen(pg,other):
        return pg.evaluate('(n)=>{const x=[...actors.values()].find(e=>e.textContent===n);return {gear:x.rig.gear,dir:x.rig.dir,flip:x.rig.flip,act:x.act?.type}}',other)
    print('phone sees PC',seen(m,'PC기사'));print('PC sees phone',seen(a,'폰기사'))
    pos=a.evaluate('()=>selfPos');print('pos',pos, a.evaluate('()=>[...document.querySelectorAll(".acorn")].map(e=>[e.style.left,e.style.top])'))
    def crop(pg):
        bb=pg.locator('#world').bounding_box();return dict(x=bb['x']+bb['width']*.33,y=bb['y']+bb['height']*.40,width=bb['width']*.35,height=bb['height']*.45)
    def burst(src,tag,key):
        clips={k:crop(p) for k,p in (('pc',a),('phone',m))}
        src.evaluate('()=>document.activeElement?.blur()')
        src.keyboard.press(key)
        t0=time.time();shots=[]
        for i in range(8):
            for k,p in (('pc',a),('phone',m)):
                shots.append((k,i,p.screenshot(clip=clips[k]),p.evaluate('()=>({fx:[...document.querySelectorAll(".dmg")].map(e=>e.textContent),flash:!!document.querySelector(".acorn.flash"),acts:[...actors.values()].map(x=>[x.textContent,x.act&&Math.round(performance.now()-x.act.start)])})'),round(time.time()-t0,2)))
        from PIL import Image,ImageDraw;import io
        ims={k:[Image.open(io.BytesIO(s[2])).convert('RGB') for s in shots if s[0]==k] for k in('pc','phone')}
        W,H=ims['pc'][0].size;pw,ph=ims['phone'][0].size;ph2=round(ph*W/pw)
        g=Image.new('RGB',(W*4,(H+ph2)*2),'black')
        for i in range(8):
            x=(i%4)*W;y=(i//4)*(H+ph2);g.paste(ims['pc'][i],(x,y));g.paste(ims['phone'][i].resize((W,ph2)),(x,y+H))
            ImageDraw.Draw(g).text((x+5,y+5),f'PC #{i}',fill='white');ImageDraw.Draw(g).text((x+5,y+H+5),f'PHONE #{i}',fill='white')
        g.save(f'w/evidence/combat-{tag}.png')
        dm=set(x for s in shots for x in s[3]['fx']);print(tag,'damage numbers',dm,'flash seen',any(s[3]['flash'] for s in shots),'last t',shots[-1][4])
    burst(a,'sword-shield','Space');time.sleep(1)
    burst(m,'greatsword','Space');time.sleep(11)
    burst(a,'skill','KeyQ');time.sleep(1)
    def probe(src,other,key):
        src.evaluate('()=>document.activeElement?.blur()')
        for p in (a,m):
            p.evaluate("""()=>{window.__fx={stop:0,shake:0,knock:0,flash:0,slash:0};const t0=performance.now();(function f(){const w=document.querySelector('#world');window.__fx.shake=Math.max(__fx.shake,w.getAnimations().length);for(const x of actors.values())if(x.act)__fx.stop=Math.max(__fx.stop,x.act.stop);for(const e of document.querySelectorAll('.acorn .monster'))if(e.getAnimations().some(n=>n.effect.getKeyframes().some(k=>k.translate)))__fx.knock=1;if(document.querySelector('.acorn.flash'))__fx.flash=1;if(performance.now()-t0<900)requestAnimationFrame(f)})()}""")
        src.keyboard.press(key);src.wait_for_timeout(1100)
        print(key,'attacker',src.evaluate('__fx'),'observer',other.evaluate('__fx'))
    time.sleep(11)
    probe(a,m,'Space');probe(m,a,'Space')
    print('hp',a.evaluate('()=>[...document.querySelectorAll(".acorn progress")].map(p=>p.value)'),m.evaluate('()=>[...document.querySelectorAll(".acorn progress")].map(p=>p.value)'))
    equip(a,'주무기 대검 장착');time.sleep(.5);print('after switch phone sees',seen(m,'PC기사'))
    equip(a,'주무기 수련용 주무기 장착');equip(a,'보조무기 방패 장착');time.sleep(.5);print('back',seen(m,'PC기사'))
    print('errors',errs);b.close()
finally: srv.terminate()
