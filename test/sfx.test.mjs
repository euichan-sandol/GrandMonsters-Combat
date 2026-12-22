import test from "node:test";
import assert from "node:assert/strict";
import { play, setMuted, isMuted, unlock, SOUND_NAMES } from "../client/src/sfx.mjs";

test("sfx: silent no-ops without an AudioContext, mute state toggles, every sound is defined", () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  unlock(); // no AudioContext in node: must not throw
  for (const name of SOUND_NAMES) play(name);
  setMuted(true); assert.equal(isMuted(), true);
  setMuted(false); assert.equal(isMuted(), false);
  assert.deepEqual(SOUND_NAMES.sort(), ["attack", "click", "heal", "hurt", "kill", "levelup", "smash", "ultimate", "warn"]);
  assert.ok(globalThis.matchMedia === undefined, "node test must not need a browser");
});
