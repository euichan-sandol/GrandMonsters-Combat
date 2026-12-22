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
import { outfitFor } from "../shared/look.mjs";
import { CATALOG, JOB_STAT_KEYS } from "../server/rules/equipment.mjs";
test("outfit follows the worn item, then the class style; class items carry only their own class stats", () => {
  assert.equal(outfitFor("mage-robe", "sword"), "mage"); assert.equal(outfitFor("", "bow"), "archer"); assert.equal(outfitFor("", ""), "swordsman");
  for (const [id, job] of [["leather-armor", "swordsman"], ["archer-tunic", "archer"], ["mage-robe", "mage"]]) assert.deepEqual(Object.keys(CATALOG[id].stats), JOB_STAT_KEYS[job]);
  assert.equal(CATALOG["leather-armor"].hp, 26); assert.equal(CATALOG["leather-armor"].attack, 2); assert.equal(CATALOG["mage-robe"].hp, 0);
});
import { weaponLayerFor } from "../shared/look.mjs";
test("weapon layer follows a class weapon, then the style; class weapons carry their own stats", () => {
  assert.equal(weaponLayerFor("class-bow", "sword"), "bow"); assert.equal(weaponLayerFor("training-weapon", "staff"), "staff"); assert.equal(weaponLayerFor("", ""), "sword");
  assert.deepEqual(CATALOG["class-sword"].stats, { str: 5, atk: 8 }); assert.equal(CATALOG["class-sword"].attack, 13);
  assert.deepEqual(CATALOG["class-bow"].stats, { dex: 5, crit: 4, atk: 6 }); assert.deepEqual(CATALOG["class-staff"].stats, { int: 5, mp: 20, matk: 7 });
});
