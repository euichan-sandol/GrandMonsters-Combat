#!/bin/bash
# usage: run-species-base.sh <name> <ref png relative to art-src/<name>, or - for none>  -> 2 base candidates
n=$1; ref=$2
cd C:/GrandMonsters-Combat/art-src/$n
rm -f run/base-status.txt
for i in 1 2; do
  refarg="--ref $ref"; [ "$ref" = "-" ] && refarg=""
  C:/tools/sprite-gen.cmd gen --provider codex --prompt-file prompts-base.txt $refarg --out base/$n-$i.png > run/gen-base-$i.log 2>&1
  echo "$n-$i exit=$?" >> run/base-status.txt
done
echo done >> run/base-status.txt
