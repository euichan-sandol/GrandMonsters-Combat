// What the equipped weapon decides: the basic attack look, the active skill, the movement skill and which stat scales damage.
// Damage = level base + weapon attack + scaling stat x coef. No other stat adds to damage (INT does nothing for a sword).
// Support effects stay common: STR - a little max HP, DEX - crit chance / attack speed, INT - max MP / mana regen, VIT - max HP and defence (only HP is a rule today).
export const WEAPON_SETS = Object.freeze({
  sword: Object.freeze({ id: "sword", label: "검", icon: "⚔", scalingStat: "str", coef: 2, dash: "sprint",
    basic: Object.freeze({ label: "베기", effect: "slash" }), skill: Object.freeze({ id: "spin", label: "회전 베기", cooldownMs: 3200, description: "주변 원형 베기와 넓은 범위 넉백" }) }),
  bow: Object.freeze({ id: "bow", label: "활", icon: "🏹", scalingStat: "dex", coef: 2, dash: "roll",
    basic: Object.freeze({ label: "화살 사격", effect: "arrow" }), skill: Object.freeze({ id: "volley", label: "부채꼴 3발", cooldownMs: 4500, description: "전방 3방향으로 화살 3발" }) }),
  staff: Object.freeze({ id: "staff", label: "지팡이", icon: "✦", scalingStat: "int", coef: 2, dash: "blink",
    basic: Object.freeze({ label: "마법 구슬", effect: "orb" }), skill: Object.freeze({ id: "fireball", label: "파이어볼", cooldownMs: 5000, description: "큰 구슬 발사, 착탄 지점 범위 폭발" }) }),
});
export const WEAPON_TYPES = Object.freeze(Object.keys(WEAPON_SETS));
export const WEAPON_SWAP_GLOBAL_COOLDOWN_MS = 1500;     // after changing weapons the skill and the movement skill wait this long
// item id -> weapon type. Class weapons say what they are; every other main-hand item is a sword. `null` when nothing is held.
export const WEAPON_TYPE_OF_ITEM = Object.freeze({ "class-sword": "sword", "class-bow": "bow", "class-staff": "staff" });
export const weaponTypeOfItem = (id) => (typeof id === "string" && id ? (WEAPON_TYPE_OF_ITEM[id] ?? "sword") : null);
const SCALING_KEY = Object.freeze({ str: "str", dex: "dex", int: "int" });
// stats: allocated points + equipment bonuses, e.g. { str, dex, int }
export function weaponDamage({ baseAttack = 0, weaponAttack = 0, stats = {}, type = "sword" } = {}) {
  const set = WEAPON_SETS[type] ?? WEAPON_SETS.sword, key = SCALING_KEY[set.scalingStat];
  return baseAttack + weaponAttack + Math.floor((stats[key] ?? 0) * set.coef);
}
