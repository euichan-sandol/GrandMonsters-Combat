import { facingFromVector } from "../../shared/actor-facing.mjs";
import { dashDirection, startDash } from "../../shared/dash.mjs";
import { WEAPON_SETS } from "../../shared/weapon-sets.mjs";
import { Room, ServerError } from "@colyseus/core";
import { VillageState, Player } from "../../shared/schema.mjs";
import { SPAWN, isWalkable, moveInVillage, nearExit, toWorld, toStored } from "../../shared/village.mjs";
import { FIELD_SPAWN, fieldToStored } from "../../shared/field.mjs";
import { CharacterError } from "../db/characters.mjs";
import { RAID_RETURN, nearRaidGate } from "../../shared/raid.mjs";
import { RaidParties } from "../rules/raid-parties.mjs";

export const MAX_PLAYERS = 10;
export const SPEED = 140; // px/s (proposal)
export const TICK_MS = 50;
export const MAX_DT_MS = 100; // lag clamp: one tick never simulates more than this
export const SAVE_MS = 250; // max save interval while moving
const TRAVEL_RETRY_MS = 500; // after a failed travel save
const SEAT_MS = 15000; // un-joined reservations expire

// New characters start on a fixed 64px grid around SPAWN (nearest cells first, SPAWN itself first),
// and must stay at least MIN_GAP px from every online player.
const SPAWN_GRID = 64;
const MIN_GAP = 56;
const SPAWN_CELLS = (() => {
  const cells = [];
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) cells.push({ x: SPAWN.x + i * SPAWN_GRID, y: SPAWN.y + j * SPAWN_GRID, d: i * i + j * j, i, j });
  }
  cells.sort((a, b) => a.d - b.d || a.j - b.j || a.i - b.i); // deterministic order
  return cells.filter((c) => isWalkable(c.x, c.y)).map(({ x, y }) => ({ x, y }));
})();

const ZONE_RE = /^[A-Za-z0-9_-]{1,32}$/;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Shared across every VillageRoom of one server: DB store + who is online (by token).
// Enforces the 10-player cap and one-connection-per-token across ALL rooms.
export class VillageHub {
  constructor(store, maxPlayers = MAX_PLAYERS) {
    this.store = store;
    this.maxPlayers = maxPlayers;
    this.raids = new RaidParties();
    this.entries = new Map(); // token -> { sessionId, at, joined }
    this.rooms = new Set();
  }

  prune(now = Date.now()) {
    for (const [token, e] of this.entries) if (!e.joined && now - e.at > SEAT_MS) this.entries.delete(token);
  }

  get size() {
    return this.entries.size;
  }

  has(token) {
    return this.entries.has(token);
  }

  reserve(token, sessionId, now = Date.now()) {
    this.entries.set(token, { sessionId, at: now, joined: false });
  }

  markJoined(token) {
    const e = this.entries.get(token);
    if (e) e.joined = true;
  }

  release(token, sessionId) {
    const e = this.entries.get(token);
    if (e && e.sessionId === sessionId) this.entries.delete(token);
  }

  saveAll() {
    for (const room of this.rooms) room.saveAll();
  }
}

function toServerError(err) {
  if (err instanceof ServerError) return err;
  if (err instanceof CharacterError) {
    return new ServerError(err.code === "NAME_TAKEN" ? 4409 : 4400, err.message);
  }
  return new ServerError(4500, "internal error");
}

export class VillageRoom extends Room {
  maxClients = MAX_PLAYERS;
  state = new VillageState();
  hub = null; // set by createVillageRoom (never from client options)

  #run = new Map(); // sessionId -> { token, zone, dirX, dirY, lastSave, dirty }

  onCreate() {
    if (!this.hub) throw new Error("VillageRoom needs a hub (use createVillageRoom)");
    this.hub.rooms.add(this);

    // Only reply to the asking client; the token is never broadcast or put in state.
    this.onMessage("session", (client) => {
      const r = this.#run.get(client.sessionId);
      const p = this.state.players.get(client.sessionId);
      if (!r || !p) return;
      client.send("session", { token: r.token, id: p.id, name: p.name, species: p.species, zone: "village" });
    });

    this.onMessage("move", (client, msg) => {
      const r = this.#run.get(client.sessionId);
      if (!r || r.frozen || typeof msg !== "object" || msg === null) return; // frozen: already travelling
      const { x, y } = msg;
      // Direction only, each component in -1..1. Anything else is ignored.
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (Math.abs(x) > 1 || Math.abs(y) > 1) return;
      const len = Math.hypot(x, y);
      r.dirX = len > 1 ? x / len : x; // diagonals normalized
      r.dirY = len > 1 ? y / len : y;
    });
    // class movement skill (sprint / roll / blink): the server checks the cooldown and does every position change
    this.onMessage("dash", (client, msg) => {
      const r = this.#run.get(client.sessionId), p = this.state.players.get(client.sessionId);
      if (!r || !p || r.frozen) return;
      const dir = dashDirection(msg?.x, msg?.y, p.facing), now = Date.now();
      const res = startDash(r, WEAPON_SETS[this.hub.equipment?.weaponType(p.id) ?? "sword"].dash, now, dir, { x: p.x, y: p.y }, moveInVillage);
      if (!res.ok) { client.send("dash-result", res); return; }
      if (res.to) { p.x = res.to.x; p.y = res.to.y; r.dirty = true; }
      r.boost = res.boost ?? null;
      client.send("dash-result", { ok: true, kind: res.kind, cooldownMs: res.cooldownMs });
      this.broadcast("dash-fx", { sid: client.sessionId, kind: res.kind, from: res.from, to: res.to ?? { x: p.x, y: p.y }, dir });
    });
    this.onMessage("shop", (client, message) => {
      const run = this.#run.get(client.sessionId);
      const player = this.state.players.get(client.sessionId);
      const shop = this.hub.shop;
      if (!run || run.frozen || !player || !shop || !message || typeof message !== "object") return;
      try {
        const result = message.action === "buy" ? shop.buy(player.id, message.itemId) : null;
        client.send("shop-state", { state: shop.state(player.id), result });
      } catch {
        client.send("shop-state", { error: "storage" });
      }
    });
    this.onMessage("forge", (client, message) => {
      const run = this.#run.get(client.sessionId);
      const player = this.state.players.get(client.sessionId);
      const forge = this.hub.forge;
      if (!run || run.frozen || !player || !forge || !message || typeof message !== "object") return;
      try {
        const result = message.action === "state" ? null : forge.perform(player.id, message);
        client.send("forge-state", { state: forge.state(player.id), result });
      } catch {
        client.send("forge-state", { error: "storage" });
      }
    });
    this.onMessage("remount", (client, message) => {
      const run = this.#run.get(client.sessionId);
      const player = this.state.players.get(client.sessionId);
      const remount = this.hub.remount;
      if (!run || run.frozen || !player || !remount || !message || typeof message !== "object") return;
      if (!["state", "apply", "ack"].includes(message.action)) return;
      try {
        let result = null;
        if (message.action === "apply") result = remount.remount(player.id, message);
        if (message.action === "ack") remount.acknowledge(player.id, message.requestId);
        client.send("remount-state", { state: remount.state(player.id), result });
      } catch {
        client.send("remount-state", { error: "storage" });
      }
    });
    this.onMessage("raid-enter", (client, msg) => this.#enterRaid(client, msg));

    this.setSimulationInterval((dt) => this.#tick(dt), TICK_MS);
  }

  onAuth(client, options) {
    const hub = this.hub;
    hub.prune();
    if (typeof options !== "object" || options === null) throw new ServerError(4400, "options required");
    if (hub.size >= hub.maxPlayers) throw new ServerError(4429, "village is full");

    let ch;
    if (options.token !== undefined) {
      ch = hub.store.findByToken(options.token); // reconnect: the token alone identifies the owner
      if (!ch) throw new ServerError(4401, "unknown token");
      if (hub.has(ch.token)) throw new ServerError(4409, "character already connected");
    } else {
      try {
        ch = hub.store.create(options.nickname, options.species, { hair: options.hair, style: options.style });
        { // a new character starts with the weapon of the class style it chose (the weapon decides skills and movement skill)
          const w = { sword: "class-sword", bow: "class-bow", staff: "class-staff" }[options.style];
          if (w && hub.equipment) { hub.equipment.grant(ch.id, w); hub.equipment.equip(ch.id, "mainhand", w); }
        }
      } catch (err) {
        throw toServerError(err);
      }
    }
    // N1 only has the village. Never touch (or overwrite) a character stored in another zone.
    if (ch.zone !== "village") throw new ServerError(4403, `zone "${ch.zone}" is not available yet`);
    hub.reserve(ch.token, client.sessionId);
    return ch;
  }

  onJoin(client, options, auth) {
    const ch = auth ?? client.auth;
    const isNew = options?.token === undefined;
    // New characters get a free spot near SPAWN. Returning ones keep their stored position;
    // if terrain changed under it they are only *shown* at SPAWN (nothing is saved until they move).
    let pos = isNew ? this.#freeSpot() : toWorld({ x: ch.x, y: ch.y });
    if (!isWalkable(pos.x, pos.y)) pos = { x: SPAWN.x, y: SPAWN.y };

    const p = new Player();
    p.id = ch.id;
    p.name = ch.name;
    p.species = ch.species;
    p.x = pos.x;
    p.y = pos.y;
    p.facing = Number.isInteger(ch.facing) ? ch.facing : 0;
    p.moving = false;
    p.exitReady = nearExit(pos.x, pos.y);
    p.weapon = this.hub.equipment?.weaponOf(ch.id) ?? "";
    p.job = this.hub.rewards?.progress(ch.id).job ?? "adventurer";
    { const look = this.hub.store.lookOf(ch.id); p.hair = look.hair; p.style = look.style; }
    p.armor = this.hub.equipment?.wornIn(ch.id, "body") ?? ""; p.helm = this.hub.equipment?.wornIn(ch.id, "head") ?? ""; p.shield = this.hub.equipment?.wornIn(ch.id, "offhand") ?? "";
    this.state.players.set(client.sessionId, p);

    this.#run.set(client.sessionId, {
      token: ch.token,
      zone: "village",
      dirX: 0,
      dirY: 0,
      lastSave: Date.now(),
      dirty: isNew, // a newly placed character is saved right away
      frozen: false,
      retryAt: 0,
    });
    this.hub.markJoined(ch.token);
    if (isNew) this.#save(client.sessionId);
  }

  // First walkable grid cell near SPAWN at least MIN_GAP px from every online player (all rooms).
  // If every cell is taken, fall back to SPAWN (as before).
  #freeSpot() {
    const others = [];
    for (const o of this.state.players.values()) others.push(o); // this room only: other rooms use other coordinates
    for (const c of SPAWN_CELLS) {
      if (others.every((o) => Math.hypot(o.x - c.x, o.y - c.y) >= MIN_GAP)) return { x: c.x, y: c.y };
    }
    return { x: SPAWN.x, y: SPAWN.y };
  }

  onLeave(client) {
    this.#save(client.sessionId);
    const r = this.#run.get(client.sessionId);
    if (r) this.hub.release(r.token, client.sessionId);
    this.#run.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }

  onDispose() {
    this.saveAll();
    this.hub.rooms.delete(this);
  }

  saveAll() {
    for (const sid of this.#run.keys()) this.#save(sid);
  }

  #save(sid) {
    const p = this.state.players.get(sid);
    const r = this.#run.get(sid);
    if (!p || !r || r.frozen || !r.dirty) return; // only write what changed; a traveller keeps the field position
    const s = toStored({ x: p.x, y: p.y });
    const facing = Number.isInteger(p.facing) && p.facing >= -1 && p.facing <= 7 ? p.facing : 0;
    try {
      this.hub.store.savePosition(r.token, { x: clamp(s.x, 0, 100), y: clamp(s.y, 0, 100), facing, zone: r.zone });
    } catch (err) {
      console.error("[village] save failed:", err?.message);
      r.lastSave = Date.now();
      return; // keep dirty so a later tick retries
    }
    r.lastSave = Date.now();
    r.dirty = false;
  }

  // The raid is temporary, so save the village return point before releasing the player.
  #enterRaid(client, msg) {
    const sid = client.sessionId, r = this.#run.get(sid), p = this.state.players.get(sid);
    const reply = reason => client.send("raid-action", { action: "enter", ok: false, reason });
    if (!r || !p || r.frozen) return;
    if (!nearRaidGate(p.x, p.y)) return reply("far");
    const now = Date.now();
    if (now < (r.raidAt ?? 0)) return reply("rate");
    r.raidAt = now + 750;
    if (!msg || (msg.kind !== "create" && msg.kind !== "join")) return reply("input");
    const reservation = this.hub.raids.reserve(r.token, msg.kind === "create" ? undefined : msg.code ?? "");
    if (!reservation) return reply("party");
    const pos = toStored(RAID_RETURN);
    try {
      // A raid is temporary. Reconnects safely return to the village gate.
      this.hub.store.savePosition(r.token, { x: pos.x, y: pos.y, facing: 0, zone: "village" });
    } catch (err) {
      this.hub.raids.cancel(reservation.partyId, reservation.ticket);
      console.error("[village] raid travel save failed:", err?.message);
      return reply("save");
    }
    r.frozen = true;
    r.dirty = false;
    r.dirX = r.dirY = 0;
    p.moving = false;
    this.hub.release(r.token, sid);
    client.send("travel", { zone: "raid", partyId: reservation.partyId, ticket: reservation.ticket });
  }

  // South exit: the DB must say field before the player is released. On failure stay here and retry later.
  #travel(sid, now) {
    const r = this.#run.get(sid);
    const p = this.state.players.get(sid);
    if (!r || !p || r.frozen || now < r.retryAt) return;
    const to = fieldToStored(FIELD_SPAWN);
    const facing = Number.isInteger(p.facing) && p.facing >= -1 && p.facing <= 7 ? p.facing : 0;
    try {
      this.hub.store.savePosition(r.token, { x: clamp(to.x, 0, 100), y: clamp(to.y, 0, 100), facing, zone: "field" });
    } catch (err) {
      console.error("[village] travel save failed:", err?.message);
      r.retryAt = now + TRAVEL_RETRY_MS;
      return;
    }
    r.frozen = true;
    r.dirty = false;
    r.dirX = 0;
    r.dirY = 0;
    if (p.moving) p.moving = false;
    this.hub.release(r.token, sid); // the field room may take this token right away
    this.clients.getById(sid)?.send("travel", { zone: "field" });
  }

  #tick(deltaMs) {
    const dt = Math.min(Math.max(deltaMs, 0), MAX_DT_MS) / 1000;
    const now = Date.now();
    for (const [sid, p] of this.state.players) {
      const r = this.#run.get(sid);
      if (!r || r.frozen) continue;

      let moved = false;
      const boost = r.boost && now < r.boost.until ? r.boost : null; if (!boost) r.boost = null;
      if (boost?.vx || boost?.vy) { // a roll: pushed along its direction, input ignored for its short duration
        const res = moveInVillage(p.x, p.y, boost.vx * dt, boost.vy * dt);
        if (res.x !== p.x || res.y !== p.y) { p.x = res.x; p.y = res.y; moved = true; r.dirty = true; }
      } else if (r.dirX !== 0 || r.dirY !== 0) {
        const res = moveInVillage(p.x, p.y, r.dirX * SPEED * (boost?.mul ?? 1) * dt, r.dirY * SPEED * (boost?.mul ?? 1) * dt);
        if (res.x !== p.x || res.y !== p.y) {
          p.x = res.x;
          p.y = res.y;
          moved = true;
          r.dirty = true;
        }
        const facing = facingFromVector(r.dirX, r.dirY, p.facing);
        if (p.facing !== facing) {
          p.facing = facing;
          r.dirty = true;
        }
      }
      if (p.moving !== moved) p.moving = moved;
      const exit = nearExit(p.x, p.y); // guidance only; N1 never switches zones
      if (p.exitReady !== exit) p.exitReady = exit;
      if (exit) {
        this.#travel(sid, now);
        if (r.frozen) continue;
      }

      // save on stop, and at most every SAVE_MS while moving
      if (r.dirty && (!moved || now - r.lastSave >= SAVE_MS)) this.#save(sid);
    }
  }
}

// The hub is bound by subclassing so clients can never inject it through join options.
export function createVillageRoom(hub) {
  return class BoundVillageRoom extends VillageRoom {
    hub = hub;
  };
}
