import { RAID_SPIN } from "../../shared/raid-skill.mjs";

export function createRaidSkills(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS raid_skill_cooldowns (
      character_id TEXT PRIMARY KEY, ready_at INTEGER NOT NULL
    );
  `);
  const eligible = db.prepare(`
    SELECT 1
    FROM equipment_slots e
      JOIN equipment_items i ON i.character_id=e.character_id AND i.item_id=e.item_id
      JOIN awakening_targets t ON t.character_id=e.character_id AND t.item_id=e.item_id
      JOIN awakening_stones s ON s.character_id=e.character_id AND s.attached_item_id=e.item_id
    WHERE e.character_id=? AND e.slot='mainhand' AND t.slot=e.slot
      AND t.enhancement=20 AND t.family=s.family AND s.stone_id=?
  `);
  const lookup = db.prepare("SELECT ready_at FROM raid_skill_cooldowns WHERE character_id=?");
  const reserve = db.prepare(`
    INSERT INTO raid_skill_cooldowns VALUES (?,?)
    ON CONFLICT(character_id) DO UPDATE SET ready_at=excluded.ready_at WHERE ready_at<=?
  `);
  return {
    profile(id, now) {
      const awakened = !!eligible.get(id, RAID_SPIN.supportedStoneId);
      const readyAt = lookup.get(id)?.ready_at ?? 0;
      return {
        awakened,
        name: awakened ? RAID_SPIN.awakenedName : RAID_SPIN.normalName,
        remainingMs: Math.max(0, readyAt - now)
      };
    },
    reserve(id, now, cooldownMul = 1) {
      return reserve.run(id, now + Math.round(RAID_SPIN.cooldownMs * cooldownMul), now).changes === 1;
    }
  };
}
