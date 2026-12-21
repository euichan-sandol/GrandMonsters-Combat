#!/bin/bash
cd /c/GrandMonsters-Combat/art-src/g3-goblin
for i in 1 2 3; do
  C:/tools/sprite-gen.cmd gen --provider codex --prompt-file prompts-base.txt --ref base/identity-g2.png --out base/side-$i.png > run/gen-base-$i.log 2>&1
  echo "side-$i exit=$?" >> run/base-status.txt
done
echo done >> run/base-status.txt
