# Map reference: world structure and modular tileset (design sheet, not game art)

Source: `world-structure-reference.png` in this folder (supplied by the project owner, 2026-12-22). It is a **blueprint for layout, colour and
props only**. Never crop it into the game or ship it as an asset; every tile and prop is drawn in code or comes from a free pack
(see `LICENSES.md`). The sheet names a 48x48 / 32x32 grid and seamless autotile rules; the game today draws at 16px source tiles (Puny World,
CC0) and code-painted props, so the grid is a guide, not a requirement.

## Zone 1: village (`client/src/village-art.mjs`, world 1280x720)
- **Mood**: warm, cosy, daylight. Bright mid-green grass, cobblestone plaza and crossing roads, tan dirt side paths, golden thatch roofs with
  half-timber walls, wood fences, a stone wall with a wooden gate.
- **Layout**: a round cobble plaza with a fountain/well in the centre, four houses around it (two thatched, two tiled red-roof), a market stall
  with a striped awning, crates and barrels near the stall, flower pots by the doors, a signpost and a street lamp, trees at the corners.
- **Today**: oval plaza, one large hall (north), eight small plots with Puny houses/trees/well, river and bridge in the south.
- **Gaps**: no fences/wall/gate, no market stall, crates, barrels, lamp posts or flower pots; plots look repetitive.

## Zone 2: hunting ground (`client/src/field-art.mjs`, world 960x540)
- **Mood**: lively meadow. Three grass variants (plain, flowers, tall grass), dirt patches, small cliffs, boulders and stones, wood fence,
  broken stone pillars, a wooden plank bridge over a river with shallow banks, bushes and round trees, a stump, an acorn pile, a campfire.
- **Layout**: a winding dirt road, a river crossing with the bridge, props scattered in clumps with open areas for monsters.
- **Today**: one grass tile with a road and river, round trees and a few stones/flowers.
- **Gaps**: no grass variation (flowers, tall grass), no dirt patches, stumps, acorn piles, campfire, pillars or fence pieces.

## Zone 3: boss dungeon (`client/src/raid-art.mjs`, arena ring)
- **Mood**: dark and heavy. Blue-grey stone brick, cracked slab floor, mossy accents, orange torch light as the only warm colour.
- **Layout**: octagonal arena with a decorated floor emblem in the centre, stone pillars around, a barred arch/gate on the boss side, wall
  torches and standing braziers, a red carpet from the player entrance to the arena, treasure chests along the wall.
- **Today**: brick floor with a rope ring and a few lantern posts.
- **Gaps**: no pillars, torches, arch/gate, carpet, chests, cracked-slab variation.

## Shared rules (match the existing art rules)
- 1px dark outline, flat shading from the upper left, no gradients or dithering, 12-16 colours per prop sheet.
- Collision and gameplay areas stay as they are (`shared/village.mjs`, `shared/field-terrain.mjs`, `shared/raid.mjs`); art is drawn over
  them, never the other way round.

## Proposed scope
| Step | Content | Effort | When |
|---|---|---|---|
| A | Boss dungeon: pillars, wall torches with flicker, arch/gate, red carpet, chests, cracked-slab variation | small-medium | first open |
| B | Hunting ground: flower and tall-grass patches, stumps, acorn pile, campfire, rocks | small-medium | first open |
| C | Village: fences and gate, market stall, crates/barrels, lamp posts, flower pots, signpost | medium | first open if time, else right after |
| D | Cliffs, autotile rules, wall corners, interior maps | large | after stabilisation |
