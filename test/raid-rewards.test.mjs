import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createRewards, RAID_CLEAR_XP } from "../server/rules/rewards.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";

test("raid clear receipts and XP are atomic and idempotent across reopening the reward rules", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  db.exec(`CREATE TRIGGER reject_raid_xp BEFORE INSERT ON reward_progress
    WHEN NEW.character_id='b' BEGIN SELECT RAISE(ABORT, 'test'); END;`);
  assert.throws(() => rewards.recordRaidClear("clear-a", ["a", "b"]), /test/);
  assert.equal(rewards.raidClearReward("clear-a", "a"), null);
  assert.equal(rewards.progress("a").xp, 0);
  db.exec("DROP TRIGGER reject_raid_xp");

  rewards.recordRaidClear("clear-a", ["a", "b", "a"]);
  const reopened = createRewards(db);
  reopened.recordRaidClear("clear-a", ["a", "b"]);
  for (const id of ["a", "b"]) {
    assert.deepEqual(reopened.raidClearReward("clear-a", id), { xp: RAID_CLEAR_XP });
    assert.equal(reopened.progress(id).xp, RAID_CLEAR_XP);
    assert.equal(reopened.progress(id).shards, 0);
  }
  reopened.recordRaidClear("clear-b", ["a"]);
  assert.equal(reopened.progress("a").xp, 2 * RAID_CLEAR_XP);
  assert.equal(reopened.progress("b").xp, RAID_CLEAR_XP);
});

test("a failed settlement leaves the winning hit retryable and a completed fight does not reset on rejoin", () => {
  const paid = [];
  const combat = new RaidCombat({ damage: () => 10, settleClear: ids => {
    if (!paid.length) {
      paid.push(null);
      throw new Error("test write error");
    }
    paid.push(ids);
  }});
  const a = combat.add("one", { id: "a" }, 0);
  const b = combat.add("two", { id: "b" }, 0);
  for (const p of [a, b]) Object.assign(p, { x: combat.bossX, y: combat.bossY + 40 });
  combat.hp = 20;
  assert.equal(combat.attack("one", 1), true);
  assert.equal(combat.attack("two", 1), true);
  assert.equal(combat.hp, 10);
  assert.notEqual(combat.phase, "defeated");
  assert.equal(combat.attack("two", 351), true);
  assert.equal(combat.hp, 0);
  assert.equal(combat.phase, "defeated");
  assert.deepEqual(paid, [null, ["a", "b"]]);
  combat.remove("one");
  combat.remove("two");
  combat.add("three", { id: "a" }, 500);
  assert.equal(combat.phase, "defeated");
  assert.equal(combat.attack("three", 501), false);
  assert.deepEqual(paid, [null, ["a", "b"]]);
});
