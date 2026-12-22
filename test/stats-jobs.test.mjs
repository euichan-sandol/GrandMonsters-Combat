import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { buildEffects, JOBS, POINTS_PER_LEVEL, JOB_MIN_LEVEL } from "../shared/stats.mjs";

const setup = () => { const db = new DatabaseSync(":memory:"); const rewards = createRewards(db); return { db, rewards }; };
const giveXp = (db, id, xp) => db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=?").run(id, xp, xp);

test("old characters start with their full share of points and no job", () => {
  const { db, rewards } = setup(); giveXp(db, "c1", 100); // level 2
  const p = rewards.progress("c1");
  assert.equal(p.level, 2); assert.equal(p.statPoints, POINTS_PER_LEVEL); assert.equal(p.job, "adventurer");
  assert.deepEqual(p.stats, { str: 0, dex: 0, int: 0, vit: 0, agi: 0 }); assert.equal(p.attack, p.baseAttack);
});

test("allocating spends server-checked points and STR raises attack", () => {
  const { db, rewards } = setup(); giveXp(db, "c1", 100);
  assert.equal(rewards.allocate("c1", "hax").ok, false);
  for (let i = 0; i < 3; i++) assert.equal(rewards.allocate("c1", "str").ok, true);
  assert.equal(rewards.allocate("c1", "str").reason, "points");
  const p = rewards.progress("c1"); assert.equal(p.stats.str, 3); assert.equal(p.statPoints, 0); assert.equal(p.attack, p.baseAttack + 6);
  assert.equal(rewards.allocate("nobody", "vit").ok, false);
});

test("job change needs the level, works once, and rejects unknown jobs", () => {
  const { db, rewards } = setup(); giveXp(db, "c1", 100);
  assert.equal(rewards.changeJob("c1", "warrior").reason, "level");
  giveXp(db, "c1", 100 + 150 + 200); // level 4
  assert.ok(rewards.progress("c1").level >= JOB_MIN_LEVEL);
  assert.equal(rewards.changeJob("c1", "wizard").ok, false); assert.equal(rewards.changeJob("c1", "adventurer").ok, false);
  assert.equal(rewards.changeJob("c1", "mage").ok, true);
  assert.equal(rewards.progress("c1").job, "mage");
  assert.equal(rewards.changeJob("c1", "warrior").reason, "already");
});

test("build effects: caps hold and jobs differ as designed", () => {
  const a = buildEffects({ agi: 100 }); assert.ok(Math.abs(a.cooldownMul - 0.7) < 1e-9); assert.ok(Math.abs(a.speedMul - 1.15) < 1e-9);
  const w = buildEffects({ vit: 2, job: "warrior" }), m = buildEffects({ job: "mage" }), n = buildEffects({});
  assert.equal(w.hpBonus, 20 + JOBS.warrior.hpBonus); assert.ok(w.strikeMul > 1 && w.guardMs > 0);
  assert.ok(m.rangeBonus > 0 && m.skillRange > 1 && m.ultimateMul > 1);
  assert.deepEqual([n.hpBonus, n.cooldownMul, n.speedMul, n.rangeBonus, n.strikeMul], [0, 1, 1, 0, 1]);
});

test("resetStats returns all spent points and keeps the job", () => {
  const { db, rewards } = setup(); giveXp(db, "c1", 100 + 150 + 200);
  rewards.allocate("c1", "str"); rewards.allocate("c1", "agi"); rewards.changeJob("c1", "warrior");
  assert.equal(rewards.resetStats("c1").ok, true);
  const p = rewards.progress("c1"); assert.deepEqual(p.stats, { str: 0, dex: 0, int: 0, vit: 0, agi: 0 }); assert.equal(p.statPoints, 9); assert.equal(p.job, "warrior");
});

test("equipment state tells the rarity and slot of every item for the UI borders", () => {
  const db = new DatabaseSync(":memory:"); const eq = createEquipment(db); eq.ensure("c1"); eq.grant("c1", "iron-sword"); eq.grant("c1", "kkureutan-crown");
  const st = eq.state("c1"), main = st.slots.find(s => s.slot === "mainhand"), head = st.slots.find(s => s.slot === "head");
  assert.deepEqual([main.available.rarity, main.available.rarityLabel, main.available.slot], ["common", "일반", "mainhand"]);
  assert.equal(main.alternatives[0].rarity, "fine"); assert.equal(head.available.rarity, "rare");
});

import { createEconomy } from "../server/rules/economy.mjs";
import { sellPrice, enhanceCost, MAX_PLUS } from "../shared/economy.mjs";
import { CATALOG } from "../server/rules/equipment.mjs";
const econ = () => { const db = new DatabaseSync(":memory:"); const rewards = createRewards(db), eq = createEquipment(db); return { db, rewards, eq, e: createEconomy(db, rewards, eq) }; };

test("selling: worn, starter and unowned items are refused; price follows rarity; gold arrives once", () => {
  const { rewards, eq, e } = econ(); eq.ensure("c1"); eq.grant("c1", "iron-sword"); eq.grant("c1", "wood-sword");
  assert.equal(e.sell("c1", "training-weapon").reason, "starter"); assert.equal(e.sell("c1", "leather-cap").reason, "owner"); assert.equal(e.sell("c1", "nope").reason, "item");
  eq.equip("c1", "mainhand", "iron-sword"); assert.equal(e.sell("c1", "iron-sword").reason, "worn");
  const res = e.sell("c1", "wood-sword"); assert.equal(res.ok, true); assert.equal(res.gold, sellPrice(CATALOG["wood-sword"]));
  assert.equal(rewards.gold("c1"), res.gold); assert.equal(e.sell("c1", "wood-sword").reason, "owner");
  assert.ok(sellPrice(CATALOG["kkureutan-crown"]) > sellPrice(CATALOG["iron-helm"]) && sellPrice(CATALOG["iron-helm"]) > sellPrice(CATALOG["leather-cap"]));
});

test("sell common: only unworn plain common gear, starter kept", () => {
  const { rewards, eq, e } = econ(); eq.ensure("c1"); eq.grant("c1", "wood-sword"); eq.grant("c1", "leather-cap"); eq.grant("c1", "iron-helm");
  const res = e.sellCommon("c1"); assert.equal(res.ok, true); assert.equal(res.count, 2);
  assert.ok(eq.owned("c1", "iron-helm") && eq.owned("c1", "training-weapon") && !eq.owned("c1", "wood-sword"));
  assert.equal(e.sellCommon("c1").reason, "none"); assert.ok(rewards.gold("c1") > 0);
});

test("enhance: takes gold, shards and fragments together or nothing, raises attack, stops at the maximum", () => {
  const { db, rewards, eq, e } = econ(); eq.ensure("c1"); eq.equip("c1", "mainhand", "training-weapon");
  assert.equal(e.enhance("c1", "training-weapon").reason, "gold");
  rewards.addGold("c1", 5000); assert.equal(e.enhance("c1", "training-weapon").reason, "shards"); assert.equal(rewards.gold("c1"), 5000, "nothing charged on failure");
  db.exec("INSERT INTO reward_progress (character_id,xp,shards) VALUES ('c1',0,100) ON CONFLICT(character_id) DO UPDATE SET shards=100");
  const before = eq.attackBonus("c1");
  assert.deepEqual(e.enhance("c1", "training-weapon"), { ok: true, itemId: "training-weapon", plus: 1 });
  assert.equal(eq.attackBonus("c1"), before + 1); assert.equal(rewards.gold("c1"), 5000 - enhanceCost(0).gold);
  for (let i = 0; i < 2; i++) e.enhance("c1", "training-weapon");
  assert.equal(e.enhance("c1", "training-weapon").reason, "fragments");
  db.exec("INSERT INTO raid_clear_rewards (clear_id,character_id,xp,boss_id,tier,week_key,assist_xp,rare_quantity) VALUES ('a','c1',0,'kkureutan','lifetime','w1',0,2)");
  assert.equal(e.enhance("c1", "training-weapon").plus, 4); assert.equal(e.enhance("c1", "training-weapon").plus, 5);
  assert.equal(rewards.rareOwned("c1"), 0); assert.equal(e.enhance("c1", "training-weapon").reason, "max"); assert.equal(MAX_PLUS, 5);
});

test("craft: boss gear needs fragments and gold once; shard exchange converts one way", () => {
  const { db, rewards, eq, e } = econ(); eq.ensure("c1");
  assert.equal(e.craft("c1", "craft-fang-sword").reason, "gold"); rewards.addGold("c1", 600); assert.equal(e.craft("c1", "craft-fang-sword").reason, "fragments");
  db.exec("INSERT INTO raid_clear_rewards (clear_id,character_id,xp,boss_id,tier,week_key,assist_xp,rare_quantity) VALUES ('a','c1',0,'kkureutan','lifetime','w1',0,2)");
  assert.equal(e.craft("c1", "craft-fang-sword").ok, true); assert.ok(eq.owned("c1", "boss-fang-sword")); assert.equal(rewards.gold("c1"), 350);
  assert.equal(e.craft("c1", "craft-fang-sword").reason, "owned"); assert.equal(e.craft("c1", "craft-boss-plate").reason, "fragments");
  assert.equal(e.craft("c1", "shard-exchange").reason, "shards");
  db.exec("INSERT INTO reward_progress (character_id,xp,shards) VALUES ('c1',0,6) ON CONFLICT(character_id) DO UPDATE SET shards=6");
  assert.equal(e.craft("c1", "shard-exchange").ok, true); assert.equal(rewards.gold("c1"), 375); assert.equal(rewards.progress("c1").shards, 1);
  assert.equal(e.craft("c1", "nonsense").reason, "recipe");
  const st = e.state("c1"); assert.equal(st.gold, 375); assert.ok(st.recipes.find(r => r.id === "craft-fang-sword").done);
});
