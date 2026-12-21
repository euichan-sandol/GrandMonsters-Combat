#!/bin/bash
cd /c/GrandMonsters-Combat/art-src/g1-goblin
for spec in "side 2" "side 3" "front 1" "front 2" "front 3"; do
  set -- $spec
  C:/tools/sprite-gen.cmd gen --provider codex --prompt-file prompts-$1.txt --ref ref/style-ref.png --out base/$1-$2.png > run/gen-$1-$2.log 2>&1
  echo "$1-$2 exit=$?" >> run/base-status.txt
  [ $? -ne 0 ] && break
done
echo done >> run/base-status.txt
