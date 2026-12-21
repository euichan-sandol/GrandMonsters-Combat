// Frame selection for the external monster sheets (acorn 48px, kkureutan 64px): rows idle(2) attack(3) hit(2),
// `columns` cells per row (see art-slots.json). Pure: no Phaser, no clock.
export const MOB_TIMING = Object.freeze({ idle: [333, 333], attack: [80, 50, 120], hit: [80, 140] });
export const HIT_WINDOW_MS = MOB_TIMING.hit[0] + MOB_TIMING.hit[1];

const rowOf = (spec, action) => Math.max(0, spec.layout.indexOf(action));
export function cellIndex(spec, action, frame) {
  const row = rowOf(spec, action), n = spec.frames[row];
  return row * spec.columns + Math.min(n - 1, Math.max(0, frame));
}
// action: "idle" loops; "attack"/"hit" hold their last frame. Returns the cell index in the sheet.
export function mobFrame(spec, action, elapsedMs) {
  const timing = MOB_TIMING[action] ?? MOB_TIMING.idle, total = timing.reduce((a, b) => a + b, 0);
  const t = action === "idle" ? ((elapsedMs % total) + total) % total : Math.min(Math.max(0, elapsedMs), total - 1);
  let end = 0, frame = timing.findIndex(ms => (end += ms) > t);
  if (frame < 0) frame = timing.length - 1;
  return cellIndex(spec, action, frame);
}
// Raid boss: hit flinch wins; telegraph = windup, charge = lunge, first moments of recover = follow-through; else idle.
export function bossFrame(spec, { phase, elapsed = 0, hitSince = Infinity, now = 0 }) {
  if (hitSince >= 0 && hitSince < HIT_WINDOW_MS) return mobFrame(spec, "hit", hitSince);
  if (phase === "telegraph") return cellIndex(spec, "attack", 0);
  if (phase === "charge") return cellIndex(spec, "attack", 1);
  if (phase === "recover" && elapsed < 300) return cellIndex(spec, "attack", 2);
  return mobFrame(spec, "idle", now);
}
