# G2 goblin (codex sprite-gen, second pass)

Result: `sprite-sheet-alpha.png` (288x192, 48px cells, facing right; rows idle 2, walk 4, attack 3, hit 2, dodge 3, down 2 = the slot counts) + `manifest.json` + `previews/*-clean.gif`.
Connected to the game as `client/public/assets/external/goblin-sd.png` with
`node tools/g1-to-forge-input.mjs g2-goblin && node tools/sprite-forge-convert.mjs --scale 1 --keep-x`.

Identity reference: G1 `base/side-1.png` (`base/identity-g1.png`). No screenshot of another game was used in G2.
All generation: `--provider codex` (ChatGPT login, no API key), `--concurrency 1`; no exit 75.

## What changed from G1 (plan: ../g1-goblin/G2-plan.md)
| | G1 | G2 |
| --- | --- | --- |
| base prompt | free | block-count hint (44 blocks tall, 12px blocks, 3 flat skin greens) |
| isolated speckle pixels | 35% | 12% |
| colours | 15 + black | 11 + black |
| figure height (idle) | 29px | 32px (attack 37px) |
| dodge row | derived placeholder | generated (crouch, hop, land) |
| cleanup | median cut on the downscaled sheet | palette from the clean base + Lab nearest + despeckle (`cleanup.py`) |

## Commands
`gen --provider codex ... --out base/side-{1,2,3}.png` (3x, exit 0) -> `prepare --force ... --safe-margin 2 --fit-pixel-unfake ...` ->
`gen-set --provider codex --concurrency 1` (attack failed once with "memory allocation failed" and was re-run alone, OK) ->
`extract --decontam palette`: pixel-unfake could not lock a grid again (rows drawn at a different block size per row), so
`fit.pixel_unfake` was set to false in `run/goblin/sprite-request.json` and extract re-run (0 errors, 0 warnings) -> `compose-atlas` -> `python cleanup.py`.

## Known problems
- Height target 42-44px was not reached: the silhouette (big ears + upright club) is as wide as it is tall, so the 48px cell width (4px margins) caps the figure at 32-37px.
  More height needs a narrower pose (club leaning back, smaller ears) or a 64px cell. Other races are 44px tall but narrower.
- Not native pixel art: still a downscale from a finer drawing, then palette-snapped.
- hit frame 2 and down frame 1 have a bbox centre 4-6px right of the anchor (club); warnings only.
- North/south and west are fallbacks (mirrored/east) in the slot, not drawn.
