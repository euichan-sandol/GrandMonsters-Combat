import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WORLD, SPAWN, HALL, WELL, ARCH_LEFT, ARCH_RIGHT, SMITHY, FORGE, FARM, SOUTH_GATE, TREELINE,
  isWalkable, moveInVillage, nearExit, toWorld, toStored,
} from "../shared/village.mjs";

test("constants match the GM-08 layout", () => {
  assert.deepEqual({ ...WORLD }, { width: 1280, height: 720 });
  assert.deepEqual({ ...SPAWN }, { x: 640, y: 492 });
  assert.deepEqual({ ...HALL }, { x: 672, y: 128, w: 160, h: 128 });
  assert.deepEqual({ ...WELL }, { x: 622, y: 338, w: 36, h: 30 });
  assert.ok(ARCH_LEFT.x + ARCH_LEFT.w < ARCH_RIGHT.x, "the arch has an opening");
  assert.ok(SOUTH_GATE.x === 606 && SOUTH_GATE.x + SOUTH_GATE.w === 674);
  assert.ok(FARM.gate.x >= FARM.x && FARM.gate.x + FARM.gate.w <= FARM.x + FARM.w);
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

test("hall, arch walls, well, smithy, forge and farm fence block", () => {
  assert.ok(!isWalkable(750, 200)); // inside the hall
  assert.ok(!isWalkable(750, 261)); // within 6px of the hall bottom
  assert.ok(isWalkable(750, 262)); // exactly 6px away
  assert.ok(!isWalkable(440, 100)); // arch left wall
  assert.ok(!isWalkable(610, 100)); // arch right wall
  assert.ok(isWalkable(528, 100)); // the arch opening
  assert.ok(!isWalkable(640, 350)); // well
  assert.ok(!isWalkable(170, 450)); // smithy
  assert.ok(!isWalkable(245, 450)); // forge
  assert.ok(!isWalkable(1000, 421)); // farm fence, top
  assert.ok(isWalkable(976, 421)); // farm gate gap
  assert.ok(isWalkable(1040, 520)); // inside the farm
});

test("the tree line blocks except at the gate road", () => {
  assert.ok(!isWalkable(300, 650));
  assert.ok(!isWalkable(1000, 650));
  assert.ok(isWalkable(640, 650));
  assert.ok(isWalkable(612, 650));
  assert.ok(!isWalkable(611, 650)); // too close to the left side of the gate
  assert.ok(isWalkable(668, 650));
  assert.ok(!isWalkable(669, 650));
  assert.ok(isWalkable(300, TREELINE.y - 6));
  assert.ok(!isWalkable(300, TREELINE.y - 5));
  assert.ok(isWalkable(300, 706)); // beyond the tree line is land
});

test("large moves cannot tunnel through walls", () => {
  // into the tree line from the north
  let r = moveInVillage(300, 500, 0, 5000);
  assert.ok(r.blocked && r.y <= 609 && r.y > 600, `y=${r.y}`);
  // into the hall from the west
  r = moveInVillage(560, 200, 5000, 0);
  assert.ok(r.blocked && r.x <= 666 && r.x > 650, `x=${r.x}`);
  // thin well, one huge step
  r = moveInVillage(560, 353, 200, 0);
  assert.ok(r.x <= 616, `x=${r.x}`);
  // out of the world
  r = moveInVillage(10, 10, -9999, -9999);
  assert.ok(r.x >= 6 && r.y >= 6);
});

test("the gate road is passable and walls are slid along", () => {
  let r = moveInVillage(640, 600, 0, 200);
  assert.equal(r.x, 640);
  // crossed the tree line and stopped within one step (3px) of the south edge (y 714)
  assert.ok(r.blocked && r.y > 711 && r.y <= 714, `y=${r.y}`);
  r = moveInVillage(300, 605, 10, 10);
  assert.ok(r.blocked && r.y <= 609);
  assert.equal(r.x, 310); // x kept moving along the tree line
  assert.deepEqual(moveInVillage(300, 300, 0, 0), { x: 300, y: 300, blocked: false });
  assert.equal(moveInVillage(300, 300, NaN, 1).blocked, true);
});

test("nearExit marks the south end of the gate road only", () => {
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
