import { combatDamage } from "../rules/combat-damage.mjs";
import { randomUUID } from "node:crypto";
import { Room, ServerError } from "@colyseus/core";
import { RaidPlayer, RaidState } from "../../shared/raid-schema.mjs";
import { RAID, RAID_RETURN } from "../../shared/raid.mjs";
import { toStored } from "../../shared/village.mjs";
import { RaidLoot } from "../rules/raid-loot.mjs";
import { RaidCombat } from "../rules/raid-combat.mjs";

export class RaidRoom extends Room {
  maxClients = 2;
  state = new RaidState();
  hub = null;
  deps = null;
  partyId = "";
  #run = new Map();
  #combat = null;
  #clearId = randomUUID();
  #loot = null;

  onCreate(options) {
    if (!this.hub || !this.deps || !this.hub.raids.exists(options?.partyId))
      throw new ServerError(4403, "party unavailable");
    this.partyId = options.partyId;
    this.hub.rooms.add(this);
    this.state.hp = this.state.maxHp = RAID.bossHp;
    this.state.phase = "ready";
    this.state.bossX = RAID.bossX; this.state.bossY = RAID.bossY;
    const { rewards } = this.deps;
    this.#combat = new RaidCombat({
      damage: id => combatDamage(this.deps.rewards, this.deps.equipment, id),
      skills: this.deps.raidSkills,
      settleClear: ids => rewards.recordRaidClear(this.#clearId, ids, this.deps.raidRewardClock?.()),
      emit: event => {
        this.broadcast("raid-event", event);
        if (event.type === "phase" && event.phase === "defeated") {
          this.#openLoot();
          for (const client of this.clients) {
            const member = this.#live(client);
            if (member) client.send("raid-info", { reward: rewards.raidClearReward(this.#clearId, member.id), progress: rewards.progress(member.id), gold: rewards.gold(member.id) });
          }
        }
      },
    });
    this.onMessage("session", client => {
      const r = this.#run.get(client.sessionId);
      if (!r || r.frozen) return;
      client.send("session", { token: r.token, id: r.id, name: r.name, species: r.species, zone: "raid" });
      client.send("raid-info", {
        code: this.hub.raids.code(this.partyId), skill: this.deps.raidSkills?.profile(r.id, Date.now()),
        reward: rewards.raidClearReward(this.#clearId, r.id), progress: this.deps.rewards?.progress(r.id), gold: this.deps.rewards?.gold(r.id)
      });
      if (this.#loot) client.send("raid-loot", this.#loot.snapshot());
    });
    this.onMessage("move", (client, msg) => {
      if (this.#live(client) && msg && typeof msg === "object")
        this.#combat.input(client.sessionId, msg.x, msg.y);
    });
    this.onMessage("raid-attack", client => {
      if (!this.#live(client)) return;
      try { this.#combat.attack(client.sessionId); }
      catch (err) {
        console.error("[raid] attack failed:", err?.message);
        client.send("raid-action", { action: "attack", ok: false, reason: "stats" });
      }
    });
    this.onMessage("raid-spin", client => {
      if (!this.#live(client)) return;
      try {
        const result = this.#combat.spin(client.sessionId);
        client.send("raid-action", { action: "spin", ...result });
      } catch {
        client.send("raid-action", { action: "spin", ok: false, reason: "stats" });
      }
    });
    this.onMessage("raid-roll", (client, msg) => {
      const r = this.#live(client);
      if (!r || !this.#loot || !msg || typeof msg.itemId !== "string") return;
      if (this.#loot.choose(r.id, msg.itemId, msg.pass === true ? "pass" : "roll")) this.#sendLoot();
    });
    this.onMessage("raid-skill", (client, msg) => {
      if (!this.#live(client)) return;
      const slot = Number.isInteger(msg?.slot) ? msg.slot : 0;
      try { client.send("raid-action", { action: "skill", ...this.#combat.skill(client.sessionId, slot) }); }
      catch (err) {
        console.error("[raid] skill failed:", err?.message);
        client.send("raid-action", { action: "skill", slot, ok: false, reason: "stats" });
      }
    });
    this.onMessage("raid-dodge", client => {
      if (this.#live(client)) this.#combat.dodge(client.sessionId);
    });
    this.onMessage("travel", client => this.#return(client));
    this.setSimulationInterval(dt => this.#tick(dt), 16);
  }

  onAuth(client, options) {
    this.hub.prune();
    if (!options || typeof options.token !== "string" || typeof options.ticket !== "string" ||
        options.partyId !== this.partyId) throw new ServerError(4400, "ticket required");
    if (this.hub.size >= this.hub.maxPlayers) throw new ServerError(4429, "server is full");
    const ch = this.hub.store.findByToken(options.token);
    if (!ch) throw new ServerError(4401, "unknown token");
    if (this.hub.has(ch.token)) throw new ServerError(4409, "character already connected");
    if (ch.zone !== "village" || !this.hub.raids.claim(this.partyId, options.ticket, ch.token, client.sessionId))
      throw new ServerError(4403, "invalid or expired raid ticket");
    this.hub.reserve(ch.token, client.sessionId);
    return { ch, ticket: options.ticket };
  }

  onJoin(client, _options, auth) {
    const sid = client.sessionId, { ch, ticket } = auth ?? client.auth;
    if (!this.hub.raids.join(this.partyId, ticket, sid)) {
      this.hub.release(ch.token, sid);
      throw new ServerError(4403, "raid ticket expired");
    }
    const build = this.deps.rewards?.effects?.(ch.id) ?? { hpBonus: 0 };
    const sp = this.#combat.add(sid, { id: ch.id, name: ch.name, species: ch.species, maxHpBase: Math.max(40, RAID.playerHp + (this.deps.equipment?.hpBonus(ch.id) ?? 0) + build.hpBonus), build });
    if (!sp) {
      this.hub.raids.leave(this.partyId, sid);
      this.hub.release(ch.token, sid);
      throw new ServerError(4429, "party is full");
    }
    const p = new RaidPlayer();
    for (const k of ["id", "name", "species", "x", "y", "facing", "moving", "invulnerable",
      "hp", "maxHp", "down", "bonus"]) p[k] = sp[k];
    p.weapon = this.deps.equipment?.weaponOf(ch.id) ?? "";
    p.job = build.job ?? "adventurer";
    { const look = this.hub.store.lookOf(ch.id); p.hair = look.hair; p.style = look.style; }
    p.armor = this.deps.equipment?.wornIn(ch.id, "body") ?? ""; p.helm = this.deps.equipment?.wornIn(ch.id, "head") ?? ""; p.shield = this.deps.equipment?.wornIn(ch.id, "offhand") ?? "";
    this.state.players.set(sid, p);
    this.#run.set(sid, { token: ch.token, id: ch.id, name: ch.name, species: ch.species, frozen: false });
    this.hub.markJoined(ch.token);
  }
  #openLoot() {
    if (this.#loot) return;
    const { rewards } = this.deps;
    const members = [];
    for (const r of this.#run.values()) {
      if (!r.frozen && rewards.raidClearReward(this.#clearId, r.id)) members.push({ id: r.id, name: r.name });
    }
    this.#loot = new RaidLoot({ clearId: this.#clearId, members, award: a => rewards.awardRaidLoot(a) });
    this.#sendLoot();
  }
  #sendLoot() { this.broadcast("raid-loot", this.#loot.snapshot()); }
  #live(client) {
    const r = this.#run.get(client.sessionId);
    return r && !r.frozen ? r : null;
  }
  #return(client) {
    const r = this.#live(client);
    if (!r) return;
    const pos = toStored(RAID_RETURN);
    try {
      this.hub.store.savePosition(r.token, { x: pos.x, y: pos.y, facing: 0, zone: "village" });
    } catch (err) {
      console.error("[raid] return save failed:", err?.message);
      return client.send("raid-action", { action: "travel", ok: false, reason: "save" });
    }
    r.frozen = true;
    this.#combat.remove(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.hub.raids.leave(this.partyId, client.sessionId);
    this.hub.release(r.token, client.sessionId);
    client.send("travel", { zone: "village" });
  }
  onLeave(client) {
    const sid = client.sessionId, r = this.#run.get(sid);
    if (r) this.hub.release(r.token, sid);
    this.hub.raids.leave(this.partyId, sid);
    this.#combat.remove(sid);
    this.#run.delete(sid);
    this.state.players.delete(sid);
  }
  onDispose() { this.hub.rooms.delete(this); }
  saveAll() {} // The safe village return position was saved before entering.
  #tick(dt) {
    this.#combat.tick(dt);
    if (this.#loot && !this.#loot.done && this.#loot.tick()) this.#sendLoot();
    for (const [sid, sp] of this.#combat.players) {
      const p = this.state.players.get(sid);
      if (!p) continue;
      for (const k of ["x", "y", "facing", "moving", "invulnerable", "hp", "maxHp", "down", "bonus"])
        if (p[k] !== sp[k]) p[k] = sp[k];
    }
    if (this.state.hp !== this.#combat.hp) this.state.hp = this.#combat.hp;
    if (this.state.phase !== this.#combat.phase) this.state.phase = this.#combat.phase;
    for (const k of ["bossX", "bossY", "phaseAt", "targetId", "chargeNumber"])
      if (this.state[k] !== this.#combat[k]) this.state[k] = this.#combat[k];
    const path = this.#combat.path;
    const coords = { pathX: path?.x ?? this.#combat.bossX, pathY: path?.y ?? this.#combat.bossY,
      endX: path?.endX ?? this.#combat.bossX, endY: path?.endY ?? this.#combat.bossY, wall: path?.wall ?? false };
    for (const [k, v] of Object.entries(coords)) if (this.state[k] !== v) this.state[k] = v;
  }
}

export function createRaidRoom(hub, dependencies) {
  return class BoundRaidRoom extends RaidRoom {
    hub = hub;
    deps = dependencies;
  };
}
