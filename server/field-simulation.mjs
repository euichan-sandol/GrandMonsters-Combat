import { initMob, stepMobs } from "./mob-ai.mjs";
import { WEAPON_SETS } from "../shared/weapon-sets.mjs";
import { combatDamage } from "./rules/combat-damage.mjs";
import { dashDirection, startDash } from "../shared/dash.mjs";
import { RAID_SPIN, SPIN_FACING_VECTOR, touchesSpinSweep } from "../shared/raid-skill.mjs";
import { NORTH, SOUTH, WEST, EAST, facingFromVector } from "../shared/actor-facing.mjs";
// Server-side meadow simulation: auto-hunting, attacks, kills, personal drops.
// Pure game logic (no sockets, no tokens): a room feeds it players and calls tick(now, deltaMs).
// All positions are WORLD px (960x540). Reward/drop positions are stored as 0..100 percentages.
import { randomUUID } from "node:crypto";
import {
  FIELD, FIELD_SPAWN, MOB_SPAWNS, FIELD_HP, FIELD_RESPAWN_MS,
  fieldIsWalkable, moveInFieldWorld, fieldToStored, fieldFromStored,
} from "../shared/field.mjs";

export const FIELD_PLAYER_HP = 100;
export const HURT_GRACE_MS = 600; // short invulnerability after being hit
export const SPEED = 140; // px/s
export const MAX_DT_MS = 100;
export const WINDUP_MS = 80;
export const STRIKE_MS = 50;
export const RECOVER_MS = 120;
export const DYING_MS = 300; // dead monster stays visible this long
export const DROP_DELAY_MS = 250; // before a drop is auto-collected
export const PICKUP_RANGE_WORLD = 90; // = legacy 45 logical px at 2x
export const ATTACK_RANGE = 24;
export const RESUME_MS = 600; // auto resumes this long after manual input stops
export const RADIUS_MIN = 30;
export const RADIUS_MAX = 240;
export const RADIUS_DEFAULT = 60;

const STUCK_MS = 600;
const BLACKLIST_MS = 5000;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export function normalizeRadius(r) {
  return isNum(r) ? clamp(r, RADIUS_MIN, RADIUS_MAX) : RADIUS_DEFAULT;
}

export class FieldSimulation {
  constructor({ rewards, equipment, skills = null, emit = () => {}, makeId = randomUUID, mobAi = true } = {}) {
    if (!rewards || !equipment) throw new TypeError("rewards and equipment are required");
    this.rewards = rewards;
    this.mobAi = mobAi !== false; // monsters move and attack; tests of the player-side rules switch it off
    this.equipment = equipment;
    this.skills = skills;
    this.emitFn = emit;
    this.makeId = makeId;
    this.players = new Map(); // sid -> player
    this.monsters = new Map(); // unique id per life -> monster
    this.drops = new Map(); // kill id -> drop
    this.respawns = []; // { at, index }
    this.spores = new Map(); // id -> flying spore
    this.lastNow = 0;
    MOB_SPAWNS.forEach((_, i) => this.#spawn(i));
    this.#restoreDrops(); // every unclaimed drop in the DB, once, at creation
  }

  // Event payloads carry only what a client needs (never tokens). emit(type, payload).
  #emit(type, data) {
    try {
      this.emitFn(type, { type, ...data });
    } catch {
      /* a broken listener must never break the simulation */
    }
  }

  #spawn(index) {
    const at = MOB_SPAWNS[index];
    const m = { id: this.makeId(), spawnIndex: index, x: at.x, y: at.y, hp: FIELD_HP, maxHp: FIELD_HP, state: "alive", diedAt: null, _removeAt: null };
    initMob(m);
    this.monsters.set(m.id, m);
    return m;
  }

  // ---------- players ----------
  addPlayer(sid, o = {}) {
    if (typeof sid !== "string" || !sid || this.players.has(sid)) return null;
    if (typeof o !== "object" || o === null || typeof o.id !== "string" || !o.id) return null;
    for (const p of this.players.values()) if (p.id === o.id) return null;

    let { x, y } = o;
    if (!fieldIsWalkable(x, y)) ({ x, y } = FIELD_SPAWN);
    const hasCenter = isNum(o.centerX) && isNum(o.centerY);
    const p = {
      sid, id: o.id, name: typeof o.name === "string" ? o.name.slice(0, 32) : "",
      x, y, facing: [WEST, NORTH, SOUTH].includes(o.facing) ? o.facing : EAST, moving: false,
      auto: o.auto === true, paused: false,
      centerX: hasCenter ? clamp(o.centerX, 0, FIELD.width) : x,
      centerY: hasCenter ? clamp(o.centerY, 0, FIELD.height) : y,
      radius: normalizeRadius(o.radius),
      phase: "idle", // idle | windup | strike | recover
      targetId: null, spin: null, dirX: 0, dirY: 0,
      _phaseStart: 0, _resumeAt: 0, _slide: 1, _stuckMs: 0, _blocked: new Map(),
      _level: this.rewards.progress(o.id).level,
      speedMul: this.rewards.effects?.(o.id).speedMul ?? 1,
      hp: 0, maxHp: 0, dead: false, hurtUntil: 0, invulnUntil: 0,
    };
    p.maxHp = this.#maxHp(o.id); p.hp = p.maxHp;
    this.players.set(sid, p);
    return p;
  }

  // Offline players are not simulated. Their open drops stay visible (only the owner can ever claim them).
  removePlayer(sid) {
    const p = this.players.get(sid);
    if (!p) return false;
    this.#endSpin(p);
    this.players.delete(sid);
    return true;
  }

  // x,y: direction components in -1..1 (anything else is ignored). `now` is only used to time the resume.
  setDirection(sid, x, y, now = this.lastNow) {
    const p = this.players.get(sid);
    if (!p || !isNum(x) || !isNum(y) || Math.abs(x) > 1 || Math.abs(y) > 1) return false;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    const wasMoving = p.dirX !== 0 || p.dirY !== 0;
    p.dirX = x;
    p.dirY = y;
    if (x !== 0 || y !== 0) {
      if (p.auto) { // manual input pauses auto and cancels any attack in progress
        p.paused = true;
        p._resumeAt = Infinity;
        this.#cancelAttack(p);
      }
    } else if (wasMoving && p.auto && p.paused) {
      p._resumeAt = (isNum(now) ? now : this.lastNow) + RESUME_MS;
    }
    return true;
  }

  // Class movement skill. Returns the dash result; the position change (blink) happens here, a roll/sprint is applied by the tick.
  dash(sid, x, y, kind, now = this.lastNow) {
    const p = this.players.get(sid);
    if (!p) return { ok: false, reason: "no-player" };
    if (now < (p.swapUntil ?? 0)) return { ok: false, reason: "swap-cooldown", remainingMs: p.swapUntil - now };
    const dir = dashDirection(x, y, p.facing);
    const res = startDash(p, kind, now, dir, { x: p.x, y: p.y }, moveInFieldWorld);
    if (!res.ok) return res;
    if (res.to) { p.x = res.to.x; p.y = res.to.y; }
    p.boost = res.boost ?? null;
    if (p.auto) { p.paused = true; p._resumeAt = now + RESUME_MS; this.#cancelAttack(p); }
    this.#emit("dash", { actorId: p.id, kind: res.kind, from: res.from, to: res.to ?? { x: p.x, y: p.y }, dir });
    return { ok: true, kind: res.kind, cooldownMs: res.cooldownMs };
  }

  // The active skill of the held weapon: sword -> spin (existing), bow -> volley (3 arrows in a fan), staff -> fireball (area blast). Server judges range, cooldown and damage.
  useSkill(sid, now = this.lastNow) {
    const p = this.players.get(sid);
    if (!p || p.spin) return { ok: false, reason: "blocked" };
    if (now < (p.swapUntil ?? 0)) return { ok: false, reason: "swap-cooldown", remainingMs: p.swapUntil - now };
    const type = this.equipment.weaponType?.(p.id) ?? "sword";
    if (type === "sword") return { ...this.spin(sid, now), weapon: "sword" };
    const set = WEAPON_SETS[type];
    if (now < (p.skillReadyAt ?? 0)) return { ok: false, reason: "skill-cooldown", remainingMs: p.skillReadyAt - now, weapon: type };
    const dmg = combatDamage(this.rewards, this.equipment, p.id);
    const f = { "-1": [-1, 0], 1: [1, 0], 2: [0, -1], 3: [0, 1] }[p.facing] ?? [1, 0];
    p.skillReadyAt = now + set.skill.cooldownMs;
    const hit = [];
    if (type === "bow") {                                   // three rays (-20, 0, +20 degrees), each hits the nearest monster within 170px and 14px of the line
      const rays = [-0.35, 0, 0.35].map(a => [f[0] * Math.cos(a) - f[1] * Math.sin(a), f[0] * Math.sin(a) + f[1] * Math.cos(a)]);
      for (const [rx, ry] of rays) {
        let best = null, bt = 171;
        for (const m of this.monsters.values()) {
          if (m.state !== "alive") continue;
          const mx = m.x - p.x, my = m.y - p.y, t = mx * rx + my * ry, off = Math.abs(mx * ry - my * rx);
          if (t > 0 && t < bt && off <= 14) { best = m; bt = t; }
        }
        if (best) { this.#damageMonster(p, best, now, Math.max(1, Math.round(dmg * 0.8)), 0, { skill: "volley" }); hit.push(best.id); }
      }
      this.#emit("skill", { actorId: p.id, weapon: "bow", skill: "volley", x: p.x, y: p.y, rays });
    } else {                                                // fireball: lands 110px ahead, or on the nearest monster in the facing half-plane within 150px; radius 48
      let cx = p.x + f[0] * 110, cy = p.y + f[1] * 110, near = 151;
      for (const m of this.monsters.values()) {
        if (m.state !== "alive") continue;
        const mx = m.x - p.x, my = m.y - p.y, d = Math.hypot(mx, my);
        if (d < near && (mx * f[0] + my * f[1]) > 0) { near = d; cx = m.x; cy = m.y; }
      }
      for (const m of [...this.monsters.values()]) if (m.state === "alive" && Math.hypot(m.x - cx, m.y - cy) <= 48) { this.#damageMonster(p, m, now, Math.max(1, Math.round(dmg * 1.2)), 0, { skill: "fireball" }); hit.push(m.id); }
      this.#emit("skill", { actorId: p.id, weapon: "staff", skill: "fireball", x: p.x, y: p.y, tx: cx, ty: cy, radius: 48 });
    }
    return { ok: true, weapon: type, skill: set.skill.id, cooldownMs: set.skill.cooldownMs, hits: hit.length };
  }

  setAuto(sid, enabled, radius) {
    const p = this.players.get(sid);
    if (!p || typeof enabled !== "boolean") return false;
    if (radius !== undefined && !isNum(radius)) return false;
    if (enabled) {
      if (!p.auto) { // the circle is centred where auto starts; while already on only the radius changes
        p.centerX = p.x;
        p.centerY = p.y;
      }
      p.auto = true;
      if (radius !== undefined) p.radius = normalizeRadius(radius);
      const held = p.dirX !== 0 || p.dirY !== 0;
      p.paused = held;
      p._resumeAt = held ? Infinity : 0;
    } else {
      p.auto = false;
      p.paused = false;
      this.#cancelAttack(p); // stopping cancels an attack in progress
    }
    return true;
  }

  spin(sid, now = this.lastNow) {
    const p = this.players.get(sid);
    if (!this.skills || !p || p.spin) return { ok: false, reason: "blocked" };
    const profile = this.skills.profile(p.id, now);
    if (profile.remainingMs > 0) return { ok: false, reason: "skill-cooldown", profile };
    const bonus = 0;
    const damage = combatDamage(this.rewards, this.equipment, p.id);
    const cdMul = this.rewards.effects?.(p.id).cooldownMul ?? 1;
    if (!this.skills.reserve(p.id, now, cdMul)) {
      return { ok: false, reason: "skill-cooldown", profile: this.skills.profile(p.id, now) };
    }
    const [dx, dy] = SPIN_FACING_VECTOR[p.facing] ?? SPIN_FACING_VECTOR[EAST];
    this.#cancelAttack(p);
    p.spin = { started: now, progress: 0, hits: new Set(), awakened: profile.awakened, dx, dy, damage, bonus };
    this.#emit("spin-start", { actorId: p.id, awakened: profile.awakened, x: p.x, y: p.y, facing: p.facing });
    return { ok: true, profile: { ...profile, remainingMs: Math.round(RAID_SPIN.cooldownMs * cdMul) } };
  }

  #endSpin(p) {
    if (!p.spin) return;
    this.#emit("spin-end", { actorId: p.id, awakened: p.spin.awakened, x: p.x, y: p.y, hits: p.spin.hits.size });
    p.spin = null;
  }

  #updateSpin(p, now) {
    const spin = p.spin;
    const progress = clamp((now - spin.started) / RAID_SPIN.durationMs, 0, 1);
    const x0 = p.x, y0 = p.y;
    const travel = (progress - spin.progress) * (spin.awakened ? RAID_SPIN.awakenedTravel : 0);
    if (travel > 0) {
      const next = moveInFieldWorld(p.x, p.y, spin.dx * travel, spin.dy * travel);
      p.x = next.x;
      p.y = next.y;
    }
    p.moving = x0 !== p.x || y0 !== p.y;
    spin.progress = progress;
    if (progress > 0) {
      for (const m of this.monsters.values()) {
        if (m.state !== "alive" || spin.hits.has(m.id) || !touchesSpinSweep(x0, y0, p.x, p.y, m.x, m.y)) continue;
        spin.hits.add(m.id);
        if (!this.#damageMonster(p, m, now, spin.damage, spin.bonus, {
          skill: "spin", awakened: spin.awakened
        })) spin.hits.delete(m.id);
      }
    }
    if (progress >= 1) this.#endSpin(p);
  }

  #cancelAttack(p) {
    p.phase = "idle";
    p.targetId = null;
  }

  // ---------- drops ----------
  #restoreDrops() {
    for (const d of this.rewards.drops()) {
      if (this.drops.has(d.id)) continue;
      const w = fieldFromStored({ x: d.x, y: d.y });
      this.drops.set(d.id, { id: d.id, ownerId: d.ownerId, x: w.x, y: w.y, readyAt: 0, restored: true });
    }
  }

  #claim(p, drop, now) {
    const s = fieldToStored({ x: p.x, y: p.y });
    let r;
    try {
      r = this.rewards.pickup({ dropId: drop.id, characterId: p.id, x: s.x, y: s.y, now: isNum(now) ? now : undefined });
    } catch (err) {
      console.error("[field] pickup save failed:", err?.message);
      return { ok: false, reason: "save" }; // nothing was taken: the drop stays and can be tried again
    }
    if (r.ok) {
      this.drops.delete(drop.id);
      this.#emit("pickup", { actorId: p.id, dropId: drop.id, x: drop.x, y: drop.y });
    } else if (r.reason === "taken" || r.reason === "missing") {
      this.drops.delete(drop.id);
    }
    return r;
  }

  // Manual pickup: same owner + distance checks as the DB rule.
  pickup(sid, dropId, now = this.lastNow) {
    const p = this.players.get(sid);
    if (!p) return { ok: false, reason: "player" };
    const drop = this.drops.get(dropId);
    if (!drop) return { ok: false, reason: "missing" };
    if (drop.ownerId !== p.id) return { ok: false, reason: "owner" };
    return this.#claim(p, drop, now);
  }

  // ---------- player hit points (meadow) ----------
  #maxHp(id) { try { return Math.max(40, FIELD_PLAYER_HP + (this.equipment.hpBonus?.(id) ?? 0) + (this.rewards.effects?.(id).hpBonus ?? 0)); } catch { return FIELD_PLAYER_HP; } }
  refreshMaxHp(sid) { const p = this.players.get(sid); if (!p) return; const m = this.#maxHp(p.id); p.hp = Math.min(m, p.hp + Math.max(0, m - p.maxHp)); p.maxHp = m; }
  // damage from a monster or a spore. No damage while invulnerable (a roll, or the short grace after a hit) or already down.
  hurtPlayer(p, damage, src, now = this.lastNow) {
    if (p.dead || now < (p.invulnUntil ?? 0) || now < (p.hurtUntil ?? 0)) return false;
    const dmg = Math.max(1, Math.round(damage));
    p.hp = Math.max(0, p.hp - dmg); p.hurtUntil = now + HURT_GRACE_MS;
    const d = Math.max(1, Math.hypot(p.x - src.x, p.y - src.y)), kb = moveInFieldWorld(p.x, p.y, (p.x - src.x) / d * 12, (p.y - src.y) / d * 12);
    p.x = kb.x; p.y = kb.y;
    this.#emit("hurt", { actorId: p.id, damage: dmg, hp: p.hp, maxHp: p.maxHp, x: p.x, y: p.y, by: src.kind });
    if (p.hp <= 0) { p.dead = true; p.dirX = p.dirY = 0; p.moving = false; this.#cancelAttack(p); this.#endSpin(p); p.boost = null; p.auto = false; this.#emit("player-down", { actorId: p.id, x: p.x, y: p.y }); }
    return true;
  }
  revive(sid, now = this.lastNow) {
    const p = this.players.get(sid); if (!p || !p.dead) return false;
    p.dead = false; p.maxHp = this.#maxHp(p.id); p.hp = p.maxHp; p.x = FIELD_SPAWN.x; p.y = FIELD_SPAWN.y; p.invulnUntil = now + 2500; p.hurtUntil = 0;
    this.#emit("player-up", { actorId: p.id, x: p.x, y: p.y }); return true;
  }

  // ---------- main loop ----------
  tick(now, deltaMs) {
    if (!isNum(now)) return;
    this.lastNow = now;
    const dt = (isNum(deltaMs) ? clamp(deltaMs, 0, MAX_DT_MS) : 0) / 1000;

    for (const [id, m] of this.monsters) if (m.state === "dying" && now >= m._removeAt) this.monsters.delete(id);
    if (this.respawns.length) {
      const due = this.respawns.filter((r) => now >= r.at).sort((a, b) => a.at - b.at);
      if (due.length) {
        this.respawns = this.respawns.filter((r) => now < r.at);
        for (const r of due) this.#spawn(r.index);
      }
    }

    for (const p of this.players.values()) {
      if (p.dead) { p.moving = false; continue; }
      try {
        this.#tickPlayer(p, now, dt);
      } catch (err) { // one player's failure must never stop the room's tick
        console.error("[field] player tick failed:", err?.message);
        this.#cancelAttack(p);
        this.#endSpin(p);
      }
    }

    if (this.mobAi) stepMobs({ players: this.players, monsters: this.monsters, spores: this.spores, now, dt, makeId: this.makeId, emit: (t, d) => this.#emit(t, d), hurt: (p, dmg, src) => this.hurtPlayer(p, dmg, src, now) });

    for (const drop of [...this.drops.values()]) { // auto-collect only for online owners hunting (auto on, not paused)
      if (now < drop.readyAt) continue;
      const owner = [...this.players.values()].find((p) => p.id === drop.ownerId);
      if (owner && owner.auto && !owner.paused && dist(owner, drop) <= PICKUP_RANGE_WORLD + 1e-6) this.#claim(owner, drop, now);
    }
  }

  #tickPlayer(p, now, dt) {
    if (p.spin) {
      this.#updateSpin(p, now);
      return;
    }
    const boost = p.boost && now < p.boost.until ? p.boost : null; if (!boost) p.boost = null;
    if (boost && (boost.vx || boost.vy)) { // a roll
      const rr = moveInFieldWorld(p.x, p.y, boost.vx * dt, boost.vy * dt); p.moving = rr.x !== p.x || rr.y !== p.y; p.x = rr.x; p.y = rr.y; return;
    } else if (p.dirX !== 0 || p.dirY !== 0) { // manual movement takes precedence over auto-hunting
      const m = (p.speedMul ?? 1) * (boost?.mul ?? 1);
      const r = moveInFieldWorld(p.x, p.y, p.dirX * SPEED * m * dt, p.dirY * SPEED * m * dt);
      p.moving = r.x !== p.x || r.y !== p.y;
      p.x = r.x;
      p.y = r.y;
      p.facing = facingFromVector(p.dirX, p.dirY, p.facing);
      return;
    }
    p.moving = false;
    if (!p.auto) return;
    if (p.paused) {
      if (now < p._resumeAt) return;
      p.paused = false;
    }
    this.#auto(p, now, dt);
  }

  #advancePhases(p, now) {
    for (;;) {
      if (p.phase === "windup" && now >= p._phaseStart + WINDUP_MS) {
        p._phaseStart += WINDUP_MS;
        p.phase = "strike";
        if (!this.#strike(p, now)) return; // target vanished: attack aborted, no damage
      } else if (p.phase === "strike" && now >= p._phaseStart + STRIKE_MS) {
        p._phaseStart += STRIKE_MS;
        p.phase = "recover";
      } else if (p.phase === "recover" && now >= p._phaseStart + RECOVER_MS) {
        p.phase = "idle";
        return;
      } else {
        return;
      }
    }
  }

  // The hit lands once, when the strike phase begins.
  #strike(p, now) {
    const m = p.targetId ? this.monsters.get(p.targetId) : null;
    if (!m || m.state !== "alive" || m.hp <= 0 || dist(p, m) > ATTACK_RANGE + 2) {
      this.#cancelAttack(p);
      return false;
    }
    let bonus;
    let damage;
    try {
      bonus = 0;
      damage = combatDamage(this.rewards, this.equipment, p.id);
    } catch (err) {
      console.error("[field] attack stats failed:", err?.message);
      this.#cancelAttack(p); // nothing changed: the next attack retries
      return false;
    }
    return this.#damageMonster(p, m, now, damage, bonus);
  }

  #damageMonster(p, m, now, damage, bonus, skill = {}) {
    const hp = Math.max(0, m.hp - damage);
    if (hp > 0) {
      m.hp = hp;
      this.#emit("hit", { actorId: p.id, targetId: m.id, damage, ...skill, hp: m.hp, x: m.x, y: m.y });
      return true;
    }

    // Fatal blow: the reward is saved FIRST. Only after the DB accepted it do the monster's hp, the
    // hit/death/drop/level events and the respawn become real. If saving fails nothing has changed:
    // the monster keeps its hp, the attack is cancelled, and the next attack tries again.
    const s = fieldToStored(m);
    let res;
    try {
      // the monster life's unique id is the kill id: XP and the drop are created at most once
      res = this.rewards.recordKill({ killId: m.id, characterId: p.id, name: p.name, x: s.x, y: s.y });
    } catch (err) {
      console.error("[field] kill save failed:", err?.message);
      this.#cancelAttack(p);
      return false;
    }
    m.hp = 0;
    this.#emit("hit", { actorId: p.id, targetId: m.id, damage, ...skill, hp: 0, x: m.x, y: m.y });
    m.state = "dying";
    m.diedAt = now;
    m._removeAt = now + DYING_MS;
    this.respawns.push({ at: now + FIELD_RESPAWN_MS, index: m.spawnIndex });
    this.#emit("death", { actorId: p.id, targetId: m.id, x: m.x, y: m.y });
    p.targetId = null;

    if (res?.awarded) {
      this.drops.set(m.id, { id: m.id, ownerId: p.id, x: m.x, y: m.y, readyAt: now + DROP_DELAY_MS });
      this.#emit("drop", { dropId: m.id, ownerId: p.id, x: m.x, y: m.y });
      try {
        const prog = this.rewards.progress(p.id);
        if (prog.level > p._level) {
          p._level = prog.level;
          this.#emit("level", { actorId: p.id, level: prog.level, attack: prog.attack + bonus });
        }
      } catch (err) {
        console.error("[field] level read failed:", err?.message);
      }
    } else {
      this.#recoverDrop(m.id); // already saved earlier: no second XP, but an unclaimed drop must be visible
    }
    return true;
  }

  // A duplicate kill answer means the reward exists in the DB. If its drop is still unclaimed and not in
  // memory, put it back (no event: it was announced, or will be read from the room state).
  #recoverDrop(id) {
    if (this.drops.has(id)) return;
    try {
      const d = this.rewards.drops().find((x) => x.id === id);
      if (!d) return;
      const w = fieldFromStored({ x: d.x, y: d.y });
      this.drops.set(id, { id, ownerId: d.ownerId, x: w.x, y: w.y, readyAt: this.lastNow + DROP_DELAY_MS, restored: true });
    } catch (err) {
      console.error("[field] drop recovery failed:", err?.message);
    }
  }

  #pickTarget(p, now) {
    let best = null;
    let bestD = Infinity;
    for (const m of this.monsters.values()) {
      if (m.state !== "alive" || (p._blocked.get(m.id) ?? 0) > now) continue;
      if (Math.hypot(m.x - p.centerX, m.y - p.centerY) > p.radius) continue;
      const d = dist(p, m);
      if (d < bestD) { best = m; bestD = d; }
    }
    return best;
  }

  #auto(p, now, dt) {
    this.#advancePhases(p, now);
    if (p.phase !== "idle") { p.moving = false; return; } // attacking: stand still

    let t = p.targetId ? this.monsters.get(p.targetId) : null;
    if (!t || t.state !== "alive" || Math.hypot(t.x - p.centerX, t.y - p.centerY) > p.radius || (p._blocked.get(t.id) ?? 0) > now) {
      t = this.#pickTarget(p, now);
    }
    p.targetId = t ? t.id : null;
    if (!t) return;

    let d = dist(p, t);
    if (d > ATTACK_RANGE) {
      const step = Math.min(SPEED * dt, d - (ATTACK_RANGE - 0.5)); // stop just inside attack range
      this.#approach(p, t, d, step, dt, now);
      d = dist(p, t);
    }
    if (p.targetId && d <= ATTACK_RANGE) {
      p.facing = facingFromVector(t.x - p.x, t.y - p.y, p.facing);
      p.moving = false;
      p.phase = "windup";
      p._phaseStart = now;
      this.#emit("windup", { actorId: p.id, targetId: t.id, x: p.x, y: p.y, facing: p.facing });
    }
  }

  // Move toward the target with the shared collision; if blocked, try sideways directions.
  #approach(p, t, d, step, dt, now) {
    if (step <= 0) return;
    const ux = (t.x - p.x) / d;
    const uy = (t.y - p.y) / d;
    const s = p._slide;
    for (const angle of [0, s * Math.PI / 4, s * Math.PI / 2, -s * Math.PI / 4, -s * Math.PI / 2]) {
      const c = Math.cos(angle);
      const si = Math.sin(angle);
      const dx = (ux * c - uy * si) * step;
      const dy = (ux * si + uy * c) * step;
      const r = moveInFieldWorld(p.x, p.y, dx, dy);
      const moved = Math.hypot(r.x - p.x, r.y - p.y);
      if (moved >= step * (angle === 0 ? 0.5 : 0.2)) {
        p.x = r.x;
        p.y = r.y;
        p.moving = true;
        p.facing = facingFromVector(dx, dy, p.facing);
        if (angle !== 0) p._slide = Math.sign(angle);
        p._stuckMs = 0;
        return;
      }
    }
    p.moving = false; // completely blocked: after a while give up on this target for a few seconds
    p._stuckMs += dt * 1000;
    if (p._stuckMs >= STUCK_MS) {
      p._blocked.set(t.id, now + BLACKLIST_MS);
      p.targetId = null;
      p._stuckMs = 0;
    }
  }
}
