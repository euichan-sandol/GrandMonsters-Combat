import test from "node:test";
import assert from "node:assert/strict";
import { forestPose, kindOfSpawn, sporeAt, FRAME } from "../client/src/forest-mobs.mjs";
import { MOB_SPAWNS, MOB_KIND_OF } from "../shared/field.mjs";
test("every spawn point shows a known monster kind, three of them new", () => {
  assert.equal(MOB_KIND_OF.length, MOB_SPAWNS.length);
  for (let i = 0; i < MOB_SPAWNS.length; i++) assert.ok(["slime", "goblin", "mushroom", "acorn"].includes(kindOfSpawn(i)));
  assert.ok(new Set(MOB_KIND_OF).size >= 4);
});
test("poses are whole pixels, bounded around the spawn, and attack only when a player is in strike range", () => {
  for (const kind of ["slime", "goblin", "mushroom"]) for (let t = 0; t < 20000; t += 137) {
    const p = forestPose(kind, "m1", t, null);
    assert.ok(Number.isInteger(p.ox) && Number.isInteger(p.oy) && Math.abs(p.ox) <= 20 && Math.abs(p.oy) <= 12, kind);
    assert.notEqual(p.frame, FRAME.attack);
  }
  let attacked = false;
  for (let t = 0; t < 4000; t += 50) if (forestPose("goblin", "m1", t, { dx: 20, dy: 0, dist: 20 }).frame === FRAME.attack) attacked = true;
  assert.ok(attacked);
  assert.equal(forestPose("slime", "m1", 100, null, 50).frame, FRAME.hit);
});
test("the spore flies toward the player and only after the wind-up", () => {
  assert.equal(sporeAt(50, { dx: 100, dy: 0, dist: 100 }), null);
  const a = sporeAt(300, { dx: 100, dy: 0, dist: 100 }), b = sporeAt(600, { dx: 100, dy: 0, dist: 100 });
  assert.ok(b.x > a.x && a.x > 0);
});
