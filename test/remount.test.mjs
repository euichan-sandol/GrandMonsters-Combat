import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createEquipment } from "../server/rules/equipment.mjs";
import { createRemount } from "../server/rules/remount.mjs";

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const equipment = createEquipment(db);
  const remount = createRemount(db);
  equipment.ensure("owner");
  db.exec(`
    INSERT INTO awakening_targets VALUES ('owner', 'training-weapon', '수련용 주무기', 'mainhand', 20, 'fixture');
    INSERT INTO awakening_stones (character_id, stone_id, name, family, skill_name, skill_effect, source_name)
      VALUES ('owner', 'stone', '돌', 'fixture', '기술', '기술 효과', '이전 장비');
  `);
  return { db, remount };
}

const payload = { requestId: "request-1", itemId: "training-weapon", stoneId: "stone" };

test("only the owning character can apply and verify a remount", t => {
  const { db, remount } = fixture(t);
  assert.equal(remount.remount("other", payload).reason, "missing");
  db.exec("UPDATE awakening_targets SET enhancement=19");
  assert.equal(remount.remount("owner", payload).reason, "incompatible");
  db.exec("UPDATE awakening_targets SET enhancement=20, family='different'");
  assert.equal(remount.remount("owner", payload).reason, "incompatible");
  assert.equal(remount.state("owner").stones.length, 1);
  assert.equal(remount.state("other").completed, null);
});

test("an attachment and its receipt are atomic and retries are idempotent", t => {
  const { db, remount } = fixture(t);
  db.exec("CREATE TRIGGER block_receipt BEFORE INSERT ON awakening_receipts BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => remount.remount("owner", payload), /fixture failure/);
  assert.equal(remount.state("owner").stones.length, 1);
  assert.equal(remount.state("owner").completed, null);
  db.exec("DROP TRIGGER block_receipt");
  assert.ok(remount.remount("owner", payload).ok);
  assert.ok(remount.remount("owner", payload).ok);
  assert.equal(remount.remount("owner", { ...payload, stoneId: "another" }).reason, "request");
  assert.equal(remount.remount("owner", { ...payload, requestId: "another" }).reason, "pending");
  assert.equal(remount.state("owner").completed.sourceName, "이전 장비");
  assert.equal(remount.state("owner").stones.length, 0);

  remount.acknowledge("other", payload.requestId);
  assert.ok(remount.state("owner").completed);
  remount.acknowledge("owner", payload.requestId);
  assert.equal(remount.state("owner").completed, null);
  assert.ok(remount.remount("owner", payload).ok);
  assert.equal(db.prepare("SELECT count(*) AS count FROM awakening_receipts").get().count, 1);
});

test("no source field is generated for records without an original item name", t => {
  const { db, remount } = fixture(t);
  db.exec("UPDATE awakening_stones SET source_name='   '");
  assert.ok(remount.remount("owner", payload).ok);
  assert.equal(Object.hasOwn(remount.state("owner").completed, "sourceName"), false);
});
