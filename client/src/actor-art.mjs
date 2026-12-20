// Temporary character art (species 0..9): the original PNGs are loaded untouched and
// re-composed into 48x48-frame canvas sheets. Nothing is written to disk.
//   sheet frames: 0-3 walk (feet swing +-1px, body lifts 1px), 4-5 idle (1px breathing)
//   anchor: bottom-center (origin 0.5,1) => the feet row sits on the ground point.

export const ACTOR_COUNT = 10;
export const FRAME = 48;
export const WALK_FPS = 8;
export const IDLE_FPS = 2;
// The source art's facing is unverified. facing -1 (left) is shown flipped; flip this if reversed.
export const FLIP_WHEN_FACING = -1;

const FEET_BAND = 8; // bottom rows treated as "feet"
const WALK = [
  { dx: -1, lift: 0 },
  { dx: 0, lift: 1 },
  { dx: 1, lift: 0 },
  { dx: 0, lift: 1 },
];
const IDLE = [
  { dx: 0, lift: 0 },
  { dx: 0, lift: 1 },
];

export const speciesOf = (s) => (Number.isInteger(s) && s >= 0 && s < ACTOR_COUNT ? s : 0);
export const rawKey = (i) => `actor-raw-${i}`;
export const actorTexture = (i) => `actor-${speciesOf(i)}`;
export const actorAnimKey = (i, kind) => `actor-${speciesOf(i)}-${kind}`; // kind: "walk" | "idle"
export const flipForFacing = (facing) => facing === FLIP_WHEN_FACING;

// Call from Scene.preload()
export function preloadActors(scene) {
  for (let i = 0; i < ACTOR_COUNT; i++) {
    if (!scene.textures.exists(rawKey(i))) scene.load.image(rawKey(i), `/assets/temporary/${i}.png`);
  }
}

function drawFrame(ctx, img, ox, { dx, lift }) {
  const w = img.width;
  const h = img.height;
  const x0 = ox + Math.floor((FRAME - w) / 2);
  const y0 = FRAME - h; // bottom row of the picture = bottom row of the frame
  const upperH = h - FEET_BAND;
  if (lift > 0) ctx.drawImage(img, 0, upperH - 1, w, 1, x0, y0 + upperH - 1, w, 1); // fill the gap under the lifted body
  ctx.drawImage(img, 0, 0, w, upperH, x0, y0 - lift, w, upperH); // body
  ctx.drawImage(img, 0, upperH, w, FEET_BAND, x0 + dx, y0 + upperH, w, FEET_BAND); // feet
}

// Call from Scene.create() after loading. Safe to call twice.
export function buildActorSheets(scene) {
  const frames = [...WALK, ...IDLE];
  for (let i = 0; i < ACTOR_COUNT; i++) {
    const key = actorTexture(i);
    if (scene.textures.exists(key)) continue;
    const img = scene.textures.get(rawKey(i)).getSourceImage();
    const canvas = document.createElement("canvas");
    canvas.width = FRAME * frames.length;
    canvas.height = FRAME;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    frames.forEach((f, n) => drawFrame(ctx, img, n * FRAME, f));
    const tex = scene.textures.addCanvas(key, canvas);
    frames.forEach((_, n) => tex.add(n, 0, n * FRAME, 0, FRAME, FRAME));
    tex.setFilter?.(1); // NEAREST
  }
}

// Global animation manager: keys are per species so they never collide.
export function createActorAnims(scene) {
  for (let i = 0; i < ACTOR_COUNT; i++) {
    const tex = actorTexture(i);
    const walk = actorAnimKey(i, "walk");
    const idle = actorAnimKey(i, "idle");
    if (!scene.anims.exists(walk)) {
      scene.anims.create({ key: walk, frames: [0, 1, 2, 3].map((frame) => ({ key: tex, frame })), frameRate: WALK_FPS, repeat: -1 });
    }
    if (!scene.anims.exists(idle)) {
      scene.anims.create({ key: idle, frames: [4, 5].map((frame) => ({ key: tex, frame })), frameRate: IDLE_FPS, repeat: -1 });
    }
  }
}
