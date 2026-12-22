import assert from "node:assert/strict";
import test from "node:test";
import { lookFor, lookKey, poseOf, hashString, HAIRS, dir8Of, frameIndexFor, DIRS8 } from "../client/src/human-modular.mjs";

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
  assert.deepEqual(poseOf("walk", 0, "east").legA, [2, 0]); assert.deepEqual(poseOf("walk", 2, "east").legA, [-2, 0]); assert.deepEqual(poseOf("walk", 0, "east").armA, [-2, 0]);
  assert.equal(poseOf("walk", 1, "south").lift, -1); assert.equal(poseOf("idle", 1, "south").lift, -1); assert.equal(poseOf("idle", 0, "south").lift, 0);
  assert.equal(poseOf("attack", 1, "south").dy, 2); assert.equal(poseOf("attack", 1, "north").dy, -2); assert.equal(poseOf("attack", 1, "east").dx, 2); assert.equal(poseOf("attack", 1, "east").slash, 2);
  assert.ok(poseOf("dodge", 1, "east").tilt > 0 && poseOf("dodge", 1, "west").tilt > 0);
  assert.equal(poseOf("hit", 0, "east").dx, -2);
  assert.equal(poseOf("down", 1, "west").lie, 90);
});

test("eight facings: diagonal movement picks a diagonal, a stop keeps it while the facing agrees", () => {
  assert.equal(dir8Of({ x: 1, y: 1 }, "east", null, true), "southeast");
  assert.equal(dir8Of({ x: -1, y: -1 }, "north", null, true), "northwest");
  assert.equal(dir8Of({ x: 1, y: 0.1 }, "east", null, true), "east");
  assert.equal(dir8Of({ x: 0, y: 0 }, "south", "southeast", false), "southeast");
  assert.equal(dir8Of({ x: 0, y: 0 }, "west", "southeast", false), "west");
  assert.deepEqual(DIRS8.slice(0, 4), ["east", "west", "north", "south"]);
  assert.equal(frameIndexFor("east", { action: "idle", offset: 1 }), 1);
  assert.equal(frameIndexFor("south", { action: "walk", offset: 2 }), (3 * 6 + 1) * 8 + 2);
  assert.equal(frameIndexFor("southeast", { action: "idle", offset: 0 }), 4 * 6 * 8);
});

test("a hair and a style chosen at creation win over the derived look", () => {
  assert.deepEqual(lookFor({ id: "x", job: "mage", helm: "", hair: "bob", style: "bow" }), { hair: "bob", outfit: "bow", helm: false });
  assert.equal(lookFor({ id: "x", job: "mage", helm: "", hair: "nope", style: "" }).outfit, "staff");
});
