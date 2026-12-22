import assert from "node:assert/strict";
import test from "node:test";
import { lookFor, lookKey, poseOf, hashString, HAIRS } from "../client/src/human-modular.mjs";

test("a look is stable per player and follows job and helmet", () => {
  const a = lookFor({ id: "p-1", job: "warrior", helm: "iron-helm" });
  assert.deepEqual(a, lookFor({ id: "p-1", job: "warrior", helm: "iron-helm" }));
  assert.ok(HAIRS.includes(a.hair)); assert.equal(a.outfit, "sword"); assert.equal(a.helm, true);
  assert.equal(lookFor({ id: "p-1", job: "mage", helm: "" }).outfit, "staff");
  assert.equal(lookFor({ id: "p-1", job: "adventurer", helm: "" }).helm, false);
  assert.notEqual(lookKey(a), lookKey({ ...a, helm: false }));
  assert.equal(new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => lookFor({ id, job: "x", helm: "" }).hair)).size > 1, true);
  assert.equal(hashString("same"), hashString("same"));
});

test("poses: walk alternates the legs, attack lunges forward, down lies on the ground", () => {
  assert.notDeepEqual(poseOf("walk", 0, "south").legA, poseOf("walk", 2, "south").legA);
  assert.deepEqual(poseOf("walk", 0, "east").legA, [-2, 0]); assert.deepEqual(poseOf("walk", 2, "east").legA, [2, 0]);
  assert.equal(poseOf("attack", 1, "south").dy, 3); assert.equal(poseOf("attack", 1, "north").dy, -3); assert.equal(poseOf("attack", 1, "east").dx, 3);
  assert.equal(poseOf("hit", 0, "east").dx, -2);
  assert.equal(poseOf("down", 1, "west").lie, 90);
});
