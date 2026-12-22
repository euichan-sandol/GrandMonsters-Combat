// Class movement skills ("dash"), shared by the server (authoritative) and the client (cooldown UI, effects). Numbers are provisional.
//   sprint (sword, 전사): +90% speed for 1.2 s    roll (bow, 궁수): a 72px tumble in 0.2 s with a short invulnerable window
//   blink (staff, 마법사): instant teleport up to 112px (3.5 tiles), stopping in front of walls
export const DASH = Object.freeze({
  sprint: Object.freeze({ kind: "sprint", label: "전력 질주", cooldownMs: 5000, durationMs: 1200, speedMul: 1.9 }),
  roll: Object.freeze({ kind: "roll", label: "구르기", cooldownMs: 3000, durationMs: 200, distance: 72, invulnMs: 350 }),
  blink: Object.freeze({ kind: "blink", label: "점멸", cooldownMs: 4000, distance: 112 }),
});
export const dashKindForStyle = (style) => ({ sword: "sprint", bow: "roll", staff: "blink" })[style] ?? "sprint";
const FACING_VEC = { "-1": [-1, 0], 1: [1, 0], 2: [0, -1], 3: [0, 1] };
// unit direction from a request {x,y} (-1..1) or, when it is zero, from the facing (-1 west, 1 east, 2 north, 3 south)
export function dashDirection(x, y, facing) {
  if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1 && Math.abs(y) <= 1 && (x !== 0 || y !== 0)) { const l = Math.hypot(x, y); return [x / l, y / l]; }
  return FACING_VEC[facing] ?? [0, 1];
}
// Walks up to `distance` px along (dx,dy) in 8px steps through `move(x,y,ox,oy) -> {x,y}` and stops at the first step that does not advance.
export function walkUntilBlocked(x, y, dx, dy, distance, move) {
  const STEP = 8; let cx = x, cy = y;
  for (let left = distance; left > 0; left -= STEP) {
    const s = Math.min(STEP, left), r = move(cx, cy, dx * s, dy * s);
    if (Math.hypot(r.x - cx, r.y - cy) < s * 0.5) break;
    cx = r.x; cy = r.y;
  }
  return { x: cx, y: cy };
}
// a running dash of one player: { kind, until, vx, vy, mul, invulnUntil } or null. start() validates the cooldown.
export function startDash(state, kind, now, dir, pos, move) {
  const d = DASH[kind]; if (!d) return { ok: false, reason: "bad-kind" };
  if (now < (state.dashReadyAt ?? 0)) return { ok: false, reason: "cooldown", remainingMs: state.dashReadyAt - now, kind };
  state.dashReadyAt = now + d.cooldownMs;
  const [dx, dy] = dir;
  if (kind === "blink") { const to = walkUntilBlocked(pos.x, pos.y, dx, dy, d.distance, move); return { ok: true, kind, cooldownMs: d.cooldownMs, from: { ...pos }, to, boost: null }; }
  if (kind === "roll") { state.invulnUntil = now + d.invulnMs; return { ok: true, kind, cooldownMs: d.cooldownMs, from: { ...pos }, to: null, boost: { kind, until: now + d.durationMs, vx: dx * d.distance / (d.durationMs / 1000), vy: dy * d.distance / (d.durationMs / 1000), mul: 1 } }; }
  return { ok: true, kind, cooldownMs: d.cooldownMs, from: { ...pos }, to: null, boost: { kind, until: now + d.durationMs, vx: 0, vy: 0, mul: d.speedMul } };
}
