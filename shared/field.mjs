// Meadow ("acorn field") in WORLD px: 960x540, exactly 2x the legacy 480x270 terrain logic.
// Terrain data/collision live in shared/field-terrain.mjs (legacy copy, logical 480x270 px);
// this file converts between the two. Stored positions are 0..100 percentages, as in the village.
import { isBlocked } from "./field-terrain.mjs";

export const FIELD = Object.freeze({ width: 960, height: 540 });
export const FIELD_SCALE = 2; // world px per legacy logical px
export const FIELD_SPAWN = Object.freeze({ x: 728, y: 24 });
export const FIELD_HP = 30;
export const FIELD_RESPAWN_MS = 4000;
export const FIELD_FOOT_RADIUS = 4;
export const FIELD_MAX_STEP = 3;

// legacy logical coordinates x2 => world coordinates
export const MOB_SPAWNS = Object.freeze(
  [[350, 38], [300, 85], [250, 140], [350, 190], [190, 220]].map(([x, y]) => Object.freeze({ x: x * FIELD_SCALE, y: y * FIELD_SCALE })),
);

// What each spawn point shows (cosmetic, the server rules are the same for all): the acorn keeps two, three new forest monsters share the rest.
export const MOB_KIND_OF = Object.freeze(["slime", "acorn", "goblin", "mushroom", "acorn"]);

// foot probes: centre + 8 points on the foot circle
const R = FIELD_FOOT_RADIUS;
const D = R * Math.SQRT1_2;
const PROBES = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R], [D, D], [D, -D], [-D, D], [-D, -D]];

const inBounds = (x, y) => x >= R && y >= R && x <= FIELD.width - R && y <= FIELD.height - R;

export function fieldIsWalkable(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!inBounds(x, y)) return false;
  for (const [ox, oy] of PROBES) if (isBlocked((x + ox) / FIELD_SCALE, (y + oy) / FIELD_SCALE)) return false;
  return true;
}

// Moves by (dx,dy) in steps of at most FIELD_MAX_STEP px per axis, testing each axis separately
// (slides along water/trees, never tunnels). A character that is already inside a blocked spot may
// still move out of it, but never out of the world.
export function moveInFieldWorld(x, y, dx, dy) {
  if (![x, y, dx, dy].every(Number.isFinite)) return { x, y };
  const lim = FIELD.width + FIELD.height;
  dx = Math.max(-lim, Math.min(lim, dx));
  dy = Math.max(-lim, Math.min(lim, dy));
  const longest = Math.max(Math.abs(dx), Math.abs(dy));
  if (longest === 0) return { x, y };
  const n = Math.ceil(longest / FIELD_MAX_STEP);
  const sx = dx / n;
  const sy = dy / n;
  for (let i = 0; i < n; i++) {
    if (sx !== 0) {
      const nx = x + sx;
      if (inBounds(nx, y) && (fieldIsWalkable(nx, y) || !fieldIsWalkable(x, y))) x = nx;
    }
    if (sy !== 0) {
      const ny = y + sy;
      if (inBounds(x, ny) && (fieldIsWalkable(x, ny) || !fieldIsWalkable(x, y))) y = ny;
    }
  }
  return { x, y };
}

// world px -> stored 0..100 %
export function fieldToStored({ x, y }) {
  return { x: (x / FIELD.width) * 100, y: (y / FIELD.height) * 100 };
}

// stored 0..100 % -> world px
export function fieldFromStored({ x, y }) {
  return { x: (x / 100) * FIELD.width, y: (y / 100) * FIELD.height };
}

// the field entrance at the top of the road (guides back to the village)
export function nearFieldExit(x, y) {
  return Number.isFinite(x) && Number.isFinite(y) && x >= 706 && x <= 754 && y <= 24;
}
