#!/bin/bash
# usage: species-capture.sh <name> <species-id>  -> test-results/<name>/ingame-<name>.png (village, field smash, raid) + sheet x4
n=$1; id=$2
export PATH="/c/Users/euich/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
cd C:/GrandMonsters-Combat
curl -s -o /dev/null http://127.0.0.1:5173/ || (node node_modules/vite/bin/vite.js --config vite.config.mjs >/dev/null 2>&1 &) ; sleep 3
rm -rf test-results/$n; GM_VISUAL_SPECIES=$id GM_VISUAL_OUT="C:/GrandMonsters-Combat/test-results/$n" timeout 250 node tools/browser-visual-capture.mjs 2>&1 | grep -E "captured|Timeout|Error"
/c/tools/sprite-gen/.venv/Scripts/python.exe - <<PY
from PIL import Image
def crop(path,box,sc):
    im=Image.open(path).convert('RGB').crop(box); return im.resize((im.width*sc,im.height*sc),Image.NEAREST)
d='test-results/$n/'
v=crop(d+'desktop-1-village.png',(580,300,700,420),5); f=crop(d+'desktop-2-field-smash.png',(660,200,860,360),4); r=crop(d+'desktop-6-raid-attack.png',(560,480,720,600),5)
out=Image.new('RGB',(v.width+f.width+r.width,max(v.height,f.height,r.height)),'white'); x=0
for im in (v,f,r): out.paste(im,(x,0)); x+=im.width
out.save(d+'ingame-$n.png')
g=Image.open('art-src/$n/sprite-sheet-alpha.png').convert('RGBA'); bg=Image.new('RGBA',g.size,(90,132,66,255)); bg.alpha_composite(g); bg.resize((g.width*4,g.height*4),Image.NEAREST).save(d+'$n-sheet-x4.png')
PY
