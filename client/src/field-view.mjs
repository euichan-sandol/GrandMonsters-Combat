// Meadow view: acorn monsters, personal drops, combat effects and the hunt-circle control.
// Server state is the only authority; everything here is drawn on top of it and never writes back
// to server coordinates. Effect timing lives in field-fx.mjs. The scene calls drawField/buildFieldTextures
// (field-art.mjs) itself and then update(t, actors) after it has drawn its actors each frame.
import { SpinEffect } from "./spin-effect.mjs";
import { damageStyle } from "./damage-text.mjs";
import { shake, levelUpEffect, defeatBurst, magicBolt, popText } from "./juice.mjs";
import { play as sfx } from "./sfx.mjs";
import { playSmash } from "./smash-fx.mjs";
import { mobFrame, HIT_WINDOW_MS } from "./mob-frames.mjs";
import { forestKey, forestPose, sporeAt, kindOfSpawn, KIND_HEIGHT, FOREST_KINDS } from "./forest-mobs.mjs";
import Phaser from "phaser";
import { Callbacks } from "@colyseus/sdk";
import { fieldMobArt, FIELD_DROP_TEXTURE } from "./field-art.mjs";
import {
  FX, ATTACK_MS, KNOCKBACK_TOTAL_MS, hitStopActive, flashAmount,
  knockbackOffset, floatText, deathBlink, dropBounce,
} from "./field-fx.mjs";

export const RADIUS_MIN = 30;
export const RADIUS_MAX = 240;
const GRAB_PX = 10; // how close to the ring (world px) a press must be to drag it
const PREVIEW_HOLD_MS = 1500; // after a saved drag, keep showing the dragged radius until the state catches up
const PRESENCE_PX = 120; // other auto-hunters this close are counted (the bonus is 0%, nothing is granted)
const RING_COLOR = 0x5cc4c4;
const TEXT_STYLE = damageStyle("#fff6dc", 22);

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sign = (v) => (v < 0 ? -1 : 1);
// Phaser 4: setTintFill() is a deprecated no-op. A real white flash is a white tint in FILL mode.
const flashOn = (sprite) => {
  sprite.setTint(0xffffff);
  sprite.setTintMode(Phaser.TintModes.FILL);
};
const flashOff = (sprite) => {
  sprite.clearTint();
  sprite.setTintMode(Phaser.TintModes.MULTIPLY); // back to the default mode
};
const defaultClock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export class FieldView {
  constructor(scene, { clock = defaultClock } = {}) {
    this.scene = scene;
    this.clock = clock;
    this.room = null;
    this.players = new Map(); // sid -> live schema player
    this.mobs = new Map(); // id -> { id, m, sprite, bx, by, hit, flashAt, death, gone, stopped }
    this.drops = new Map(); // id -> { id, d, sprite, bornAt|null, gone }
    this.spores = new Map(); // id -> flying spore from the server
    this.spinEffects = new SpinEffect(scene);
    this.spinTrace = [];
    this.attacks = new Map(); // actor character id -> { start, hitAt, facing, pausedSprite }
    this.texts = []; // { obj, x, y, start }
    this.byId = new Map(); // character id -> actor (last update)
    this.preview = null; // radius being previewed/dragged
    this.previewAt = 0;
    this.dragging = false;
    this.hud = scene.add.graphics().setDepth(100000);
    this.ring = scene.add.graphics().setDepth(1);
    this.ringKey = "";
    this.stateKey = ""; // last gm:field-state sent
    this.presence = null; // last gm:field-presence count sent
    this.offs = []; // room message unsubscribers
    this.initial = false;
    this.destroyed = false;
    scene.input?.on("pointerdown", this.#down);
    scene.input?.on("pointermove", this.#move);
    scene.input?.on("pointerup", this.#up);
    scene.input?.on("pointerupoutside", this.#up);
  }

  // ---------- room wiring ----------
  attach(room) {
    if (this.destroyed || !room) return false;
    this.#detachRoom();
    this.room = room;
    this.initial = true; // everything that already exists appears without effects
    const cb = Callbacks.get(room);
    const live = () => this.room === room;

    cb.onAdd("monsters", (m, id) => {
      if (!live()) return;
      this.#addMob(id, m);
      cb.onChange(m, () => live() && this.#syncMob(id, m));
    }, true);
    cb.onRemove("monsters", (_m, id) => live() && this.#removeMob(id));

    cb.onAdd("drops", (d, id) => live() && this.#addDrop(id, d), true);
    cb.onRemove("drops", (_d, id) => live() && this.#removeDrop(id));

    cb.onAdd("players", (p, sid) => {
      if (!live()) return;
      this.players.set(sid, p);
      cb.onChange(p, () => { this.ringKey = ""; });
    }, true);
    cb.onRemove("players", (_p, sid) => live() && this.players.delete(sid));
    this.initial = false;

    const on = (type, fn) => {
      const off = room.onMessage(type, (msg) => live() && fn(msg));
      if (typeof off === "function") this.offs.push(off);
    };
    on("field-event", (ev) => this.#onEvent(ev));
    on("field-info", (info) => this.scene.game.events.emit("gm:field-info", info));
    on("field-action", (res) => this.scene.game.events.emit("gm:field-action", res));
    room.send("field-info");
    return true;
  }

  #detachRoom() {
    for (const off of this.offs) {
      try { off(); } catch { /* already gone */ }
    }
    this.offs = [];
    this.room = null;
    for (const m of this.mobs.values()) { m.sprite.destroy(); m.spore?.destroy(); }
    for (const d of this.drops.values()) d.sprite.destroy();
    for (const t of this.texts) t.obj.destroy();
    this.mobs.clear();
    this.drops.clear();
    this.texts = [];
    for (const at of this.attacks.values()) this.#resumeAttacker(at); // never leave an actor frozen
    this.attacks.clear();
    this.spinEffects.clear();
    this.spinTrace = [];
    this.players.clear();
    this.byId.clear();
    this.preview = null;
    this.dragging = false;
    this.stateKey = "";
    this.presence = null;
  }

  // closest player to a monster (for the on-screen behaviour only): { dx, dy, dist } or null
  #nearestPlayer(mob) {
    let best = null;
    for (const p of this.players.values()) {
      if (!isNum(p.x) || !isNum(p.y)) continue;
      const dx = p.x - mob.bx, dy = p.y - mob.by, dist = Math.hypot(dx, dy);
      if (!best || dist < best.dist) best = { dx, dy, dist };
    }
    return best;
  }

  // ---------- monsters ----------
  #addMob(id, m) {
    const old = this.mobs.get(id);
    if (old) old.sprite.destroy();
    const bx = Math.round(m.x);
    const by = Math.round(m.y);
    const kind = kindOfSpawn(m.spawnIndex);
    const forest = FOREST_KINDS.includes(kind) && this.scene.textures.exists(forestKey(kind));
    const art = forest ? { texture: forestKey(kind), anim: null, scale: 1, spec: null, forest: kind } : fieldMobArt(this.scene);
    const sprite = this.scene.add.sprite(bx, by, art.texture, 0).setOrigin(0.5, 1).setScale(art.scale);
    if (forest) sprite.setFrame(0);
    else if (art.anim) sprite.play(art.anim);
    else sprite.setFrame(mobFrame(art.spec, "idle", 0));
    const mob = { id, m, sprite, art, kind: forest ? kind : "acorn", bx, by, dx0: 0, dy0: 0, hit: null, flashAt: null, death: null, gone: false, stopped: false };
    this.mobs.set(id, mob);
    if (m.state === "dying") mob.death = { start: this.clock() };
  }

  #syncMob(id, m) {
    const mob = this.mobs.get(id);
    if (!mob) return;
    mob.bx = Math.round(m.x);
    mob.by = Math.round(m.y);
    if (m.state === "dying" && !mob.death) mob.death = { start: this.clock() };
  }

  // A monster that leaves the state keeps blinking until its defeat effect is over.
  #removeMob(id) {
    const mob = this.mobs.get(id);
    if (!mob) return;
    if (!mob.death && (mob.m.state === "dying" || mob.m.hp <= 0)) mob.death = { start: this.clock() };
    if (mob.death) {
      mob.gone = true;
      return;
    }
    mob.sprite.destroy(); mob.spore?.destroy();
    this.mobs.delete(id);
  }

  // ---------- drops ----------
  #addDrop(id, d) {
    this.drops.get(id)?.sprite.destroy();
    const sprite = this.scene.add.image(Math.round(d.x), Math.round(d.y), FIELD_DROP_TEXTURE).setOrigin(0.5, 0.5).setScale(2);
    sprite.setInteractive?.({ useHandCursor: true });
    // ownership is judged by the server; the client only asks
    const entry = { id, d, sprite, bornAt: this.initial ? null : this.clock(), gone: false }; // initial drops do not hop
    sprite.on?.("pointerdown", () => { if (!entry.gone) this.room?.send("pickup", { id }); });
    this.drops.set(id, entry);
  }

  #removeDrop(id) {
    const e = this.drops.get(id);
    if (!e) return;
    // A drop that is still hopping finishes its 250ms effect first (the state no longer has it, so it can
    // no longer be clicked). Drops restored at the start never hopped and go at once.
    if (e.bornAt !== null && this.clock() - e.bornAt < FX.dropBounceMs) {
      e.gone = true;
      e.sprite.disableInteractive?.();
      return;
    }
    e.sprite.destroy();
    this.drops.delete(id);
  }

  #actorOf(charId) { return [...this.scene.actors.values()].find(a => a.id === charId); }
  // a monster or spore hit a player: red number, red flash, shake for yourself
  #onHurt(ev) {
    const a = this.#actorOf(ev.actorId), self = ev.actorId === this.#selfId();
    if (a) {
      popText(this.scene, a.sprite.x, a.sprite.y - 36, `-${ev.damage}`, "#ff5a4a", { size: 18, big: ev.damage >= 12 });
      a.sprite.setTint(0xff5a4a).setTintMode(Phaser.TintModes.FILL); this.scene.time.delayedCall(130, () => { if (a.sprite?.active) a.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY); });
    }
    if (self) { shake(this.scene, 2, 120); this.scene.cameras?.main?.flash?.(110, 255, 70, 50, true); }
  }
  // you went down / stood up again: the prompt with the two choices
  #onDownUp(ev) {
    if (ev.actorId !== this.#selfId()) return;
    if (ev.type === "player-up") { this.downBox?.remove(); this.downBox = null; return; }
    if (this.downBox) return;
    const box = document.createElement("div");
    Object.assign(box.style, { position: "fixed", inset: "0", zIndex: "60", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(40,6,6,.55)" });
    box.innerHTML = '<div style="background:#1b1228;border:3px solid #f4d35e;border-radius:10px;padding:18px 22px;text-align:center;color:#fff6dc;font:600 15px sans-serif"><div style="font-size:20px;margin-bottom:10px">쓰러졌어요</div><button id="reviveBtn" type="button" style="margin:4px;padding:8px 14px">여기서 다시 도전 (입구 부활)</button><button id="reviveHome" type="button" style="margin:4px;padding:8px 14px">마을로 돌아가기</button></div>';
    document.body.append(box); this.downBox = box;
    box.querySelector("#reviveBtn").addEventListener("click", () => this.room?.send("revive"));
    box.querySelector("#reviveHome").addEventListener("click", () => { this.room?.send("revive"); this.room?.send("travel", { home: true }); });
  }

  #selfId() {
    return this.room ? this.players.get(this.room.sessionId)?.id : undefined;
  }

  #resumeAttacker(at) {
    const s = at?.pausedSprite;
    if (!s) return;
    at.pausedSprite = null;
    try {
      s.anims?.resume?.();
    } catch {
      /* the sprite is already gone */
    }
  }

  // ---------- server events (effects only) ----------
  #onEvent(ev) {
    if (ev?.type === "spore") { // a server-owned projectile: drawn on its straight line until the server says it ended
      const o = this.scene.add.rectangle(Math.round(ev.x), Math.round(ev.y), 5, 5, 0xb06ee0).setStrokeStyle(1, 0x3a1850).setDepth(100000);
      this.spores.set(ev.id, { o, x: ev.x, y: ev.y, vx: ev.vx, vy: ev.vy, t0: this.clock(), ttl: ev.ttl }); return;
    }
    if (ev?.type === "spore-end") {
      const sp = this.spores.get(ev.id); if (sp) { sp.o.destroy(); this.spores.delete(ev.id); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, d = this.scene.add.rectangle(Math.round(ev.x), Math.round(ev.y), 3, 3, i % 2 ? 0xd9a8ff : 0xb06ee0).setDepth(100000); this.scene.tweens.add({ targets: d, x: d.x + Math.round(Math.cos(a) * 12), y: d.y + Math.round(Math.sin(a) * 9), alpha: 0, duration: 300, onComplete: () => d.destroy() }); }
      return;
    }
    if (ev?.type === "hurt") { this.#onHurt(ev); return; }
    if (ev?.type === "player-down" || ev?.type === "player-up") { this.#onDownUp(ev); return; }
    if (ev?.type === "dash") { this.scene.playFieldDash?.(ev); return; }
    if (ev?.type === "skill") { this.scene.playFieldSkill?.(ev); return; }
    if (typeof ev !== "object" || ev === null) return;
    const now = this.clock();
    if (ev.type === "spin-start" || ev.type === "spin-end" || ev.skill === "spin") {
      this.spinTrace.push(ev);
      if (this.spinTrace.length > 64) this.spinTrace.shift();
      if (ev.type !== "hit") {
        this.spinEffects.event(ev, now);
        return;
      }
    }
    if (ev.type === "windup") {
      if (typeof ev.actorId !== "string") return;
      this.#resumeAttacker(this.attacks.get(ev.actorId)); // a new attack replaces the old one
      this.attacks.set(ev.actorId, { start: now, hitAt: null, facing: isNum(ev.facing) ? ev.facing : 1, pausedSprite: null });
      this.scene.playActorMotion(ev.actorId, "attack", isNum(ev.facing) ? ev.facing : 1);
    } else if (ev.type === "hit") {
      const at = this.attacks.get(ev.actorId) ?? { start: now - FX.windupMs, hitAt: null, facing: 1, pausedSprite: null };
      if (ev.skill !== "spin") {
        at.start = now - FX.windupMs; // the strike begins exactly when the hit lands
        at.hitAt = FX.windupMs;
        this.attacks.set(ev.actorId, at);
        this.scene.playActorMotion(ev.actorId, "attack", at.facing, FX.windupMs);
      }
      const mob = this.mobs.get(ev.targetId);
      const shooter = [...this.scene.actors.values()].find((x) => x.id === ev.actorId);
      if (shooter?.job === "mage" && mob && isNum(shooter.rx)) magicBolt(this.scene, shooter.rx, shooter.ry - 22, mob.bx, mob.by - 14, { big: ev.skill === "spin" || ev.damage >= (this.heavyDamage ?? 40) });
      if (mob) {
        const from = this.byId.get(ev.actorId);
        const dir = from && isNum(from.rx) ? sign(mob.bx - from.rx) : sign(at.facing);
        mob.hit = { start: now, dir };
        mob.flashAt = now;
        flashOn(mob.sprite);
      }
      if (isNum(ev.damage) && isNum(ev.x) && isNum(ev.y)) {
        const obj = this.scene.add.text(Math.round(ev.x), Math.round(ev.y) - 52, String(Math.round(ev.damage)), TEXT_STYLE)
          .setOrigin(0.5, 1).setDepth(100001);
        this.texts.push({ obj, x: Math.round(ev.x), y: Math.round(ev.y) - 52, start: now });
        playSmash(this.scene, mob ? mob.bx : ev.x, (mob ? mob.by : ev.y) - 14, { scale: ev.skill === "spin" ? 0.7 : 1 });
        if (ev.skill === "spin" || ev.damage >= (this.heavyDamage ?? 40)) shake(this.scene, 2, 100);
        sfx(ev.skill === "spin" || ev.damage >= (this.heavyDamage ?? 40) ? "smash" : "attack"); // heavy hits only, never on every tap
      }
    } else if (ev.type === "level") {
      const a = this.byId.get(ev.actorId);
      if (a && isNum(a.rx) && isNum(a.ry)) levelUpEffect(this.scene, a.rx, a.ry, ev.level);
      sfx("levelup");
    } else if (ev.type === "death") {
      const mob = this.mobs.get(ev.targetId);
      if (mob && !mob.death) mob.death = { start: now };
      if (mob) { defeatBurst(this.scene, mob.bx, mob.by - 12); sfx("kill"); }
    }
    // "drop" and "pickup" need nothing extra: drops appear/disappear through the state.
  }

  // ---------- hunt circle ----------
  setPreview(radius) {
    this.preview = isNum(radius) ? clamp(Math.round(radius), RADIUS_MIN, RADIUS_MAX) : null;
    this.previewAt = this.clock();
    this.ringKey = "";
  }

  #ringParams() {
    const p = this.room ? this.players.get(this.room.sessionId) : null;
    if (!p) return null;
    const me = this.byId.get(p.id);
    const auto = p.auto === true;
    // while auto is off the circle shows where it would start: around the character
    const cx = auto ? p.centerX : (me && isNum(me.rx) ? me.rx : p.x);
    const cy = auto ? p.centerY : (me && isNum(me.ry) ? me.ry : p.y);
    const r = this.preview ?? clamp(isNum(p.radius) ? p.radius : RADIUS_MIN, RADIUS_MIN, RADIUS_MAX);
    return { auto, cx, cy, r };
  }

  #world(pointer) {
    const cam = this.scene.cameras?.main;
    const w = cam?.getWorldPoint ? cam.getWorldPoint(pointer.x, pointer.y) : null;
    return { x: w ? w.x : pointer.worldX, y: w ? w.y : pointer.worldY };
  }

  #dragTo(pointer, ring) {
    const w = this.#world(pointer);
    this.preview = clamp(Math.round(Math.hypot(w.x - ring.cx, w.y - ring.cy)), RADIUS_MIN, RADIUS_MAX);
    this.previewAt = this.clock();
    this.scene.game.events.emit("gm:field-radius", this.preview);
  }

  #down = (pointer, over) => {
    if (!this.room || (Array.isArray(over) && over.length)) return; // a drop was clicked instead
    const ring = this.#ringParams();
    if (!ring) return;
    const w = this.#world(pointer);
    if (Math.abs(Math.hypot(w.x - ring.cx, w.y - ring.cy) - ring.r) > GRAB_PX) return;
    this.dragging = true;
    this.#dragTo(pointer, ring);
  };

  #move = (pointer) => {
    if (!this.dragging) return;
    const ring = this.#ringParams();
    if (ring) this.#dragTo(pointer, ring);
  };

  #up = () => {
    if (!this.dragging) return;
    this.dragging = false;
    const ring = this.#ringParams();
    if (!ring || this.preview === null) return;
    this.scene.game.events.emit("gm:field-radius", this.preview);
    if (ring.auto) this.room?.send("auto", { enabled: true, radius: this.preview }); // saved by the server
  };

  #drawRing(ring) {
    const key = `${Math.round(ring.cx)},${Math.round(ring.cy)},${ring.r},${ring.auto},${this.dragging}`;
    if (key === this.ringKey) return;
    this.ringKey = key;
    const g = this.ring;
    g.clear();
    g.lineStyle(this.dragging ? 3 : 2, RING_COLOR, ring.auto || this.dragging ? 0.95 : 0.6);
    const n = Math.max(8, Math.round((2 * Math.PI * ring.r) / 12)); // dotted: half dash, half gap
    const step = (2 * Math.PI) / n;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc(ring.cx, ring.cy, ring.r, i * step, i * step + step * 0.5);
      g.strokePath();
    }
  }

  // ---------- per-frame ----------
  // t is the scene time (unused: effects use their own clock). actors: sid -> { id, isSelf, sprite, rx, ry, facing }
  update(t, actors) {
    if (this.destroyed || !this.room) return;
    const now = this.clock();
    this.byId.clear();
    if (actors) for (const a of actors.values()) if (a && typeof a.id === "string") this.byId.set(a.id, a);

    this.spinEffects.update(now, this.byId);

    for (const [id, at] of [...this.attacks]) { // attacker lean / lunge / recover
      const el = now - at.start;
      const a = this.byId.get(id);
      if (el >= ATTACK_MS) {
        this.#resumeAttacker(at);
        this.attacks.delete(id);
        continue;
      }
      // the attacker's own animation really stops for the 50ms hit stop; only what we paused is resumed
      const stop = at.hitAt !== null && hitStopActive(el - at.hitAt);
      if (stop) {
        if (!at.pausedSprite && a?.sprite?.anims && !a.sprite.anims.isPaused) {
          a.sprite.anims.pause();
          at.pausedSprite = a.sprite;
        }
      } else {
        this.#resumeAttacker(at);
      }
    }

    for (const [id, mob] of [...this.mobs]) {
      let dx = 0;
      if (mob.hit) {
        const el = now - mob.hit.start;
        if (el >= FX.hitStopMs + KNOCKBACK_TOTAL_MS) mob.hit = null;
        else dx = Math.round(knockbackOffset(el) * mob.hit.dir);
        const stop = mob.hit ? hitStopActive(el) : false;
        if (stop !== mob.stopped) {
          mob.stopped = stop;
          if (stop) mob.sprite.anims?.pause?.(); else mob.sprite.anims?.resume?.();
        }
      } else if (mob.stopped) {
        mob.stopped = false;
        mob.sprite.anims?.resume?.();
      }
      if (mob.flashAt !== null) {
        if (flashAmount(now - mob.flashAt) > 0) flashOn(mob.sprite);
        else { flashOff(mob.sprite); mob.flashAt = null; }
      }
      if (mob.death) {
        const b = deathBlink(now - mob.death.start);
        mob.sprite.setVisible(b.visible);
        if (b.done && mob.gone) {
          mob.sprite.destroy(); mob.spore?.destroy();
          this.mobs.delete(id);
          continue;
        }
      }
      mob.dx = 0; mob.dy = 0;
      if (mob.art?.forest) { // forest monster: patrol, chase lean, attack poses and the spore, all from the pure pose function
        const near = this.#nearestPlayer(mob);
        const pose = forestPose(mob.kind, mob.id, now, near, mob.hit ? now - mob.hit.start : Infinity, mob.m.ai ? { ai: mob.m.ai, fx: mob.m.fx ?? 1 } : null);
        mob.dx = mob.death ? 0 : pose.ox; mob.dy = mob.death ? 0 : pose.oy;
        if (mob.frameIdx !== pose.frame) { mob.frameIdx = pose.frame; mob.sprite.setFrame(pose.frame); }
        mob.sprite.setFlipX(pose.flip);

      } else if (mob.art?.spec) { // external sheet: hit row right after a hit, idle otherwise (no Phaser anim to pause)
        const since = mob.hit ? now - mob.hit.start : Infinity;
        const idx = since < HIT_WINDOW_MS ? mobFrame(mob.art.spec, "hit", since) : mobFrame(mob.art.spec, "idle", now + mob.bx * 7);
        if (mob.frameIdx !== idx) { mob.frameIdx = idx; mob.sprite.setFrame(idx); }
      }
      mob.sprite.setPosition(mob.bx + mob.dx + dx, mob.by + mob.dy).setDepth(mob.by);
    }

    const selfId = this.#selfId();
    this.hud.clear();
    for (const [id, sp] of [...this.spores]) { // server spores fly on a straight line
      const el = now - sp.t0; if (el > sp.ttl + 200) { sp.o.destroy(); this.spores.delete(id); continue; }
      sp.o.setPosition(Math.round(sp.x + sp.vx * el / 1000), Math.round(sp.y + sp.vy * el / 1000));
    }
    for (const [sid, pl] of this.players) { // hit points of the players in the meadow (always for you, once hurt for the others)
      const a = this.scene.actors.get(sid); if (!a || !isNum(pl.maxHp) || pl.maxHp <= 0) continue;
      if (pl.hp >= pl.maxHp && pl.id !== selfId) continue;
      const w = 30, x = Math.round(a.sprite.x - w / 2), y = Math.round(a.sprite.y - 44);
      this.hud.fillStyle(0x2a0f0f, 1).fillRect(x - 1, y - 1, w + 2, 6);
      this.hud.fillStyle(0xe0443a, 1).fillRect(x, y, Math.max(0, Math.round(w * pl.hp / pl.maxHp)), 4);
    }
    for (const mob of this.mobs.values()) { // health only once damaged
      const { hp, maxHp } = mob.m;
      if (mob.death || !isNum(hp) || !isNum(maxHp) || maxHp <= 0 || hp >= maxHp) continue;
      const w = 28;
      const x = mob.bx + (mob.dx ?? 0) - w / 2;
      const y = mob.by + (mob.dy ?? 0) - (KIND_HEIGHT[mob.kind] ?? 58);
      this.hud.fillStyle(0x3b2514, 1).fillRect(x - 1, y - 1, w + 2, 6);
      this.hud.fillStyle(0x7a2f22, 1).fillRect(x, y, w, 4);
      this.hud.fillStyle(0x78b455, 1).fillRect(x, y, Math.max(0, Math.round((w * hp) / maxHp)), 4);
    }
    for (const e of [...this.drops.values()]) { // own drops glow gold; other people's are dimmed
      if (e.gone && this.clock() - e.bornAt >= FX.dropBounceMs) { // its hop is over: now it can go
        e.sprite.destroy();
        this.drops.delete(e.id);
        continue;
      }
      const own = selfId !== undefined && e.d.ownerId === selfId;
      const dy = e.bornAt === null ? 0 : dropBounce(now - e.bornAt);
      const x = Math.round(e.d.x);
      const y = Math.round(e.d.y);
      e.sprite.setPosition(x, y + Math.round(dy)).setDepth(y);
      if (own) {
        e.sprite.setAlpha(1).clearTint(); // clearTint also restores the default tint mode
        if (!e.gone) this.hud.lineStyle(1, 0xf4d35e, 0.9).strokeEllipse(x, y + 10, 24, 8);
      } else {
        e.sprite.setAlpha(0.45).setTint(0x8a8a8a);
      }
    }

    this.texts = this.texts.filter((f) => {
      const s = floatText(now - f.start);
      if (s.done) { f.obj.destroy(); return false; }
      f.obj.setPosition(f.x, f.y + Math.round(s.dy)).setAlpha(s.alpha);
      return true;
    });

    if (this.preview !== null && !this.dragging && this.#previewSettled(now)) this.setPreview(null);
    const ring = this.#ringParams();
    if (ring) this.#drawRing(ring);
    else if (this.ringKey) { this.ring.clear(); this.ringKey = ""; }
    this.#emitSelf();
  }

  // Tells the UI (only plain numbers/booleans, never a token) about your own hunt state, so it can restore
  // after a reconnect, and how many other auto-hunters are within 120px.
  #emitSelf() {
    const me = this.room ? this.players.get(this.room.sessionId) : null;
    if (!me) return;
    const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : 0);
    const st = { auto: me.auto === true, paused: me.paused === true, radius: r2(me.radius), centerX: r2(me.centerX), centerY: r2(me.centerY) };
    const key = `${st.auto}|${st.paused}|${st.radius}|${st.centerX}|${st.centerY}`;
    if (key !== this.stateKey) {
      this.stateKey = key;
      this.scene.game.events.emit("gm:field-state", st);
    }
    let count = 0;
    for (const [sid, o] of this.players) {
      if (sid === this.room.sessionId || o.auto !== true) continue;
      if (Math.hypot(o.x - me.x, o.y - me.y) <= PRESENCE_PX) count++;
    }
    if (count !== this.presence) {
      this.presence = count;
      this.scene.game.events.emit("gm:field-presence", { count, bonus: 0 });
    }
  }

  // After a saved drag, drop the preview once the server radius matches (or after a short hold).
  #previewSettled(now) {
    const p = this.room ? this.players.get(this.room.sessionId) : null;
    if (!p || p.auto !== true) return false; // not saved: the app owns the preview via setPreview(null)
    return Math.abs(p.radius - this.preview) < 0.5 || now - this.previewAt > PREVIEW_HOLD_MS;
  }

  // Bounded debug numbers: elapsed times of live effects (no room, no ids of other systems, nothing secret).
  metrics() {
    const now = this.clock();
    const el = (s) => (s === null || s === undefined ? null : Math.round(now - s));
    return {
      monsters: [...this.mobs.values()].slice(0, 32).map((m) => ({
        id: m.id, hitElapsed: el(m.hit?.start), flashElapsed: el(m.flashAt), deathElapsed: el(m.death?.start), gone: m.gone,
        visible: m.sprite.visible !== false,
      })),
      drops: [...this.drops.values()].slice(0, 64).map((d) => ({ id: d.id, bounceElapsed: el(d.bornAt) })),
      attacks: [...this.attacks].slice(0, 16).map(([actorId, a]) => ({ actorId, elapsed: el(a.start), stopped: a.hitAt !== null })),
      texts: this.texts.slice(0, 32).map((f) => ({ elapsed: el(f.start) })),
      preview: this.preview,
      dragging: this.dragging,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.downBox?.remove(); for (const sp of this.spores.values()) sp.o.destroy(); this.spores.clear();
    const input = this.scene.input;
    input?.off("pointerdown", this.#down);
    input?.off("pointermove", this.#move);
    input?.off("pointerup", this.#up);
    input?.off("pointerupoutside", this.#up);
    this.#detachRoom();
    this.hud.destroy();
    this.ring.destroy();
  }
}
