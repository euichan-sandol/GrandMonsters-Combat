import assert from "node:assert/strict";
import { test } from "node:test";
import { WEAPON_LOOKS, weaponLookOf, weaponPose } from "../client/src/weapon-art.mjs";
import { shopRows } from "../client/src/shop-ui.mjs";
import { CATALOG } from "../server/rules/equipment.mjs";

test("every main-hand weapon in the catalog has a drawn look, other items and unknown ids have none", () => {
  for (const c of Object.values(CATALOG)) if (c.slot === "mainhand") assert.ok(weaponLookOf(c.id), c.id + " needs a look");
  assert.equal(weaponLookOf("leather-cap"), null);
  assert.equal(weaponLookOf(""), null);
  assert.equal(weaponLookOf("constructor"), null, "prototype keys are not looks");
  assert.ok(Object.keys(WEAPON_LOOKS).length >= 4);
});

test("weapon pose follows the facing, swings during attack frames and hides behind a character facing away", () => {
  const east = weaponPose("east", "idle", 0), west = weaponPose("west", "idle", 0);
  assert.ok(east.dx > 0 && west.dx < 0 && east.angle > 0 && west.angle < 0, "held on the right side for east, left for west");
  assert.equal(weaponPose("north", "idle", 0).behind, true);
  assert.equal(weaponPose("south", "idle", 0).behind, false);
  const swing = [0, 1, 2].map(i => weaponPose("east", "attack", i).angle);
  assert.ok(swing[0] < 0 && swing[1] > 60 && swing[2] > 0, "wind back, strike through, recover: " + swing);
  assert.equal(weaponPose("west", "attack", 1).angle, -weaponPose("east", "attack", 1).angle, "mirrored for west");
  assert.deepEqual(weaponPose("bogus", "idle", 0), weaponPose("east", "idle", 0));
});

test("shop rows show stats and price and only allow buying what is affordable and not owned", () => {
  const el = () => ({ children: [], textContent: "", disabled: false, type: "", className: "",
    append(...n) { this.children.push(...n); }, addEventListener(_t, fn) { this.fn = fn; } });
  const doc = { createElement: el };
  const state = { shards: 8, items: [
    { id: "wood-sword", name: "나무 검", slot: "mainhand", price: 5, attack: 4, hp: 0, owned: false },
    { id: "iron-sword", name: "철 검", slot: "mainhand", price: 20, attack: 7, hp: 0, owned: false },
    { id: "leather-cap", name: "가죽 모자", slot: "head", price: 4, attack: 0, hp: 10, owned: true },
  ] };
  const bought = [];
  const rows = shopRows(state, id => bought.push(id), doc);
  const [info, btn] = rows[0].children;
  assert.match(info.textContent, /나무 검 \(주무기\) · 공격력 \+4/);
  assert.equal(btn.textContent, "5 조각"); assert.equal(btn.disabled, false);
  btn.fn(); assert.deepEqual(bought, ["wood-sword"]);
  assert.equal(rows[1].children[1].disabled, true, "too expensive");
  assert.equal(rows[2].children[1].textContent, "보유 중"); assert.equal(rows[2].children[1].disabled, true);
  assert.match(rows[2].children[0].textContent, /체력 \+10/);
});
