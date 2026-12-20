import { RAID } from "../../shared/raid.mjs";
import { drawRaidBoss } from "./raid-art.mjs";

export class RaidView {
  constructor(scene, room) {
    this.scene = scene; this.room = room; this.boss = drawRaidBoss(scene);
    this.effects = new Set(); this.key = "";
    this.off = room.onMessage("raid-event", e => this.effect(e));
  }
  update() {
    const s = this.room.state;
    if (!s) return;
    const key = `${s.hp}/${s.maxHp}/${s.phase}`;
    if (key !== this.key) {
      this.key = key;
      this.boss.setAlpha(s.hp > 0 ? 1 : .35);
      this.scene.game.events.emit("gm:raid-state", { hp: s.hp, maxHp: s.maxHp, phase: s.phase });
    }
  }
  effect(e) {
    if (!e || (e.type !== "attack" && e.type !== "dodge")) return;
    const scene = this.scene, g = scene.add.graphics().setDepth(10000);
    if (e.type === "dodge") {
      g.lineStyle(2, 0x9be7e5, .9).strokeCircle(e.x, e.y-12, 13);
    } else {
      const x = e.hit ? RAID.bossX : e.x, y = e.hit ? RAID.bossY : e.y-12;
      g.lineStyle(3, e.hit ? 0xffdd75 : 0xd3e6ed, .9).beginPath()
        .arc(x, y, e.hit ? 25 : 18, -.9, .8).strokePath();
      if (e.hit) {
        const text = scene.add.text(x, y-24, String(e.damage), { fontFamily: "monospace",
          fontSize: "16px", color: "#ffe28c", stroke: "#302637", strokeThickness: 3 }).setDepth(10001);
        this.animate(text, { y: y-42, alpha: 0, duration: 450 });
      }
    }
    this.animate(g, { alpha: 0, duration: e.type === "dodge" ? 180 : 160 });
  }
  animate(obj, props) {
    this.effects.add(obj);
    this.scene.tweens.add({ targets: obj, ...props, onComplete: () => {
      this.effects.delete(obj); obj.destroy();
    } });
  }
  destroy() {
    if (typeof this.off === "function") this.off();
    this.boss.destroy();
    for (const obj of this.effects) { this.scene.tweens.killTweensOf(obj); obj.destroy(); }
    this.effects.clear();
  }
}
