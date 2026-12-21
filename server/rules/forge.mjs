import { RAID_SPIN } from "../../shared/raid-skill.mjs";
import { CATALOG } from "./equipment.mjs";

export const FORGE_TRIAL = Object.freeze({
  material: 1, gold: 10, chance: 0.75, guaranteeAfterFailures: 2,
  startingMaterial: 130, startingGold: 1300
});
const weapons = ["training-weapon", "reserve-training-weapon"];
const family = "training-blade";
const validId = id => typeof id === "string" && /^[\w-]{1,64}$/.test(id);
const salvage = level => Math.floor(level / 4);

export function createForge(db, equipment, roll = Math.random) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS forge_wallet (
      character_id TEXT PRIMARY KEY, material INTEGER NOT NULL DEFAULT 0,
      gold INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS forge_failures (
      character_id TEXT NOT NULL, item_id TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY (character_id,item_id)
    );
    CREATE TABLE IF NOT EXISTS forge_operations (
      character_id TEXT NOT NULL, request_id TEXT NOT NULL, action TEXT NOT NULL,
      item_id TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (character_id,request_id)
    );
    CREATE TABLE IF NOT EXISTS forge_gems (
      character_id TEXT NOT NULL, gem_id TEXT NOT NULL, name TEXT NOT NULL, item_id TEXT,
      PRIMARY KEY (character_id,gem_id)
    );
  `);

  const wallet = db.prepare("SELECT * FROM forge_wallet WHERE character_id=?");
  const claimWallet = db.prepare(`INSERT INTO forge_wallet (character_id,material,gold,claimed) VALUES (?,?,?,1)
    ON CONFLICT(character_id) DO UPDATE SET material=material+excluded.material,gold=gold+excluded.gold,claimed=1`);
  const give = db.prepare("INSERT OR IGNORE INTO equipment_items VALUES (?,?)");
  const target = db.prepare(`INSERT OR IGNORE INTO awakening_targets
    (character_id,item_id,name,slot,enhancement,family) VALUES (?, ?, ?, 'mainhand', 0, ?)`);
  const giveStone = db.prepare(`INSERT OR IGNORE INTO awakening_stones
    (character_id,stone_id,name,family,skill_name,skill_effect,origin) VALUES (?,?,?,?,?,?,'initial')`);
  const items = db.prepare(`SELECT t.*, COALESCE(f.count,0) AS failures,
      s.stone_id, s.name AS stone_name
    FROM awakening_targets t JOIN equipment_items e USING(character_id,item_id)
    LEFT JOIN forge_failures f USING(character_id,item_id)
    LEFT JOIN awakening_stones s ON s.character_id=t.character_id AND s.attached_item_id=t.item_id
    WHERE t.character_id=? ORDER BY t.item_id`);
  const pay = db.prepare(`UPDATE forge_wallet SET material=material-?,gold=gold-?
    WHERE character_id=? AND material>=? AND gold>=?`);
  const stage = db.prepare("UPDATE awakening_targets SET enhancement=? WHERE character_id=? AND item_id=?");
  const failure = db.prepare(`INSERT INTO forge_failures VALUES (?,?,?)
    ON CONFLICT(character_id,item_id) DO UPDATE SET count=excluded.count`);
  const clearFailure = db.prepare("DELETE FROM forge_failures WHERE character_id=? AND item_id=?");
  const unconfirmed = db.prepare("SELECT 1 FROM awakening_receipts WHERE character_id=? AND acknowledged=0");
  const extract = db.prepare(`UPDATE awakening_stones SET attached_item_id=NULL, origin='recovered', source_name=?
    WHERE character_id=? AND attached_item_id=?`);
  const gems = db.prepare("SELECT name FROM forge_gems WHERE character_id=? AND item_id=? ORDER BY gem_id");
  const recoverGems = db.prepare("UPDATE forge_gems SET item_id=NULL WHERE character_id=? AND item_id=?");
  const recoveredGems = db.prepare("SELECT name FROM forge_gems WHERE character_id=? AND item_id IS NULL ORDER BY gem_id");
  const credit = db.prepare(`INSERT INTO forge_wallet (character_id,material) VALUES (?,?)
    ON CONFLICT(character_id) DO UPDATE SET material=material+excluded.material`);
  const unequip = db.prepare("DELETE FROM equipment_slots WHERE character_id=? AND item_id=?");
  const remove = db.prepare("DELETE FROM equipment_items WHERE character_id=? AND item_id=?");
  const tombstone = db.prepare("INSERT OR IGNORE INTO dismantled_equipment VALUES (?,?)");
  const removeTarget = db.prepare("DELETE FROM awakening_targets WHERE character_id=? AND item_id=?");
  const prior = db.prepare("SELECT action,item_id,result FROM forge_operations WHERE character_id=? AND request_id=?");
  const record = db.prepare("INSERT INTO forge_operations VALUES (?,?,?,?,?)");

  function claim(id) {
    if (wallet.get(id)?.claimed) return { ok: false, reason: "claimed" };
    if (!items.all(id).some(item => item.item_id === weapons[0])) {
      target.run(id, weapons[0], CATALOG[weapons[0]].name, family);
    }
    give.run(id, weapons[1]);
    target.run(id, weapons[1], CATALOG[weapons[1]].name, family);
    giveStone.run(id, RAID_SPIN.supportedStoneId, "수련 각성석", family, RAID_SPIN.awakenedName, RAID_SPIN.awakenedDescription);
    claimWallet.run(id, FORGE_TRIAL.startingMaterial, FORGE_TRIAL.startingGold);
    return { ok: true, action: "claim" };
  }

  function strengthen(id, item, expected) {
    if (item.enhancement !== expected) return { ok: false, reason: "stale" };
    if (item.enhancement >= 20) return { ok: false, reason: "cap" };
    const { material, gold, chance, guaranteeAfterFailures } = FORGE_TRIAL;
    if (!pay.run(material, gold, id, material, gold).changes) return { ok: false, reason: "funds" };
    const success = item.failures >= guaranteeAfterFailures || roll() < chance;
    const before = item.enhancement;
    const after = before + Number(success);
    const failures = success ? 0 : item.failures + 1;
    failure.run(id, item.item_id, failures);
    if (success) stage.run(after, id, item.item_id);
    return { ok: true, action: "strengthen", success, before, after, failures, material, gold, name: item.name };
  }

  function dismantle(id, item, expected) {
    if (item.enhancement !== expected) return { ok: false, reason: "stale" };
    if (!item.stone_id) return { ok: false, reason: "unawakened" };
    if (unconfirmed.get(id)) return { ok: false, reason: "pending" };
    const recovered = gems.all(id, item.item_id).map(gem => gem.name);
    if (extract.run(item.name, id, item.item_id).changes !== 1) throw new Error("Stone extraction failed");
    recoverGems.run(id, item.item_id);
    unequip.run(id, item.item_id);
    if (remove.run(id, item.item_id).changes !== 1) throw new Error("Equipment removal failed");
    tombstone.run(id, item.item_id);
    removeTarget.run(id, item.item_id);
    clearFailure.run(id, item.item_id);
    const material = salvage(item.enhancement);
    credit.run(id, material);
    return { ok: true, action: "dismantle", name: item.name, stoneName: item.stone_name, material, gems: recovered };
  }

  return {
    state(id) {
      equipment.ensure(id);
      const account = wallet.get(id);
      return {
        claimed: account?.claimed === 1, material: account?.material ?? 0, gold: account?.gold ?? 0,
        policy: FORGE_TRIAL, bagGems: recoveredGems.all(id).map(gem => gem.name),
        items: items.all(id).map(item => ({
          id: item.item_id, name: item.name, enhancement: item.enhancement,
          attack: (CATALOG[item.item_id]?.attack ?? 0) + item.enhancement,
          failures: item.failures, stoneName: item.stone_name,
          returns: { material: salvage(item.enhancement), gems: gems.all(id, item.item_id).map(gem => gem.name) }
        }))
      };
    },

    perform(id, { action, requestId, itemId = "", expected, confirmed }) {
      if (!validId(requestId) || !["claim", "strengthen", "dismantle"].includes(action) ||
        (action !== "claim" && (!validId(itemId) || !Number.isInteger(expected))) ||
        (action === "dismantle" && confirmed !== true)) return { ok: false, reason: "input" };

      equipment.ensure(id);
      db.exec("BEGIN IMMEDIATE");
      try {
        const previous = prior.get(id, requestId);
        let result;
        if (previous) {
          result = previous.action === action && previous.item_id === itemId
            ? JSON.parse(previous.result) : { ok: false, reason: "request" };
        } else {
          const item = action === "claim" ? null : items.all(id).find(row => row.item_id === itemId);
          if (action === "claim") result = claim(id);
          else if (!item) result = { ok: false, reason: "missing" };
          else if (action === "strengthen") result = strengthen(id, item, expected);
          else result = dismantle(id, item, expected);
          record.run(id, requestId, action, itemId, JSON.stringify(result));
        }
        db.exec("COMMIT");
        return { ...result, requestId };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}
