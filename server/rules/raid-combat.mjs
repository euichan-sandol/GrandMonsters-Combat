import { RAID, raidDirection, moveRaid } from "../../shared/raid.mjs";

// The server owns positions, cooldowns, damage and dodge distance.
export class RaidCombat {
  constructor({ damage = () => 10, emit = () => {} } = {}) {
    this.damage = damage;
    this.emit = emit;
    this.players = new Map();
    this.hp = RAID.bossHp;
    this.phase = "ready";
  }
  add(sid, info, now = Date.now()) {
    if (this.players.has(sid) || this.players.size >= 2) return null;
    const occupied = [...this.players.values()][0];
    const x = occupied && Math.abs(occupied.x - RAID.spawnX) < 30 ? RAID.spawnX + 60 : RAID.spawnX;
    const p = { ...info, x, y: RAID.spawnY,
      facing: 1, moving: false, invulnerable: false, dx: 0, dy: 0, inputAt: now,
      attackAt: -Infinity, dodgeUntil: 0, immuneUntil: 0, dodge: null };
    this.players.set(sid, p);
    return p;
  }
  remove(sid) { this.players.delete(sid); }
  input(sid, x, y, now = Date.now()) {
    const p = this.players.get(sid), d = raidDirection(x, y);
    if (!p || !d) return false;
    p.dx = d.x; p.dy = d.y; p.inputAt = now;
    return true;
  }
  attack(sid, now = Date.now()) {
    const p = this.players.get(sid);
    if (!p || now < p.dodgeUntil || now - p.attackAt < RAID.attackCooldownMs || this.hp <= 0) return false;
    p.attackAt = now;
    const hit = Math.hypot(p.x - RAID.bossX, p.y - RAID.bossY) <= RAID.attackRange;
    let damage = 0;
    if (hit) {
      damage = Math.max(1, Math.min(10000, Math.floor(this.damage(p.id)) || 1));
      this.hp = Math.max(0, this.hp - damage);
      this.phase = this.hp ? "combat" : "defeated";
    }
    this.emit({ type: "attack", actorId: p.id, x: p.x, y: p.y, hit, damage, hp: this.hp });
    return true;
  }
  dodge(sid, now = Date.now()) {
    const p = this.players.get(sid);
    if (!p || now < p.immuneUntil) return false;
    const len = Math.hypot(p.dx, p.dy);
    const dx = len ? p.dx / len : 0, dy = len ? p.dy / len : -1;
    const end = moveRaid(p.x, p.y, dx * RAID.dodgeDistance, dy * RAID.dodgeDistance);
    p.dodge = { x: p.x, y: p.y, endX: end.x, endY: end.y, start: now };
    p.dodgeUntil = now + RAID.dodgeMs;
    p.immuneUntil = now + RAID.invulnerableMs;
    this.emit({ type: "dodge", actorId: p.id, x: p.x, y: p.y });
    return true;
  }
  tick(dtMs, now = Date.now()) {
    const dt = Math.max(0, Math.min(100, dtMs)) / 1000;
    for (const p of this.players.values()) {
      const x = p.x, y = p.y;
      p.invulnerable = now < p.immuneUntil;
      if (p.dodge) {
        const t = Math.min(1, Math.max(0, (now - p.dodge.start) / RAID.dodgeMs));
        p.x = p.dodge.x + (p.dodge.endX - p.dodge.x) * t;
        p.y = p.dodge.y + (p.dodge.endY - p.dodge.y) * t;
        if (t === 1) p.dodge = null;
      } else if (now - p.inputAt <= 300) {
        Object.assign(p, moveRaid(p.x, p.y, p.dx * RAID.speed * dt, p.dy * RAID.speed * dt));
      }
      p.moving = x !== p.x || y !== p.y;
      if (p.dx) p.facing = p.dx > 0 ? 1 : -1;
    }
  }
}
