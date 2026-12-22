import test from "node:test";
import assert from "node:assert/strict";
import { TRACKS, setBgmZone, bgmState } from "../client/src/bgm.mjs";

test("bgm: three zone tracks with valid notes, tempo order village < field < raid, silent before unlock", () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  assert.deepEqual(Object.keys(TRACKS).sort(), ["field", "raid", "village"]);
  for (const [zone, t] of Object.entries(TRACKS)) {
    for (const n of [...t.lead16, ...t.bass16]) assert.ok(n === null || /^[A-G]#?\d$/.test(n), `${zone}: bad note ${n}`);
    assert.ok(t.lead16.length >= 32 && t.bass16.length >= 32, zone);
  }
  assert.ok(TRACKS.village.bpm < TRACKS.field.bpm && TRACKS.field.bpm < TRACKS.raid.bpm);
  setBgmZone("field"); assert.equal(bgmState().wanted, "field"); assert.equal(bgmState().playing, false);
  setBgmZone("nowhere"); assert.equal(bgmState().wanted, "village");
});
