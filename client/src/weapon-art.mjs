// Weapons drawn in the hand of every character (code-drawn pixel art, no image files). The server only sends the equipped
// main-hand item id (`weapon` in the player state); how it looks and moves is decided here.
export const WEAPON_LOOKS = Object.freeze({
  "training-weapon": "stick",
  "reserve-training-weapon": "stick",
  "wood-sword": "sword-wood",
  "iron-sword": "sword-iron", "class-sword": "sword-iron", "class-bow": "sword-iron", "class-staff": "sword-iron",   // the human draws its class weapon from the weapon layer sheets; other species use this stand-in
  "boss-fang-sword": "sword-iron",
  "oak-hammer": "hammer",
});
const PAL = {
  outline: "#1b1210",
  woodBlade: "#d9b377", woodBladeLight: "#f1d9a6", woodBladeDark: "#a07a43",
  ironBlade: "#cfd6e0", ironBladeLight: "#f4f8ff", ironBladeDark: "#8791a3",
  hilt: "#7a4e2d", hiltDark: "#4a2c16", gold: "#f4d35e",
  head: "#9aa3b2", headLight: "#d4dae6", headDark: "#626b7b", oak: "#8b5a2b", oakDark: "#5e3a1b",
};
// Each painter draws upright on a 12x24 canvas: the grip is at the bottom centre (the sprite origin), the business end points up.
const PAINT = {
  stick(g) { px(g, 5, 6, 2, 16, PAL.outline); px(g, 5, 7, 2, 14, PAL.hilt); px(g, 5, 7, 1, 14, PAL.woodBladeDark); },
  "sword-wood"(g) { blade(g, PAL.woodBlade, PAL.woodBladeLight, PAL.woodBladeDark); guard(g, PAL.hilt); },
  "sword-iron"(g) { blade(g, PAL.ironBlade, PAL.ironBladeLight, PAL.ironBladeDark); guard(g, PAL.gold); },
  hammer(g) {
    px(g, 5, 8, 2, 14, PAL.outline); px(g, 5, 9, 2, 12, PAL.oak); px(g, 5, 9, 1, 12, PAL.oakDark);
    px(g, 1, 1, 10, 8, PAL.outline); px(g, 2, 2, 8, 6, PAL.head); px(g, 2, 2, 8, 2, PAL.headLight); px(g, 2, 6, 8, 2, PAL.headDark);
  },
};
function px(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
function blade(g, mid, light, dark) {
  px(g, 4, 0, 4, 18, PAL.outline); px(g, 5, 1, 2, 16, mid); px(g, 5, 1, 1, 16, light); px(g, 6, 3, 1, 14, dark); px(g, 5, 0, 2, 1, light);
}
function guard(g, color) {
  px(g, 2, 16, 8, 3, PAL.outline); px(g, 3, 17, 6, 1, color);
  px(g, 5, 19, 2, 5, PAL.outline); px(g, 5, 19, 2, 4, PAL.hilt);
}

export const weaponKey = look => "weapon-" + look;
export function weaponLookOf(itemId) { return Object.hasOwn(WEAPON_LOOKS, itemId) ? WEAPON_LOOKS[itemId] : null; }

// Builds the texture for a weapon item once. Returns the texture key, or null for "" / unknown ids.
export function ensureWeaponTexture(scene, itemId) {
  const look = weaponLookOf(itemId);
  if (!look) return null;
  const key = weaponKey(look);
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement("canvas");
    canvas.width = 12; canvas.height = 24;
    const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false;
    PAINT[look](g);
    scene.textures.addCanvas(key, canvas)?.setFilter?.(1); // NEAREST
  }
  return key;
}

// Where the weapon sits relative to the character's feet and how it is turned, from the facing and the current motion frame.
// Pure (tested). direction: east | west | north | south. action: idle | walk | attack | hit | dodge | down. offset: frame in the motion.
const HAND = { east: [8, -13, 28], west: [-8, -13, -28], south: [10, -12, 18], north: [-10, -14, -18] };
const SWING = [-55, 100, 55]; // attack frames: wind back, strike through, recover (mirrored for west)
export function weaponPose(direction, action, offset = 0) {
  const base = HAND[direction] ?? HAND.east;
  const side = direction === "west" || direction === "north" ? -1 : 1;
  let angle = base[2];
  if (action === "attack") angle = side * SWING[Math.min(SWING.length - 1, Math.max(0, offset))];
  if (action === "down") angle = side * 85;
  const bob = action === "walk" ? (offset % 2 ? -1 : 0) : 0;
  return { dx: base[0], dy: base[1] + bob + (action === "down" ? 8 : 0), angle, flipX: false, behind: direction === "north" };
}
