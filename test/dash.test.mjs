import test from "node:test";
import assert from "node:assert/strict";
import { DASH, dashKindForStyle, dashDirection, walkUntilBlocked, startDash } from "../shared/dash.mjs";
const wallAt = (wx) => (x, y, dx, dy) => ({ x: Math.min(x + dx, wx), y: y + dy });
test("each class style has its own movement skill", () => {
  assert.deepEqual(["sword", "bow", "staff"].map(dashKindForStyle), ["sprint", "roll", "blink"]);
  assert.equal(DASH.sprint.speedMul, 1.9); assert.equal(DASH.blink.distance, 112);
});
test("direction comes from the request, else from the facing", () => {
  assert.deepEqual(dashDirection(0, 0, -1), [-1, 0]); assert.deepEqual(dashDirection(0, 0, 2), [0, -1]);
  const [x, y] = dashDirection(1, 1, 3); assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-9);
  assert.deepEqual(dashDirection(9, 9, 1), [1, 0], "out-of-range input falls back to the facing");
});
test("a blink stops in front of a wall instead of passing it", () => {
  const free = walkUntilBlocked(0, 0, 1, 0, 112, (x, y, dx, dy) => ({ x: x + dx, y: y + dy }));
  assert.equal(free.x, 112);
  const blocked = walkUntilBlocked(0, 0, 1, 0, 112, wallAt(50));
  assert.ok(blocked.x <= 50 && blocked.x >= 40, String(blocked.x));
});
test("the server-side start checks the cooldown and sets the boost", () => {
  const st = {}; const move = (x, y, dx, dy) => ({ x: x + dx, y: y + dy });
  const a = startDash(st, "blink", 1000, [1, 0], { x: 0, y: 0 }, move); assert.ok(a.ok); assert.equal(a.to.x, 112);
  const b = startDash(st, "blink", 2000, [1, 0], { x: 0, y: 0 }, move); assert.equal(b.ok, false); assert.equal(b.reason, "cooldown"); assert.equal(b.remainingMs, 3000);
  assert.ok(startDash(st, "blink", 5000, [1, 0], { x: 0, y: 0 }, move).ok);
  const r = startDash({}, "roll", 0, [0, 1], { x: 0, y: 0 }, move); assert.ok(r.boost.vy > 0); assert.equal(r.boost.vx, 0);
  const s = {}; startDash(s, "roll", 100, [1, 0], { x: 0, y: 0 }, move); assert.equal(s.invulnUntil, 450);
  assert.equal(startDash({}, "sprint", 0, [1, 0], { x: 0, y: 0 }, move).boost.mul, 1.9);
});
