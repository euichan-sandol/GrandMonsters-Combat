import Phaser from "phaser";
import { Client, Callbacks } from "@colyseus/sdk";
import { WORLD, SPAWN } from "../../shared/village.mjs";
import { drawVillage } from "./village-art.mjs";
import {
  preloadActors, buildActorSheets, createActorAnims,
  actorTexture, actorAnimKey, flipForFacing, speciesOf,
} from "./actor-art.mjs";

const SERVER_URL = `ws://${location.hostname || "127.0.0.1"}:2567`;
const REMOTE_DELAY_MS = 100; // other players are shown 100ms in the past and interpolated
const SELF_DELAY_MS = 50; // own character: short buffer only to hide the 20Hz patch steps
const SEND_MIN_MS = 50; // never send input faster than this (except a stop)
const SEND_KEEPALIVE_MS = 100; // resend a held direction at this interval
const JUMP_PX = 100; // bigger jump between two states => no interpolation
const NAME_OFFSET = 50;
const MAX_DEBUG_RECORDS = 120;

const now = () => performance.now();

export class VillageScene extends Phaser.Scene {
  constructor() {
    super("village");
    this.room = null;
    this.actors = new Map(); // sessionId -> actor
    this.selfSid = null;
    this.dir = { x: 0, y: 0 };
    this.lastSent = { x: 0, y: 0, t: 0 };
    this.connId = 0;
    this.debug = new URLSearchParams(location.search).get("debug") === "1";
    this.frameTimes = [];
    this.animRecords = [];
  }

  preload() {
    preloadActors(this);
  }

  create() {
    buildActorSheets(this);
    createActorAnims(this);
    drawVillage(this);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD.width, WORLD.height);
    cam.setRoundPixels(true);
    cam.centerOn(SPAWN.x, SPAWN.y);

    this.events.once("shutdown", () => {
      this.disconnect();
      if (this.debug) delete window.__GM_DEBUG__;
    });

    if (this.debug) {
      // Never contains the token. Bounded buffers only.
      window.__GM_DEBUG__ = {
        snapshot: () => this.snapshot(),
        metrics: () => this.metrics(),
      };
    }
    this.game.events.emit("gm:ready", this);
  }

  // ---------- public API ----------
  async connect(options) {
    this.disconnect();
    const id = ++this.connId;
    let room;
    try {
      room = await new Client(SERVER_URL).joinOrCreate("village", options);
    } catch (err) {
      if (id === this.connId) this.game.events.emit("gm:error", String(err?.message ?? err), err?.code);
      return false;
    }
    if (id !== this.connId) { // cancelled/replaced while connecting
      room.leave().catch(() => {});
      return false;
    }
    this.room = room;
    this.selfSid = room.sessionId;

    // The token is delivered only to the app through gm:session; it is never kept in scene state.
    room.onMessage("session", (s) => {
      if (this.room === room) this.game.events.emit("gm:session", s);
    });

    const cb = Callbacks.get(room);
    cb.onAdd("players", (player, sid) => {
      if (this.room !== room) return;
      this.#addActor(sid, player, sid === room.sessionId);
      cb.onChange(player, () => this.#onChange(sid, player));
    }, true);
    cb.onRemove("players", (_p, sid) => {
      if (this.room === room) this.#removeActor(sid);
    });

    room.onLeave((code) => {
      if (this.room !== room) return; // already handled by disconnect()
      this.#teardown();
      this.game.events.emit("gm:disconnect", { code });
    });
    room.onError((code, message) => {
      if (this.room === room) this.game.events.emit("gm:error", message ?? `error ${code}`, code);
    });

    room.send("session");
    this.lastSent = { x: 0, y: 0, t: now() };
    return true;
  }

  disconnect() {
    ++this.connId; // cancels a connect() still in flight
    const room = this.room;
    if (!room) return;
    this.room = null; // set first so room.onLeave does not report twice
    this.dir = { x: 0, y: 0 };
    try {
      room.send("move", { x: 0, y: 0 }); // stop immediately
      room.leave().catch(() => {});
    } catch {
      /* socket already closed */
    }
    this.#clearActors();
    this.game.events.emit("gm:disconnect", { code: 1000, reason: "client" });
  }

  // direction only (-1..1); the server decides everything else
  setDirection(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    x = Math.max(-1, Math.min(1, x));
    y = Math.max(-1, Math.min(1, y));
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.dir = { x, y };
    if (x === 0 && y === 0) this.#sendDirection(true); // stop right away
  }

  // ---------- actors ----------
  #addActor(sid, player, isSelf) {
    const species = speciesOf(player.species);
    const sprite = this.add.sprite(Math.round(player.x), Math.round(player.y), actorTexture(species), 4).setOrigin(0.5, 1);
    sprite.play(actorAnimKey(species, "idle"));
    const label = this.add.text(0, 0, player.name ?? "", {
      fontFamily: "monospace", fontSize: "12px", color: "#fff6dc", stroke: "#3b2514", strokeThickness: 3,
    }).setOrigin(0.5, 1);

    let marker = null;
    if (isSelf) { // gold diamond above the name
      marker = this.add.graphics();
      marker.fillStyle(0x3b2514, 1);
      marker.fillTriangle(0, -7, 7, 0, 0, 7); marker.fillTriangle(0, -7, -7, 0, 0, 7);
      marker.fillStyle(0xf4d35e, 1);
      marker.fillTriangle(0, -5, 5, 0, 0, 5); marker.fillTriangle(0, -5, -5, 0, 0, 5);
    }

    const actor = {
      sid, isSelf, sprite, label, marker, species,
      id: player.id, name: player.name,
      // first sample is "old" so a new actor is drawn at its position immediately
      buf: [{ t: now() - 1000, x: player.x, y: player.y }],
      x: player.x, y: player.y,
      facing: player.facing, moving: !!player.moving, exitReady: !!player.exitReady,
      lastAnim: null,
    };
    this.actors.set(sid, actor);

    if (isSelf) {
      this.cameras.main.startFollow(sprite, true, 1, 1);
      if (actor.exitReady) this.game.events.emit("gm:exit", true);
    }
    this.#render(actor, now());
  }

  #onChange(sid, player) {
    const a = this.actors.get(sid);
    if (!a) return;
    if (player.x !== a.x || player.y !== a.y) {
      const last = a.buf[a.buf.length - 1];
      if (last && Math.hypot(player.x - last.x, player.y - last.y) > JUMP_PX) a.buf.length = 0; // teleport
      a.buf.push({ t: now(), x: player.x, y: player.y });
      if (a.buf.length > 24) a.buf.splice(0, a.buf.length - 24);
      a.x = player.x; a.y = player.y;
    }
    a.facing = player.facing;
    a.moving = !!player.moving;
    if (a.exitReady !== !!player.exitReady) {
      a.exitReady = !!player.exitReady;
      if (a.isSelf) this.game.events.emit("gm:exit", a.exitReady);
    }
  }

  #removeActor(sid) {
    const a = this.actors.get(sid);
    if (!a) return;
    a.sprite.destroy(); a.label.destroy(); a.marker?.destroy();
    this.actors.delete(sid);
    if (a.isSelf) this.cameras.main.stopFollow();
  }

  #clearActors() {
    for (const sid of [...this.actors.keys()]) this.#removeActor(sid);
    this.selfSid = null;
  }

  #teardown() {
    this.room = null;
    this.dir = { x: 0, y: 0 };
    this.#clearActors();
  }

  // position at (now - delay), linearly interpolated between buffered server states
  #sample(a, t) {
    const b = a.buf;
    const rt = t - (a.isSelf ? SELF_DELAY_MS : REMOTE_DELAY_MS);
    while (b.length > 2 && b[1].t <= rt) b.shift();
    if (b.length === 1 || rt <= b[0].t) return b[0];
    if (rt >= b[1].t) return b[1];
    const f = (rt - b[0].t) / (b[1].t - b[0].t);
    return { x: b[0].x + (b[1].x - b[0].x) * f, y: b[0].y + (b[1].y - b[0].y) * f };
  }

  #render(a, t) {
    const p = this.#sample(a, t);
    const x = Math.round(p.x); // integer, feet-based
    const y = Math.round(p.y);
    a.rx = x; a.ry = y;
    a.sprite.setPosition(x, y).setDepth(y);
    a.sprite.setFlipX(flipForFacing(a.facing));
    const key = actorAnimKey(a.species, a.moving ? "walk" : "idle");
    if (a.lastAnim !== key) {
      a.lastAnim = key;
      a.sprite.play(key);
    }
    a.label.setPosition(x, y - NAME_OFFSET).setDepth(y + 1);
    // diamond sits fully above the name: name top + 4px gap + half the diamond (7px)
    a.marker?.setPosition(x, y - NAME_OFFSET - a.label.height - 11).setDepth(y + 2);
  }

  // ---------- input -> server ----------
  #sendDirection(force = false) {
    if (!this.room) return;
    const t = now();
    const { x, y } = this.dir;
    const changed = x !== this.lastSent.x || y !== this.lastSent.y;
    const stopping = x === 0 && y === 0;
    const due = changed ? t - this.lastSent.t >= SEND_MIN_MS : t - this.lastSent.t >= SEND_KEEPALIVE_MS && !stopping;
    if (!force && !due) return;
    if (!changed && stopping) return; // already stopped on the server
    this.room.send("move", { x, y });
    this.lastSent = { x, y, t };
  }

  update(_time, delta) {
    const t = now();
    if (this.debug) {
      this.frameTimes.push(delta);
      if (this.frameTimes.length > MAX_DEBUG_RECORDS) this.frameTimes.shift();
    }
    this.#sendDirection();
    for (const a of this.actors.values()) {
      this.#render(a, t);
      if (this.debug) this.#recordAnim(a, t);
    }
  }

  // ---------- debug (only with ?debug=1) ----------
  #recordAnim(a, t) {
    const cur = a.sprite.anims.currentAnim?.key;
    const idx = a.sprite.anims.currentFrame?.index;
    if (!cur) return;
    const open = a.openRecord;
    if (open && open.key === cur && open.frame === idx) return;
    if (open) {
      open.end = t;
      this.animRecords.push(open);
      if (this.animRecords.length > MAX_DEBUG_RECORDS) this.animRecords.shift();
    }
    a.openRecord = { id: a.id, self: a.isSelf, key: cur, frame: idx, start: t, end: null };
  }

  snapshot() {
    const info = (a) => ({
      id: a.id, name: a.name, species: a.species,
      x: a.rx, y: a.ry, serverX: a.x, serverY: a.y,
      facing: a.facing, moving: a.moving, exitReady: a.exitReady,
      anim: a.sprite.anims.currentAnim?.key ?? null, flipX: a.sprite.flipX,
    });
    const all = [...this.actors.values()];
    return {
      connected: !!this.room,
      self: all.filter((a) => a.isSelf).map(info)[0] ?? null,
      others: all.filter((a) => !a.isSelf).map(info),
    };
  }

  metrics() {
    const f = this.frameTimes.slice();
    const avg = f.length ? f.reduce((s, v) => s + v, 0) / f.length : 0;
    return {
      frameMs: f,
      avgFrameMs: avg,
      maxFrameMs: f.length ? Math.max(...f) : 0,
      animFrames: this.animRecords.map((r) => ({ ...r })),
    };
  }
}
