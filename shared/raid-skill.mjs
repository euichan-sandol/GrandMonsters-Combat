import { EAST, WEST, NORTH, SOUTH } from "./actor-facing.mjs";

// Provisional tuning for the GM-19 trial. The v1.18 effect is a forward whirlwind.
export const RAID_SPIN = Object.freeze({
  durationMs: 380, cooldownMs: 3200, radius: 53, raidNormalRadius: 64, awakenedTravel: 52,
  normalName: "회전 베기",
  awakenedName: "각성 회전 베기",
  awakenedDescription: "전진하는 회오리가 지나가는 범위에서 대상마다 한 번 타격합니다.",
  supportedStoneId: "forge-trial-stone"
});

export const SPIN_FACING_VECTOR = {
  [EAST]: [1, 0], [WEST]: [-1, 0], [NORTH]: [0, -1], [SOUTH]: [0, 1]
};

export function touchesSpinSweep(x0, y0, x1, y1, x, y, radius = RAID_SPIN.radius) {
  const dx = x1 - x0, dy = y1 - y0, length2 = dx * dx + dy * dy;
  const ratio = length2 ? Math.max(0, Math.min(1, ((x-x0)*dx + (y-y0)*dy) / length2)) : 0;
  return Math.hypot(x - x0 - dx * ratio, y - y0 - dy * ratio) <= radius;
}
