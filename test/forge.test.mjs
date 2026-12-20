import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createEquipment } from "../server/rules/equipment.mjs";
import { createForge } from "../server/rules/forge.mjs";
import { createRemount } from "../server/rules/remount.mjs";

function fixture(t, roll) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const equipment = createEquipment(db);
  const remount = createRemount(db);
  const forge = createForge(db, equipment, roll);
  return { db, equipment, forge, remount };
}

const owner = "character";
const original = "training-weapon";
const reserve = "reserve-training-weapon";
const stone = "forge-trial-stone";
const claim = { action: "claim", requestId: "claim" };

test("forge retries are idempotent, failure spends cost and pity works without lowering stage", t => {
  const { forge } = fixture(t, () => 0.99);
  assert.ok(forge.perform(owner, claim).ok);
  assert.ok(forge.perform(owner, claim).ok);
  assert.equal(forge.state(owner).material, 130);
  assert.equal(forge.perform(owner, { ...claim, requestId: "second-claim" }).reason, "claimed");
  for (let i = 1; i <= 3; i++) {
    const attempt = { action: "strengthen", requestId: "attempt-" + i, itemId: original, expected: 0 };
    const first = forge.perform(owner, attempt);
    assert.deepEqual(forge.perform(owner, attempt), first);
    assert.equal(first.success, i === 3);
    assert.equal(first.after, i === 3 ? 1 : 0);
    assert.equal(first.failures, i === 3 ? 0 : i);
  }
  assert.equal(forge.state(owner).material, 127);
  assert.equal(forge.state(owner).gold, 1270);
  assert.equal(forge.perform(owner, { action: "strengthen", requestId: "stale", itemId: original, expected: 0 }).reason, "stale");
  assert.equal(forge.perform("different-owner", { action: "strengthen", requestId: "foreign", itemId: reserve, expected: 0 }).reason, "missing");
});

test("dismantling clears the equipped item, preserves its stone and gems, and cannot restore the starter", t => {
  const { db, equipment, forge, remount } = fixture(t, () => 0);
  assert.ok(forge.perform(owner, claim).ok);
  for (const itemId of [original, reserve]) {
    for (let expected = 0; expected < 20; expected++) {
      const result = forge.perform(owner, { action: "strengthen", requestId: itemId + expected, itemId, expected });
      assert.equal(result.after, expected + 1);
    }
    assert.equal(forge.perform(owner, { action: "strengthen", requestId: itemId + "-cap", itemId, expected: 20 }).reason, "cap");
  }
  assert.ok(equipment.equip(owner, "mainhand", original).ok);
  assert.equal(equipment.attackBonus(owner), 22);
  assert.ok(remount.remount(owner, { requestId: "mount", itemId: original, stoneId: stone }).ok);
  assert.equal(forge.perform(owner, { action: "dismantle", requestId: "before-ack", itemId: original, expected: 20, confirmed: true }).reason, "pending");
  remount.acknowledge(owner, "mount");
  db.prepare("INSERT INTO forge_gems VALUES (?,?,?,?)").run(owner, "gem-fixture", "보석 표본", original);

  const command = { action: "dismantle", requestId: "dismantle", itemId: original, expected: 20, confirmed: true };
  db.exec("CREATE TRIGGER block_forge_receipt BEFORE INSERT ON forge_operations BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => forge.perform(owner, command), /fixture failure/);
  assert.equal(equipment.state(owner).slots[0].item.id, original);
  assert.equal(forge.state(owner).items.find(gear => gear.id === original).stoneName, "수련 각성석");
  db.exec("DROP TRIGGER block_forge_receipt");
  assert.equal(forge.perform(owner, { ...command, confirmed: false }).reason, "input");
  const result = forge.perform(owner, command);
  assert.deepEqual(result.gems, ["보석 표본"]);
  assert.deepEqual(forge.perform(owner, command), result);
  assert.equal(forge.state(owner).material, 95);
  assert.deepEqual(forge.state(owner).bagGems, ["보석 표본"]);
  const reloaded = createEquipment(db);
  assert.equal(reloaded.state(owner).slots[0].item, null);
  assert.equal(reloaded.equip(owner, "mainhand", original).reason, "owner");
  assert.ok(remount.remount(owner, { requestId: "remount", itemId: reserve, stoneId: stone }).ok);
  assert.equal(remount.state(owner).completed.sourceName, "수련용 주무기");
  assert.equal(remount.state(owner).completed.mode, "remount");
});
