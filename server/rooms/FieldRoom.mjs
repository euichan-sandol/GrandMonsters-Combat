// Meadow room: wires the FieldSimulation to Colyseus. Tokens never enter state, events or logs.
// Identity (token, character id) and position always come from the session id, never from client input.
import { combatDamage } from "../rules/combat-damage.mjs";
import { WEAPON_SETS, WEAPON_SWAP_GLOBAL_COOLDOWN_MS } from "../../shared/weapon-sets.mjs";
import { Room, ServerError } from "@colyseus/core";
import { FieldState, FieldPlayer, FieldMonster, FieldDrop } from "../../shared/field-schema.mjs";
import { FIELD_SPAWN, fieldIsWalkable, fieldToStored, fieldFromStored, nearFieldExit } from "../../shared/field.mjs";
import { toStored } from "../../shared/village.mjs";
import { FieldSimulation } from "../field-simulation.mjs";
import { MAX_PLAYERS } from "./VillageRoom.mjs";

export const TICK_MS = 16;
export const SAVE_MS = 250;
export const VILLAGE_RETURN = Object.freeze({ x: 640, y: 590 }); // village world px, just inside the north exit

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isObj = (v) => typeof v === "object" && v !== null;
const isId = (v) => typeof v === "string" && v.length > 0 && v.length <= 64;
const FORBIDDEN_OPTIONS = ["nickname", "species", "x", "y"]; // no character creation, no client coordinates

function setIf(obj, key, value) {
  if (obj[key] !== value) obj[key] = value;
}

export class FieldRoom extends Room {
  maxClients = MAX_PLAYERS;
  state = new FieldState();
  hub = null; // bound by createFieldRoom (never from client options)
  deps = null; // { rewards, equipment, hunts }

  #sim = null;
  #run = new Map(); // sessionId -> { token, id, species, lastSave, saved:{x,y,facing}, frozen }
  #infoDue = new Set(); // character ids whose field-info must be re-sent

  onCreate() {
    if (!this.hub) throw new Error("FieldRoom needs a hub (use createFieldRoom)");
    const { rewards, equipment, hunts, raidSkills } = this.deps ?? {};
    if (!rewards || !equipment || !hunts) throw new Error("FieldRoom needs rewards, equipment and hunts");
    this.hub.rooms.add(this);

    this.#sim = new FieldSimulation({
      rewards, equipment, skills: raidSkills,
      emit: (type, payload) => {
        this.broadcast("field-event", payload); // payloads carry character ids only, never tokens
        if ((type === "death" || type === "pickup" || type === "level") && payload.actorId) this.#infoDue.add(payload.actorId);
      },
    });

    this.onMessage("session", (client) => {
      const r = this.#live(client);
      const p = r && this.state.players.get(client.sessionId);
      if (!p) return;
      client.send("session", { token: r.token, id: r.id, name: p.name, species: r.species, zone: "field" });
    });

    this.onMessage("field-info", (client) => {
      const r = this.#live(client);
      if (r) this.#sendInfo(client, r.id);
    });

    this.onMessage("move", (client, msg) => {
      if (!this.#live(client) || !isObj(msg)) return;
      this.#sim.setDirection(client.sessionId, msg.x, msg.y, Date.now()); // the sim validates -1..1
    });

    this.onMessage("dash", (client, msg) => {
      const r = this.#live(client), ps = this.state.players.get(client.sessionId);
      if (!r || !ps) return;
      const res = this.#sim.dash(client.sessionId, isObj(msg) ? msg.x : 0, isObj(msg) ? msg.y : 0, WEAPON_SETS[this.deps.equipment.weaponType(r.id) ?? "sword"].dash, Date.now());
      client.send("dash-result", res.ok ? { ok: true, kind: res.kind, cooldownMs: res.cooldownMs } : res);
    });

    this.onMessage("auto", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const reply = (o) => client.send("field-action", { action: "auto", ...o });
      if (!isObj(msg) || typeof msg.enabled !== "boolean") return reply({ ok: false, reason: "enabled" });
      if (msg.radius !== undefined && (typeof msg.radius !== "number" || !Number.isFinite(msg.radius))) return reply({ ok: false, reason: "radius" });
      if (!this.#sim.setAuto(client.sessionId, msg.enabled, msg.radius)) return reply({ ok: false, reason: "player" });
      const p = this.#sim.players.get(client.sessionId);
      const cfg = { enabled: p.auto, centerX: p.centerX, centerY: p.centerY, radius: p.radius };
      let saved = false;
      try {
        saved = this.deps.hunts.save(r.id, cfg).ok;
      } catch (err) {
        console.error("[field] hunt save failed:", err?.message);
      }
      reply({ ok: true, saved, ...cfg });
    });

    this.onMessage("pickup", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const id = isObj(msg) && isId(msg.id) ? msg.id : null;
      const res = id ? this.#sim.pickup(client.sessionId, id, Date.now()) : { ok: false, reason: "missing" };
      client.send("field-action", { action: "pickup", id, ...res });
      if (res.ok) this.#sendInfo(client, r.id);
    });

    this.onMessage("equip", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const slot = isObj(msg) ? msg.slot : undefined;
      const itemId = isObj(msg) ? msg.itemId : undefined;
      const res = isId(slot) && isId(itemId) ? this.deps.equipment.equip(r.id, slot, itemId) : { ok: false, reason: isId(slot) ? "item" : "slot" };
      if (res.ok) this.#syncLook(client, r.id);
      if (res.ok && slot === "mainhand") { const sp = this.#sim.players.get(client.sessionId); if (sp) sp.swapUntil = Date.now() + WEAPON_SWAP_GLOBAL_COOLDOWN_MS; } // swapping weapons: short shared wait for the skill and the movement skill
      client.send("field-action", { action: "equip", slot: isId(slot) ? slot : null, ...res });
      if (res.ok) this.#sendInfo(client, r.id);
    });

    this.onMessage("unequip", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const slot = isObj(msg) ? msg.slot : undefined;
      const res = isId(slot) ? this.deps.equipment.unequip(r.id, slot) : { ok: false, reason: "slot" };
      if (res.ok) this.#syncLook(client, r.id);
      client.send("field-action", { action: "unequip", slot: isId(slot) ? slot : null, ...res });
      if (res.ok) this.#sendInfo(client, r.id);
    });

    // Stat points and the first job change. The server validates everything; the client only asks.
    this.onMessage("stat-add", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const res = isObj(msg) && typeof msg.stat === "string" ? this.deps.rewards.allocate(r.id, msg.stat) : { ok: false, reason: "stat" };
      client.send("field-action", { action: "stat-add", ...res });
      if (res.ok) this.#applyBuild(client, r.id);
    });
    // Selling, enhancing and crafting. Each call is one server transaction; the reply says what changed, then fresh info follows.
    const econ = (action, fn) => this.onMessage(action, (client, msg) => {
      const r = this.#live(client);
      if (!r || !this.deps.economy) return;
      let res;
      try { res = fn(this.deps.economy, r.id, isObj(msg) ? msg : {}); } catch (err) { console.error("[field] economy failed:", err?.message); res = { ok: false, reason: "save" }; }
      client.send("field-action", { action, ...res });
      this.#applyBuild(client, r.id);
    });
    econ("sell", (e, id, m) => e.sell(id, m.itemId));
    econ("sell-common", (e, id) => e.sellCommon(id));
    econ("enhance", (e, id, m) => e.enhance(id, m.itemId));
    econ("craft", (e, id, m) => e.craft(id, m.recipeId));

    // Test helper: give every spent point back (the job stays).
    this.onMessage("stat-reset", (client) => {
      const r = this.#live(client);
      if (!r) return;
      const res = this.deps.rewards.resetStats(r.id);
      client.send("field-action", { action: "stat-reset", ...res });
      if (res.ok) this.#applyBuild(client, r.id);
    });
    this.onMessage("job-change", (client, msg) => {
      const r = this.#live(client);
      if (!r) return;
      const res = isObj(msg) && typeof msg.job === "string" ? this.deps.rewards.changeJob(r.id, msg.job) : { ok: false, reason: "job" };
      client.send("field-action", { action: "job-change", ...res });
      if (res.ok) this.#applyBuild(client, r.id);
    });

    this.onMessage("spin", (client) => {
      if (!this.#live(client)) return;
      try {
        { const rr = this.#sim.useSkill(client.sessionId, Date.now()); if (process.env.GM_DEBUG_SKILL) console.log("SKILL", JSON.stringify(rr)); client.send("field-action", { action: "spin", ...rr }); }
      } catch (err) {
        console.error("[field] spin failed:", err?.message);
        client.send("field-action", { action: "spin", ok: false, reason: "save" });
      }
    });

    // after falling in the meadow: stand up again at the meadow entrance with full hp and a short grace period
    this.onMessage("revive", (client) => { const r = this.#live(client); if (r) this.#sim.revive(client.sessionId, Date.now()); });

    this.onMessage("travel", (client, msg) => this.#travel(client, msg?.home === true));

    this.setSimulationInterval((dt) => this.#tick(dt), TICK_MS);
  }

  onAuth(client, options) {
    const hub = this.hub;
    hub.prune();
    if (!isObj(options)) throw new ServerError(4400, "options required");
    if (FORBIDDEN_OPTIONS.some((k) => options[k] !== undefined)) throw new ServerError(4400, "only a token is accepted here");
    if (typeof options.token !== "string" || !options.token) throw new ServerError(4400, "token required");
    if (hub.size >= hub.maxPlayers) throw new ServerError(4429, "server is full");
    const ch = hub.store.findByToken(options.token);
    if (!ch) throw new ServerError(4401, "unknown token");
    if (hub.has(ch.token)) throw new ServerError(4409, "character already connected");
    if (ch.zone !== "field") throw new ServerError(4403, "character is not in the field");
    hub.reserve(ch.token, client.sessionId);
    return ch;
  }

  onJoin(client, options, auth) {
    const ch = auth ?? client.auth;
    const sid = client.sessionId;
    let pos = fieldFromStored({ x: ch.x, y: ch.y });
    if (!fieldIsWalkable(pos.x, pos.y)) pos = { x: FIELD_SPAWN.x, y: FIELD_SPAWN.y };
    const hunt = this.deps.hunts.get(ch.id);
    const sp = this.#sim.addPlayer(sid, {
      id: ch.id, name: ch.name, x: pos.x, y: pos.y, facing: ch.facing,
      auto: hunt.enabled, centerX: hunt.centerX, centerY: hunt.centerY, radius: hunt.radius,
    });
    if (!sp) {
      this.hub.release(ch.token, sid);
      throw new ServerError(4409, "character already in the field");
    }

    const p = new FieldPlayer();
    p.id = ch.id;
    p.name = ch.name;
    p.species = ch.species;
    p.weapon = this.deps.equipment.weaponOf(ch.id);
    p.job = this.deps.rewards.progress(ch.id).job;
    { const look = this.hub.store.lookOf(ch.id); p.hair = look.hair; p.style = look.style; }
    p.armor = this.deps.equipment.wornIn(ch.id, "body"); p.helm = this.deps.equipment.wornIn(ch.id, "head"); p.shield = this.deps.equipment.wornIn(ch.id, "offhand");
    this.state.players.set(sid, p);
    this.#run.set(sid, {
      token: ch.token, id: ch.id, species: ch.species, frozen: false,
      lastSave: Date.now(),
      saved: { x: sp.x, y: sp.y, facing: sp.facing }, // a fallback spot is only shown, not saved, until they move
    });
    this.#syncPlayer(p, sp);
    this.hub.markJoined(ch.token);
  }

  onLeave(client) {
    const sid = client.sessionId;
    const r = this.#run.get(sid);
    if (r && !r.frozen) this.#save(sid); // a traveller's village position is never overwritten
    this.#sim.removePlayer(sid);
    this.state.players.delete(sid);
    if (r) this.hub.release(r.token, sid);
    this.#run.delete(sid);
  }

  onDispose() {
    this.saveAll();
    this.hub.rooms.delete(this);
  }

  saveAll() {
    for (const sid of this.#run.keys()) this.#save(sid);
  }

  #live(client) {
    const r = this.#run.get(client.sessionId);
    return r && !r.frozen ? r : null;
  }

  // Weapon, body and head items other players draw on this character.
  #syncLook(client, id) {
    const fp = this.state.players.get(client.sessionId); if (!fp) return;
    const eq = this.deps.equipment;
    setIf(fp, "weapon", eq.weaponOf(id)); setIf(fp, "armor", eq.wornIn(id, "body")); setIf(fp, "helm", eq.wornIn(id, "head")); setIf(fp, "shield", eq.wornIn(id, "offhand"));
  }

  #applyBuild(client, id) {
    const fp = this.state.players.get(client.sessionId); if (fp) setIf(fp, "job", this.deps.rewards.progress(id).job);
    const sp = this.#sim.players.get(client.sessionId);
    if (sp) sp.speedMul = this.deps.rewards.effects(id).speedMul;
    this.#sendInfo(client, id);
  }

  #sendInfo(client, id) {
    const { rewards, equipment } = this.deps;
    try {
      client.send("field-info", { combat: (() => { const type = equipment.weaponType(id) ?? "sword", set = WEAPON_SETS[type]; return { weapon: type, label: set.label, scalingStat: set.scalingStat, coef: set.coef, damage: combatDamage(rewards, equipment, id), skill: set.skill, dash: set.dash, basic: set.basic }; })(), progress: rewards.progress(id), equipment: equipment.state(id), inventory: rewards.inventory(id), economy: this.deps.economy?.state(id), skill: this.deps.raidSkills?.profile(id, Date.now()) });
    } catch (err) {
      console.error("[field] info failed:", err?.message);
    }
  }

  // Save only when the position/facing changed. On failure keep it dirty so a later tick retries.
  #save(sid, now = Date.now()) {
    const r = this.#run.get(sid);
    const sp = this.#sim.players.get(sid);
    if (!r || r.frozen || !sp) return;
    if (sp.x === r.saved.x && sp.y === r.saved.y && sp.facing === r.saved.facing) return;
    const s = fieldToStored({ x: sp.x, y: sp.y });
    r.lastSave = now;
    try {
      this.hub.store.savePosition(r.token, { x: clamp(s.x, 0, 100), y: clamp(s.y, 0, 100), facing: sp.facing, zone: "field" });
      r.saved = { x: sp.x, y: sp.y, facing: sp.facing };
    } catch (err) {
      console.error("[field] save failed:", err?.message);
    }
  }

  // Leave from the exit, or from anywhere with `home` (the recall button, so a hunter far from the entrance is never stuck),
  // and only after the DB says the character is back in the village.
  #travel(client, home = false) {
    const sid = client.sessionId;
    const r = this.#live(client);
    const sp = this.#sim.players.get(sid);
    if (!r || !sp) return;
    if (!home && !nearFieldExit(sp.x, sp.y)) return client.send("field-action", { action: "travel", ok: false, reason: "far" });
    const db = this.hub.store.db;
    const back = toStored(VILLAGE_RETURN);
    try {
      db.exec("BEGIN IMMEDIATE");
      try {
        const h = this.deps.hunts.save(r.id, { enabled: false, centerX: sp.centerX, centerY: sp.centerY, radius: sp.radius });
        if (!h.ok) throw new Error(`hunt save refused: ${h.reason}`);
        this.hub.store.savePosition(r.token, { x: back.x, y: back.y, facing: sp.facing, zone: "village" });
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } catch (err) {
      console.error("[field] travel failed:", err?.message);
      return client.send("field-action", { action: "travel", ok: false, reason: "save" });
    }
    // committed: freeze this player here (no more input, hunting, pickups or field saves)
    r.frozen = true;
    this.#sim.removePlayer(sid);
    const p = this.state.players.get(sid);
    if (p) {
      setIf(p, "moving", false);
      setIf(p, "auto", false);
      setIf(p, "phase", "idle");
      setIf(p, "targetId", "");
    }
    this.hub.release(r.token, sid); // the village may take this token as soon as the client switches
    client.send("travel", { zone: "village" });
  }

  #syncPlayer(p, sp) {
    setIf(p, "x", sp.x);
    setIf(p, "y", sp.y);
    setIf(p, "facing", sp.facing);
    setIf(p, "moving", sp.moving);
    setIf(p, "exitReady", nearFieldExit(sp.x, sp.y));
    setIf(p, "auto", sp.auto);
    setIf(p, "paused", sp.paused);
    setIf(p, "centerX", sp.centerX);
    setIf(p, "centerY", sp.centerY);
    setIf(p, "radius", sp.radius);
    setIf(p, "phase", sp.phase);
    setIf(p, "targetId", sp.targetId ?? "");
    setIf(p, "hp", sp.hp ?? 0); setIf(p, "maxHp", sp.maxHp ?? 0); setIf(p, "dead", sp.dead === true);
  }

  #tick(deltaMs) {
    const now = Date.now();
    this.#sim.tick(now, deltaMs);

    for (const [sid, sp] of this.#sim.players) {
      const p = this.state.players.get(sid);
      if (p) this.#syncPlayer(p, sp);
      const r = this.#run.get(sid);
      if (r && now - r.lastSave >= SAVE_MS) this.#save(sid, now);
    }

    const monsters = this.state.monsters;
    for (const id of [...monsters.keys()]) if (!this.#sim.monsters.has(id)) monsters.delete(id);
    for (const [id, m] of this.#sim.monsters) {
      let s = monsters.get(id);
      if (!s) {
        s = new FieldMonster();
        s.id = id;
        s.spawnIndex = m.spawnIndex;
        monsters.set(id, s);
      }
      setIf(s, "x", m.x);
      setIf(s, "y", m.y);
      setIf(s, "hp", m.hp);
      setIf(s, "maxHp", m.maxHp);
      setIf(s, "state", m.state);
      setIf(s, "ai", m.ai ?? "idle"); setIf(s, "kind", m.kind ?? "acorn"); setIf(s, "fx", m.fx ?? 1);
    }

    const drops = this.state.drops;
    for (const id of [...drops.keys()]) if (!this.#sim.drops.has(id)) drops.delete(id);
    for (const [id, d] of this.#sim.drops) {
      if (drops.has(id)) continue;
      const s = new FieldDrop();
      s.id = id;
      s.ownerId = d.ownerId;
      s.x = d.x;
      s.y = d.y;
      drops.set(id, s);
    }

    if (this.#infoDue.size) {
      for (const [sid, r] of this.#run) {
        if (r.frozen || !this.#infoDue.has(r.id)) continue;
        const client = this.clients.getById(sid);
        if (client) this.#sendInfo(client, r.id);
      }
      this.#infoDue.clear();
    }
  }
}

// Dependencies are bound by subclassing so clients can never inject them through join options.
// `hunts` must use the same SQLite database as hub.store (travel commits both in one transaction).
export function createFieldRoom(hub, { rewards, equipment, hunts, raidSkills, economy } = {}) {
  const deps = Object.freeze({ rewards, equipment, hunts, raidSkills, economy });
  return class BoundFieldRoom extends FieldRoom {
    hub = hub;
    deps = deps;
  };
}
