import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WORLD, SPAWN, HALL, PLOTS, WELL, BELL, BRIDGE,
  isWalkable, moveInVillage, nearExit, toWorld, toStored,
} from "../shared/village.mjs";

test("constants match the spec", () => {
  assert.deepEqual({ ...WORLD }, { width: 1280, height: 720 });
  assert.deepEqual({ ...SPAWN }, { x: 640, y: 492 });
  assert.deepEqual({ ...HALL }, { x: 525, y: 140, w: 230, h: 145 });
  assert.deepEqual(PLOTS.map((p) => p.x), [80, 205, 330, 865, 990, 1115]);
  for (const p of PLOTS) assert.ok(p.y === 235 && p.w === 88 && p.h === 78);
  assert.deepEqual({ ...WELL }, { x: 610, y: 366, w: 36, h: 42 });
  assert.deepEqual({ ...BELL }, { x: 675, y: 351, w: 28, h: 32 });
  assert.ok(BRIDGE.x === 606 && BRIDGE.x + BRIDGE.w === 674);
  assert.ok(isWalkable(SPAWN.x, SPAWN.y));
});

test("world boundary uses a 6px foot radius", () => {
  assert.ok(isWalkable(6, 300));
  assert.ok(!isWalkable(5.9, 300));
  assert.ok(isWalkable(1274, 300));
  assert.ok(!isWalkable(1274.1, 300));
  assert.ok(isWalkable(300, 6));
  assert.ok(!isWalkable(300, 5.9));
  assert.ok(isWalkable(640, 714));
  assert.ok(!isWalkable(640, 714.1));
  assert.ok(!isWalkable(NaN, 300));
  assert.ok(!isWalkable(300, Infinity));
});

test("buildings, well and bell block", () => {
  assert.ok(!isWalkable(640, 200)); // inside hall
  assert.ok(!isWalkable(640, 290)); // within 6px of hall bottom
  assert.ok(isWalkable(640, 291)); // exactly 6px away
  assert.ok(!isWalkable(120, 270)); // inside plot
  assert.ok(isWalkable(311, 270)); // gap between plots 205 and 330
  assert.ok(!isWalkable(628, 387)); // well
  assert.ok(!isWalkable(689, 367)); // bell
});

test("river blocks except on the bridge", () => {
  assert.ok(!isWalkable(300, 650));
  assert.ok(!isWalkable(1000, 650));
  assert.ok(isWalkable(640, 650));
  assert.ok(isWalkable(612, 650));
  assert.ok(!isWalkable(611, 650)); // too close to the left bank edge
  assert.ok(isWalkable(668, 650));
  assert.ok(!isWalkable(669, 650));
  assert.ok(isWalkable(300, 609));
  assert.ok(!isWalkable(300, 610));
  assert.ok(isWalkable(300, 706)); // south bank beyond the river is land
});

test("large moves cannot tunnel through walls", () => {
  // into the river from the north
  let r = moveInVillage(300, 500, 0, 5000);
  assert.ok(r.blocked && r.y <= 609 && r.y > 600, `y=${r.y}`);
  // into the hall from the west
  r = moveInVillage(400, 200, 5000, 0);
  assert.ok(r.blocked && r.x <= 519 && r.x > 500, `x=${r.x}`);
  // thin well, one huge step
  r = moveInVillage(560, 387, 200, 0);
  assert.ok(r.x <= 604, `x=${r.x}`);
  // out of the world
  r = moveInVillage(10, 10, -9999, -9999);
  assert.ok(r.x >= 6 && r.y >= 6);
});

test("bridge is passable and walls are slid along", () => {
  let r = moveInVillage(640, 600, 0, 200);
  assert.equal(r.x, 640);
  // crossed the river and stopped within one step (3px) of the south edge (y 714)
  assert.ok(r.blocked && r.y > 711 && r.y <= 714, `y=${r.y}`);
  r = moveInVillage(300, 605, 10, 10);
  assert.ok(r.blocked && r.y <= 609);
  assert.equal(r.x, 310); // x kept moving along the bank
  assert.deepEqual(moveInVillage(300, 300, 0, 0), { x: 300, y: 300, blocked: false });
  assert.equal(moveInVillage(300, 300, NaN, 1).blocked, true);
});

test("nearExit marks the south end of the bridge only", () => {
  assert.ok(nearExit(640, 708));
  assert.ok(nearExit(606, 704));
  assert.ok(!nearExit(640, 703));
  assert.ok(!nearExit(640, 650));
  assert.ok(!nearExit(300, 708));
});

test("stored percent <-> world px", () => {
  const w = toWorld({ x: 50, y: 50 });
  assert.deepEqual(w, { x: 640, y: 360 });
  const s = toStored(SPAWN);
  assert.equal(s.x, 50);
  assert.ok(Math.abs(s.y - (492 / 720) * 100) < 1e-9);
  const back = toWorld(s);
  assert.ok(Math.abs(back.x - 640) < 1e-9 && Math.abs(back.y - 492) < 1e-9);
});
