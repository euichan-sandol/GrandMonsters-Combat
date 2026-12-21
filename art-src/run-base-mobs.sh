#!/bin/bash
cd /c/GrandMonsters-Combat/art-src
rm -f acorn/run/base-status.txt kkureutan/run/base-status.txt
for spec in "acorn 1" "acorn 2" "kkureutan 1" "kkureutan 2"; do
  set -- $spec
  ref=ref/acorn-builtin-mg.png; [ "$1" = kkureutan ] && ref=ref/boss-builtin.png
  (cd $1 && C:/tools/sprite-gen.cmd gen --provider codex --prompt-file prompts-base.txt --ref $ref --out base/$1-$2.png > run/gen-base-$2.log 2>&1; echo "$1-$2 exit=$?" >> run/base-status.txt)
done
echo done > run/mobs-done.txt
