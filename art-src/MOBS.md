# Acorn and kkureutan (codex sprite-gen)

Slots: `client/public/assets/external/acorn-sd.png` (384x144, 48px cells) and `kkureutan-sd.png` (512x192, 64px cells), rows idle 2, attack 3, hit 2.
Build: `python art-src/mob-cleanup.py <acorn|kkureutan> <colours>` (run from `art-src/`, palette from the chosen base, Lab snap, despeckle) then `node tools/art-slot-build.mjs <name>`; check with `node tools/check-art-palette.mjs`.

Both: identity reference = a magenta-background render of the built-in code-drawn art (our own game art; `ref/` is git-ignored),
2 base candidates each (`-1` chosen: larger flat colour areas), `--provider codex` only (ChatGPT login), `--concurrency 1`, `fit.pixel_unfake` off, no API key.
Acorn: cell 48, 6 colours + outline. Kkureutan: cell 64, 7 colours + outline. Alpha 0/255, 1px black outline, feet grounded on the last row.

In game: acorn plays idle, and the hit row for ~220ms after a hit (`client/src/field-view.mjs`); the boss plays idle, windup (telegraph), lunge (charge),
follow-through (start of recover) and the hit row when the player's attack or spin lands (`client/src/raid-view.mjs`). Frame choice is `client/src/mob-frames.mjs`.
The acorn attack row is unused for now (field monsters do not attack).
Known: figures are a bit smaller than the built-in ones (acorn about 32px of 48); acorn/boss have fewer colours than the built-in art.

## kkureutan (pig, Puny style)
The boss is a pig: `art-src/kkureutan-pig` (a pink chubby pig with a gold crown, white tusks and a curly tail), drawn with codex in the style of the free Puny Characters (the pack has no pig) from `prompts-base.txt` (2 candidates, `pig-1` chosen), rows with `run-rows-mobs-green.sh` (green chroma key: the pink body is too close to the magenta key), `mob-cleanup.py kkureutan-pig 14`, then `GM_MOB_SET=kkureutan-pig node tools/art-slot-build.mjs kkureutan`. 6 colours + outline.
