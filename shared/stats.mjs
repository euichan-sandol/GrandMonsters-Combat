// Character growth rules shared by the server (authoritative) and the client (display only).
// +3 stat points per level; STR raises damage, VIT raises max HP and so heal amounts, AGI shortens cooldowns and adds a little speed.
export const POINTS_PER_LEVEL = 3;
export const STAT_KEYS = Object.freeze(["str", "dex", "int", "vit", "agi"]);
export const STR_ATTACK = 2;          // +2 attack per STR point
export const VIT_HP = 10;             // +10 raid max HP per VIT point
export const AGI_COOLDOWN = 0.02, AGI_COOLDOWN_CAP = 0.3; // -2% cooldown per point, at most -30%
export const AGI_SPEED = 0.01, AGI_SPEED_CAP = 0.15;      // +1% move speed per point, at most +15%
export const JOB_MIN_LEVEL = 3;

// First-tier jobs. Numbers are provisional and live only here so balance changes touch one file.
export const JOBS = Object.freeze({
  adventurer: Object.freeze({ id: "adventurer", name: "모험가", icon: "⚔", color: "#e8d7a0", hpBonus: 0, rangeBonus: 0, skillRange: 1, strikeMul: 1, ultimateMul: 1, guardMs: 0,
    description: "균형형. 기본 스킬 그대로." }),
  warrior: Object.freeze({ id: "warrior", name: "전사", icon: "🛡", color: "#ff9a7a", hpBonus: 40, rangeBonus: 0, skillRange: 1, strikeMul: 1.35, ultimateMul: 1.1, guardMs: 600,
    description: "높은 체력. 강타 +35%, 방어막 +0.6초." }),
  mage: Object.freeze({ id: "mage", name: "마법사", icon: "✦", color: "#9ab8ff", hpBonus: -10, rangeBonus: 70, skillRange: 1.5, strikeMul: 1, ultimateMul: 1.25, guardMs: 0,
    description: "원거리. 기본 공격 사거리 +70, 스킬 사거리 ×1.5, 궁극기 +25%." }),
});
export const isJob = (id) => typeof id === "string" && Object.hasOwn(JOBS, id);

export function pointsSpent(s) { return STAT_KEYS.reduce((n, k) => n + (s?.[k] ?? 0), 0); }
export const pointsEarned = (level) => Math.max(0, (Math.floor(level) - 1) * POINTS_PER_LEVEL);

// Everything the combat code needs from a build, as plain multipliers.
export function buildEffects({ str = 0, vit = 0, agi = 0, job = "adventurer" } = {}) {
  const j = JOBS[job] ?? JOBS.adventurer;
  return {
    job: j.id, attackBonus: str * STR_ATTACK, hpBonus: vit * VIT_HP + j.hpBonus,
    cooldownMul: 1 - Math.min(AGI_COOLDOWN_CAP, agi * AGI_COOLDOWN), speedMul: 1 + Math.min(AGI_SPEED_CAP, agi * AGI_SPEED),
    rangeBonus: j.rangeBonus, skillRange: j.skillRange, strikeMul: j.strikeMul, ultimateMul: j.ultimateMul, guardMs: j.guardMs,
  };
}
