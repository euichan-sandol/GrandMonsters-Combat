// GM-09 smash impact: 6 baked 64px frames (white flash -> sparks -> shock ring -> dust).
// Pure visual; positions come from the same server events that already draw damage numbers.
export const SMASH_TEXTURE = "fx-smash";
export const SMASH_FRAME = 64;
export const SMASH_DURATIONS = [40, 50, 60, 60, 70, 80];
const reducedMotion = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function preloadSmash(scene) {
  if (!scene.textures.exists(SMASH_TEXTURE)) {
    scene.load.spritesheet(SMASH_TEXTURE, "/assets/fx/smash.png", { frameWidth: SMASH_FRAME, frameHeight: SMASH_FRAME });
  }
}

// Plays the effect once at (x, y) and removes itself. Reduced motion keeps only the quiet ring frame.
export function playSmash(scene, x, y, { scale = 1, depth = 100000 } = {}) {
  if (!scene?.textures?.exists(SMASH_TEXTURE)) return null;
  const reduced = reducedMotion();
  const sprite = scene.add.sprite(Math.round(x), Math.round(y), SMASH_TEXTURE, reduced ? 3 : 0).setDepth(depth).setScale(scale);
  if (reduced) { scene.time.delayedCall(160, () => sprite.destroy()); return sprite; }
  let at = 0;
  SMASH_DURATIONS.forEach((ms, frame) => {
    if (frame) scene.time.delayedCall(at, () => { if (sprite.active) sprite.setFrame(frame); });
    at += ms;
  });
  scene.time.delayedCall(at, () => sprite.destroy());
  return sprite;
}
