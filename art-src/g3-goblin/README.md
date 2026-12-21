# G3 goblin (narrow pose, codex sprite-gen)

Result: `sprite-sheet-alpha.png` (288x192, rows idle 2, walk 4, attack 3, hit 2, dodge 3, down 2) + `manifest.json` + `previews/*-clean.gif`.
Connected to the game as `client/public/assets/external/goblin-sd.png`:
`node tools/g1-to-forge-input.mjs g3-goblin && node tools/sprite-forge-convert.mjs --scale 1 --keep-x`. G2 stays in `../g2-goblin` (re-run its two commands to switch back).

Change from G2: narrow upright pose (club leaning back over the shoulder, small ears), pure sprite output only (no text, labels, scene or other characters in the prompt/outputs).
Identity reference: G2 `base/side-1.png`. `--provider codex` only (ChatGPT login), `--concurrency 1`, `fit.pixel_unfake` off (no grid lock possible), `cleanup.py` as in G2. The attack row hit the "memory allocation failed" error once and was re-run alone (OK).

| | G2 | G3 |
| --- | --- | --- |
| figure height idle/walk | 31-34px | 42-44px |
| width | 36px | 24-26px (attack 30-39) |
| speckle | 12% | 13% |
| colours | 11 + black | 10 + black |

Known problems: head shading shows darker blotches in idle frame 1 (palette snap of the shade tone); attack smash frame is crouched (33px) by design;
attack 1, hit 1 and down 2 have bbox centres 5-6px left of the anchor (club behind), warnings only; west/north/south are fallbacks.
