import { RAID_SPIN } from "../../shared/raid-skill.mjs";
import Phaser from "phaser";
import { chargePoint, chargeDuration } from "../../shared/raid.mjs";
import { drawRaidBoss, drawChargeWarning } from "./raid-art.mjs";

export class RaidView {
  constructor(scene, room) {
    this.scene = scene; this.room = room;
    this.boss = drawRaidBoss(scene);
    this.warning = scene.add.graphics().setDepth(-700).setVisible(false);
    this.trails = Array.from({ length: 3 }, () => scene.add.image(0, 0, this.boss.texture.key)
      .setOrigin(.5,.55).setDisplaySize(80,76).setTint(0xffa487).setVisible(false));
    this.spins = new Map();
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
    this.boss.setDisplaySize(tele ? 82 : 80, tele ? 74 : 76);
    this.boss.setRotation(recover ? Math.sin(elapsed / 90) * .05 : 0);
    if (tele && Math.floor(elapsed / 100) % 2 === 0) this.boss.setTint(0xff8b79);
    else this.boss.clearTint();
    this.boss.setAlpha(s.hp > 0 ? 1 : .35);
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
      const x = clamp((self.x-boss.x)*.55,180), y = clamp((self.y-boss.y)*.55,110);
      const f = 1-Math.exp(-dt/160);
      cam.setFollowOffset(cam.followOffset.x+(x-cam.followOffset.x)*f, cam.followOffset.y+(y-cam.followOffset.y)*f);
    }
    this.lastFrameAt = now;
    this.updateSpins(now);
    const key = [s.hp,s.maxHp,v.phase,v.targetId,self?.hp,self?.maxHp,self?.down,self?.bonus].join("/");
    if (key !== this.key) {
      this.key = key;
      this.scene.game.events.emit("gm:raid-state", { hp: s.hp, maxHp: s.maxHp, phase: v.phase,
        targetSelf: !!self && self.id === v.targetId,
        self: self ? { hp: self.hp, maxHp: self.maxHp, down: self.down, bonus: self.bonus } : null });
    }
  }
  effect(e) {
    if (!e) return;
    if (["spin-start", "spin-hit", "spin-end"].includes(e.type)) {
      this.spinEffect(e);
      return;
    }
    if (e.type === "phase") {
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
      const actor = [...this.scene.actors.values()].find(a => a.id === e.actorId);
      if (actor?.sprite) {
        actor.hitStopUntil = performance.now() + 80;
        if (!actor.hasCombatArt && !actor.sprite.anims.isPaused) {
          actor.sprite.anims.pause();
          actor.hitPaused = true;
        }
        actor.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      }
      this.float(e.x, e.y-30, "-" + e.damage, "#ff8b78");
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
      if (e.hit) this.float(x,y-24,String(e.damage),e.empowered ? "#8bf4dd" : "#ffe28c");
    }
    this.animate(g, { alpha: 0, duration: e.type === "dodge" ? 180 : 160 });
  }
  spinEffect(event) {
    this.record({ ...event });
    if (event.type === "spin-hit") {
      this.float(event.x, event.y - 26, String(event.damage), event.awakened ? "#73f2dd" : "#ffe28c");
      return;
    }
    this.spins.get(event.actorId)?.graphics.destroy();
    this.spins.delete(event.actorId);
    if (event.type === "spin-start") {
      this.scene.playActorMotion(event.actorId, "attack", event.facing);
      this.spins.set(event.actorId, {
        start: performance.now(), event,
        graphics: this.scene.add.graphics()
      });
    }
  }

  updateSpins(now) {
    if (!this.spins.size) return;
    const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const [id, spin] of this.spins) {
      const actor = [...this.scene.actors.values()].find(entry => entry.id === id);
      if (!actor || now - spin.start > RAID_SPIN.durationMs + 300) {
        spin.graphics.destroy();
        this.spins.delete(id);
        continue;
      }
      const x = actor.rx, y = actor.ry;
      const r = RAID_SPIN.radius, color = spin.event.awakened ? 0x52dfc8 : 0xffd570;
      const phase = reduced ? 0 : (now - spin.start) / 70;
      const g = spin.graphics;
      g.clear().setDepth(y + 1);
      g.lineStyle(2, color, 0.85).strokeEllipse(x, y, 2*r, 2*r);
      if (spin.event.awakened && !reduced) {
        for (let i = 0; i < 9; i++) {
          const angle = phase + i * 0.67;
          const px = Math.round(x + Math.cos(angle) * 28);
          const py = Math.round(y - i * 3 + Math.sin(angle) * 11);
          g.fillStyle(i % 2 ? color : 0xc4fff0, 0.9).fillRect(px, py, 8 - Math.floor(i / 2), 3);
        }
      }
    }
  }
  float(x,y,value,color) {
    const text = this.scene.add.text(x,y,value,{ fontFamily:"monospace",fontSize:"16px",
      color,stroke:"#302637",strokeThickness:3 }).setDepth(10001);
    this.animate(text,{y:y-18,alpha:0,duration:450});
  }
  animate(obj, props) {
    this.effects.add(obj);
    this.scene.tweens.add({ targets: obj, ...props, onComplete: () => {
      this.effects.delete(obj); obj.destroy();
    } });
  }
  destroy() {
    if (typeof this.off === "function") this.off();
    this.boss.destroy(); this.warning.destroy();
    for (const spin of this.spins.values()) spin.graphics.destroy();
    this.spins.clear();
    for (const ghost of this.trails) ghost.destroy();
    for (const obj of this.effects) { this.scene.tweens.killTweensOf(obj); obj.destroy(); }
    this.effects.clear();
  }
}
