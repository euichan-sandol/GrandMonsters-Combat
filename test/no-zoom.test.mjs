import assert from "node:assert/strict";
import { test } from "node:test";
import { isDoubleTap, installNoZoom } from "../client/src/no-zoom.mjs";

test("a second tap within 350 ms is a double tap, a slow or first tap is not", () => {
  assert.equal(isDoubleTap(0, 1000), false);
  assert.equal(isDoubleTap(1000, 1200), true);
  assert.equal(isDoubleTap(1000, 1400), false);
});

test("gesture events and multi-touch are cancelled, text fields keep their taps", () => {
  const handlers = {}; const target = { addEventListener: (t, fn) => { handlers[t] = fn; } };
  installNoZoom(target);
  const ev = (extra = {}) => ({ prevented: false, cancelable: true, touches: [], target: { closest: () => null }, preventDefault() { this.prevented = true; }, ...extra });
  for (const t of ["gesturestart", "gesturechange", "gestureend"]) { const e = ev(); handlers[t](e); assert.equal(e.prevented, true, t); }
  const pinch = ev({ touches: [1, 2] }); handlers.touchstart(pinch); assert.equal(pinch.prevented, true);
  const one = ev({ touches: [1] }); handlers.touchstart(one); assert.equal(one.prevented, false);
  const a = ev(), b = ev(); handlers.touchend(a); handlers.touchend(b);
  assert.equal(a.prevented, false); assert.equal(b.prevented, true, "rapid second tap");
  const input = ev({ target: { closest: () => ({}) } }); handlers.touchend(input); handlers.touchend(input); assert.equal(input.prevented, false, "fields and buttons keep rapid taps");
});
