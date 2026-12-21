#!/bin/bash
# usage: run-rows-mobs.sh <acorn|kkureutan> <cell> <description>
n=$1; cell=$2; desc="$3"; root=C:/GrandMonsters-Combat/art-src/$n
cd C:/GrandMonsters-Combat
C:/tools/sprite-gen.cmd prepare --force --out-dir "$root/run/set" --character-id $n --base-image "$root/base/$n-1.png" --request "$root/request.json" --cell-size $cell --safe-margin 2 --chroma-key "#FF00FF" --fit-resample kcentroid --fit-align-x foot-centroid --fit-align-y bottom --no-fit-pixel-unfake --description "$desc" > "$root/run/prepare.log" 2>&1
for try in 1 2 3; do
  C:/tools/sprite-gen.cmd gen-set --run-dir "$root/run/set" --provider codex --concurrency 1 > "$root/run/gen-set-$try.log" 2>&1
  [ -f "$root/run/set/raw/idle.png" ] && [ -f "$root/run/set/raw/attack.png" ] && [ -f "$root/run/set/raw/hit.png" ] && break
done
echo "rows done: $(ls $root/run/set/raw | grep -v raw.png | tr '\n' ' ')" > "$root/run/rows-status.txt"
