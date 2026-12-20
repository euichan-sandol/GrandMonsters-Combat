// Pure timing samplers for the meadow's combat effects. No Phaser, no clock: every function takes the
// milliseconds `t` elapsed since its effect started and returns plain numbers, so it can be tested exactly.
// Effects are drawn offsets only; server coordinates are never changed. There is no screen shake.

export const FX = Object.freeze({
  windupMs: 80, // the attacker leans back...
  windupBackPx: 3, // ...by 3px
  strikeMs: 50, // then lunges forward
  strikeLungePx: 8,
  recoverMs: 120, // and eases back to rest
  flashMs: 60, // white flash on the target
  hitStopMs: 50, // attacker and target (only) freeze
  knockbackPx: 3, // target is pushed 3px away from the attacker, decelerating...
  knockbackMs: 80, // ...over 80ms, then settles back (the server position never moved)
  floatPx: 10, // damage number rises 10px...
  floatMs: 500, // ...while fading out over 500ms
  deathMs: 300, // a defeated monster blinks 3 times in 300ms
  deathBlinkMs: 50, // 6 slots of 50ms: on, off, on, off, on, off
  dropBouncePx: 6, // a new drop hops 6px...
  dropBounceMs: 250, // ...in 250ms
});

export const ATTACK_MS = FX.windupMs + FX.strikeMs + FX.recoverMs; // 250
export const KNOCKBACK_TOTAL_MS = FX.knockbackMs * 2;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ok = (t) => Number.isFinite(t) && t >= 0;

// Phase of the attacker's animation: windup -> strike -> recover -> done.
export function attackPhase(t) {
  if (!ok(t)) return "none";
  if (t < FX.windupMs) return "windup";
  if (t < FX.windupMs + FX.strikeMs) return "strike";
  if (t < ATTACK_MS) return "recover";
  return "done";
}

// Attacker offset along its facing (px): 0 -> -3 (windup), -3 -> +8 (strike), +8 -> 0 (recover).
export function attackOffset(t) {
  if (!ok(t) || t >= ATTACK_MS) return 0;
  if (t < FX.windupMs) return -FX.windupBackPx * (t / FX.windupMs);
  const s = t - FX.windupMs;
  if (s < FX.strikeMs) return -FX.windupBackPx + (FX.strikeLungePx + FX.windupBackPx) * (s / FX.strikeMs);
  return FX.strikeLungePx * (1 - (s - FX.strikeMs) / FX.recoverMs);
}

// Hit stop: the effect clock stands still for `stopMs` once it reaches `stopAt`.
export function stoppedTime(t, stopAt, stopMs = FX.hitStopMs) {
  if (!ok(t)) return 0;
  if (t <= stopAt) return t;
  if (t < stopAt + stopMs) return stopAt;
  return t - stopMs;
}
export const hitStopActive = (t) => ok(t) && t < FX.hitStopMs;

export const flashAmount = (t) => (ok(t) && t < FX.flashMs ? 1 : 0);

// Target knockback (px, away from the attacker): frozen during the hit stop, then a decelerating
// push of 3px in 80ms (ease-out), then back to 0 in another 80ms.
export function knockbackOffset(t) {
  if (!ok(t)) return 0;
  const k = t - FX.hitStopMs;
  if (k <= 0 || k >= KNOCKBACK_TOTAL_MS) return 0;
  if (k < FX.knockbackMs) {
    const u = k / FX.knockbackMs;
    return FX.knockbackPx * (1 - (1 - u) * (1 - u));
  }
  return FX.knockbackPx * (1 - (k - FX.knockbackMs) / FX.knockbackMs);
}

// Damage number: rises 10px and fades out over 500ms.
export function floatText(t) {
  if (!ok(t)) return { dy: 0, alpha: 1, done: false };
  const u = clamp01(t / FX.floatMs);
  return { dy: -FX.floatPx * u, alpha: 1 - u, done: t >= FX.floatMs };
}

// Defeat: 3 blinks in 300ms, hidden when finished.
export function deathBlink(t) {
  if (!ok(t)) return { visible: true, done: false };
  if (t >= FX.deathMs) return { visible: false, done: true };
  return { visible: Math.floor(t / FX.deathBlinkMs) % 2 === 0, done: false };
}

// Drop hop: a 6px arc over 250ms (dy is negative = up).
export function dropBounce(t) {
  if (!ok(t) || t >= FX.dropBounceMs) return 0;
  return -FX.dropBouncePx * Math.sin(Math.PI * (t / FX.dropBounceMs));
}
