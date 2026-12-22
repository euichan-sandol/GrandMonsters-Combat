// Common coordinates and bounds for the first, manually controlled raid.
export const RAID = Object.freeze({ width: 960, height: 540, spawnX: 480, spawnY: 450,
  bossX: 480, bossY: 190, bossHp: 1000, speed: 140, attackRange: 58,
  attackCooldownMs: 350, dodgeDistance: 40, dodgeMs: 180, invulnerableMs: 250,
  playerHp: 100, hitDamage: 25, hitImmuneMs: 600, knockDistance: 12, knockMs: 150,
  aggroRange: 220, chargeRange: 140, chargeWidth: 24, telegraphMs: 700,
  chargeMs: 250, recoverMs: 1200, wipeMs: 2000, perfectMs: 200 });
// The expedition entrance is the arch at the north of the village (opening x 475..581); players return in front of it.
export const RAID_GATE = Object.freeze({ x: 528, y: 176, radius: 24 });
export const RAID_RETURN = Object.freeze({ x: 528, y: 214 });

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
export function moveRaid(x, y, dx, dy, bossX = RAID.bossX, bossY = RAID.bossY) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
  const canStand = (a, b) => {
    const next = Math.hypot(a - bossX, b - bossY), current = Math.hypot(x - bossX, y - bossY);
    return next >= 27 || (current < 27 && next >= current);
  };
  for (let i = 0; i < steps; i++) {
    let p = raidPoint(x + dx / steps, y);
    if (canStand(p.x, p.y)) { x = p.x; y = p.y; }
    p = raidPoint(x, y + dy / steps);
    if (canStand(p.x, p.y)) { x = p.x; y = p.y; }
  }
  return { x, y };
}

// Clip a straight charge to the walkable ellipse. The same path is sent to clients.
export function chargePath(x, y, targetX, targetY) {
  const length = Math.hypot(targetX - x, targetY - y);
  const dx = length ? (targetX - x) / length : 0, dy = length ? (targetY - y) / length : 1;
  const ox = (x - RAID.width / 2) / 440, oy = (y - RAID.height / 2) / 228;
  const vx = dx / 440, vy = dy / 228;
  const a = vx * vx + vy * vy, b = 2 * (ox * vx + oy * vy), c = ox * ox + oy * oy - 1;
  const edge = Math.max(0, (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a));
  const distance = Math.min(RAID.chargeRange, edge);
  return { x, y, endX: x + dx * distance, endY: y + dy * distance,
    wall: edge <= RAID.chargeRange };
}

export function chargePoint(path, t) {
  const f = Math.max(0, Math.min(1, t));
  return { x: path.x + (path.endX - path.x) * f, y: path.y + (path.endY - path.y) * f };
}

export function chargeDuration(path) {
  const length = Math.hypot(path.endX - path.x, path.endY - path.y);
  return Math.max(1, Math.min(RAID.chargeMs, RAID.chargeMs * length / RAID.chargeRange));
}

// Test only the strip swept since the previous server tick.
export function inChargeStrip(x, y, path, from = 0, to = 1) {
  const dx = path.endX - path.x, dy = path.endY - path.y, n = Math.hypot(dx, dy);
  if (n < 1e-6) return false;
  const along = ((x - path.x) * dx + (y - path.y) * dy) / (n * n);
  const across = Math.abs((x - path.x) * dy - (y - path.y) * dx) / n;
  return along >= from - 1e-9 && along <= to + 1e-9 && across <= RAID.chargeWidth / 2;
}
export function raidDirection(x, y) {
  if (![x, y].every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1)) return null;
  const n = Math.hypot(x, y);
  return n > 1 ? { x: x / n, y: y / n } : { x, y };
}
