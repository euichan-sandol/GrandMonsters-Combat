# G2 plan: regenerate/clean the goblin (draft for approval)

Measured on the G1 sheet in game (see README for how it was made):

| | G1 goblin | other races (GM-08 sheets) | G2 target |
| --- | --- | --- | --- |
| figure height (idle) | 29px | 44-45px | 42-44px |
| isolated "speckle" pixels | 35% of colour pixels | built-in goblin 13% | <= 15% |
| colours | 15 + black | 8-12 | <= 15 + black |
| alpha | 0/255 | 0/255 | 0/255 |
| feet row after slot convert | 47 | 47 | 47 |

Why: the raw rows were drawn about 4px per block (figure about 75 blocks tall), so pixel-unfake could not lock a grid; the fallback downscale + median-cut palette
snap made the skin blotches and shrank the figure. The 30-34px target in the old guide is too small next to the other races (44px); G2 uses 42-44px.

## Steps (all `--provider codex`, one job at a time: `--concurrency 1`, parallel jobs ran out of memory)

1. **Base with a block-count hint.** Same identity (`--ref base/side-1.png`, no screenshot needed), prompt additions:
   `The whole figure is exactly 44 square pixel blocks tall and about 42 wide; every block is a clearly visible 12x12 px square in a 1024px image, no dithering, no texture, no anti-aliasing; at most 15 colours plus a 1px black outline; skin is exactly 3 flat greens (light, mid, shade); vest 2 browns; club 2 browns + 2 greys.`
   Make 3 candidates, keep the one whose blocks measure the same size everywhere (check with `sprite-gen inspect`).
2. **Prepare** with the grid lock: `prepare ... --cell-size 48 --safe-margin 2 --chroma-key "#FF00FF" --fit-pixel-unfake --fit-palette-size 15 --fit-outline on --fit-resample kcentroid --fit-align-x foot-centroid --fit-align-y bottom`
   (logical height omitted = 48; the figure is 44 so it fits). Rows: idle 2, walk 4, attack 3, hit 2, dodge 3, down 2 (the exact slot counts, so no resampling).
   Add `dodge` ("quick crouch, hop up, land") which G1 lacked.
3. **Rows**: `gen-set --run-dir ... --provider codex --concurrency 1`, then `extract --decontam palette`, `compose-atlas`, `compose-gif`.
   Reject a row if `extract` reports "pitch disagreement" or capped frames; re-roll just that row (`--states walk --force`).
4. **Cleanup instead of median cut** (`cleanup.py` v2, no model call):
   a. palette = the colours pinned in `palette.lock.json` (from the base), not a new median-cut set;
   b. map each pixel to the nearest pinned colour in Lab; dark pixels (outline) to `#000000`;
   c. despeckle: a colour pixel with <= 1 same-colour 4-neighbour takes its neighbours' majority colour (2 passes);
   d. alpha threshold 128, remove 1px alpha islands; check the outline is closed around the silhouette.
5. **Convert + check** (no schema or loader change):
   `node tools/g1-to-forge-input.mjs` (G2 keeps the same folder layout; update `PICK` to identity and drop the dodge placeholder) then
   `node tools/sprite-forge-convert.mjs --scale 1 --keep-x` and `node tools/check-art-palette.mjs`.
   Accept when: height 42-44px, speckle <= 15%, <= 16 colours, 0 errors, feet row 47, centre x within 4px, then look at `/art-compare.html` section 0b and the in-game village, field and raid.
6. **Fallback**: if G2 fails the checks the slot file is simply removed and the built-in goblin returns (`node tools/browser-slot-timeout.mjs` proves the fallback).

Cost: 3 base calls + 6 row calls (about 10 minutes of codex time, ChatGPT subscription usage only).
