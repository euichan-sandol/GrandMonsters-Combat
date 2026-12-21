import { RAID_SPIN } from "../../shared/raid-skill.mjs";

export class SpinEffect {
  constructor(scene) {
    this.scene = scene;
    this.active = new Map();
  }

  event(event, now) {
    this.active.get(event.actorId)?.graphics.destroy();
    this.active.delete(event.actorId);
    if (event.type === "spin-start") {
      this.scene.playActorMotion(event.actorId, "attack", event.facing);
      this.active.set(event.actorId, {
        start: now, event,
        graphics: this.scene.add.graphics()
      });
    }
  }

  update(now, actors) {
    if (!this.active.size) return;
    const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const [id, spin] of this.active) {
      const actor = actors.get(id);
      if (!actor || now - spin.start > RAID_SPIN.durationMs + 300) {
        spin.graphics.destroy();
        this.active.delete(id);
        continue;
      }
      const x = actor.rx, y = actor.ry;
      const r = spin.event.radius ?? RAID_SPIN.radius, color = spin.event.awakened ? 0x52dfc8 : 0xffd570;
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
  clear() {
    for (const spin of this.active.values()) spin.graphics.destroy();
    this.active.clear();
  }
}
