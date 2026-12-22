// Server-side monster behaviour for the meadow: idle <-> patrol, chase when a player comes close, attack in range, then a cooldown.
// Slime lunges, goblin swings a club, mushroom fires a spore projectile (a real moving hitbox). Dying and respawning stay in field-simulation.
// Numbers are provisional. The module is driven once per tick by FieldSimulation.stepMobAi(); it never touches sockets or the DB.
import { moveInFieldWorld, fieldIsWalkable, MOB_KIND_OF } from "../shared/field.mjs";

export const MOB_AI = Object.freeze({
  slime:    Object.freeze({ speed: 52, sense: 95, leash: 220, patrolR: 38, range: 30, windupMs: 380, strikeMs: 200, cooldownMs: 1600, damage: 8, lunge: 40, hitR: 17 }),
  goblin:   Object.freeze({ speed: 66, sense: 115, leash: 240, patrolR: 48, range: 30, windupMs: 420, strikeMs: 140, cooldownMs: 1900, damage: 12, hitR: 34 }),
  mushroom: Object.freeze({ speed: 16, sense: 160, leash: 160, patrolR: 20, range: 150, windupMs: 520, strikeMs: 60, cooldownMs: 3000, damage: 7, sporeSpeed: 150, sporeLifeMs: 1500, sporeR: 8 }),
});
export const PLAYER_RADIUS = 10;
export const kindOfSpawnIndex = (i) => MOB_KIND_OF[((i % MOB_KIND_OF.length) + MOB_KIND_OF.length) % MOB_KIND_OF.length];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);

// ctx: { players: Map, monsters: Map, spores: Map, now, dt, hurt(player, damage, srcInfo), emit(type, payload), makeId() }
export function initMob(m) {
  const kind = kindOfSpawnIndex(m.spawnIndex);
  m.kind = kind; m.sx = m.x; m.sy = m.y; m.ai = "idle"; m.aiUntil = 0; m.tx = m.x; m.ty = m.y; m.atkReadyAt = 0; m.phaseAt = 0; m.target = null; m.fx = 1; m.lunge = null;
}
export function stepMobs(ctx) {
  const { monsters, players, now, dt } = ctx;
  for (const m of monsters.values()) {
    if (m.state !== "alive") continue;
    const cfg = MOB_AI[m.kind]; if (!cfg) continue;      // the acorn stays where it is
    stepMob(ctx, m, cfg);
  }
  stepSpores(ctx);
}
function nearestPlayer(m, players, maxD) {
  let best = null, bd = maxD;
  for (const p of players.values()) { if (p.dead) continue; const d = dist(m, p); if (d < bd) { best = p; bd = d; } }
  return best;
}
function walk(m, toX, toY, speed, dt) {
  const dx = toX - m.x, dy = toY - m.y, d = Math.hypot(dx, dy); if (d < 1) return false;
  const step = Math.min(d, speed * dt), r = moveInFieldWorld(m.x, m.y, dx / d * step, dy / d * step);
  const moved = r.x !== m.x || r.y !== m.y; if (Math.abs(dx) > 1) m.fx = Math.sign(dx);
  m.x = r.x; m.y = r.y; return moved;
}
function stepMob(ctx, m, cfg) {
  const { now, dt, players } = ctx;
  // ---- attack phases (the monster stands still, except the slime's lunge)
  if (m.ai === "windup") {
    const t = players.get(m.target) ?? null;
    if (t && !t.dead && Math.abs(t.x - m.x) > 1) m.fx = Math.sign(t.x - m.x);
    if (now >= m.phaseAt) {
      m.ai = "strike"; m.phaseAt = now + cfg.strikeMs; m.hit = false;
      if (m.kind === "mushroom") fireSpore(ctx, m, cfg, t);
      if (m.kind === "slime" && t) { const d = Math.max(1, dist(m, t)); m.lunge = { vx: (t.x - m.x) / d, vy: (t.y - m.y) / d }; }
    }
    return;
  }
  if (m.ai === "strike") {
    if (m.kind === "slime" && m.lunge) { const k = cfg.lunge / (cfg.strikeMs / 1000) * dt, r = moveInFieldWorld(m.x, m.y, m.lunge.vx * k, m.lunge.vy * k); m.x = r.x; m.y = r.y; }
    if (!m.hit && m.kind !== "mushroom") {              // contact check while the strike lasts
      for (const p of players.values()) {
        if (p.dead) continue;
        const inRange = dist(m, p) <= (m.kind === "goblin" ? cfg.hitR : cfg.hitR);
        const facing = m.kind !== "goblin" || (p.x - m.x) * m.fx >= -4;     // the club only reaches in front
        if (inRange && facing) { m.hit = true; ctx.hurt(p, cfg.damage, { kind: m.kind, x: m.x, y: m.y }); break; }
      }
    }
    if (now >= m.phaseAt) { m.ai = "cooldown"; m.aiUntil = now + cfg.cooldownMs; m.atkReadyAt = m.aiUntil; m.lunge = null; }
    return;
  }
  if (m.ai === "cooldown") { if (now >= m.aiUntil) { m.ai = "idle"; m.aiUntil = now + rnd(400, 1200); } else return; }
  // ---- awareness
  const near = nearestPlayer(m, players, cfg.sense);
  const homeD = Math.hypot(m.x - m.sx, m.y - m.sy);
  if (near && homeD < cfg.leash) {
    m.target = near.sid;
    const d = dist(m, near);
    if (d <= cfg.range && now >= m.atkReadyAt) { m.ai = "windup"; m.phaseAt = now + cfg.windupMs; return; }
    m.ai = "chase";
    if (m.kind === "mushroom") { if (Math.abs(near.x - m.x) > 1) m.fx = Math.sign(near.x - m.x); return; }   // mushrooms hold their ground
    if (d > cfg.range * 0.8) walk(m, near.x, near.y, cfg.speed, dt);
    return;
  }
  m.target = null;
  if (m.ai === "chase") { m.ai = "idle"; m.aiUntil = now + 600; }
  // ---- patrol / idle
  if (m.ai === "idle") {
    if (now >= m.aiUntil) { const a = rnd(0, Math.PI * 2), r = rnd(cfg.patrolR * 0.3, cfg.patrolR); m.tx = m.sx + Math.cos(a) * r; m.ty = m.sy + Math.sin(a) * r; if (!fieldIsWalkable(m.tx, m.ty)) { m.tx = m.sx; m.ty = m.sy; } m.ai = "patrol"; m.aiUntil = now + rnd(2000, 3500); }
  } else if (m.ai === "patrol") {
    const moved = walk(m, m.tx, m.ty, cfg.speed * 0.55, dt);
    if (!moved || now >= m.aiUntil || Math.hypot(m.x - m.tx, m.y - m.ty) < 2) { m.ai = "idle"; m.aiUntil = now + rnd(900, 2400); }
  } else { m.ai = "idle"; m.aiUntil = now + 500; }
}
function fireSpore(ctx, m, cfg, t) {
  if (!t || t.dead) return;
  const d = Math.max(1, dist(m, t)), vx = (t.x - m.x) / d * cfg.sporeSpeed, vy = (t.y - m.y) / d * cfg.sporeSpeed;
  const id = ctx.makeId(), sp = { id, x: m.x, y: m.y - 12, vx, vy, until: ctx.now + cfg.sporeLifeMs, damage: cfg.damage, r: cfg.sporeR };
  ctx.spores.set(id, sp);
  ctx.emit("spore", { id, x: sp.x, y: sp.y, vx, vy, ttl: cfg.sporeLifeMs });
}
function stepSpores(ctx) {
  const { spores, players, now, dt } = ctx;
  for (const [id, sp] of [...spores]) {
    sp.x += sp.vx * dt; sp.y += sp.vy * dt;
    let end = now >= sp.until || !fieldIsWalkable(sp.x, sp.y + 12);
    if (!end) for (const p of players.values()) {
      if (p.dead) continue;
      if (Math.hypot(p.x - sp.x, (p.y - 10) - sp.y) <= sp.r + PLAYER_RADIUS) { ctx.hurt(p, sp.damage, { kind: "spore", x: sp.x, y: sp.y }); end = true; break; }
    }
    if (end) { spores.delete(id); ctx.emit("spore-end", { id, x: sp.x, y: sp.y }); }
  }
}
