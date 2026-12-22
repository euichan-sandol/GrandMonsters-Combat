import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { combatDamage } from "../server/rules/combat-damage.mjs";
import { WEAPON_SETS, weaponDamage, weaponTypeOfItem } from "../shared/weapon-sets.mjs";

// one character at level 5 (12 spare points), weapons swapped in the main hand; the damage log is printed for the report
function setup() {
  const db = new DatabaseSync(":memory:"); const rewards = createRewards(db), equipment = createEquipment(db);
  db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0)").run("c1", 1000);
  for (const w of ["class-sword", "class-bow", "class-staff"]) equipment.grant("c1", w);
  const wield = (w) => equipment.equip("c1", "mainhand", w);
  return { db, rewards, equipment, wield };
}
const spend = (rewards, stat, n) => { for (let i = 0; i < n; i++) assert.equal(rewards.allocate("c1", stat).ok, true); };
test("scaling stat per weapon: only STR scales a sword, only DEX a bow, only INT a staff", () => {
  assert.deepEqual(["sword", "bow", "staff"].map(k => WEAPON_SETS[k].scalingStat), ["str", "dex", "int"]);
  assert.equal(weaponTypeOfItem("class-bow"), "bow"); assert.equal(weaponTypeOfItem("iron-sword"), "sword"); assert.equal(weaponTypeOfItem(""), null);
  assert.equal(weaponDamage({ baseAttack: 10, weaponAttack: 8, stats: { str: 3, dex: 9, int: 9 }, type: "sword" }), 10 + 8 + 6);
});
test("same character: INT points never raise sword damage, STR points never raise staff damage", () => {
  const { rewards, equipment, wield } = setup(); const log = [];
  const read = (label) => { for (const w of ["class-sword", "class-bow", "class-staff"]) { wield(w); log.push(`${label}  ${w.padEnd(11)} damage ${combatDamage(rewards, equipment, "c1")}`); } };
  const dmg = (w) => { wield(w); return combatDamage(rewards, equipment, "c1"); };
  const base = { sword: dmg("class-sword"), bow: dmg("class-bow"), staff: dmg("class-staff") }; read("no points   ");
  spend(rewards, "str", 6); read("STR +6      ");
  const afterStr = { sword: dmg("class-sword"), bow: dmg("class-bow"), staff: dmg("class-staff") };
  assert.equal(afterStr.sword, base.sword + 6 * 2 + 0); assert.equal(afterStr.bow, base.bow); assert.equal(afterStr.staff, base.staff, "STR does nothing for a staff");
  rewards.resetStats("c1"); spend(rewards, "int", 6); read("INT +6 only ");
  const afterInt = { sword: dmg("class-sword"), bow: dmg("class-bow"), staff: dmg("class-staff") };
  assert.equal(afterInt.sword, base.sword, "INT does nothing for a sword"); assert.equal(afterInt.bow, base.bow); assert.equal(afterInt.staff, base.staff + 6 * 2);
  console.log("\n" + log.join("\n"));
});
test("gear bonuses of the scaling stat count, others do not (mage robe INT +3 helps a staff, not a sword)", () => {
  const { rewards, equipment, wield } = setup(); equipment.grant("c1", "mage-robe"); equipment.equip("c1", "body", "mage-robe");
  wield("class-sword"); const sword = combatDamage(rewards, equipment, "c1");
  equipment.unequip("c1", "body"); wield("class-sword"); assert.equal(combatDamage(rewards, equipment, "c1"), sword, "robe INT does not change a sword");
  equipment.equip("c1", "body", "mage-robe"); wield("class-staff"); const withRobe = combatDamage(rewards, equipment, "c1");
  equipment.unequip("c1", "body"); wield("class-staff"); assert.equal(withRobe - combatDamage(rewards, equipment, "c1"), 3 * 2);
});
