import { EAST, WEST, NORTH, SOUTH } from "./actor-facing.mjs";

// Provisional tuning for the GM-19 trial. The v1.18 effect is a forward whirlwind.
export const RAID_SPIN = Object.freeze({
  durationMs: 380, cooldownMs: 3200, radius: 53, raidNormalRadius: 64, awakenedTravel: 52,
  normalName: "회전 베기",
  awakenedName: "각성 회전 베기",
  awakenedDescription: "전진하는 회오리가 지나가는 범위에서 대상마다 한 번 타격합니다.",
  supportedStoneId: "forge-trial-stone"
});

// Trial raid skills for slots 2-5 (provisional values pending balance approval). The server owns cooldowns, range and effects.
export const RAID_SKILLS = Object.freeze({
  2: Object.freeze({ id: "power-strike", name: "강타", cooldownMs: 6000, range: 92, multiplier: 3, description: "보스 가까이에서 기본 피해의 3배를 한 번에 줍니다." }),
  3: Object.freeze({ id: "guard", name: "방어막", cooldownMs: 10000, durationMs: 1500, description: "1.5초 동안 돌진 피해를 받지 않습니다." }),
  4: Object.freeze({ id: "heal", name: "응급 치료", cooldownMs: 12000, healRatio: 0.4, description: "내 체력을 최대 체력의 40% 회복합니다." }),
  5: Object.freeze({ id: "ultimate", name: "대폭발", cooldownMs: 30000, range: 170, multiplier: 8, description: "넓은 범위로 기본 피해의 8배를 줍니다." })
});

export const SPIN_FACING_VECTOR = {
  [EAST]: [1, 0], [WEST]: [-1, 0], [NORTH]: [0, -1], [SOUTH]: [0, 1]
};

export function touchesSpinSweep(x0, y0, x1, y1, x, y, radius = RAID_SPIN.radius) {
  const dx = x1 - x0, dy = y1 - y0, length2 = dx * dx + dy * dy;
  const ratio = length2 ? Math.max(0, Math.min(1, ((x-x0)*dx + (y-y0)*dy) / length2)) : 0;
  return Math.hypot(x - x0 - dx * ratio, y - y0 - dy * ratio) <= radius;
}
