import test from "node:test";
import assert from "node:assert/strict";
import { recolorPixels, HAIR_COLORS, hairFor } from "../client/src/hair-layer.mjs";
import { HAIRS } from "../shared/look.mjs";
test("recolor keeps outline and transparency, maps lightness onto the target ramp, brown is untouched", () => {
  const px = () => new Uint8ClampedArray([0, 0, 0, 255, 150, 100, 70, 255, 90, 60, 40, 255, 10, 10, 10, 0]);
  assert.deepEqual([...recolorPixels(px(), HAIR_COLORS.brown)], [...px()]);
  const out = recolorPixels(px(), HAIR_COLORS.blond);
  assert.deepEqual([...out.slice(0, 4)], [0, 0, 0, 255]); assert.deepEqual([...out.slice(12)], [10, 10, 10, 0]);
  assert.ok(out[4] > 170 && out[5] > 130, "light brown becomes light blond");
  assert.ok(out[8] < 190 && out[8] >= 104, "dark brown stays in the dark half of the ramp");
});
test("a missing or unknown style falls back deterministically to one of the styles", () => {
  assert.ok(HAIRS.includes(hairFor("", "abc"))); assert.equal(hairFor("bob", "x"), "bob"); assert.equal(hairFor("", "abc"), hairFor("nope", "abc"));
});
