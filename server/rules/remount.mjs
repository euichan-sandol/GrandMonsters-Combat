import { RAID_SPIN } from "../../shared/raid-skill.mjs";
const isId = value => typeof value === "string" && /^[\w-]{1,64}$/.test(value);
const compatible = (target, stone) => target.enhancement === 20 &&
  ["mainhand", "species"].includes(target.slot) && target.family === stone.family;

export function ensureAwakeningTargets(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS awakening_targets (
      character_id TEXT NOT NULL, item_id TEXT NOT NULL, name TEXT NOT NULL,
      slot TEXT NOT NULL, enhancement INTEGER NOT NULL, family TEXT NOT NULL,
      PRIMARY KEY (character_id, item_id)
    );
  `);
}

export function createRemount(db) {
  ensureAwakeningTargets(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS awakening_stones (
      character_id TEXT NOT NULL, stone_id TEXT NOT NULL, name TEXT NOT NULL,
      family TEXT NOT NULL, skill_name TEXT NOT NULL, skill_effect TEXT NOT NULL,
      source_name TEXT, attached_item_id TEXT,
      PRIMARY KEY (character_id, stone_id), UNIQUE (character_id, attached_item_id)
    );
    CREATE TABLE IF NOT EXISTS awakening_receipts (
      character_id TEXT NOT NULL, request_id TEXT NOT NULL, item_id TEXT NOT NULL,
      stone_id TEXT NOT NULL, result TEXT NOT NULL, acknowledged INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (character_id, request_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS awakening_one_pending
      ON awakening_receipts (character_id) WHERE acknowledged=0;
  `);
  if (!db.prepare("PRAGMA table_info(awakening_stones)").all().some(column => column.name === "origin")) {
    db.exec("ALTER TABLE awakening_stones ADD COLUMN origin TEXT NOT NULL DEFAULT 'recovered'");
  }
  // Existing trial stones predate the combat effect. Old receipts remain historical.
  db.prepare("UPDATE awakening_stones SET skill_name=?, skill_effect=? WHERE stone_id=? AND skill_effect IN (?, ?)")
    .run(RAID_SPIN.awakenedName, RAID_SPIN.awakenedDescription, RAID_SPIN.supportedStoneId, "수련용 각성 변형의 표시입니다.", "전진하는 회오리가 지나가는 범위에서 보스를 한 번 타격합니다.");
  const targets = db.prepare(`
    SELECT t.* FROM awakening_targets t
    JOIN equipment_items e ON e.character_id=t.character_id AND e.item_id=t.item_id
    WHERE t.character_id=? AND NOT EXISTS (
      SELECT 1 FROM awakening_stones s WHERE s.character_id=t.character_id AND s.attached_item_id=t.item_id
    ) ORDER BY t.item_id
  `);
  const stones = db.prepare("SELECT * FROM awakening_stones WHERE character_id=? AND attached_item_id IS NULL ORDER BY stone_id");
  const receipt = db.prepare("SELECT * FROM awakening_receipts WHERE character_id=? AND request_id=?");
  const pending = db.prepare("SELECT result FROM awakening_receipts WHERE character_id=? AND acknowledged=0");
  const attach = db.prepare("UPDATE awakening_stones SET attached_item_id=? WHERE character_id=? AND stone_id=? AND attached_item_id IS NULL");
  const save = db.prepare("INSERT INTO awakening_receipts (character_id,request_id,item_id,stone_id,result) VALUES (?,?,?,?,?)");
  const acknowledge = db.prepare("UPDATE awakening_receipts SET acknowledged=1 WHERE character_id=? AND request_id=? AND acknowledged=0");

  function state(id) {
    return {
      targets: targets.all(id).map(t => ({
        id: t.item_id, name: t.name, slot: t.slot, enhancement: t.enhancement, family: t.family
      })),
      stones: stones.all(id).map(s => ({
        id: s.stone_id, name: s.name, family: s.family, skillName: s.skill_name, skillEffect: s.skill_effect, origin: s.origin
      })),
      completed: JSON.parse(pending.get(id)?.result ?? "null")
    };
  }

  function remount(id, { requestId, itemId, stoneId }) {
    const fail = reason => ({ ok: false, reason, requestId: isId(requestId) ? requestId : null });
    if (![requestId, itemId, stoneId].every(isId)) return fail("input");
    db.exec("BEGIN IMMEDIATE");
    try {
      const prior = receipt.get(id, requestId);
      let response;
      if (prior) {
        response = prior.item_id === itemId && prior.stone_id === stoneId
          ? { ok: true, requestId } : fail("request");
      } else if (pending.get(id)) {
        response = fail("pending");
      } else {
        const target = targets.all(id).find(t => t.item_id === itemId);
        const stone = stones.all(id).find(s => s.stone_id === stoneId);
        if (!target || !stone) response = fail("missing");
        else if (!compatible(target, stone)) response = fail("incompatible");
        else {
          const completed = {
            requestId, itemName: target.name, enhancement: target.enhancement, slot: target.slot,
            stoneName: stone.name, skillName: stone.skill_name, skillEffect: stone.skill_effect, mode: stone.origin === "initial" ? "mount" : "remount"
          };
          const source = stone.source_name?.trim();
          if (source) completed.sourceName = source;
          if (attach.run(itemId, id, stoneId).changes !== 1) throw new Error("Remount attachment failed");
          save.run(id, requestId, itemId, stoneId, JSON.stringify(completed));
          response = { ok: true, requestId };
        }
      }
      db.exec("COMMIT");
      return response;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return {
    state, remount,
    acknowledge(id, requestId) {
      if (isId(requestId)) acknowledge.run(id, requestId);
    }
  };
}
