import assert from "node:assert/strict";
import test from "node:test";
import { openCharacterStore } from "../server/db/characters.mjs";
import { cleanLook } from "../shared/look.mjs";

test("hair and class style chosen at creation are stored; bad values are dropped", () => {
  const store = openCharacterStore(":memory:");
  const a = store.create("LookA", 0, { hair: "ponytail", style: "staff" });
  assert.deepEqual(store.lookOf(a.id), { hair: "ponytail", style: "staff" });
  const b = store.create("LookB", 0, { hair: "mohawk", style: 5 });
  assert.deepEqual(store.lookOf(b.id), { hair: "", style: "" });
  const c = store.create("LookC", 0);
  assert.deepEqual(store.lookOf(c.id), { hair: "", style: "" });
  assert.deepEqual(store.saveLook(c.id, { hair: "bob", style: "bow" }), { hair: "bob", style: "bow" });
  assert.deepEqual(store.lookOf(c.id), { hair: "bob", style: "bow" });
  assert.deepEqual(store.lookOf("nobody"), { hair: "", style: "" });
  assert.deepEqual(cleanLook(null), { hair: "", style: "" });
  store.close();
});
