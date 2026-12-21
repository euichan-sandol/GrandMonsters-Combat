#!/bin/bash
# usage: species-finish.sh <name> <colours>   (after run-species-rows.sh): extract, compose, cleanup, slot build, palette check
n=$1; ncol=${2:-14}
export PATH="/c/Users/euich/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
cd C:/GrandMonsters-Combat
C:/tools/sprite-gen.cmd extract --run-dir "C:/GrandMonsters-Combat/art-src/$n/run/set" 2>&1 | grep -E '"errors"|"warnings"' -A3 | cut -c1-200 | head -8
C:/tools/sprite-gen.cmd compose-atlas --run-dir "C:/GrandMonsters-Combat/art-src/$n/run/set" 2>&1 | grep '"ok"'
(cd art-src && /c/tools/sprite-gen/.venv/Scripts/python.exe mob-cleanup.py $n $ncol 2>&1 | tail -1)
node tools/g1-to-forge-input.mjs $n && node tools/sprite-forge-convert.mjs --scale 1 --keep-x --out client/public/assets/external/$n-sd.png | head -1
node tools/check-art-palette.mjs | grep -E "^$n"
/c/tools/sprite-gen/.venv/Scripts/python.exe - <<PY
from PIL import Image
g=Image.open('art-src/$n/sprite-sheet-alpha.png').convert('RGBA'); bg=Image.new('RGBA',g.size,(90,132,66,255)); bg.alpha_composite(g)
bg.resize((g.width*4,g.height*4),Image.NEAREST).save('art-src/$n/run/atlas-preview.png')
c=Image.open('client/public/assets/external/$n-sd.png').convert('RGBA').crop((0,0,48,48)).getbbox(); print('idle0 h,w', c[3]-c[1], c[2]-c[0])
PY
