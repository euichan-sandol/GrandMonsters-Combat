import { combatFrame, combatTexture, preloadCombatActors } from "./combat-actor-art.mjs";
import { preloadSmash } from "./smash-fx.mjs";
import { ensureWeaponTexture, weaponPose } from "./weapon-art.mjs";
import { weaponTypeOfItem } from "../../shared/weapon-sets.mjs";
import { createDashUi, dashEffect, skillEffect } from "./dash-ui.mjs";
import { dir8Of, frameIndexFor } from "./dir8.mjs";
import { preloadHair, hairTexture, hairFor, preloadOutfits, outfitTexture, preloadWeapons, weaponKey, DRESSED_BODY, SKEL_BODY, SKEL_DRESSED, raceChoice } from "./hair-layer.mjs";
import { loadLook } from "./look-preview.mjs";
import { preloadForestMobs } from "./forest-mobs.mjs";
import { outfitFor, weaponLayerFor } from "../../shared/look.mjs";
import { preloadExternalMonsters, artDebugSummary, assetUrl, externalFrameFor } from "./art-slots.mjs";
import Phaser from "phaser";
import { Client, Callbacks } from "@colyseus/sdk";
import { WORLD, SPAWN } from "../../shared/village.mjs";
import { FIELD, FIELD_SPAWN } from "../../shared/field.mjs";
import { drawVillage, drawVillageProps } from "./village-art.mjs";
import { drawVillageV2, V2_ATLAS_KEY, V2_GRASS_KEYS } from "./village-map2.mjs";
import { drawField, drawFieldMargin, drawFieldProps, buildFieldTextures, FIELD_TOP_MARGIN } from "./field-art.mjs";
import { FieldView } from "./field-view.mjs";
import { RAID, nearRaidGate } from "../../shared/raid.mjs";
import { drawRaid, drawRaidGate, drawRaidProps } from "./raid-art.mjs";
import { dust, jobAura } from "./juice.mjs";
import { RaidView } from "./raid-view.mjs";
import { createMotionState, updateMotion, triggerMotion, sampleMotion } from "./actor-motion.mjs";
import {
  preloadActors, buildActorSheets, createActorAnims,
  actorTexture, actorAnimKey, flipForFacing, speciesOf,
} from "./actor-art.mjs";

const PRIVATE_MODE = document.querySelector('meta[name="gm-private-mode"][content="1"]') !== null;
const SERVER_URL = PRIVATE_MODE ? location.origin : `ws://${location.hostname || "127.0.0.1"}:2567`;
const REMOTE_DELAY_MS = 100; // other players are shown 100ms in the past and interpolated
const SELF_DELAY_MS = 50; // own character: short buffer only to hide the 20Hz patch steps
const SEND_MIN_MS = 50; // never send input faster than this (except a stop)
const SEND_KEEPALIVE_MS = 100; // resend a held direction at this interval
const JUMP_PX = 100; // bigger jump between two states => no interpolation
const NAME_OFFSET = 50;
const RAID_TOP_MARGIN = 90; // extra camera room above the arena so the boss bar never covers the boss
const DEFAULT_FIGURE = 44; // drawn height of the 48px art; taller external figures lift the name tag by the difference
const MAX_DEBUG_RECORDS = 120;

const FIELD_ACTIONS = new Set(["pickup", "equip", "unequip", "travel", "spin", "stat-add", "job-change", "stat-reset", "sell", "sell-common", "enhance", "craft"]);

const now = () => performance.now();

export class VillageScene extends Phaser.Scene {
  #token = null; // private: reused only to travel between rooms, never emitted, never in debug output

  constructor() {
    super("village");
    this.zone = "village";
    this.villageArt = null;
    this.fieldArt = null;
    this.fieldMargin = null;
    this.fieldView = null;
    this.raidView = null;
    this.room = null;
    this.actors = new Map(); // sessionId -> actor
    this.selfSid = null;
    this.dir = { x: 0, y: 0 };
    this.lastSent = { x: 0, y: 0, t: 0 };
    this.connId = 0;
    this.debug = !PRIVATE_MODE && new URLSearchParams(location.search).get("debug") === "1";
    this.frameTimes = [];
    this.animRecords = [];
    this.motionRecords = [];
    this.motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    this.walkTilt = !(this.debug && new URLSearchParams(location.search).get("tilt")==="0");
  }

  preload() {
    preloadActors(this);
    preloadCombatActors(this);
    preloadSmash(this);
    this.load.image(V2_ATLAS_KEY, assetUrl("/assets/external/village-tiles-v2.png")); // GM-08 village tileset (32x32 modular)
    V2_GRASS_KEYS.forEach((k, i) => this.load.image(k, assetUrl(`/assets/external/village-grass-seamless-${i + 1}.png`)));
    this.load.image("dungeonTiles", assetUrl("/assets/external/dungeon-tiles.png")); // Gemini boss-dungeon atlas (floor + decor)
    this.load.image("fieldTiles", assetUrl("/assets/external/field-tiles.png")); // Gemini hunting-ground atlas (ground + props)
    this.load.image("villageTiles", assetUrl("/assets/external/village-tiles.png")); // Gemini village atlas (ground + props); the map falls back without it
    this.load.image("punyworld", assetUrl("/assets/external/punyworld-overworld.png")); // free CC0 tileset; the map falls back to code art without it
    preloadExternalMonsters(this); preloadHair(this); preloadOutfits(this); preloadWeapons(this); preloadForestMobs(this);
  }

  create() {
    buildActorSheets(this);
    createActorAnims(this);
    const v2 = drawVillageV2(this); // the GM-08 map from the new tileset; the older code-drawn map stays as the fallback
    this.villageArt = v2 ? v2.ground : drawVillage(this);
    this.villageProps = v2 ? v2.props : drawVillageProps(this);
    buildFieldTextures(this);
    this.fieldArt = drawField(this).setVisible(false); // shown only while in the meadow
    this.fieldMargin = drawFieldMargin(this)?.setVisible(false); // camera-only strip above the meadow
    this.fieldProps = drawFieldProps(this);
    for (const prop of this.fieldProps) prop.setVisible(false);
    this.raidArt = drawRaid(this);
    this.raidProps = drawRaidProps(this);
    this.raidGate = v2 ? null : drawRaidGate(this); // the new map has the expedition arch instead

    this.cameras.main.setRoundPixels(true);
    this.#setZone("village", true);

    this.events.once("shutdown", () => {
      this.disconnect();
      this.#destroyZoneViews();
      if (this.debug) delete window.__GM_DEBUG__;
    });

    if (this.debug) {
      // Never contains the token. Bounded buffers only.
      window.__GM_DEBUG__ = {
        snapshot: () => this.snapshot(),
        scene: this,
        metrics: () => this.metrics(),
        previewMotion: (kind, direction=1) => this.previewMotion(kind, direction),
      };
    }
    this.game.events.emit("gm:ready", this);
  }

  // ---------- public API ----------
  // zone: "village" (default) or "field". A saved character that stands in the meadow is refused by the
  // village (4403 `zone "field" ...`); only then is the same token used to join the field room instead.
  async connect(options, zone = "village") {
    if (zone !== "village" && zone !== "field") zone = "village";
    this.disconnect(); // also cancels a connect() still in flight
    const id = ++this.connId;
    this.#token = typeof options?.token === "string" ? options.token : null; // private: only used to travel
    let room;
    try {
      ({ room, zone } = await this.#join(zone, options));
    } catch (err) {
      if (id === this.connId) this.game.events.emit("gm:error", String(err?.message ?? err), err?.code);
      return false;
    }
    if (id !== this.connId) { // cancelled/replaced while connecting
      room.leave().catch(() => {});
      return false;
    }
    this.#enter(room, zone);
    return true;
  }

  async #join(zone, options) {
    try {
      return { room: await new Client(SERVER_URL).joinOrCreate(zone, options), zone };
    } catch (err) {
      const saved = typeof options?.token === "string" ? options.token : null;
      if (zone === "village" && saved && err?.code === 4403 && /zone "field" is not available yet/.test(String(err?.message))) {
        return { room: await new Client(SERVER_URL).joinOrCreate("field", { token: saved }), zone: "field" };
      }
      throw err;
    }
  }

  // Wires a joined room into the scene. Every callback checks `this.room === room`, so late ones are ignored.
  #enter(room, zone) {
    this.room = room;
    this.selfSid = room.sessionId;
    this.dir = { x: 0, y: 0 };
    this.#setZone(zone, true);

    // The app gets the session (with its token) through gm:session; the scene keeps the token only privately.
    room.onMessage("session", (s) => {
      if (this.room !== room) return;
      if (typeof s?.token === "string") this.#token = s.token;
      this.game.events.emit("gm:session", s);
    });
    room.onMessage("shop-state", data => {
      if (this.room === room && zone === "village") this.game.events.emit("gm:shop", data);
    });
    room.onMessage("forge-state", data => {
      if (this.room === room && zone === "village") this.game.events.emit("gm:forge", data);
    });
    room.onMessage("remount-state", data => {
      if (this.room === room && zone === "village") this.game.events.emit("gm:remount", data);
    });
    room.onMessage("travel", (msg) => {
      if (this.room === room) this.#travel(msg?.zone, msg);
    });
    room.onMessage("raid-info", msg => {
      if (this.room === room) this.game.events.emit("gm:raid-info", msg);
    });
    room.onMessage("raid-loot", msg => {
      if (this.room === room) this.game.events.emit("gm:raid-loot", msg);
    });
    room.onMessage("raid-action", msg => {
      if (this.room === room) this.game.events.emit("gm:raid-action", msg);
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
      if (this.room !== room) return; // already handled by disconnect() or a travel
      this.#teardown();
      this.game.events.emit("gm:disconnect", { code });
    });
    room.onError((code, message) => {
      if (this.room === room) this.game.events.emit("gm:error", message ?? `error ${code}`, code);
    });

    if (zone === "field") {
      this.fieldView = new FieldView(this);
      this.fieldView.attach(room);
    }
    if (zone === "raid") this.raidView = new RaidView(this, room);
    // class movement skill: server-checked dash with its cooldown button and effects (village and meadow)
    this.dashUi ??= createDashUi({ getRoom: () => this.room, getZone: () => this.zone, getStyle: () => weaponTypeOfItem(this.actors.get(this.selfSid)?.weaponId) ?? "sword", getDir: () => this.dir });
    room.onMessage("dash-result", (res) => { if (this.room === room) this.dashUi.result(res); });
    room.onMessage("dash-fx", (fx) => { if (this.room === room) this.#playDash(fx.sid, fx); });
    room.send("session");
    if (zone === "village") room.send("remount", { action: "state" });
    this.lastSent = { x: 0, y: 0, t: now() };
  }

  // The server saved the new zone before sending `travel`: leave the old room first, then join the new one
  // with the same token. A successful travel never emits gm:disconnect.
  async #travel(to, message = {}) {
    const old = this.room;
    const token = this.#token;
    if (!old || !["village", "field", "raid"].includes(to) || to === this.zone) return;
    const id = ++this.connId; // supersedes anything still pending
    this.room = null; // the old room's onLeave is now ignored
    this.dir = { x: 0, y: 0 };
    try {
      old.leave().catch(() => {});
    } catch {
      /* socket already closed */
    }
    this.#clearActors();
    this.#destroyZoneViews();
    let room;
    try {
      if (!token) throw new Error("no saved session to travel with");
      const options = to === "raid"
        ? { token, partyId: message.partyId, ticket: message.ticket } : { token };
      room = await new Client(SERVER_URL).joinOrCreate(to, options);
    } catch (err) {
      if (id === this.connId) {
        this.#token = null;
        this.#setZone("village");
        this.game.events.emit("gm:error", String(err?.message ?? err), err?.code);
        this.game.events.emit("gm:disconnect", { code: err?.code ?? 1006 });
      }
      return;
    }
    if (id !== this.connId) { // cancelled/replaced while travelling
      room.leave().catch(() => {});
      return;
    }
    this.#enter(room, to);
  }

  disconnect() {
    ++this.connId; // cancels a connect() or travel still in flight
    this.#token = null;
    const room = this.room;
    if (!room) {
      this.#destroyZoneViews();
      this.#setZone("village");
      return;
    }
    this.room = null; // set first so room.onLeave does not report twice
    this.dir = { x: 0, y: 0 };
    try {
      room.send("move", { x: 0, y: 0 }); // stop immediately
      room.leave().catch(() => {});
    } catch {
      /* socket already closed */
    }
    this.#clearActors();
    this.#destroyZoneViews();
    this.#setZone("village");
    this.game.events.emit("gm:disconnect", { code: 1000, reason: "client" });
  }

  // Shows one map, hides the other, and switches the camera bounds. Emits gm:zone when it changes.
  // a dash effect for the actor with this session id (village) or character id (meadow)
  #playDash(key, fx) {
    const a = this.actors.get(key) ?? [...this.actors.values()].find(o => o.id === key);
    dashEffect(this, fx.kind, fx.from, fx.to, fx.dir, () => (a ? { x: a.sprite.x, y: a.sprite.y } : fx.from));
  }
  playFieldDash(ev) { this.#playDash(ev.actorId, ev); }
  playFieldSkill(ev) { skillEffect(this, ev); }

  #setZone(zone, force = false) {
    const changed = zone !== this.zone;
    this.zone = zone;
    const field = zone === "field";
    const raid = zone === "raid";
    this.villageArt?.setVisible(!field && !raid);
    for (const prop of this.villageProps ?? []) prop.setVisible(!field && !raid);
    this.raidArt?.setVisible(raid);
    for (const prop of this.raidProps ?? []) prop.setVisible(raid);
    this.raidGate?.setVisible(!field && !raid);
    this.fieldArt?.setVisible(field);
    this.fieldMargin?.setVisible(field);
    for (const prop of this.fieldProps ?? []) prop.setVisible(field);
    const size = raid ? RAID : field ? FIELD : WORLD;
    const spawn = raid ? { x: RAID.spawnX, y: RAID.spawnY } : field ? FIELD_SPAWN : SPAWN;
    const cam = this.cameras?.main;
    if (!cam) return; // scene not created yet (or already shut down)
    // the meadow gets 80px of camera room above the entrance (game coordinates are unchanged)
    if (field) cam.setBounds(0, -FIELD_TOP_MARGIN, size.width, size.height + FIELD_TOP_MARGIN);
    else if (raid) cam.setBounds(0, -RAID_TOP_MARGIN, size.width, size.height + RAID_TOP_MARGIN); // room above the boss for the top-centre HUD bar
    else cam.setBounds(0, 0, size.width, size.height);
    if (changed || force) {
      this.game.events.emit("gm:raid-gate", false);
      cam.centerOn(spawn.x, spawn.y);
      this.game.events.emit("gm:zone", zone);
    }
  }

  #destroyZoneViews() {
    this.fieldView?.destroy();
    this.fieldView = null;
    this.raidView?.destroy();
    this.raidView = null;
  }

  #updateRaidGate(a) {
    if (!a.isSelf || this.zone !== "village") return;
    const ready = nearRaidGate(a.x, a.y);
    if (ready !== a.gateReady) {
      a.gateReady = ready;
      this.game.events.emit("gm:raid-gate", ready);
    }
  }

  shopAction(message) {
    if (!this.room || this.zone !== "village") return false;
    this.room.send("shop", message);
    return true;
  }

  forgeAction(message) {
    if (!this.room || this.zone !== "village") return false;
    this.room.send("forge", message);
    return true;
  }

  remountAction(message) {
    if (!this.room || this.zone !== "village") return false;
    this.room.send("remount", message);
    return true;
  }

  raidEnter(kind, code) {
    if (!this.room || this.zone !== "village" || !["create", "join"].includes(kind)) return false;
    this.room.send("raid-enter", kind === "create" ? { kind } : { kind, code });
    return true;
  }

  raidRoll(itemId, pass = false) {
    if (!this.room || this.zone !== "raid" || typeof itemId !== "string") return false;
    this.room.send("raid-roll", pass ? { itemId, pass: true } : { itemId });
    return true;
  }

  raidSkill(slot) {
    if (!this.room || this.zone !== "raid" || !Number.isInteger(slot) || slot < 2 || slot > 5) return false;
    this.room.send("raid-skill", { slot });
    return true;
  }

  raidAction(action) {
    if (!this.room || this.zone !== "raid") return false;
    const messages = { attack: "raid-attack", dodge: "raid-dodge", spin: "raid-spin", travel: "travel" };
    if (!Object.hasOwn(messages, action)) return false;
    this.room.send(messages[action]);
    return true;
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

  // ---------- meadow controls (field zone only; the server judges everything) ----------
  setAuto(enabled, radius) {
    if (!this.room || this.zone !== "field" || typeof enabled !== "boolean") return false;
    if (radius !== undefined && !(typeof radius === "number" && Number.isFinite(radius))) return false;
    this.room.send("auto", radius === undefined ? { enabled } : { enabled, radius });
    return true;
  }

  fieldAction(action, payload) {
    if (!this.room || this.zone !== "field" || !FIELD_ACTIONS.has(action)) return false;
    const p = typeof payload === "object" && payload !== null ? payload : {};
    const str = (v) => typeof v === "string" && v.length > 0 && v.length <= 64;
    if (action === "travel") this.room.send("travel", p.home === true ? { home: true } : undefined);
    else if (action === "spin") this.room.send(action);
    else if (action === "pickup" && str(p.id)) this.room.send("pickup", { id: p.id });
    else if (action === "equip" && str(p.slot) && str(p.itemId)) this.room.send("equip", { slot: p.slot, itemId: p.itemId });
    else if (action === "stat-reset") this.room.send("stat-reset");
    else if (action === "sell-common") this.room.send("sell-common");
    else if ((action === "sell" || action === "enhance") && str(p.itemId)) this.room.send(action, { itemId: p.itemId });
    else if (action === "craft" && str(p.recipeId)) this.room.send("craft", { recipeId: p.recipeId });
    else if (action === "stat-add" && str(p.stat)) this.room.send("stat-add", { stat: p.stat });
    else if (action === "job-change" && str(p.job)) this.room.send("job-change", { job: p.job });
    else if (action === "unequip" && str(p.slot)) this.room.send("unequip", { slot: p.slot });
    else return false;
    return true;
  }

  previewFieldRadius(radius) {
    if (!this.fieldView) return false;
    this.fieldView.setPreview(radius);
    return true;
  }

  // Events affect drawing only. This method never sends network messages.
  playActorMotion(id, kind, direction=1, elapsed=0) {
    const a=[...this.actors.values()].find(a=>a.id===id);
    if(!a) return false;
    return triggerMotion(a.motion,kind,now()-elapsed,direction);
  }

  // A local, debug-only preview for recording poses without changing server state.
  setRacePreview(race) { if (!this.debug) return false; const a = [...this.actors.values()].find(a => a.isSelf); if (!a) return false; a.raceOverride = race; return true; }
  setOutfitPreview(name, weapon) { if (!this.debug) return false; const a = [...this.actors.values()].find(a => a.isSelf); if (!a) return false; a.outfitOverride = name; a.weaponOverride = weapon; return true; }
  setHairPreview(style, color) {       // debug only: show a style and colour on the own character
    if (!this.debug) return false;
    const a = [...this.actors.values()].find(a => a.isSelf); if (!a) return false;
    a.hairOverride = style; a.hairColorOverride = color; return true;
  }
  previewMotion(kind,direction=1) {
    if(!this.debug) return false;
    const a=[...this.actors.values()].find(a=>a.isSelf);
    if(!a) return false;
    const t=now();
    a.preview=createMotionState(a.id,t,direction);
    a.previewUntil=t+900;
    a.previewFacing=direction;
    if(kind==="walk") updateMotion(a.preview,{moving:true,facing:direction},t);
    else if(kind==="idle") return true;
    else if(kind==="stop") updateMotion(a.preview,{moving:false,facing:1},t);
    else if(kind==="turn") updateMotion(a.preview,{moving:false,facing:-1},t);
    else triggerMotion(a.preview,kind,t,direction);
    return true;
  }

  // A hard-edged foot shadow (a 14x5 pixel ellipse texture): it stays on the ground while the figure bobs above it.
  #shadowKey() {
    if (!this.textures.exists("foot-shadow")) {
      const c = document.createElement("canvas"); c.width = 14; c.height = 5; const g = c.getContext("2d"); g.fillStyle = "rgba(0,0,0,0.30)";
      for (let y = 0; y < 5; y++) { const w = [6, 10, 12, 10, 6][y]; g.fillRect(7 - w / 2, y, w, 1); }
      this.textures.addCanvas("foot-shadow", c)?.setFilter?.(1);
    }
    return "foot-shadow";
  }

  // ---------- actors ----------
  #addActor(sid, player, isSelf) {
    const species = speciesOf(player.species);
    const hasCombatArt = this.textures.exists(combatTexture(species));
    const texture = hasCombatArt ? combatTexture(species) : actorTexture(species);
    const frame = hasCombatArt ? combatFrame(player.facing, "idle", 0, false, species).index : 4;
    const sprite = this.add.sprite(Math.round(player.x), Math.round(player.y), texture, frame).setOrigin(0.5, 1);
    if (!hasCombatArt) sprite.play(actorAnimKey(species, "idle"));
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
      sid, isSelf, sprite, label, marker, species, job: player.job ?? "adventurer", hair: player.hair ?? "", style: player.style ?? "", armorId: player.armor ?? "", helmId: player.helm ?? "", shieldId: player.shield ?? "", gear: null, weaponId: player.weapon ?? "", weaponSprite: null, weaponKey: null,
      nameLift: (externalFrameFor(species)?.figure ?? DEFAULT_FIGURE) - DEFAULT_FIGURE,
      id: player.id, name: player.name,
      // first sample is "old" so a new actor is drawn at its position immediately
      buf: [{ t: now() - 1000, x: player.x, y: player.y }],
      x: player.x, y: player.y,
      facing: player.facing, moving: !!player.moving, exitReady: !!player.exitReady,
      gateReady: false,
      lastAnim: null,
      down: !!player.down,
      hasCombatArt, combatFrame: null,
      motion: createMotionState(player.id,now(),player.facing),
      ghosts: [],
    };
    triggerMotion(actor.motion, actor.down ? "down" : "enter", now(), actor.facing);
    this.actors.set(sid, actor);

    if (isSelf) {
      // In the raid, look ahead toward the boss while keeping the player visible.
      this.cameras.main.startFollow(sprite, true, 1, 1, 0, this.zone === "raid" ? 135 : 0);
      if (actor.exitReady) this.game.events.emit("gm:exit", true);
      this.#updateRaidGate(actor);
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
    a.weaponId = player.weapon ?? "";
    a.job = player.job ?? "adventurer"; a.hair = player.hair ?? ""; a.style = player.style ?? ""; a.armorId = player.armor ?? ""; a.helmId = player.helm ?? ""; a.shieldId = player.shield ?? "";
    if (!!player.down !== a.down) {
      a.down=!!player.down;
      triggerMotion(a.motion,a.down?"down":"revive",now(),a.facing);
    }
    this.#updateRaidGate(a);
    if (a.exitReady !== !!player.exitReady) {
      a.exitReady = !!player.exitReady;
      if (a.isSelf) this.game.events.emit("gm:exit", a.exitReady);
    }
  }

  #removeActor(sid) {
    const a = this.actors.get(sid);
    if (!a) return;
    a.sprite.destroy(); a.hairSprite?.destroy(); a.outfitSprite?.destroy(); a.weaponLayer?.destroy(); a.shadow?.destroy(); a.label.destroy(); a.marker?.destroy(); a.weaponSprite?.destroy(); a.aura?.destroy(); a.gear?.destroy(); for (const im of Object.values(a.gearImgs ?? {})) im.destroy();
    for(const ghost of a.ghosts) ghost.destroy();
    this.actors.delete(sid);
    if (a.isSelf) this.cameras.main.stopFollow();
  }

  #clearActors() {
    for (const sid of [...this.actors.keys()]) this.#removeActor(sid);
    this.selfSid = null;
  }

  #teardown() {
    this.room = null;
    this.#token = null;
    this.dir = { x: 0, y: 0 };
    this.#clearActors();
    this.#destroyZoneViews();
    this.#setZone("village");
  }

  // The equipped main-hand weapon, drawn in the hand and swung during attacks. Only baked combat art has a known facing/frame.
  #renderWeapon(a, x, y, depth) {
    if (a.species === 0 && a.hasCombatArt) { if (a.weaponSprite) { a.weaponSprite.destroy(); a.weaponSprite = null; a.weaponKey = null; } return; } // the human holds the sword drawn into its own sheet
    const key = a.weaponId && a.hasCombatArt && !a.down ? ensureWeaponTexture(this, a.weaponId) : null;
    if (!key) { if (a.weaponSprite) { a.weaponSprite.destroy(); a.weaponSprite = null; a.weaponKey = null; } return; }
    if (!a.weaponSprite) a.weaponSprite = this.add.image(x, y, key).setOrigin(0.5, 1);
    if (a.weaponKey !== key) { a.weaponSprite.setTexture(key); a.weaponKey = key; }
    const cf = a.combatFrame;
    const pose = weaponPose(cf?.direction ?? "east", cf?.action ?? "idle", cf?.offset ?? 0);
    a.weaponSprite.setPosition(x + pose.dx, y + pose.dy).setAngle(pose.angle).setDepth(pose.behind ? depth - 1 : depth + 0.5)
      .setAlpha(a.sprite.alpha).setVisible(a.sprite.visible);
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
    if (a.hitStopUntil && t >= a.hitStopUntil) {
      this.raidView?.record({ type: "hit-stop-end", actorId: a.id });
      a.hitStopUntil = 0;
      a.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      if (a.hitPaused) { a.sprite.anims.resume(); a.hitPaused = false; }
    }
    const p = this.#sample(a, t);
    const x = Math.round(p.x); // integer, feet-based
    const y = Math.round(p.y);
    a.rx = x; a.ry = y;
    if (a.moving && t - (a.dustAt ?? 0) > 150) { a.dustAt = t; dust(this, x, y); }
    jobAura(this, a, x, y, t);
    updateMotion(a.motion,{moving:a.moving,facing:a.facing},t);
    const state=a.preview && t<a.previewUntil ? a.preview : a.motion;
    if(a.preview && t>=a.previewUntil) a.preview=null;
    const pose=sampleMotion(state,t,{reduced:this.motionQuery?.matches===true,tilt:this.walkTilt,
      easing:Phaser.Math.Easing.Quadratic.Out});
    // Keep dimensions on whole pixels and preserve the feet origin.
    if (a.hasCombatArt && (!a.hitPaused || !a.combatFrame)) {
      const active = state.event?.kind === pose.kind;
      const facing = active ? state.event.facing : state === a.preview ? a.previewFacing : a.facing;
      const age = active ? t - state.event.start : t - state.changed;
      a.combatFrame = combatFrame(facing, pose.kind, age, state.moving, a.species, a.sprite.flipX);
      a.sprite.setFrame(a.combatFrame.index);
    }
    // the human sheet has eight facings: diagonal idle and walk frames follow the real movement direction
    if (a.species === 0 && a.hasCombatArt && a.combatFrame && a.sprite.texture.frameTotal > 200) {
      const cf = a.combatFrame, dxm = x - (a.prevRx ?? x), dym = y - (a.prevRy ?? y); a.prevRx = x; a.prevRy = y;
      a.mv = { x: (a.mv?.x ?? 0) * 0.7 + dxm * 0.3, y: (a.mv?.y ?? 0) * 0.7 + dym * 0.3 }; a.dir8 = dir8Of(a.mv, cf.direction, a.dir8, a.moving);
      if ((cf.action === "idle" || cf.action === "walk") && a.dir8 !== cf.direction) a.sprite.setFrame(frameIndexFor(a.dir8, cf));
    }
    if (a.species === 0 && a.hasCombatArt) {
      a.shadow ??= this.add.image(x, y, this.#shadowKey()).setOrigin(0.5, 0.5);
      a.shadow.setPosition(x, y - 1).setDepth(y - 1).setAlpha(a.down ? 0.5 : 1).setVisible(a.sprite.visible);
      const ev = state.event; if (ev?.kind === "dodge" && a.lastDodge !== ev.start) { a.lastDodge = ev.start; dust(this, x, y, 7); }   // a puff of dust where the dodge starts
    }
    const baked = a.hasCombatArt;
    const lift = !baked || pose.kind === "enter" || pose.kind === "perfect" ? pose.dy : 0;
    const sx=baked ? 1 : Math.round(48*pose.sx)/48, sy=baked ? 1 : Math.round(48*pose.sy)/48;
    const boss = this.raidView?.boss;
    // A boss that ends its charge on top of a fallen actor would hide the entire pose.
    const depth = baked && a.down && boss && Math.abs(boss.x-x) < 60 && Math.abs(boss.y-y) < 55
      ? Math.max(y, boss.depth + 1) : y;
    a.sprite.setPosition(x+(baked ? 0 : pose.dx), y+lift).setDepth(depth)
      .setScale(sx,sy).setRotation(baked ? 0 : pose.rot).setAlpha(baked ? 1 : pose.alpha??1);
    a.sprite.setFlipX(baked ? a.combatFrame?.flipX ?? flipForFacing(a.facing) : flipForFacing(pose.facing));
    if (a.species === 0 && a.hasCombatArt) {        // hair layer: the same frame, position and flip as the body, so the head never moves on its own
      const L = a.isSelf && loadLook().saved ? loadLook() : null;   // your own look comes from the creation screen (saved on this device)
      const outfitName = a.outfitOverride ?? L?.outfit ?? outfitFor(a.armorId, a.style), ok = outfitName === "none" ? null : outfitTexture(this, outfitName);
      const skeleton = (a.raceOverride ?? L?.race ?? "human") === "skeleton";
      // body sheet: bare or "dressed" (head, feet, hand tips only, under an outfit), for the human or the skeleton skin
      const bodyKey = skeleton ? (ok ? SKEL_DRESSED : SKEL_BODY) : ok ? DRESSED_BODY : combatTexture(a.species);
      if (this.textures.exists(bodyKey) && a.sprite.texture.key !== bodyKey) a.sprite.setTexture(bodyKey, a.sprite.frame.name);
      const wk = weaponKey(a.weaponOverride ?? L?.weapon ?? weaponLayerFor(a.weaponId, a.style));
      if (!this.textures.exists(wk)) a.weaponLayer?.setVisible(false);
      else {
        a.weaponLayer ??= this.add.sprite(x, y, wk, 0).setOrigin(0.5, 1);
        const wf = Number(a.sprite.frame.name), dn = a.dir8 ?? a.combatFrame?.direction, behind = dn === "north" || dn === "northeast" || dn === "northwest";
        a.weaponLayer.setTexture(wk, Number.isFinite(wf) ? wf : 0).setPosition(a.sprite.x, a.sprite.y).setDepth(depth + (behind ? -0.2 : 0.3)).setFlipX(a.sprite.flipX).setAlpha(a.sprite.alpha).setVisible(a.sprite.visible);
      }
      if (ok) {
        a.outfitSprite ??= this.add.sprite(x, y, ok, 0).setOrigin(0.5, 1);
        const of = Number(a.sprite.frame.name);
        a.outfitSprite.setTexture(ok, Number.isFinite(of) ? of : 0).setPosition(a.sprite.x, a.sprite.y).setDepth(depth + 0.2).setFlipX(a.sprite.flipX).setAlpha(a.sprite.alpha).setVisible(a.sprite.visible);
      }
      else a.outfitSprite?.setVisible(false);
      const style = hairFor(a.hairOverride ?? L?.hair ?? a.hair, a.id), color = a.hairColorOverride ?? L?.color ?? a.hairColor ?? "brown", tk = hairTexture(this, style, color);
      if (tk && !skeleton) {
        a.hairSprite ??= this.add.sprite(x, y, tk, 0).setOrigin(0.5, 1);
        const fr = Number(a.sprite.frame.name);
        a.hairSprite.setTexture(tk, Number.isFinite(fr) ? fr : 0).setPosition(a.sprite.x, a.sprite.y).setDepth(depth + 0.4).setFlipX(a.sprite.flipX).setAlpha(a.sprite.alpha).setVisible(a.sprite.visible);
      } else a.hairSprite?.setVisible(false);
    }
    if(pose.flash) a.sprite.setTint(pose.flash===2?0xffd978:0xffffff).setTintMode(Phaser.TintModes.FILL);
    else if(!a.hitStopUntil) a.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    for(let i=0;i<Math.max(a.ghosts.length,pose.ghosts.length);i++) {
      const g=pose.ghosts[i];
      if(!g){a.ghosts[i]?.setVisible(false);continue;}
      const texture = a.sprite.texture.key;
      if(!a.ghosts[i]) a.ghosts[i]=this.add.sprite(x,y,texture,a.sprite.frame.name).setOrigin(.5,1);
      const direction = a.combatFrame?.direction;
      const vertical = direction === "north" || direction === "south";
      const dx = vertical ? 0 : g.dx;
      const dy = vertical ? Math.abs(g.dx) * (direction === "north" ? 1 : -1) : g.dy;
      a.ghosts[i].setTexture(texture,a.sprite.frame.name).setPosition(x+dx,y+dy)
        .setFlipX(a.sprite.flipX).setTint(g.tint).setAlpha(g.alpha)
        .setDepth(y-1-i).setVisible(true);
    }
    if(this.debug) this.#recordMotion(a,pose,state,t);
    const key = actorAnimKey(a.species, a.moving ? "walk" : "idle");
    if (!baked && a.lastAnim !== key) {
      a.lastAnim = key;
      a.sprite.play(key);
    }
    this.#renderWeapon(a, x, y, depth);
    a.label.setPosition(x, y - NAME_OFFSET - a.nameLift).setDepth(y + 1);
    // diamond sits fully above the name: name top + 4px gap + half the diamond (7px)
    a.marker?.setPosition(x, y - NAME_OFFSET - a.nameLift - a.label.height - 11).setDepth(y + 2);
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
    this.fieldView?.update(_time, this.actors); // after the actors are drawn
    this.raidView?.update();
  }

  // ---------- debug (only with ?debug=1) ----------
  #recordMotion(a,p,state,t) {
    const key=p.kind+"/"+(state.event?.kind===p.kind?state.event.start:state.changed);
    if(a.motionRecord?.key!==key) {
      if(a.motionRecord){a.motionRecord.end=t;a.motionRecord.durationMs=t-a.motionRecord.start;}
      a.motionRecord={key,id:a.id,kind:p.kind,start:t,end:null,durationMs:0,maxDx:0,maxDy:0,maxSx:1,minSy:1,maxSy:1};
      this.motionRecords.push(a.motionRecord);
      if(this.motionRecords.length>MAX_DEBUG_RECORDS) this.motionRecords.shift();
    }
    const r=a.motionRecord;
    r.maxDx=Math.max(r.maxDx,Math.abs(p.dx));r.maxDy=Math.max(r.maxDy,Math.abs(p.dy));
    r.maxSx=Math.max(r.maxSx,p.sx);r.minSy=Math.min(r.minSy,p.sy);r.maxSy=Math.max(r.maxSy,p.sy);
    r.durationMs=t-r.start;
  }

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
      combatFrame: a.combatFrame, texture: a.sprite.texture.key, drawnFrame: Number(a.sprite.frame.name),
    });
    const all = [...this.actors.values()];
    return {
      connected: !!this.room,
      zone: this.zone,
      field: this.zone === "field" && this.room ? this.#fieldSnapshot() : null,
      raid: this.zone === "raid" && this.room ? {
        hp: this.room.state?.hp, maxHp: this.room.state?.maxHp, phase: this.room.state?.phase,
        selfInvulnerable: this.room.state?.players?.get(this.selfSid)?.invulnerable ?? false,
        bossX: this.room.state?.bossX, bossY: this.room.state?.bossY,
        phaseAt: this.room.state?.phaseAt, targetId: this.room.state?.targetId,
        path: { x: this.room.state?.pathX, y: this.room.state?.pathY,
          endX: this.room.state?.endX, endY: this.room.state?.endY, wall: this.room.state?.wall },
        chargeNumber: this.room.state?.chargeNumber,
        selfHp: this.room.state?.players?.get(this.selfSid)?.hp,
        selfDown: this.room.state?.players?.get(this.selfSid)?.down,
        selfBonus: this.room.state?.players?.get(this.selfSid)?.bonus,
        trace: this.raidView?.debug() ?? [],
      } : null,
      self: all.filter((a) => a.isSelf).map(info)[0] ?? null,
      others: all.filter((a) => !a.isSelf).map(info),
      art: artDebugSummary(),
    };
  }

  // Public meadow state only (ids, positions, hp). No tokens, no room objects.
  #fieldSnapshot() {
    const st = this.room.state;
    const monsters = [];
    const drops = [];
    st.monsters?.forEach((m, id) => monsters.length < 64 && monsters.push({ id, spawnIndex: m.spawnIndex, x: m.x, y: m.y, hp: m.hp, maxHp: m.maxHp, state: m.state }));
    st.drops?.forEach((d, id) => drops.length < 64 && drops.push({ id, ownerId: d.ownerId, x: d.x, y: d.y }));
    const me = st.players?.get(this.selfSid);
    return {
      self: me ? { auto: me.auto, paused: me.paused, centerX: me.centerX, centerY: me.centerY, radius: me.radius, phase: me.phase, targetId: me.targetId } : null,
      monsters,
      drops,
      spinTrace: this.fieldView?.spinTrace.slice() ?? [],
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
      motionRecords: this.motionRecords.map((r) => ({ ...r })),
      zone: this.zone,
      field: this.fieldView ? this.fieldView.metrics() : null,
    };
  }
}
