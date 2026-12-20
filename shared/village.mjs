// Village terrain + collision rules (world px). Stored positions are 0..100 percentages.
// Pure functions, no I/O: usable on server and client.

export const WORLD = Object.freeze({ width: 1280, height: 720 });
export const SPAWN = Object.freeze({ x: 640, y: 492 });

export const HALL = Object.freeze({ x: 525, y: 140, w: 230, h: 145 });

const PLOT_XS = [80, 205, 330, 865, 990, 1115];
export const PLOTS = Object.freeze(PLOT_XS.map((x) => Object.freeze({ x, y: 235, w: 88, h: 78 })));

// Plaza is walkable ground (ellipse), kept for rendering/spawn logic. Not an obstacle.
export const PLAZA = Object.freeze({ cx: 640, cy: 395, rx: 150, ry: 100 });

export const WELL = Object.freeze({ x: 610, y: 366, w: 36, h: 42 });
export const BELL = Object.freeze({ x: 675, y: 351, w: 28, h: 32 });

// South river y 615..700 spans the world; the bridge (x 606..674) is the only gap.
export const RIVER = Object.freeze({ y: 615, h: 85 });
export const BRIDGE = Object.freeze({ x: 606, w: 68, y: 615, h: 85 });

// South end: y >= 704 at the bridge end is the exit area (guidance only in N1).
export const EXIT_Y = 704;

export const FOOT_RADIUS = 6;
export const MAX_STEP = 3;

const RIVER_LEFT = Object.freeze({ x: 0, y: RIVER.y, w: BRIDGE.x, h: RIVER.h });
const RIVER_RIGHT = Object.freeze({
  x: BRIDGE.x + BRIDGE.w,
  y: RIVER.y,
  w: WORLD.width - (BRIDGE.x + BRIDGE.w),
  h: RIVER.h,
});

const OBSTACLES = Object.freeze([HALL, ...PLOTS, WELL, BELL, RIVER_LEFT, RIVER_RIGHT]);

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
  return x >= BRIDGE.x && x <= BRIDGE.x + BRIDGE.w && y >= EXIT_Y && y <= WORLD.height;
}

// stored (0..100 %) -> world px
export function toWorld({ x, y }) {
  return { x: (x / 100) * WORLD.width, y: (y / 100) * WORLD.height };
}

// world px -> stored (0..100 %)
export function toStored({ x, y }) {
  return { x: (x / WORLD.width) * 100, y: (y / WORLD.height) * 100 };
}
