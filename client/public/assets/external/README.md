# External art slots

Drop externally made PNGs here with the exact file names below. Nothing else needs to change;
the game and `/art-compare.html` pick them up on the next reload. Missing or wrongly sized files are
ignored (the built-in art stays) and reported on the compare sheet. Slot definitions: `client/src/art-slots.json`.

| File | Slot | Spec |
| --- | --- | --- |
| `goblin-sd.png` | goblin (species 2) combat sheet | 384x1152, 48px frames, 8 columns, rows = 4 directions (east, west, north, south) x 6 motions (idle 2, walk 4, attack 3, hit 2, dodge 3, down 2 frames), same order as `combat-actor-manifest.json`; bottom-centre anchored, 2-head SD, binary alpha |
| `hud-card.png` | 9-slice frame for HUD cards and windows | 24x24 or larger, 8px corner slice, transparent outside the frame |
| `hud-button.png` | 9-slice frame for skill buttons | 24x24 or larger, 8px corner slice |
