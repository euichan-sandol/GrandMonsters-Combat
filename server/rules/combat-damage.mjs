// The one place that turns a character's level, held weapon, stats and gear into attack damage (basic attack and active skills).
// level base + weapon attack + (scaling stat of the held weapon + gear bonus of that stat) x coef. Nothing else adds to damage.
import { weaponDamage, WEAPON_SETS } from "../../shared/weapon-sets.mjs";
export function combatDamage(rewards, equipment, characterId, typeOverride) {
  const p = rewards.progress(characterId);
  const type = typeOverride ?? equipment.weaponType?.(characterId) ?? "sword";
  const key = (WEAPON_SETS[type] ?? WEAPON_SETS.sword).scalingStat;
  const stats = { [key]: (p.stats?.[key] ?? 0) + (equipment.statBonus?.(characterId, key) ?? 0) };
  return weaponDamage({ baseAttack: p.baseAttack, weaponAttack: equipment.attackBonus(characterId), stats, type });
}
