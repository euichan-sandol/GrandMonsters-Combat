import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createRewards, RAID_CLEAR_XP, RAID_FIRST_CLEAR_ASSIST_XP, RAID_RARE_MATERIAL, raidWeekKey } from "../server/rules/rewards.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";

test("raid clear receipts and XP are atomic and idempotent across reopening the reward rules", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  const now = Date.parse("2026-12-20T23:59:59.999+09:00");
  db.exec(`CREATE TRIGGER reject_raid_xp BEFORE INSERT ON reward_progress
    WHEN NEW.character_id='b' BEGIN SELECT RAISE(ABORT, 'test'); END;`);
  assert.throws(() => rewards.recordRaidClear("clear-a", ["a", "b"], now), /test/);
  assert.equal(rewards.raidClearReward("clear-a", "a"), null);
  assert.equal(rewards.progress("a").xp, 0);
  db.exec("DROP TRIGGER reject_raid_xp");

  rewards.recordRaidClear("clear-a", ["a", "b", "a"], now);
  const reopened = createRewards(db);
  reopened.recordRaidClear("clear-a", ["a", "b"], now);
  for (const id of ["a", "b"]) {
    assert.deepEqual(reopened.raidClearReward("clear-a", id), { xp: RAID_CLEAR_XP.lifetime, tier: "lifetime", weekKey: "2026-12-14", assistXp: 0, rareQuantity: 1, rareName: RAID_RARE_MATERIAL.name });
    assert.equal(reopened.progress(id).xp, RAID_CLEAR_XP.lifetime);
    assert.equal(reopened.progress(id).shards, 0);
  }
  reopened.recordRaidClear("clear-b", ["a"], now);
  assert.equal(reopened.progress("a").xp, RAID_CLEAR_XP.lifetime + RAID_CLEAR_XP.repeat);
  assert.equal(reopened.progress("b").xp, RAID_CLEAR_XP.lifetime);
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

test("KST Monday reset classifies each member and never recalculates an old receipt", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  const before = Date.parse("2026-12-20T23:59:59.999+09:00");
  const after = before + 1;
  assert.equal(raidWeekKey(before), "2026-12-14");
  assert.equal(raidWeekKey(after), "2026-12-21");
  assert.equal(raidWeekKey(Date.parse("2027-01-01T12:00:00+09:00")), "2026-12-28");
  assert.equal(raidWeekKey(Date.parse("2027-01-04T00:00:00+09:00")), "2027-01-04");

  rewards.recordRaidClear("history", ["a"], before - 3600000);
  rewards.recordRaidClear("sunday", ["a", "b"], before);
  assert.equal(rewards.raidClearReward("sunday", "a").tier, "repeat");
  assert.equal(rewards.raidClearReward("sunday", "b").tier, "lifetime");
  rewards.recordRaidClear("sunday", ["a", "b"], after);
  assert.equal(rewards.raidClearReward("sunday", "b").weekKey, "2026-12-14");

  rewards.recordRaidClear("monday", ["a", "b"], after);
  assert.deepEqual(rewards.raidClearReward("monday", "a"), { xp: RAID_CLEAR_XP.weekly, tier: "weekly", weekKey: "2026-12-21", assistXp: 0, rareQuantity: 1, rareName: RAID_RARE_MATERIAL.name });
  assert.equal(rewards.raidClearReward("monday", "b").tier, "weekly");
  rewards.recordRaidClear("monday-repeat", ["a"], after);
  assert.equal(rewards.raidClearReward("monday-repeat", "a").tier, "repeat");
  assert.equal(rewards.progress("a").xp, 84 + RAID_FIRST_CLEAR_ASSIST_XP);
  assert.equal(rewards.progress("b").xp, 60);
});

test("untimestamped legacy clear remains lifetime history with its original amount", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE raid_clear_rewards (
    clear_id TEXT NOT NULL, character_id TEXT NOT NULL, xp INTEGER NOT NULL,
    PRIMARY KEY (clear_id, character_id)
  );
  INSERT INTO raid_clear_rewards VALUES ('legacy-clear', 'a', 12);`);
  const rewards = createRewards(db);
  const now = Date.parse("2026-12-21T00:00:00+09:00");
  assert.deepEqual(rewards.raidClearReward("legacy-clear", "a"), { xp: 12, tier: "legacy", weekKey: null, assistXp: 0, rareQuantity: null, rareName: RAID_RARE_MATERIAL.name });
  rewards.recordRaidClear("new-clear", ["a"], now);
  assert.equal(rewards.raidClearReward("new-clear", "a").tier, "weekly");
  assert.equal(rewards.raidClearReward("legacy-clear", "a").xp, 12);
});

test("only the veteran gets a first-clear assist and replay preserves the original payout", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  const now = Date.parse("2026-12-21T00:00:00+09:00");
  rewards.recordRaidClear("history", ["veteran"], now - 1);
  // First-timer first in iteration order: storing their receipt cannot change the support decision.
  rewards.recordRaidClear("paired", ["newcomer", "veteran", "veteran"], now);
  assert.equal(rewards.raidClearReward("paired", "newcomer").assistXp, 0);
  assert.deepEqual(rewards.raidClearReward("paired", "veteran"), {
    xp: RAID_CLEAR_XP.weekly, tier: "weekly", weekKey: "2026-12-21", assistXp: RAID_FIRST_CLEAR_ASSIST_XP, rareQuantity: 1, rareName: RAID_RARE_MATERIAL.name
  });
  const veteranXp = RAID_CLEAR_XP.lifetime + RAID_CLEAR_XP.weekly + RAID_FIRST_CLEAR_ASSIST_XP;
  const reopened = createRewards(db);
  reopened.recordRaidClear("paired", ["veteran", "newcomer"], now + 7 * 86_400_000);
  assert.equal(reopened.progress("veteran").xp, veteranXp);
  assert.equal(reopened.progress("newcomer").xp, RAID_CLEAR_XP.lifetime);
  reopened.recordRaidClear("both-veterans", ["newcomer", "veteran"], now);
  assert.equal(reopened.raidClearReward("both-veterans", "veteran").assistXp, 0);
  assert.equal(reopened.raidClearReward("both-veterans", "newcomer").assistXp, 0);
});

test("weekly rare material limits are personal, preserve inventory across reset and ignore receipt replay", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  const before = Date.parse("2026-12-20T23:59:59.999+09:00");
  rewards.recordRaidClear("a-first", ["a"], before);
  rewards.recordRaidClear("paired-first", ["a", "b"], before);
  rewards.recordRaidClear("paired-capped", ["a", "b"], before);
  assert.equal(rewards.raidClearReward("paired-capped", "a").rareQuantity, 0);
  assert.equal(rewards.raidClearReward("paired-capped", "b").rareQuantity, 1);
  assert.equal(rewards.inventory("a")[0].quantity, 2);
  assert.equal(rewards.inventory("b")[0].quantity, 2);
  rewards.recordRaidClear("paired-capped", ["a", "b"], before + 1);
  assert.equal(rewards.inventory("a")[0].quantity, 2);
  rewards.recordRaidClear("new-week", ["a", "b"], before + 1);
  for (const id of ["a", "b"]) {
    assert.equal(rewards.raidClearReward("new-week", id).rareQuantity, 1);
    assert.equal(rewards.inventory(id).find(item => item.id === RAID_RARE_MATERIAL.id).quantity, 3);
  }
});
