import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { CATALOG, SHOP, createEquipment } from "../server/rules/equipment.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { createShop } from "../server/rules/shop.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";
import { RAID } from "../shared/raid.mjs";

function setup(shards = 0) {
  const db = new DatabaseSync(":memory:");
  const rewards = createRewards(db), equipment = createEquipment(db), shop = createShop(db, rewards, equipment);
  db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES ('a',0,?)").run(shards);
  return { db, rewards, equipment, shop };
}

test("every shop item exists in the catalog with a slot, a price and some stat", () => {
  for (const { id, price } of SHOP) {
    const c = CATALOG[id];
    assert.ok(c && c.slot && price > 0 && (c.attack > 0 || c.hp > 0 || Object.values(c.stats ?? {}).some(v => v > 0)), id);
  }
  assert.ok(SHOP.some(s => CATALOG[s.id].slot === "mainhand") && SHOP.some(s => CATALOG[s.id].slot === "head") && SHOP.some(s => CATALOG[s.id].slot === "body"));
});

test("buying takes the price once, grants the item once and refuses poor, unknown and repeat purchases", () => {
  const { shop, rewards, equipment } = setup(10);
  assert.deepEqual(shop.buy("a", "iron-sword"), { ok: false, reason: "shards" }, "20 shards needed");
  assert.deepEqual(shop.buy("a", "not-sold"), { ok: false, reason: "item" });
  assert.deepEqual(shop.buy("a", "kkureutan-crown"), { ok: false, reason: "item" }, "drops are not sold");
  assert.deepEqual(shop.buy("a", "wood-sword"), { ok: true, itemId: "wood-sword", price: 5 });
  assert.equal(rewards.progress("a").shards, 5);
  assert.deepEqual(shop.buy("a", "wood-sword"), { ok: false, reason: "owned" });
  assert.equal(rewards.progress("a").shards, 5, "a double click never charges twice");
  assert.equal(equipment.owned("a", "wood-sword"), true);
  const view = shop.state("a");
  assert.equal(view.shards, 5);
  assert.equal(view.items.find(i => i.id === "wood-sword").owned, true);
  assert.equal(view.items.find(i => i.id === "iron-sword").owned, false);
});

test("equipped gear adds attack and max HP, and the main-hand weapon is what others see", () => {
  const { shop, equipment } = setup(100);
  for (const id of ["wood-sword", "leather-cap", "chain-mail", "work-gloves"]) assert.equal(shop.buy("a", id).ok, true);
  assert.equal(equipment.weaponOf("a"), "", "nothing equipped yet");
  assert.equal(equipment.equip("a", "mainhand", "wood-sword").ok, true);
  assert.equal(equipment.equip("a", "head", "leather-cap").ok, true);
  assert.equal(equipment.equip("a", "body", "chain-mail").ok, true);
  assert.equal(equipment.equip("a", "gloves", "work-gloves").ok, true);
  assert.equal(equipment.weaponOf("a"), "wood-sword");
  assert.equal(equipment.attackBonus("a"), 4 + 1);
  assert.equal(equipment.hpBonus("a"), 10 + 32 + 4);
  assert.equal(equipment.equip("a", "head", "chain-mail").reason, "mismatch", "wrong slot");
  assert.equal(equipment.equip("a", "boots", "leather-boots").reason, "owner", "not bought");
  assert.equal(equipment.state("a").hpBonus, 46);
  equipment.unequip("a", "mainhand");
  assert.equal(equipment.weaponOf("a"), "");
});

test("raid max HP includes the gear bonus", () => {
  const combat = new RaidCombat();
  const p = combat.add("s", { id: "a", name: "A", species: 0, maxHpBase: RAID.playerHp + 46 }, 0);
  assert.equal(p.maxHp, RAID.playerHp + 46); assert.equal(p.hp, RAID.playerHp + 46);
  const q = new RaidCombat().add("s", { id: "b", name: "B", species: 0 }, 0);
  assert.equal(q.maxHp, RAID.playerHp);
});

test("the raid crown is gear, not a shop item, and shows up as an owned equipment item", () => {
  const { rewards, equipment } = setup();
  assert.deepEqual(rewards.awardRaidLoot({ clearId: "c", itemId: "kkureutan-crown", characterId: "a", roll: 70 }), { ok: true });
  assert.equal(equipment.owned("a", "kkureutan-crown"), true);
  assert.equal(equipment.equip("a", "head", "kkureutan-crown").ok, true);
  assert.equal(equipment.attackBonus("a"), 2); assert.equal(equipment.hpBonus("a"), 30);
  assert.deepEqual(rewards.awardRaidLoot({ clearId: "c", itemId: "kkureutan-crown", characterId: "a", roll: 70 }), { ok: false });
  assert.equal(rewards.inventory("a").some(i => i.id === "kkureutan-crown"), false, "gear is not listed as a material");
});
