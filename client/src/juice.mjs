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

// ---- pixel particles (square dots, no art) ----
const px = (scene, x, y, color, size, alpha = 1) => scene.add.rectangle(Math.round(x), Math.round(y), size, size, color, alpha).setDepth(100000);

// Tiny, pale dust dots (1-2 px) kicked up at the feet: whole-pixel positions, no scaling. `n` dots; a dodge uses more.
export function dust(scene, x, y, n = 2) {
  if (reduced()) return;
  for (let i = 0; i < n; i++) {
    const d = px(scene, x + Math.round((Math.random() - 0.5) * 8), y - 1, 0xf1e8d0, 1 + (i % 2), 0.55);
    scene.tweens.add({ targets: d, x: d.x + Math.round((Math.random() - 0.5) * 8), y: d.y - 2 - Math.round(Math.random() * 3), alpha: 0, duration: 260 + Math.random() * 120, onComplete: () => d.destroy() });
  }
}

// Fragments plus drifting smoke when something is defeated. `big` for the boss.
export function defeatBurst(scene, x, y, { big = false, colors = [0xb07a3a, 0x7a4a1f, 0xe0b46a] } = {}) {
  if (reduced()) return;
  const n = big ? 26 : 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, r = (big ? 46 : 22) * (0.6 + Math.random() * 0.6);
    const d = px(scene, x, y, colors[i % colors.length], big ? 6 : 5);
    scene.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.7 - 6, alpha: 0, angle: 180, duration: 760 + Math.random() * 240, ease: "Cubic.easeOut", onComplete: () => d.destroy() });
  }
  for (let i = 0; i < (big ? 8 : 4); i++) {
    const s = px(scene, x + (Math.random() - 0.5) * 14, y, 0x8f8f9a, big ? 9 : 7, 0.65);
    scene.tweens.add({ targets: s, y: y - 18 - Math.random() * 14, x: s.x + (Math.random() - 0.5) * 16, alpha: 0, scale: 1.8, duration: 950 + Math.random() * 250, onComplete: () => s.destroy() });
  }
}

// ---- job visuals (code only) ----
export const JOB_COLORS = { warrior: [0xff7a3a, 0xffc27a], mage: [0x6a7dff, 0xc79aff] };

// Thin pulsing ring under the feet: warm red/orange for warriors, blue/violet for mages. Adventurers get none.
export function jobAura(scene, a, x, y, t) {
  const cols = JOB_COLORS[a.job];
  if (!cols) { if (a.aura) { a.aura.destroy(); a.aura = null; a.auraJob = null; } return; }
  if (!a.aura || a.auraJob !== a.job) { a.aura?.destroy(); a.aura = scene.add.graphics(); a.auraJob = a.job; }
  const pulse = 0.5 + 0.5 * Math.sin(t / 260);
  a.aura.clear().setDepth(y - 1);
  a.aura.lineStyle(2, cols[0], 0.55 + 0.3 * pulse).strokeEllipse(x, y - 1, 26 + pulse * 3, 9 + pulse);
  a.aura.lineStyle(1, cols[1], 0.5).strokeEllipse(x, y - 1, 18, 6);
}

// A small magic bolt flying from (x0, y0) to (x1, y1) with a short pixel trail. `big` is the heavy / ultimate version.
export function magicBolt(scene, x0, y0, x1, y1, { big = false } = {}) {
  if (reduced()) return;
  const core = scene.add.rectangle(x0, y0, big ? 7 : 4, big ? 7 : 4, 0xe6dcff).setDepth(100003);
  const glow = scene.add.rectangle(x0, y0, big ? 11 : 7, big ? 11 : 7, 0x6a7dff, 0.55).setDepth(100002);
  const dur = Math.max(90, Math.min(260, Math.hypot(x1 - x0, y1 - y0) * 1.6));
  let last = 0;
  scene.tweens.add({ targets: [core, glow], x: x1, y: y1, duration: dur, ease: "Quad.easeIn",
    onUpdate: (tw) => { const now = tw.elapsed; if (now - last > 30) { last = now;
      const d = scene.add.rectangle(core.x, core.y, big ? 5 : 3, big ? 5 : 3, 0xa58bff, 0.7).setDepth(100001);
      scene.tweens.add({ targets: d, alpha: 0, scale: 0.4, duration: 220, onComplete: () => d.destroy() }); } },
    onComplete: () => { core.destroy(); glow.destroy(); } });
  return dur;
}
