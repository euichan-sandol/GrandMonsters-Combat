# CHARACTER_RIG_SPEC: master template for all ten species

The human is the master rig. Every species is built from the same six parts, the same 64x64 canvas, the same joints and the same eight directions, so equipment layers, animation code and tools can be shared. Copy this table, redraw the parts for the new species, keep the sizes close and the joints exactly where they are.

## 1. Canvas and conventions
- **Canvas 64x64 integer pixels**, feet on row 63, body centred on column 32. Chibi proportions: head scale 0.052, body scale 0.043 (sheet to game), so the figure is about 36 px tall (1.1x a 32 px tile) with a big round head (head : body about 1.6 heads tall).
- Outline: 1px pure black on the outside of every part. Exception: the shoulder and hip ends of arms and legs use a dark skin shadow instead of black, so limbs read as attached.
- Background of the source sheets: solid #FF00FF magenta, removed by `art-src/human-parts/build.py`. Palette of the base body: 15 colours.
- **Directions: 5 drawn + 3 mirrored = 8.** Drawn: front (south), back (north), side (east), front-diagonal right-down (southeast), back-diagonal right-up (northeast). Mirrored left-right: west, southwest, northwest.

## 2. Part sizes (px, width x height)
| part | front | back | side | fdiag (right-down) | bdiag (right-up) | joint (red dot) |
|---|---|---|---|---|---|---|
| head | 23x21 | 23x21 | 20x21 | 19x21 | 19x21 | chin centre -> neck top (neck goes 4 px up into the head) |
| torso | 13x14 | 13x14 | 10x15 | 11x14 | 11x14 | neck top centre; shoulders 5 px below the top; hips = bottom edge (legs go 5 px up into the shorts) |
| armA | 6x13 | 6x13 | 6x13 | 5x13 | 5x13 | shoulder = top centre, 5 px below the torso top, 2 px into the torso edge |
| armB | 6x13 | 6x13 | 6x13 | 6x13 | 6x13 | same, other side |
| legA | 7x13 | 7x13 | 8x13 | 8x13 | 7x13 | hip = top centre, 5 px into the shorts |
| legB | 7x13 | 7x13 | 8x13 | 8x13 | 8x13 | same |

Parts: head (bald, ears and jaw, no neck), torso (neck + chest + plain shorts, the neck extends up into the head), armA / armB, legA / legB (bare feet, tops extend up into the shorts). The side view of legB reuses legA (full 10x20 with the foot).

## 3. Overlaps and joints (the red dots on `parts-diagram.png`)
- Head attaches at the chin centre: the torso's neck goes **3 px up into the head** and the head is drawn last, so the join is covered by the chin.
- Arms attach at the top centre, **3 px below the torso top**, and overlap the torso edge by **1 px** (front, back, diagonals); in the side view they sit on the torso centre.
- Legs attach at the top centre and go **3 px up into the shorts** (torso is drawn after the legs).

## 4. Placement of every part (top-left of the part in the 64x64 cell)
| view | head | torso | armA | armB | legA | legB |
|---|---|---|---|---|---|---|
| front | (21, 22) | (26, 40) | (21, 43) | (38, 43) | (25, 51) | (32, 51) |
| back | (21, 22) | (26, 40) | (21, 43) | (38, 43) | (25, 51) | (32, 51) |
| side | (22, 21) | (27, 39) | (28, 42) | (30, 42) | (27, 51) | (29, 51) |
| fdiag | (24, 22) | (27, 40) | (23, 43) | (37, 43) | (25, 51) | (33, 51) |
| bdiag | (24, 22) | (27, 40) | (23, 43) | (37, 43) | (26, 51) | (33, 51) |

## 5. Layer order per direction (which arm and leg is in front of or behind the torso)
| direction | drawn from | flip | z-order, bottom to top |
|---|---|---|---|
| south | front | - | legA < legB < torso < armA < armB < head |
| southeast | fdiag | - | legA < legB < armA < torso < armB < head |
| east | side | - | legB < armB < torso < legA < armA < head |
| northeast | bdiag | - | legA < legB < armB < torso < armA < head |
| north | back | - | legA < legB < torso < armA < armB < head |
| northwest | bdiag | mirrored | legA < legB < armB < torso < armA < head |
| west | side | mirrored | legB < armB < torso < legA < armA < head |
| southwest | fdiag | mirrored | legA < legB < armA < torso < armB < head |

Front and back: both legs behind the torso, both arms in front of it, head on top. Side: the far leg and far arm are behind the torso, the near leg and near arm in front. Front-diagonal: the far arm (A) is behind the torso, the near arm (B) in front. Back-diagonal: the far arm (B) is behind the torso, the near arm (A) in front. Equipment layers go between these parts and the head: body armor over the torso (below the arms' top ends), the helmet over the head, hand items with the arm they are held by.

## 6. Equipment slot anchors (x, y in the 64x64 cell, original views; mirrored directions use x -> 63 - x)
The nine slots are the game's existing ones: mainhand, offhand, head, body, gloves, boots, necklace, ring, species-only.
| slot | front | back | side | fdiag | bdiag |
|---|---|---|---|---|---|
| head (helmet) | (32, 22) | (32, 22) | (32, 21) | (33, 22) | (33, 22) |
| body (armor) | (32, 44) | (32, 44) | (32, 44) | (32, 44) | (32, 44) |
| necklace | (32, 41) | (32, 41) | (32, 40) | (32, 41) | (32, 41) |
| gloves/ring (hand A) | (24, 54) | (24, 54) | (31, 53) | (25, 54) | (25, 54) |
| mainhand (hand B) | (41, 54) | (41, 54) | (33, 53) | (40, 54) | (40, 54) |
| offhand (hand A) | (24, 54) | (24, 54) | (31, 53) | (25, 54) | (25, 54) |
| boots (feet) | (28, 63) | (28, 63) | (31, 63) | (29, 63) | (29, 63) |
| species-only (back/tail) | (32, 50) | (32, 50) | (32, 50) | (32, 50) | (32, 50) |

## 7. How to make a new species from this template
1. Generate a parts sheet with the same layout (6 parts x front/back/side and the two diagonals), same scale, magenta background.
2. Run `build.py` with the new sheets; check the sizes against section 2 and the overlaps against section 3.
3. Keep the joints, the z-order table and the anchors. Species that need extra parts (tail, wings, ears) add a layer after `torso` with its own anchor from the species-only row.
