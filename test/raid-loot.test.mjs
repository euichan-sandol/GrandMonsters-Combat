import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { RaidLoot, RAID_LOOT_ITEMS, RAID_LOOT_ROLL_MS } from "../server/rules/raid-loot.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { lootRows } from "../client/src/raid-ui.mjs";

const members = [{ id: "a", name: "가" }, { id: "b", name: "나" }];
const seq = values => { const q = [...values]; return () => q.shift() ?? 1; };

test("highest roll wins each item once, rolls come from the server, passes never win", () => {
  const awards = [];
  const loot = new RaidLoot({ clearId: "c1", members, items: RAID_LOOT_ITEMS.slice(0, 2), roll: seq([30, 77, 5, 60]), award: a => awards.push(a) });
  assert.equal(loot.choose("a", RAID_LOOT_ITEMS[0].id, "roll"), true);
  assert.equal(loot.choose("a", RAID_LOOT_ITEMS[0].id, "roll"), false, "answer once");
  assert.equal(loot.choose("x", RAID_LOOT_ITEMS[0].id, "roll"), false, "non member");
  loot.choose("b", RAID_LOOT_ITEMS[0].id, "roll");
  loot.choose("a", RAID_LOOT_ITEMS[1].id, "roll");
  loot.choose("b", RAID_LOOT_ITEMS[1].id, "pass");
  assert.equal(loot.done, true);
  assert.deepEqual(awards.map(a => [a.itemId, a.characterId, a.roll]),
    [[RAID_LOOT_ITEMS[0].id, "b", 77], [RAID_LOOT_ITEMS[1].id, "a", 5]]);
  const snap = loot.snapshot();
  assert.equal(snap.items[0].result.winnerName, "나");
  assert.equal(snap.items[0].result.rolls.length, 2);
});

test("ties are re-rolled by the server and unanswered members pass at the deadline", () => {
  const awards = [];
  const loot = new RaidLoot({ clearId: "c2", members, items: RAID_LOOT_ITEMS.slice(0, 2), now: 1000, roll: seq([50, 50, 10, 90]), award: a => awards.push(a) });
  loot.choose("a", RAID_LOOT_ITEMS[0].id, "roll"); loot.choose("b", RAID_LOOT_ITEMS[0].id, "roll");
  assert.equal(awards.length, 1);
  assert.equal(awards[0].characterId, "b");
  assert.equal(awards[0].roll, 90);
  assert.equal(loot.tick(1000 + RAID_LOOT_ROLL_MS - 1), false);
  assert.equal(loot.tick(1000 + RAID_LOOT_ROLL_MS), true);
  assert.equal(loot.done, true);
  assert.equal(awards.length, 1, "nobody rolled for the second item");
  assert.equal(loot.snapshot().items[1].result.winnerId, null);
});

test("awards are saved once per clear and item and appear in the winner's inventory", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const rewards = createRewards(db);
  assert.deepEqual(rewards.awardRaidLoot({ clearId: "c", itemId: RAID_LOOT_ITEMS[0].id, characterId: "a", roll: 40 }), { ok: true });
  assert.deepEqual(rewards.awardRaidLoot({ clearId: "c", itemId: RAID_LOOT_ITEMS[0].id, characterId: "b", roll: 99 }), { ok: false });
  assert.deepEqual(rewards.awardRaidLoot({ clearId: "c", itemId: "made-up", characterId: "a", roll: 1 }), { ok: false });
  rewards.awardRaidLoot({ clearId: "d", itemId: RAID_LOOT_ITEMS[0].id, characterId: "a", roll: 12 });
  const items = createRewards(db).inventory("a");
  assert.equal(items.find(i => i.id === RAID_LOOT_ITEMS[0].id).quantity, 2);
  assert.equal(createRewards(db).inventory("b").length, 0);
});

test("loot rows offer roll and pass only to a member who has not answered", () => {
  const el = () => ({ children: [], className: "", textContent: "", type: "",
    append(...n) { this.children.push(...n); }, addEventListener(_t, fn) { this.fn = fn; } });
  const doc = { createElement: el };
  const snap = { items: [{ id: "i1", name: "뿔", remainingMs: 5200, answered: [], result: null },
    { id: "i2", name: "비늘", remainingMs: 0, answered: ["a"], result: { winnerId: "a", winnerName: "가", rolls: [{ id: "a", name: "가", roll: 88 }] } }] };
  const picks = [];
  const rows = lootRows(snap, "a", (id, pass) => picks.push([id, pass]), doc);
  const buttons = rows[0].children.filter(c => c.type === "button");
  assert.deepEqual(buttons.map(b => b.textContent), ["주사위 굴리기", "넘기기"]);
  buttons[1].fn();
  assert.deepEqual(picks, [["i1", true]]);
  assert.match(rows[1].children[1].textContent, /획득: 가 \(주사위 가 88\)/);
  assert.equal(rows[1].children[1].className, "loot-win");
});
