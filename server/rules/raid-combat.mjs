import { RAID_SKILLS, RAID_SPIN, SPIN_FACING_VECTOR, touchesSpinSweep } from "../../shared/raid-skill.mjs";
import { EAST, facingFromVector } from "../../shared/actor-facing.mjs";
import { RAID, raidDirection, moveRaid, chargePath, chargePoint, chargeDuration, inChargeStrip } from "../../shared/raid.mjs";

// The server owns all positions, phase times, hit tests and damage.
export class RaidCombat {
  constructor({ damage = () => 10, emit = () => {}, skills = null, settleClear = () => {} } = {}) {
    this.damage = damage; this.emit = emit; this.skills = skills; this.players = new Map();
    this.hitPlayers = new Set();
    this.contributors = new Set();
    this.settleClear = settleClear;
    this.#reset(0);
  }
  #phase(phase, at) {
    this.phase = phase; this.phaseAt = at;
    this.emit({ type: "phase", phase, at, bossX: this.bossX, bossY: this.bossY,
      targetId: this.targetId, chargeNumber: this.chargeNumber, path: this.path ? { ...this.path } : null });
  }
  #place(p, index, now) {
    Object.assign(p, { x: RAID.spawnX + index * 60, y: RAID.spawnY, facing: 1,
      moving: false, invulnerable: false, hp: p.maxHpBase ?? RAID.playerHp, maxHp: p.maxHpBase ?? RAID.playerHp,
      down: false, bonus: false, dx: 0, dy: 0, inputAt: now, attackAt: -Infinity,
      dodgeUntil: 0, dodgeImmuneUntil: 0, dodgeAt: -Infinity, hitImmuneUntil: 0,
      dodge: null, knock: null, spin: null, skillReady: {} });
  }
  #reset(now) {
    this.hp = RAID.bossHp; this.bossX = RAID.bossX; this.bossY = RAID.bossY;
    this.path = null; this.targetId = ""; this.lastTarget = null;
    this.chargeNumber = 0; this.progress = 0; this.hitPlayers.clear(); this.contributors.clear();
    let i = 0; for (const p of this.players.values()) this.#place(p, i++, now);
    this.#phase("ready", now);
  }
  add(sid, info, now = Date.now()) {
    if (this.players.has(sid) || this.players.size >= 2) return null;
    const p = { ...info };
    const occupied = [...this.players.values()][0];
    this.#place(p, occupied && Math.hypot(occupied.x - RAID.spawnX, occupied.y - RAID.spawnY) < 30 ? 1 : 0, now);
    this.players.set(sid, p);
    return p;
  }
  remove(sid) {
    const player = this.players.get(sid);
    if (player) this.#endSpin(player);
    this.players.delete(sid);
    if (!this.players.size && this.phase !== "defeated") this.#reset(Date.now());
  }
  #alive() { return [...this.players.entries()].filter(([, p]) => !p.down); }
  input(sid, x, y, now = Date.now()) {
    const p = this.players.get(sid), d = raidDirection(x, y);
    if (!p || p.down || this.phase === "wipe" || !d) return false;
    p.dx = d.x; p.dy = d.y; p.inputAt = now;
    return true;
  }
  attack(sid, now = Date.now()) {
    const p = this.players.get(sid);
    if (!p || p.down || p.knock || p.spin || this.phase === "wipe" || now < p.dodgeUntil ||
        now - p.attackAt < RAID.attackCooldownMs * (p.build?.cooldownMul ?? 1) || this.hp <= 0) return false;
    p.attackAt = now;
    p.facing = facingFromVector(this.bossX - p.x, this.bossY - p.y, p.facing);
    const inRange = Math.hypot(p.x - this.bossX, p.y - this.bossY) <= RAID.attackRange + (p.build?.rangeBonus ?? 0);
    const result = inRange ? this.#dealHit(p, now) : null;
    this.emit({ type: "attack", actorId: p.id, x: p.x, y: p.y, facing: p.facing,
      hit: !!result, damage: result?.damage ?? 0, empowered: result?.empowered ?? false, hp: this.hp });
    return true;
  }
  #baseDamage(p) {
    return Math.max(1, Math.min(10000, Math.floor(this.damage(p.id)) || 1));
  }

  #dealHit(p, now, damage = this.#baseDamage(p)) {
    const empowered = p.bonus;
    if (empowered) damage = Math.floor(damage * 1.5);
    if (damage >= this.hp) {
      const eligible = [...this.players.values()].filter(member => member === p || this.contributors.has(member.id));
      try {
        this.settleClear(eligible.map(member => member.id));
      } catch (err) {
        // A failed write leaves the encounter beatable so the party can retry the final hit.
        console.error("[raid] clear reward save failed:", err?.message);
        return null;
      }
    }
    this.contributors.add(p.id);
    if (empowered) p.bonus = false;
    this.hp = Math.max(0, this.hp - damage);
    if (!this.hp) {
      this.path = null;
      this.targetId = "";
      this.#phase("defeated", now);
    }
    return { damage, empowered };
  }

  spin(sid, now = Date.now()) {
    const p = this.players.get(sid);
    if (!this.skills || !p || p.down || p.knock || p.spin ||
        this.phase === "wipe" || now < p.dodgeUntil || this.hp <= 0) {
      return { ok: false, reason: "blocked" };
    }
    const profile = this.skills.profile(p.id, now);
    if (profile.remainingMs > 0) { return { ok: false, reason: "skill-cooldown", profile }; }
    const damage = this.#baseDamage(p), cdMul = p.build?.cooldownMul ?? 1;
    if (!this.skills.reserve(p.id, now, cdMul)) {
      return { ok: false, reason: "skill-cooldown", profile: this.skills.profile(p.id, now) };
    }
    const [dx, dy] = SPIN_FACING_VECTOR[p.facing] ?? SPIN_FACING_VECTOR[EAST];
    const radius = profile.awakened ? RAID_SPIN.radius : RAID_SPIN.raidNormalRadius;
    p.spin = { started: now, progress: 0, hit: false, awakened: profile.awakened, dx, dy, damage, radius };
    this.emit({ type: "spin-start", actorId: p.id, awakened: profile.awakened, radius, x: p.x, y: p.y, facing: p.facing });
    return { ok: true, profile: { ...profile, remainingMs: Math.round(RAID_SPIN.cooldownMs * cdMul) } };
  }

  // Slots 2-5 (see RAID_SKILLS). Cooldowns live on the player for this fight; a refused use never spends the cooldown.
  skill(sid, slot, now = Date.now()) {
    const def = RAID_SKILLS[slot], p = this.players.get(sid);
    if (!def || !p || p.down || p.knock || p.spin || this.phase === "wipe" || this.hp <= 0) return { ok: false, slot, reason: "blocked" };
    const wait = (p.skillReady?.[slot] ?? 0) - now;
    if (wait > 0) return { ok: false, slot, reason: "skill-cooldown", remainingMs: wait };
    const b = p.build ?? {}, cooldownMs = Math.round(def.cooldownMs * (b.cooldownMul ?? 1));
    const done = (extra = {}) => { (p.skillReady ??= {})[slot] = now + cooldownMs; return { ok: true, slot, cooldownMs, ...extra }; };
    if (def.id === "power-strike" || def.id === "ultimate") {
      const range = def.range * (b.skillRange ?? 1), mul = def.multiplier * (def.id === "power-strike" ? (b.strikeMul ?? 1) : (b.ultimateMul ?? 1));
      if (Math.hypot(p.x - this.bossX, p.y - this.bossY) > range) return { ok: false, slot, reason: "far" };
      const outcome = this.#dealHit(p, now, Math.min(10000, this.#baseDamage(p) * mul));
      if (!outcome) return { ok: false, slot, reason: "blocked" };
      this.emit({ type: "skill-hit", slot, actorId: p.id, x: this.bossX, y: this.bossY, hp: this.hp, ...outcome });
      return done();
    }
    if (def.id === "guard") {
      const guardMs = def.durationMs + (b.guardMs ?? 0);
      p.hitImmuneUntil = Math.max(p.hitImmuneUntil, now + guardMs);
      this.emit({ type: "skill-guard", slot, actorId: p.id, x: p.x, y: p.y, durationMs: guardMs });
      return done();
    }
    if (def.id === "heal") {
      const healed = Math.min(p.maxHp - p.hp, Math.round(p.maxHp * def.healRatio));
      if (healed <= 0) return { ok: false, slot, reason: "full" };
      p.hp += healed;
      this.emit({ type: "skill-heal", slot, actorId: p.id, x: p.x, y: p.y, amount: healed, hp: p.hp });
      return done({ healed });
    }
    return { ok: false, slot, reason: "blocked" };
  }

  #endSpin(p) {
    if (!p.spin) return;
    this.emit({ type: "spin-end", actorId: p.id, hit: p.spin.hit, awakened: p.spin.awakened, x: p.x, y: p.y });
    p.spin = null;
  }

  #updateSpin(p, now) {
    const spin = p.spin;
    if (p.down || p.knock || this.phase === "wipe" || this.hp <= 0) {
      this.#endSpin(p);
      return;
    }
    const progress = Math.max(0, Math.min(1, (now - spin.started) / RAID_SPIN.durationMs));
    const x0 = p.x, y0 = p.y;
    const travel = (progress - spin.progress) * (spin.awakened ? RAID_SPIN.awakenedTravel : 0);
    if (travel > 0) Object.assign(p, moveRaid(p.x, p.y, spin.dx * travel, spin.dy * travel, this.bossX, this.bossY));
    spin.progress = progress;
    if (!spin.hit && progress > 0 && touchesSpinSweep(x0, y0, p.x, p.y, this.bossX, this.bossY, spin.radius)) {
      const outcome = this.#dealHit(p, now, spin.damage);
      if (outcome) {
        spin.hit = true;
        this.emit({ type: "spin-hit", actorId: p.id, awakened: spin.awakened,
          x: this.bossX, y: this.bossY, hp: this.hp, ...outcome });
      }
    }
    if (progress >= 1 || this.hp <= 0) this.#endSpin(p);
  }
  dodge(sid, now = Date.now()) {
    const p = this.players.get(sid);
    if (!p || p.down || p.knock || p.spin || this.phase === "wipe" || now < p.dodgeImmuneUntil) return false;
    const len = Math.hypot(p.dx, p.dy);
    const dx = len ? p.dx / len : 0, dy = len ? p.dy / len : -1;
    p.facing = facingFromVector(dx, dy, p.facing);
    const end = moveRaid(p.x, p.y, dx * RAID.dodgeDistance, dy * RAID.dodgeDistance, this.bossX, this.bossY);
    p.dodge = { x: p.x, y: p.y, endX: end.x, endY: end.y, start: now };
    p.dodgeX = p.x; p.dodgeY = p.y;
    p.dodgeAt = now; p.dodgeUntil = now + RAID.dodgeMs;
    p.dodgeImmuneUntil = now + RAID.invulnerableMs;
    this.emit({ type: "dodge", actorId: p.id, x: p.x, y: p.y, facing: p.facing });
    return true;
  }
  #telegraph(now) {
    const alive = this.#alive();
    if (!alive.length) return;
    const last = alive.findIndex(([sid]) => sid === this.lastTarget);
    const [sid, p] = last >= 0 ? alive[(last + 1) % alive.length] :
      alive.reduce((a, b) => Math.hypot(a[1].x - this.bossX, a[1].y - this.bossY) <=
        Math.hypot(b[1].x - this.bossX, b[1].y - this.bossY) ? a : b);
    this.lastTarget = sid; this.targetId = p.id;
    this.path = chargePath(this.bossX, this.bossY, p.x, p.y);
    this.progress = 0; this.hitPlayers.clear();
    this.#phase("telegraph", now);
  }
  #wipe(now) {
    this.path = null; this.targetId = "";
    this.#phase("wipe", now);
  }
  #charge(to, now) {
    const path = this.path;
    for (const [sid, p] of this.#alive()) {
      const recentDodge = now >= p.dodgeAt && now - p.dodgeAt <= RAID.perfectMs;
      const dodgedThreat = recentDodge && inChargeStrip(p.dodgeX, p.dodgeY, path, this.progress, to);
      if (this.hitPlayers.has(sid) || (!dodgedThreat && !inChargeStrip(p.x, p.y, path, this.progress, to))) continue;
      this.hitPlayers.add(sid);
      if (now < p.dodgeImmuneUntil) {
        if (recentDodge) {
          this.contributors.add(p.id);
          p.bonus = true; this.emit({ type: "perfect", actorId: p.id, x: p.x, y: p.y });
        }
        continue;
      }
      if (now < p.hitImmuneUntil) continue;
      p.hp = Math.max(0, p.hp - RAID.hitDamage);
      p.hitImmuneUntil = now + RAID.hitImmuneMs;
      p.dodge = null; p.dx = p.dy = 0;
      this.#endSpin(p);
      if (!p.hp) { p.down = true; p.knock = null; p.moving = false; }
      else {
        const n = Math.hypot(path.endX - path.x, path.endY - path.y) || 1;
        const end = moveRaid(p.x, p.y, (path.endX - path.x) / n * RAID.knockDistance,
          (path.endY - path.y) / n * RAID.knockDistance, this.bossX, this.bossY);
        p.knock = { x: p.x, y: p.y, endX: end.x, endY: end.y, start: now };
      }
      this.emit({ type: "hit", actorId: p.id, x: p.x, y: p.y, hp: p.hp, damage: RAID.hitDamage, path: { ...path } });
    }
    this.progress = to;
    const pos = chargePoint(path, to); this.bossX = pos.x; this.bossY = pos.y;
  }
  #advance(now) {
    // Carry scheduled phase boundaries forward even when a simulation tick arrives late.
    for (let i = 0; i < 10; i++) {
      if (this.phase === "defeated") return;
      if (this.phase === "wipe") {
        if (now >= this.phaseAt + RAID.wipeMs) this.#reset(this.phaseAt + RAID.wipeMs);
        return;
      }
      const alive = this.#alive();
      if (!alive.length) { if (this.players.size) this.#wipe(now); return; }
      if (this.phase === "ready") {
        if (alive.some(([, p]) => Math.hypot(p.x - this.bossX, p.y - this.bossY) <= RAID.aggroRange)) {
          this.chargeNumber = 1; this.#telegraph(now);
        }
        return;
      }
      if (this.phase === "telegraph") {
        const at = this.phaseAt + RAID.telegraphMs;
        if (now < at) return;
        this.#phase("charge", at); continue;
      }
      if (this.phase === "charge") {
        const duration = chargeDuration(this.path), at = this.phaseAt + duration;
        const to = Math.min(1, Math.max(this.progress, (now - this.phaseAt) / duration));
        if (to > this.progress) this.#charge(to, now);
        if (!this.#alive().length) { this.#wipe(now); return; }
        if (to < 1) return;
        if (this.path.wall) this.emit({ type: "wall", x: this.bossX, y: this.bossY });
        if (this.#alive().length === 1 && this.chargeNumber < 2) {
          this.chargeNumber++; this.#telegraph(at);
        } else {
          this.path = null; this.targetId = ""; this.#phase("recover", at);
        }
        continue;
      }
      if (this.phase === "recover") {
        const at = this.phaseAt + RAID.recoverMs;
        if (now < at) return;
        this.chargeNumber = 1; this.#telegraph(at); continue;
      }
      return;
    }
  }
  tick(dtMs, now = Date.now()) {
    const dt = Math.max(0, Math.min(100, dtMs)) / 1000;
    for (const p of this.players.values()) {
      const x = p.x, y = p.y;
      p.invulnerable = now < Math.max(p.dodgeImmuneUntil, p.hitImmuneUntil);
      if (p.spin) {
        this.#updateSpin(p, now);
        p.moving = x !== p.x || y !== p.y;
        continue;
      }
      if (p.down || this.phase === "wipe") { p.moving = false; continue; }
      if (p.knock) {
        const k = p.knock, t = Math.min(1, Math.max(0, (now - k.start) / RAID.knockMs));
        p.x = k.x + (k.endX - k.x) * t; p.y = k.y + (k.endY - k.y) * t;
        if (t === 1) p.knock = null;
      } else if (p.dodge) {
        const d = p.dodge, t = Math.min(1, Math.max(0, (now - d.start) / RAID.dodgeMs));
        p.x = d.x + (d.endX - d.x) * t; p.y = d.y + (d.endY - d.y) * t;
        if (t === 1) p.dodge = null;
      } else if (now - p.inputAt <= 300) {
        Object.assign(p, moveRaid(p.x, p.y, p.dx * RAID.speed * (p.build?.speedMul ?? 1) * dt, p.dy * RAID.speed * (p.build?.speedMul ?? 1) * dt, this.bossX, this.bossY));
      }
      p.moving = x !== p.x || y !== p.y;
      p.facing = facingFromVector(p.dx, p.dy, p.facing);
    }
    this.#advance(now);
  }
}
