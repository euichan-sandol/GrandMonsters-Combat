#!/bin/bash
# usage: species-run.sh <name> <colours> <species-id> "<description>"   (base/<name>-1.png must be the chosen base, request.json written)
# rows -> finish -> capture in one go; logs to <name>/run/species-run.log
n=$1; ncol=$2; id=$3; desc="$4"
cd C:/GrandMonsters-Combat/art-src
{ ./run-species-rows.sh $n 48 "$desc"; cat $n/run/rows-status.txt; ./species-finish.sh $n $ncol; cd ..; art-src/species-capture.sh $n $id; echo "RUN-DONE"; } > $n/run/species-run.log 2>&1
