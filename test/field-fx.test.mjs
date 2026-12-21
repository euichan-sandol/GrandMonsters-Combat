import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FX, ATTACK_MS, attackPhase, attackOffset, stoppedTime, hitStopActive, flashAmount,
  knockbackOffset, floatText, deathBlink, dropBounce,
} from "../client/src/field-fx.mjs";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("constants follow the card", () => {
  assert.deepEqual(
    [FX.windupMs, FX.windupBackPx, FX.strikeMs, FX.recoverMs, FX.flashMs, FX.hitStopMs, FX.knockbackPx, FX.knockbackMs, FX.floatPx, FX.floatMs, FX.deathMs, FX.dropBouncePx, FX.dropBounceMs],
    [80, 3, 50, 120, 60, 50, 3, 80, 10, 500, 300, 6, 250],
  );
  assert.equal(ATTACK_MS, 250);
  assert.ok(Object.isFrozen(FX));
});

test("attack: leans back 3px in 80ms, strikes 8px in 50ms, recovers over 120ms", () => {
  assert.deepEqual([0, 79.9, 80, 129.9, 130, 249.9, 250, 1000].map(attackPhase), ["windup", "windup", "strike", "strike", "recover", "recover", "done", "done"]);
  assert.equal(attackPhase(-1), "none");
  assert.equal(attackPhase(NaN), "none");
  near(attackOffset(0), 0);
  near(attackOffset(40), -1.5);
  near(attackOffset(80), -3, 1e-9); // the deepest point of the lean is exactly 1px
  near(attackOffset(105), 2.5); // halfway through the strike (-1 -> +2)
  near(attackOffset(130), 8);
  near(attackOffset(190), 4); // half of the recovery
  near(attackOffset(250), 0);
  near(attackOffset(5000), 0);
  assert.equal(attackOffset(-5), 0);
  for (let t = 0; t <= 250; t += 1) assert.ok(attackOffset(t) >= -3 - 1e-9 && attackOffset(t) <= 8 + 1e-9, `t=${t}`);
});

test("hit stop freezes the clock for 50ms only", () => {
  assert.equal(stoppedTime(70, 80), 70);
  assert.equal(stoppedTime(80, 80), 80);
  assert.equal(stoppedTime(100, 80), 80);
  assert.equal(stoppedTime(129.9, 80), 80);
  assert.equal(stoppedTime(130, 80), 80);
  assert.equal(stoppedTime(180, 80), 130);
  assert.equal(stoppedTime(NaN, 80), 0);
  // the attacker's pose does not move while frozen, and resumes where it stopped
  assert.equal(attackOffset(stoppedTime(90, 80)), attackOffset(stoppedTime(120, 80)));
  near(attackOffset(stoppedTime(130 + 25, 80)), attackOffset(105));
  assert.deepEqual([0, 49.9, 50, 1000, -1].map(hitStopActive), [true, true, false, false, false]);
});

test("white flash lasts 60ms", () => {
  assert.deepEqual([0, 59.9, 60, 500, -1, NaN].map(flashAmount), [1, 1, 0, 0, 0, 0]);
});

test("knockback: 3px away, decelerating over 80ms after the stop, then settles", () => {
  assert.equal(knockbackOffset(0), 0);
  assert.equal(knockbackOffset(50), 0); // still in the hit stop
  const peak = knockbackOffset(50 + 80);
  near(peak, 3);
  const first = knockbackOffset(50 + 20) - knockbackOffset(50);
  const last = knockbackOffset(50 + 80) - knockbackOffset(50 + 60);
  assert.ok(first > last, "the push decelerates (large steps first)");
  let prev = 0;
  for (let k = 0; k <= 80; k += 4) {
    const v = knockbackOffset(50 + k);
    assert.ok(v >= prev - 1e-12 && v <= 3 + 1e-12, `monotone out, k=${k}`);
    prev = v;
  }
  near(knockbackOffset(50 + 120), 1.5);
  near(knockbackOffset(50 + 160), 0);
  assert.equal(knockbackOffset(5000), 0);
  assert.equal(knockbackOffset(-1), 0);
});

test("damage number: up 10px and fades over 500ms", () => {
  assert.deepEqual(floatText(0), { dy: -0, alpha: 1, done: false });
  near(floatText(250).dy, -5);
  near(floatText(250).alpha, 0.5);
  near(floatText(499).dy, -10 * (499 / 500));
  assert.equal(floatText(499).done, false);
  assert.deepEqual(floatText(500), { dy: -10, alpha: 0, done: true });
  assert.equal(floatText(900).dy, -10);
  assert.equal(floatText(900).done, true);
});

test("defeat: blinks three times in 300ms, then gone", () => {
  const seen = [];
  for (let t = 0; t < 300; t += 50) seen.push(deathBlink(t).visible);
  assert.deepEqual(seen, [true, false, true, false, true, false]);
  assert.equal(seen.filter((v, i) => v && !seen[i - 1]).length, 3, "three separate blinks");
  assert.equal(deathBlink(49.9).visible, true);
  assert.equal(deathBlink(50).visible, false);
  assert.equal(deathBlink(299.9).done, false);
  assert.deepEqual(deathBlink(300), { visible: false, done: true });
  assert.deepEqual(deathBlink(NaN), { visible: true, done: false });
});

test("drop hop: a 6px arc in 250ms, flat before and after", () => {
  near(dropBounce(0), 0);
  near(dropBounce(125), -6);
  near(dropBounce(62.5), -6 * Math.SQRT1_2, 1e-9);
  assert.equal(dropBounce(250), 0);
  assert.equal(dropBounce(999), 0);
  assert.equal(dropBounce(-1), 0);
  for (let t = 0; t < 250; t += 5) assert.ok(dropBounce(t) <= 0 && dropBounce(t) >= -6 - 1e-12);
});
