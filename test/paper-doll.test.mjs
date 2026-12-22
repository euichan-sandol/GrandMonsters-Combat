import test from "node:test";
import assert from "node:assert/strict";
import { drawGearLayers, armorLook, helmLook } from "../client/src/paper-doll.mjs";

const recorder = () => { const calls = []; return { calls, clear() { calls.length = 0; return this; }, fillStyle(c) { this.c = c; return this; }, fillRect(x, y, w, h) { calls.push([x, y, w, h, this.c]); return this; } }; };
const bounds = { top: 8, H: 56, F: 64, head: [16, 47], torso: [20, 43] };

test("paper doll: nothing is drawn without gear, known items get looks, unknown ones a gray fallback", () => {
  const g = recorder(); drawGearLayers(g, bounds, { flipX: false, ox: 0, oy: 0, armor: null, helm: null });
  assert.equal(g.calls.length, 0);
  assert.equal(armorLook(""), null); assert.equal(helmLook(""), null);
  assert.equal(armorLook("chain-mail").kind, "chain"); assert.equal(helmLook("kkureutan-crown").kind, "crown");
  assert.equal(armorLook("mystery-armor").base, 0x8d8d99); assert.equal(helmLook("mystery-hat").kind, "helm");
});

test("paper doll: layers sit on the head and torso of the current frame and mirror together when flipped", () => {
  const draw = (flipX) => { const g = recorder(); drawGearLayers(g, bounds, { flipX, ox: 100, oy: 200, armor: armorLook("chain-mail"), helm: helmLook("iron-helm") }); return g.calls; };
  const a = draw(false), m = draw(true);
  assert.ok(a.length > 5 && a.length === m.length);
  for (const [x, y, w, h] of a) { assert.ok(y >= 200 + bounds.top - 5 && y + h <= 200 + 64, "stays inside the figure's rows"); assert.ok(w > 0 && h > 0); }
  const span = (calls) => [Math.min(...calls.map(c => c[0])), Math.max(...calls.map(c => c[0] + c[2]))];
  const [l, r] = span(a), [ml, mr] = span(m);
  assert.ok(Math.abs((l - 100) + (mr - 100) - 64) <= 3, "left edge mirrors to the right edge within the outline");
});

import { partPlacement, armorPartOf, helmPartOf } from "../client/src/paper-doll.mjs";
const size = (n) => ({ helm_front: [26, 28], helm_side: [28, 29], helm_back: [26, 28], mail_front: [30, 24], mail_side: [20, 26], mail_back: [30, 24] })[n];
test("part placement: view follows the facing, side parts flip toward the face, parts centre on this frame's head and torso", () => {
  const b = { top: 8, H: 56, F: 64, head: [16, 47], torso: [20, 43] };
  assert.equal(armorPartOf("chain-mail"), "mail"); assert.equal(helmPartOf("iron-helm"), "helm"); assert.equal(helmPartOf("leather-cap"), null);
  assert.equal(partPlacement(b, "helm", "helm", { flipX: false, dir: "south" }, size).name, "helm_front");
  assert.equal(partPlacement(b, "helm", "helm", { flipX: false, dir: "north" }, size).name, "helm_back");
  const east = partPlacement(b, "armor", "mail", { flipX: false, dir: "east" }, size), west = partPlacement(b, "armor", "mail", { flipX: false, dir: "west" }, size);
  assert.deepEqual([east.name, east.flip, west.flip], ["mail_side", false, true]);
  const f = partPlacement(b, "helm", "helm", { flipX: false, dir: "south" }, size);
  assert.equal(f.x + 13, Math.round((16 + 47) / 2)); assert.equal(f.y, b.top + 1); assert.equal(partPlacement(b, "helm", "helm", { flipX: false, dir: "east" }, size).y, b.top + 3);
  const m = partPlacement(b, "helm", "helm", { flipX: true, dir: "south" }, size); assert.equal(m.x + 13, Math.round((64 - 1 - 47 + 64 - 1 - 16) / 2));
  assert.equal(partPlacement(null, "helm", "helm", { flipX: false, dir: "south" }, size), null);
});
