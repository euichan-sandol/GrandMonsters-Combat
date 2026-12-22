// Code-only combat juice (no new art): a gentle screen shake that respects reduced motion, a bouncy damage pop,
// and the level-up pillar of light with a "LEVEL UP!" text. Effects are drawn only; server positions never change.
import Phaser from "phaser";
import { damageStyle } from "./damage-text.mjs";

const reduced = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// strength is in screen pixels, kept small on purpose (2-3px) so the view never gets dizzy.
export function shake(scene, strength = 2, ms = 110) {
  const cam = scene.cameras?.main;
  if (!cam || reduced()) return;
  cam.shake(ms, new Phaser.Math.Vector2(strength / cam.width, strength / cam.height));
}

// Number that pops (scale up, overshoot), rises and fades. `big` is for crits / heavy skills.
export function popText(scene, x, y, value, color = "#fff6dc", { size = 20, big = false } = {}) {
  const t = scene.add.text(Math.round(x), Math.round(y), String(value), damageStyle(color, big ? size + 6 : size))
    .setOrigin(0.5, 1).setDepth(100002).setScale(big ? 1.7 : 1.35);
  scene.tweens.add({ targets: t, scale: 1, duration: 120, ease: "Back.easeOut" });
  scene.tweens.add({ targets: t, y: y - (big ? 38 : 28), alpha: 0, duration: 620, delay: 80, ease: "Cubic.easeOut", onComplete: () => t.destroy() });
  return t;
}

// Short golden pillar around a character plus a LEVEL UP! popup. (x, y) is the character's feet.
export function levelUpEffect(scene, x, y, level) {
  const g = scene.add.graphics().setDepth(100000);
  g.fillStyle(0xffe08a, 0.55).fillRect(x - 14, y - 90, 28, 90);
  g.fillStyle(0xfff6c8, 0.8).fillRect(x - 6, y - 90, 12, 90);
  g.lineStyle(2, 0xffe08a, 0.9).strokeEllipse(x, y, 40, 14);
  scene.tweens.add({ targets: g, alpha: 0, scaleY: 1.15, duration: 700, ease: "Cubic.easeOut", onComplete: () => g.destroy() });
  for (let i = 0; i < 8; i++) {
    const s = scene.add.rectangle(x + (i - 3.5) * 4, y - 6, 3, 3, 0xfff1a8).setDepth(100001);
    scene.tweens.add({ targets: s, y: y - 50 - (i % 3) * 14, alpha: 0, duration: 600 + i * 40, onComplete: () => s.destroy() });
  }
  popText(scene, x, y - 70, "LEVEL UP!" + (Number.isFinite(level) ? ` Lv ${level}` : ""), "#ffe08a", { size: 18, big: true });
  shake(scene, 1.5, 120);
}
