// Common coordinates and bounds for the first, manually controlled raid.
export const RAID = Object.freeze({ width: 960, height: 540, spawnX: 480, spawnY: 450,
  bossX: 480, bossY: 190, bossHp: 300, speed: 140, attackRange: 58,
  attackCooldownMs: 350, dodgeDistance: 40, dodgeMs: 180, invulnerableMs: 250 });
export const RAID_GATE = Object.freeze({ x: 640, y: 318, radius: 24 });
export const RAID_RETURN = Object.freeze({ x: 640, y: 355 });

export function nearRaidGate(x, y) {
  return Number.isFinite(x) && Number.isFinite(y) &&
    Math.hypot(x - RAID_GATE.x, y - RAID_GATE.y) <= RAID_GATE.radius;
}
export function raidPoint(x, y) {
  // The inner edge of the painted oval is the walkable arena.
  const cx = RAID.width / 2, cy = RAID.height / 2, rx = 440, ry = 228;
  const dx = x - cx, dy = y - cy, d = Math.hypot(dx / rx, dy / ry);
  return d > 1 ? { x: cx + dx / d, y: cy + dy / d } : { x, y };
}
export function moveRaid(x, y, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
  const canStand = (a, b) => Math.hypot(a - RAID.bossX, b - RAID.bossY) >= 27;
  for (let i = 0; i < steps; i++) {
    let p = raidPoint(x + dx / steps, y);
    if (canStand(p.x, p.y)) { x = p.x; y = p.y; }
    p = raidPoint(x, y + dy / steps);
    if (canStand(p.x, p.y)) { x = p.x; y = p.y; }
  }
  return { x, y };
}
export function raidDirection(x, y) {
  if (![x, y].every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1)) return null;
  const n = Math.hypot(x, y);
  return n > 1 ? { x: x / n, y: y / n } : { x, y };
}
