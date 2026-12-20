import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  FIELD, FIELD_SPAWN, MOB_SPAWNS, FIELD_HP, FIELD_RESPAWN_MS,
  fieldIsWalkable, moveInFieldWorld, fieldToStored, fieldFromStored, nearFieldExit,
} from "../shared/field.mjs";
import { isBlocked, isWater, waterCenter, TREES } from "../shared/field-terrain.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { RADIUS_DEFAULT } from "../server/field-simulation.mjs";

test("constants match the contract", () => {
  assert.deepEqual({ ...FIELD }, { width: 960, height: 540 });
  assert.deepEqual({ ...FIELD_SPAWN }, { x: 728, y: 24 });
  assert.equal(FIELD_HP, 30);
  assert.equal(FIELD_RESPAWN_MS, 4000);
  assert.deepEqual(
    MOB_SPAWNS.map((m) => [m.x, m.y]),
    [[700, 76], [600, 170], [500, 280], [700, 380], [380, 440]],
  ); // legacy (350,38),(300,85),(250,140),(350,190),(190,220) x2
  assert.ok(fieldIsWalkable(FIELD_SPAWN.x, FIELD_SPAWN.y));
  assert.ok(nearFieldExit(FIELD_SPAWN.x, FIELD_SPAWN.y), "the spawn is inside the exit area");
  const first = MOB_SPAWNS[0];
  assert.ok(Math.hypot(first.x - FIELD_SPAWN.x, first.y - FIELD_SPAWN.y) <= RADIUS_DEFAULT, "the first acorn is inside the default hunt radius from the spawn");
});

test("stored <-> world round trip", () => {
  const pts = [FIELD_SPAWN, ...MOB_SPAWNS, { x: 4, y: 4 }, { x: 956, y: 536 }, { x: 480, y: 270 }];
  for (const p of pts) {
    const s = fieldToStored(p);
    assert.ok(s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100);
    const back = fieldFromStored(s);
    assert.ok(Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.y - p.y) < 1e-9, JSON.stringify(p));
  }
  assert.deepEqual(fieldToStored({ x: 480, y: 270 }), { x: 50, y: 50 });
  assert.deepEqual(fieldFromStored({ x: 100, y: 100 }), { x: 960, y: 540 });
});

test("all 5 mob spawns are valid ground, inside the field, and apart", () => {
  assert.equal(MOB_SPAWNS.length, 5);
  for (const m of MOB_SPAWNS) {
    assert.ok(m.x > 0 && m.x < FIELD.width && m.y > 0 && m.y < FIELD.height);
    assert.ok(fieldIsWalkable(m.x, m.y), `walkable ${m.x},${m.y}`);
    assert.equal(isBlocked(m.x / 2, m.y / 2), false, "also free in the legacy terrain");
  }
  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      assert.ok(Math.hypot(MOB_SPAWNS[i].x - MOB_SPAWNS[j].x, MOB_SPAWNS[i].y - MOB_SPAWNS[j].y) > 60);
    }
  }
});

test("water, trees and world edges block (4px foot radius)", () => {
  const wy = 60; // legacy y
  const wx = waterCenter(wy);
  assert.ok(isWater(wx, wy));
  assert.ok(!fieldIsWalkable(wx * 2, wy * 2), "river centre");

  const [tx, ty] = TREES[0]; // legacy (90,40) -> world (180,80), ellipse rx 10 / ry 6
  assert.ok(!fieldIsWalkable(tx * 2, ty * 2), "tree trunk");
  assert.equal(isBlocked((tx * 2 + 12) / 2, ty), false, "centre just outside the ellipse is free in legacy terms");
  assert.ok(!fieldIsWalkable(tx * 2 + 12, ty * 2), "...but the 4px foot still touches the tree");
  assert.ok(fieldIsWalkable(tx * 2 + 15, ty * 2), "5px clear of the tree is fine");

  assert.ok(!fieldIsWalkable(3.9, 300));
  assert.ok(!fieldIsWalkable(FIELD.width - 3.9, 300));
  assert.ok(!fieldIsWalkable(500, 3.9));
  assert.ok(!fieldIsWalkable(500, FIELD.height - 3.9));
  assert.ok(!fieldIsWalkable(NaN, 10));
});

test("big moves slide and never tunnel", () => {
  // west into the river from the meadow
  let r = moveInFieldWorld(400, 100, -2000, 0);
  assert.ok(fieldIsWalkable(r.x, r.y));
  assert.ok(r.x < 400 && r.x > 90, `stopped at the bank, x=${r.x}`);
  assert.ok(!fieldIsWalkable(r.x - 3, r.y), "the next step west is water");

  // east into a tree
  r = moveInFieldWorld(150, 80, 100, 0);
  assert.ok(r.x < 180 && fieldIsWalkable(r.x, r.y), `stopped before the tree, x=${r.x}`);

  // diagonal into the river keeps sliding along the bank
  r = moveInFieldWorld(400, 100, -2000, 300);
  assert.ok(fieldIsWalkable(r.x, r.y));
  assert.ok(r.y > 100, "y kept moving along the bank");

  // out of the world
  r = moveInFieldWorld(500, 300, 99999, 99999);
  assert.ok(r.x <= FIELD.width - 4 && r.y <= FIELD.height - 4);
  r = moveInFieldWorld(500, 300, -99999, -99999);
  assert.ok(r.x >= 4 && r.y >= 4);

  assert.deepEqual(moveInFieldWorld(500, 300, 0, 0), { x: 500, y: 300 });
  assert.deepEqual(moveInFieldWorld(500, 300, NaN, 1), { x: 500, y: 300 });
});

test("entrance region", () => {
  assert.ok(nearFieldExit(FIELD_SPAWN.x, FIELD_SPAWN.y));
  assert.ok(nearFieldExit(706, 24) && nearFieldExit(754, 24) && nearFieldExit(730, 4));
  assert.ok(!nearFieldExit(705.9, 10) && !nearFieldExit(754.1, 10) && !nearFieldExit(730, 24.1));
  assert.ok(!nearFieldExit(730, 300) && !nearFieldExit(NaN, 10));
});

test("legacy pickup range (45 logical px) equals 90 world px in the 2x field", () => {
  const db = new DatabaseSync(":memory:");
  const rewards = createRewards(db);
  const mob = MOB_SPAWNS[0];
  const drop = fieldToStored(mob);
  rewards.recordKill({ killId: "k1", characterId: "c1", name: "Tester", x: drop.x, y: drop.y });
  const far = fieldToStored({ x: mob.x + 110, y: mob.y });
  assert.deepEqual(rewards.pickup({ dropId: "k1", characterId: "c1", x: far.x, y: far.y }), { ok: false, reason: "far" });
  const near = fieldToStored({ x: mob.x + 80, y: mob.y });
  assert.deepEqual(rewards.pickup({ dropId: "k1", characterId: "c1", x: near.x, y: near.y }), { ok: true });
  assert.equal(rewards.progress("c1").shards, 1);
  db.close();
});
