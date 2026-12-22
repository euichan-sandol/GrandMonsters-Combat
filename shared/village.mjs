// Village terrain + collision rules (world px). Stored positions are 0..100 percentages.
// Pure functions, no I/O: usable on server and client.

export const WORLD = Object.freeze({ width: 1280, height: 720 });
export const SPAWN = Object.freeze({ x: 640, y: 492 });

// Village layout GM-08 (32px tiles, 40x22.5 tiles): central plaza, village hall on its north-east edge, expedition arch to the north,
// smithy south-west, fenced farm south-east, a tree line along the south with the gate road (the only way out) in the middle.
export const HALL = Object.freeze({ x: 672, y: 128, w: 160, h: 128 });
export const PLAZA = Object.freeze({ x: 448, y: 256, w: 384, h: 192, cx: 640, cy: 352, rx: 192, ry: 96 }); // walkable ground (rendering / spawn logic), not an obstacle
export const WELL = Object.freeze({ x: 622, y: 338, w: 36, h: 30 });
// North arch: two wall blocks with the road passing between them (x 475..581).
export const ARCH_LEFT = Object.freeze({ x: 411, y: 24, w: 64, h: 124 });
export const ARCH_RIGHT = Object.freeze({ x: 581, y: 24, w: 64, h: 124 });
export const SMITHY = Object.freeze({ x: 128, y: 416, w: 96, h: 64 });
export const FORGE = Object.freeze({ x: 224, y: 420, w: 48, h: 60 });
// Farm fence (x 896..1184, y 416..608): thin walls with the gate gap at x 960..992 in the top fence.
export const FARM = Object.freeze({ x: 896, y: 416, w: 288, h: 192, gate: Object.freeze({ x: 960, w: 32 }) });
const FARM_WALLS = Object.freeze([
  Object.freeze({ x: 896, y: 416, w: 64, h: 10 }), Object.freeze({ x: 992, y: 416, w: 192, h: 10 }),
  Object.freeze({ x: 896, y: 416, w: 10, h: 192 }), Object.freeze({ x: 1174, y: 416, w: 10, h: 192 }),
  Object.freeze({ x: 896, y: 598, w: 288, h: 10 }),
]);

// South: a tree line y 615..700 spans the world; the gate road (x 606..674) is the only gap.
export const TREELINE = Object.freeze({ y: 615, h: 85 });
export const SOUTH_GATE = Object.freeze({ x: 606, w: 68, y: 615, h: 85 });

// Legacy names kept for the older code-drawn map (client/src/village-art.mjs, used only when the new tileset fails to load): no plots, no bell.
export const PLOTS = Object.freeze([]);
export const BELL = Object.freeze({ x: -100, y: -100, w: 0, h: 0 });
export const RIVER = TREELINE;
export const BRIDGE = SOUTH_GATE;

// South end: y >= 704 at the gate road is the exit area.
export const EXIT_Y = 704;

export const FOOT_RADIUS = 6;
export const MAX_STEP = 3;

const TREE_LEFT = Object.freeze({ x: 0, y: TREELINE.y, w: SOUTH_GATE.x, h: TREELINE.h });
const TREE_RIGHT = Object.freeze({
  x: SOUTH_GATE.x + SOUTH_GATE.w,
  y: TREELINE.y,
  w: WORLD.width - (SOUTH_GATE.x + SOUTH_GATE.w),
  h: TREELINE.h,
});

const OBSTACLES = Object.freeze([HALL, ARCH_LEFT, ARCH_RIGHT, WELL, SMITHY, FORGE, ...FARM_WALLS, TREE_LEFT, TREE_RIGHT]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Circle (foot) vs rect overlap. Touching (distance == radius) is allowed.
function hitsRect(x, y, r, rc) {
  const cx = clamp(x, rc.x, rc.x + rc.w);
  const cy = clamp(y, rc.y, rc.y + rc.h);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < r * r;
}

export function isWalkable(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const r = FOOT_RADIUS;
  if (x < r || y < r || x > WORLD.width - r || y > WORLD.height - r) return false;
  for (const o of OBSTACLES) if (hitsRect(x, y, r, o)) return false;
  return true;
}

// Moves by (dx,dy) in sub-steps of at most MAX_STEP px per axis, testing each axis
// separately so the character slides along walls and can never tunnel through them.
export function moveInVillage(x, y, dx, dy) {
  if (![x, y, dx, dy].every(Number.isFinite)) return { x, y, blocked: true };
  const lim = WORLD.width + WORLD.height;
  dx = clamp(dx, -lim, lim);
  dy = clamp(dy, -lim, lim);
  const longest = Math.max(Math.abs(dx), Math.abs(dy));
  if (longest === 0) return { x, y, blocked: false };
  const n = Math.ceil(longest / MAX_STEP);
  const sx = dx / n;
  const sy = dy / n;
  let blocked = false;
  for (let i = 0; i < n; i++) {
    if (sx !== 0) {
      if (isWalkable(x + sx, y)) x += sx;
      else blocked = true;
    }
    if (sy !== 0) {
      if (isWalkable(x, y + sy)) y += sy;
      else blocked = true;
    }
  }
  return { x, y, blocked };
}

export function nearExit(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return x >= SOUTH_GATE.x && x <= SOUTH_GATE.x + SOUTH_GATE.w && y >= EXIT_Y && y <= WORLD.height;
}

// stored (0..100 %) -> world px
export function toWorld({ x, y }) {
  return { x: (x / 100) * WORLD.width, y: (y / 100) * WORLD.height };
}

// world px -> stored (0..100 %)
export function toStored({ x, y }) {
  return { x: (x / WORLD.width) * 100, y: (y / WORLD.height) * 100 };
}
