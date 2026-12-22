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
  assert.deepEqual(p.stats, { str: 0, vit: 0, agi: 0 }); assert.equal(p.attack, p.baseAttack);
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
  const p = rewards.progress("c1"); assert.deepEqual(p.stats, { str: 0, vit: 0, agi: 0 }); assert.equal(p.statPoints, 9); assert.equal(p.job, "warrior");
});

test("equipment state tells the rarity and slot of every item for the UI borders", () => {
  const db = new DatabaseSync(":memory:"); const eq = createEquipment(db); eq.ensure("c1"); eq.grant("c1", "iron-sword"); eq.grant("c1", "kkureutan-crown");
  const st = eq.state("c1"), main = st.slots.find(s => s.slot === "mainhand"), head = st.slots.find(s => s.slot === "head");
  assert.deepEqual([main.available.rarity, main.available.rarityLabel, main.available.slot], ["common", "일반", "mainhand"]);
  assert.equal(main.alternatives[0].rarity, "fine"); assert.equal(head.available.rarity, "rare");
});
