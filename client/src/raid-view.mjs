import { SpinEffect } from "./spin-effect.mjs";
import Phaser from "phaser";
import { chargePoint, chargeDuration } from "../../shared/raid.mjs";
import { drawRaidBoss, drawChargeWarning } from "./raid-art.mjs";
import { damageStyle } from "./damage-text.mjs";
import { shake, popText, defeatBurst, magicBolt } from "./juice.mjs";
import { play as sfx } from "./sfx.mjs";
import { partyRows, partyKey } from "./raid-ui.mjs";
import { externalMonster } from "./art-slots.mjs";
import { bossFrame } from "./mob-frames.mjs";
import { playSmash } from "./smash-fx.mjs";

export class RaidView {
  constructor(scene, room) {
    this.scene = scene; this.room = room;
    this.boss = drawRaidBoss(scene);
    this.bossBase = [this.boss.displayWidth, this.boss.displayHeight];
    this.bossSpec = externalMonster("kkureutan") && this.boss.texture.key === "ext-kkureutan" ? externalMonster("kkureutan") : null;
    this.bossHitAt = -Infinity;
    this.warning = scene.add.graphics().setDepth(-700).setVisible(false);
    this.trails = Array.from({ length: 3 }, () => scene.add.image(0, 0, this.boss.texture.key, this.boss.frame.name)
      .setOrigin(.5,.55).setDisplaySize(this.boss.displayWidth, this.boss.displayHeight).setTint(0xbfe3ff).setVisible(false));
    // white outline glow behind the boss during telegraph and charge (replaces the old red tint flicker)
    this.glow = scene.add.image(0, 0, this.boss.texture.key, this.boss.frame.name).setOrigin(.5,.55).setTint(0xffffff).setTintMode(Phaser.TintModes.FILL).setVisible(false);
    this.spins = new SpinEffect(scene);
    this.effects = new Set(); this.key = ""; this.phaseKey = ""; this.trace = [];
    this.off = room.onMessage("raid-event", e => this.effect(e));
  }
  record(entry) {
    this.trace.push({ ...entry, renderedAt: performance.now() });
    if (this.trace.length > 500) this.trace.shift();
  }
  debug() { return this.trace.slice(); }
  update() {
    const s = this.room.state;
    if (!s || !s.phase || !Number.isFinite(s.bossX)) return;
    const now = performance.now();
    // Phase messages arrive ahead of the next state patch. Keep the server's path and
    // schedule for presentation while the synchronized state remains authoritative.
    const v = this.visual ?? { phase: s.phase, at: s.phaseAt, bossX: s.bossX, bossY: s.bossY,
      targetId: s.targetId, chargeNumber: s.chargeNumber,
      path: { x: s.pathX, y: s.pathY, endX: s.endX, endY: s.endY } };
    const phaseKey = v.phase + "/" + v.at;
    if (phaseKey !== this.phaseKey) {
      this.phaseKey = phaseKey; this.phaseSeenAt = v.receivedAt ?? now;
      this.record({ type: "phase", phase: v.phase, serverAt: v.at,
        pathX: v.path?.x, pathY: v.path?.y, endX: v.path?.endX, endY: v.path?.endY,
        chargeNumber: v.chargeNumber, targetId: v.targetId });
    }
    const elapsed = now - this.phaseSeenAt;
    const warning = v.phase === "telegraph" || v.phase === "charge";
    this.warning.setVisible(warning);
    const path = v.path ?? { x: v.bossX, y: v.bossY, endX: v.bossX, endY: v.bossY };
    if (warning) drawChargeWarning(this.warning, { pathX: path.x, pathY: path.y, endX: path.endX, endY: path.endY }, v.phase === "charge");
    const tele = v.phase === "telegraph", recover = v.phase === "recover";
    const f = v.phase === "charge" ? Math.min(1, elapsed / chargeDuration(path)) : 0;
    const boss = v.phase === "charge" ? chargePoint(path,f) : { x: v.bossX, y: v.bossY };
    this.boss.setPosition(boss.x + (recover ? Math.sin(elapsed / 85) * 2 : 0),
      boss.y + (tele ? 2 : 0)).setDepth(boss.y);
    this.boss.setDisplaySize(this.bossBase[0] + (tele ? 2 : 0), this.bossBase[1] - (tele ? 2 : 0));
    if (this.bossSpec) { // external 64px boss sheet: windup / lunge / flinch frames
      const idx = bossFrame(this.bossSpec, { phase: v.phase, elapsed, hitSince: now - this.bossHitAt, now });
      if (this.bossIdx !== idx) { this.bossIdx = idx; this.boss.setFrame(idx); }
    }
    this.boss.setRotation(recover ? Math.sin(elapsed / 90) * .05 : 0);
    this.boss.clearTint();
    this.boss.setAlpha(s.hp > 0 ? 1 : .35);
    const glowing = (tele || v.phase === "charge") && s.hp > 0;
    this.glow.setVisible(glowing);
    if (glowing) {
      if (this.glow.frame.name !== this.boss.frame.name) this.glow.setFrame(this.boss.frame.name);
      const grow = 1.1 + (tele ? Math.sin(elapsed / 90) * .02 : 0);
      this.glow.setPosition(this.boss.x, this.boss.y).setDisplaySize(this.boss.displayWidth * grow, this.boss.displayHeight * grow)
        .setRotation(this.boss.rotation).setDepth(this.boss.depth - 0.5).setAlpha(tele ? .75 + Math.sin(elapsed / 90) * .2 : .9);
    }
    this.trails.forEach((ghost, i) => {
      const behind = (i+1)*50/chargeDuration(path), visible = v.phase === "charge" && f >= behind;
      ghost.setVisible(visible);
      if (visible) {
        const p = chargePoint(path, f-behind);
        ghost.setPosition(p.x,p.y).setDepth(p.y-1).setAlpha(.45-i*.12);
      }
    });
    const self = s.players?.get(this.scene.selfSid);
    if (self) {
      const cam = this.scene.cameras.main, dt = this.lastFrameAt ? Math.min(100,now-this.lastFrameAt) : 16;
      const clamp = (v, limit) => Math.max(-limit,Math.min(limit,v));
      const x = clamp((self.x-boss.x)*.55,180), y = clamp((self.y-boss.y)*.55,150);
      const f = 1-Math.exp(-dt/160);
      cam.setFollowOffset(cam.followOffset.x+(x-cam.followOffset.x)*f, cam.followOffset.y+(y-cam.followOffset.y)*f);
    }
    this.lastFrameAt = now;
    this.updateSpins(now);
    const party = partyRows(s.players, this.scene.selfSid);
    const key = [s.hp,s.maxHp,v.phase,v.targetId,self?.hp,self?.maxHp,self?.down,self?.bonus,partyKey(party)].join("/");
    if (key !== this.key) {
      this.key = key;
      this.scene.game.events.emit("gm:raid-state", { hp: s.hp, maxHp: s.maxHp, phase: v.phase,
        targetSelf: !!self && self.id === v.targetId,
        self: self ? { hp: self.hp, maxHp: self.maxHp, down: self.down, bonus: self.bonus } : null, party });
    }
  }
  #bolt(e, big) { // mages throw a bolt at the boss instead of swinging
    const who = [...this.scene.actors.values()].find((a) => a.id === e.actorId);
    if (who?.job === "mage" && Number.isFinite(who.rx)) magicBolt(this.scene, who.rx, who.ry - 22, this.boss.x, this.boss.y - 6, { big });
  }
  effect(e) {
    if (!e) return;
    if (e.type === "attack") this.#bolt(e, false);
    if (e.type === "skill-hit") this.#bolt(e, e.slot === 5);
    if ((e.type === "attack" && e.hit) || e.type === "spin-hit") { this.bossHitAt = performance.now(); this.#bossFlash(); sfx("attack"); }
    if (e.type === "skill-hit") {
      this.bossHitAt = performance.now(); this.#bossFlash(); shake(this.scene, e.slot === 5 ? 3 : 2, e.slot === 5 ? 160 : 110); sfx(e.slot === 5 ? "ultimate" : "smash");
      this.float(e.x + 18, e.y - 54, String(e.damage), e.slot === 5 ? "#ff9ad5" : "#ffb347");
      playSmash(this.scene, e.x + 18, e.y - 24, { scale: e.slot === 5 ? 1.6 : 1.1 });
      return;
    }
    if (e.type === "skill-guard" || e.type === "skill-heal") {
      if (e.type === "skill-heal") sfx("heal");
      const g = this.scene.add.graphics().setDepth(10000), color = e.type === "skill-guard" ? 0x9be7e5 : 0x8dff9f;
      g.lineStyle(3, color, .95).strokeCircle(e.x, e.y - 14, 20);
      this.animate(g, { alpha: 0, duration: 500 });
      if (e.type === "skill-heal") this.float(e.x, e.y - 40, "+" + e.amount, "#8dff9f");
      else this.float(e.x, e.y - 40, "방어막", "#9be7e5");
      return;
    }
    if (["spin-start", "spin-hit", "spin-end"].includes(e.type)) {
      this.spinEffect(e);
      return;
    }
    if (e.type === "phase") {
      if (e.phase === "telegraph") sfx("warn");
      if (e.phase === "defeated") { defeatBurst(this.scene, this.boss.x, this.boss.y, { big: true, colors: [0xe66aa0, 0xffd45a, 0x8f3a6a] }); sfx("ultimate"); }
      this.visual = { ...e, receivedAt: performance.now() };
      return;
    }
    if (["hit","perfect","wall"].includes(e.type))
      this.record({ type: e.type, actorId: e.actorId, x: e.x, y: e.y, path: e.path });
    if (["attack","dodge","hit","perfect"].includes(e.type) && typeof e.actorId === "string") {
      const a=[...this.scene.actors.values()].find(a=>a.id===e.actorId);
      const kind = e.type === "hit" && e.hp === 0 ? "down" : e.type;
      this.scene.playActorMotion(e.actorId,kind,e.facing??a?.facing??1);
    }
    if (e.type === "hit") {
      sfx("hurt");
      const actor = [...this.scene.actors.values()].find(a => a.id === e.actorId);
      if (actor?.sprite) {
        actor.hitStopUntil = performance.now() + 80;
        if (!actor.hasCombatArt && !actor.sprite.anims.isPaused) {
          actor.sprite.anims.pause();
          actor.hitPaused = true;
        }
        actor.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      }
      this.float(e.x, e.y-30, "-" + e.damage, "#ff7a6a");
      return;
    }
    if (e.type === "perfect") {
      this.float(e.x, e.y-38, "완벽 회피!", "#8bf4dd");
      return;
    }
    if (e.type === "wall") {
      const cam = this.scene.cameras.main;
      if (!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        cam.shake(150, new Phaser.Math.Vector2(3/cam.width,3/cam.height));
      for (let i=0;i<8;i++) {
        const angle=i*Math.PI/4, bit=this.scene.add.rectangle(e.x,e.y,4,4,0xc5aa7b).setDepth(10000);
        this.animate(bit,{ x:e.x+Math.cos(angle)*20, y:e.y+Math.sin(angle)*14, alpha:0, duration:150 });
      }
      return;
    }
    if (e.type !== "attack" && e.type !== "dodge") return;
    const scene = this.scene, g = scene.add.graphics().setDepth(10000);
    if (e.type === "dodge") {
      g.lineStyle(2, 0x9be7e5, .9).strokeCircle(e.x, e.y-12, 13);
    } else {
      const x = e.hit ? this.boss.x : e.x, y = e.hit ? this.boss.y : e.y-12;
      g.lineStyle(3, e.hit ? 0xffdd75 : 0xd3e6ed, .9).beginPath()
        .arc(x, y, e.hit ? 25 : 18, -.9, .8).strokePath();
      if (e.hit) {
        this.float(x,y-24,String(e.damage),e.empowered ? "#8bf4dd" : "#ffe28c");
        playSmash(this.scene, x, y, { scale: e.empowered ? 1.2 : 1 });
      }
    }
    this.animate(g, { alpha: 0, duration: e.type === "dodge" ? 180 : 160 });
  }
  spinEffect(event) {
    this.record({ ...event });
    if (event.type === "spin-hit") {
      // Keep the number above the boss and away from the nearby player's nameplate.
      this.float(event.x + 18, event.y - 54, String(event.damage), event.awakened ? "#73f2dd" : "#ffe28c");
      playSmash(this.scene, event.x + 18, event.y - 24, { scale: .8 });
      return;
    }
    this.spins.event(event, performance.now());
  }

  updateSpins(now) {
    if (!this.spins.active.size) return;
    this.spins.update(now, new Map([...this.scene.actors.values()].map(actor => [actor.id, actor])));
  }
  float(x,y,value,color) { popText(this.scene, x, y, value, color, { big: /^\d+$/.test(String(value)) && Number(value) >= 40 }); }
  #bossFlash() { // 70ms pure white on the boss when it is hit
    const b = this.boss; if (!b?.setTint || this.flashing) return;
    this.flashing = true; b.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(70, () => { this.flashing = false; b.clearTint?.(); });
  }
  animate(obj, props) {
    this.effects.add(obj);
    this.scene.tweens.add({ targets: obj, ...props, onComplete: () => {
      this.effects.delete(obj); obj.destroy();
    } });
  }
  destroy() {
    if (typeof this.off === "function") this.off();
    this.boss.destroy(); this.glow.destroy(); this.warning.destroy();
    this.spins.clear();
    for (const ghost of this.trails) ghost.destroy();
    for (const obj of this.effects) { this.scene.tweens.killTweensOf(obj); obj.destroy(); }
    this.effects.clear();
  }
}
