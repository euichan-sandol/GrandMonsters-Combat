# External art slots

Drop externally made PNGs here with the exact file names below. Nothing else needs to change;
the game and `/art-compare.html` pick them up on the next reload. Missing or wrongly sized files are
ignored (the built-in art stays) and reported on the compare sheet. Slot definitions: `client/src/art-slots.json`.

| File | Slot | Spec |
| --- | --- | --- |
| `goblin-sd.png` | goblin (species 2) combat sheet | 384x1152, 48px frames, 8 columns, rows = 4 directions (east, west, north, south) x 6 motions (idle 2, walk 4, attack 3, hit 2, dodge 3, down 2 frames), same order as `combat-actor-manifest.json`; bottom-centre anchored, 2-head SD, binary alpha |
| `hud-card.png` | 9-slice frame for HUD cards and windows | 24x24 or larger, 8px corner slice, transparent outside the frame |
| `hud-button.png` | 9-slice frame for skill buttons | 24x24 or larger, 8px corner slice |

## Agent Sprite Forge -> goblin-sd.png

Put Forge's transparent frame PNGs in `tmp/sprite-forge/<state>/<direction>/` (git-ignored), then run:

```
node tools/sprite-forge-convert.mjs            # --input <dir> --out <png> --scale <n> --partial
```

States: idle, walk (move), attack (atk), hit, dodge, down. Directions: east (right), west (left), north (up), south (down);
`<state>/*.png` with no direction folder is read as east. Missing west is mirrored from east; missing north/south fall back
to east/west and are listed in `goblin-sd.report.json`. Frame counts are resampled to 2/4/3/2/3/2. One nearest-neighbour
scale is used for the whole character and frames are anchored bottom-centre. The converter exits non-zero on spec errors.
Then open `/art-compare.html` (section 0b) to see the validation list and the guide overlay.

## All slots (client/src/art-slots.json)

| File | Spec |
| --- | --- |
| `human-sd.png`, `slime-sd.png`, `goblin-sd.png`, `orc-sd.png`, `skeleton-sd.png`, `ghost-sd.png`, `mushroom-sd.png`, `dragon-sd.png`, `demon-sd.png`, `golem-sd.png` | species 0..9 combat sheet, 384x1152, 48px frames (layout above) |
| `acorn-sd.png` | field monster, 384x144, 48px frames, rows idle(2) attack(3) hit(2); idle is played now |
| `kkureutan-sd.png` | raid boss, 512x192, 64px frames, rows idle(2) attack(3) hit(2); idle frame 0 is shown now |
| `hud-card.png`, `hud-button.png`, `hud-bar.png`, `hud-modal.png` | 9-slice, 8px corners, min 24x24 (bar is drawn 4px wide) |

Rules (art-src/palette.json): alpha 0 or 255, 1px #000000 outline, at most 16 opaque colours besides the outline,
feet on the last row, nothing touching the cell edge. Check with `node tools/check-art-palette.mjs`.
The slot check on startup is bounded to 2 seconds; slow or missing files fall back to the built-in art.

## Notes for the HUD frames
- `hud-modal.png` also frames the forge and remount dialogs. With a modal frame active their base text is cream (the frame centre is assumed DARK, e.g. navy/green); panels inside the dialogs keep dark text on their own light backgrounds. Do not use a light parchment centre (cream text would vanish).
- `hud-button.png` replaces the skill/attack button faces entirely (the attack button is no longer drawn round/orange), so the frame art carries the button colour.
- `hud-bar.png` frames only the HP bar track (drawn 4px thick); the red/green fill stays CSS.
- Open `/?debug=1` to see which slots are active (overlay top-right, also `__GM_DEBUG__.snapshot().art`).
