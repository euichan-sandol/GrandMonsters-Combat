# Species sheets (codex sprite-gen): orc, human, slime

Slots `client/public/assets/external/<name>-sd.png` (384x1152, 48px cells, east idle 2 / walk 4 / attack 3 / hit 2 / dodge 3 / down 2 rows are the source; west is mirrored, north/south fall back).
Recipe per species (same as the G3 goblin): reference = magenta-background render of the built-in art (git-ignored `ref/`), 2 base candidates
(`./run-species-base.sh <name> ref/<file>`, pick `-1` or `-2`, copy the pick to `base/<name>-1.png`), then `./run-species-rows.sh <name> 48 "<description>"`
(prepare + `gen-set --concurrency 1`, retried for the occasional "memory allocation failed"), `sprite-gen extract` + `compose-atlas` on `run/set`,
`python mob-cleanup.py <name> <colours>` (palette from the base, Lab snap, despeckle), `node tools/g1-to-forge-input.mjs <name>`,
`node tools/sprite-forge-convert.mjs --scale 1 --keep-x --out client/public/assets/external/<name>-sd.png`, `node tools/check-art-palette.mjs`.
All codex generation uses the ChatGPT login only (no API key).

## orc
Base `orc-1` (side view, 44 blocks tall, tusks and orange hair kept from the built-in orc). 9 colours + outline; idle 44px tall x 23px wide (built-in 44x37).
Known: the white tusks became a brown/orange blob after the palette snap; a few orange speckles on the face; attack punch frame is wide (bbox centre warning only).

## human
Base `human-2` (picked over `human-alt`, cleaner face/buckle/hand). 9 colours + outline; idle 44px tall x 23px wide (built-in 44x31). Scripts: `species-finish.sh <name> <colours>` and `species-capture.sh <name> <species-id>` wrap the finish and capture steps.
Known: slightly olive tint on the hair shade in idle frame 1; hit frame 1 swings a leg out (bbox centre warning only).

## slime
Base `slime-1`. 9 colours + outline, 41x41 figure (built-in about 44x38), `patch-scarf.py` (run from `art-src/` after `species-finish.sh slime 12`, then re-run the `g1-to-forge-input` + `sprite-forge-convert` steps):
the walk and attack rows drew the scarf in tan instead of yellow, so large tan regions in those rows are recoloured yellow (hands stay tan).
Known: a few tan speckles on the cheeks/mouth; down frame 2 (puddle) loses the popped bubble.

## skeleton (redone as a real skeleton)
The first hooded version read as a face in a hood, so it was regenerated without a reference image: big skull with eye socket, nose hole and teeth, ribcage, bone arms/legs, black belt with a gold buckle and a small purple rag.
Base `skeleton-1` (no `--ref`: `run-species-base.sh skeleton -`). 9 colours + outline, idle 44px tall x 19px wide. Old hooded base kept in `skeleton/old-hood/`.
Note: `gen-set` skips rows that already exist, so delete `run/set` before regenerating a species.
Known: very slim (limbs 2-3px); a few grey leg bits in the walk row; punch frame extends the arm (bbox centre warning only).

## orc hair
Hair recoloured orange -> brown with `orc/patch-hair.py` (run from `art-src/` after `species-finish.sh orc 14`, then re-run the `g1-to-forge-input` + `sprite-forge-convert` steps); cheek specks became pink. A few green highlight pixels remain in the hair top.

## front and back views (human first)
The east rows came from `human`; front (south) and back (north) were generated as their own sets `human-s` and `human-n`: base image = the same character redrawn from the front/back with the east base as reference (`prompts-base.txt`), rows via `run-species-rows.sh`, then extract, compose, `mob-cleanup.py`. `human-s/patch-hair.py` removes orange hair highlights (the buckle colour) in the dodge/down rows.
Slicing: `node tools/g1-to-forge-input.mjs human east`, then `human-s south`, `human-n north` (east clears tmp/sprite-forge first), then `sprite-forge-convert.mjs --scale 1 --keep-x --out client/public/assets/external/human-sd.png`, then `python art-src/slot-quantize.py <slot> 15` to keep the whole slot within 16 colours. West is mirrored from east.
