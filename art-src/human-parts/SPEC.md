# Human base parts (step 1)

FINAL canvas: 64x64 integer pixels (confirmed), feet on row 63, figure centred on column 32; every part scaled by one factor (0.0667) from the Gemini sheet; outline pure black 1px except the shoulder and hip ends, which use a dark skin shadow; west = east mirrored.

| part | front | back | side | joint (red dot) |
|---|---|---|---|---|
| head | 29x26 | 29x27 | 26x26 | chin centre -> neck top (neck goes 4 px up into the head) |
| torso | 16x22 | 16x22 | 11x23 | neck top centre; shoulder at y+5; hips = bottom edge (legs go 5 px up into the shorts) |
| armA | 8x20 | 8x20 | 7x20 | shoulder = top centre, 5 px below the torso top, 2 px into the torso edge |
| armB | 8x20 | 8x20 | 7x20 | same, mirrored side |
| legA | 8x20 | 8x20 | 10x20 | hip = top centre, 5 px into the shorts |
| legB | 8x20 | 8x20 | 10x20 | same |

| view | z-order, bottom to top | placement (x, y of the part's top-left in the 64x64 cell) |
|---|---|---|
| front | legA < legB < torso < armA < armB < head | head (18, 5), torso (24, 27), armA (18, 32), armB (38, 32), legA (24, 44), legB (32, 44) |
| back | legA < legB < torso < armA < armB < head | head (18, 4), torso (24, 27), armA (18, 32), armB (38, 32), legA (24, 44), legB (32, 44) |
| side | legB < armB < torso < legA < armA < head | head (19, 4), torso (27, 26), armA (28, 31), armB (30, 31), legA (26, 44), legB (28, 44) |
