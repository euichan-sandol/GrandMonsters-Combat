# G1 goblin (codex sprite-gen trial)

Result: `sprite-sheet-alpha.png` (288x240, 48px cells, facing right) + `manifest.json` (`frame_layout`) + `previews/*-clean.gif`.
Rows: idle 4, walk 6, attack 4, hit 2, down 4. Feet row 44 (cell bottom minus 4px margin), figure 29-31px tall.
Left-facing frames are made in game with flipX. Written only under `art-src/g1-goblin/`; no game source was changed.

## Style reference
A reference screenshot was used **as a style reference** for the base drawing only (user request): proportions, outline weight,
flat shading, colour saturation. It was cropped to the play-field area (title strip, caption banner and the large foreground
character removed), kept out of the repo (`ref/` is git-ignored) and not passed to the animation rows. The prompt says not to
copy any character, outfit, weapon, scene or text. The goblin design (green skin, big ears, brown vest, rope belt, nailed club) is ours.

## Commands (all `--provider codex`, ChatGPT login, no API key; `C:\tools\sprite-gen.cmd` = sprite-gen 4.7.0 @ 927b393 with the codex shim)
| Step | Command | Exit |
| --- | --- | --- |
| base x6 | `gen --provider codex --prompt-file prompts-{side,front}.txt --ref ref/style-ref.png --out base/<name>.png` (side 1-3, front 1-3) | 0 |
| prepare | `prepare --force --out-dir run/goblin --character-id goblin --base-image base/side-1.png --request request.json --cell-size 48 --safe-margin 4 --chroma-key #FF00FF --description ...` | 0 |
| rows | `gen-set --run-dir run/goblin --provider codex` | 1 (idle/attack/hit: OpenBLAS memory error with 4 parallel jobs; walk, down OK) |
| rows retry | `gen-set ... --states idle,attack,hit --provider codex --concurrency 1` | 0 |
| extract | `extract --run-dir run/goblin` (fit.pixel_unfake changed to false, see below) | 0 |
| compose | `compose-atlas --run-dir run/goblin`, `compose-gif --run-dir run/goblin --out-dir previews` | 0 |
| cleanup | `python cleanup.py` (this folder; binary alpha, 15 colours + pure-black outline) | 0 |

Codex was never unavailable (no exit 75); no other provider was used.

## Chosen candidate
`base/side-1.png` (side view). Biggest head-to-body ratio (about 2 heads), clean ears and club silhouette, readable eye. Other candidates:
`previews/base-candidates.png` (side 2 and 3 have spiky hair, front 1-3 are front views kept for later).

## Frame wobble / problems
- Raw rows were drawn finer than a 48 grid (pixel pitch not detectable), so `pixel_unfake` capped frames and was turned off; the sheet is a
  k-centroid downscale, then `cleanup.py` snaps it to 16 colours. It is pixel-looking but not native pixel art.
- Cleanup adds blotchy two-tone patches on the skin (palette snap); pale 1px specks on the vest in walk frames.
- Figure height is 29-31px, a little under the 30-34px target.
- idle frame 3 is a blink (intended); attack frame 2 raises the club above the head (cell top at y=11, inside the cell).
- hit frame 1 has wider ears than the others; down frames 3-4 shrink in height (lying down, intended) and lose the vest detail.
- Outline is pure black (#000000) after cleanup, not navy, to match the external slot rule in `art-src/palette.json`.
- Not done here: front/back directions, the game-slot layout (384x1152, idle 2/walk 4/attack 3/hit 2/dodge 3/down 2). That is C1
  (`tools/sprite-forge-convert.mjs` can resample these rows into the slot).
