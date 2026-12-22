// Forest monsters (slime, goblin, mushroom): sheets of 4 frames (idle, move, attack, hit), 64px cells, feet on row 62.
// The server still owns where a monster is, its hp and its kill; this module is the on-screen behaviour only:
// a patrol around the spawn point (whole pixels), a short chase lean toward a nearby player, attack poses, and the mushroom's spore shot.
// Pure functions: no Phaser, no clock; everything is a function of (kind, id, time, nearest player).
import { MOB_KIND_OF } from "../../shared/field.mjs";
import { assetUrl } from "./art-slots.mjs";
export const FOREST_KINDS = Object.freeze(["slime", "goblin", "mushroom"]);
export const forestKey = kind => "forest-" + kind;
export const FRAME = Object.freeze({ idle: 0, move: 1, attack: 2, hit: 3 });
// height of the drawn body above the feet, for the hp bar
export const KIND_HEIGHT = Object.freeze({ slime: 30, goblin: 42, mushroom: 40, acorn: 58 });
export const kindOfSpawn = index => MOB_KIND_OF[((index % MOB_KIND_OF.length) + MOB_KIND_OF.length) % MOB_KIND_OF.length] ?? "acorn";
export function preloadForestMobs(scene) {
  for (const k of FOREST_KINDS) if (!scene.textures.exists(forestKey(k))) scene.load.spritesheet(forestKey(k), assetUrl(`/assets/external/forest-${k}.png`), { frameWidth: 64, frameHeight: 64 });
}
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
// range (px) within which a monster notices a player, and where the lunge / club / spore starts
export const SENSE = Object.freeze({ slime: 80, goblin: 90, mushroom: 120 });
export const STRIKE = Object.freeze({ slime: 46, goblin: 48, mushroom: 120 });
const CYCLE = Object.freeze({ slime: 1800, goblin: 2000, mushroom: 3000 });     // attack every N ms while a player is in strike range
const ATTACK_MS = Object.freeze({ slime: 360, goblin: 420, mushroom: 700 });
// Returns { frame, ox, oy, flip, attackT } (attackT: ms since the attack pose began, or -1).
// near: { dx, dy, dist } to the closest player (dx > 0: player is to the right) or null. hitSince: ms since the last hit or Infinity.
// With `server` ({ ai, fx }) the monster's real state decides the pose and the position is the server's, so no offset is added:
//   windup/strike -> attack frame, chase/patrol -> walking frames (slimes hop), idle/cooldown -> idle; fx < 0 mirrors the sprite.
export function forestPose(kind, id, now, near, hitSince = Infinity, server = null) {
  if (server) {
    const moving = server.ai === "chase" || server.ai === "patrol";
    let frame = server.ai === "windup" || server.ai === "strike" ? FRAME.attack : moving && Math.floor(now / 240) % 2 === 0 ? FRAME.move : FRAME.idle;
    if (hitSince < 220) frame = FRAME.hit;
    const oy = kind === "slime" && moving ? -Math.abs(Math.round(Math.sin(now / 150) * 3)) : 0;
    return { frame, ox: 0, oy, flip: server.fx < 0, attackT: -1, chase: server.ai === "chase" };
  }
  const h = hash(id), ph = (h % 628) / 100, t = now + (h % 1000) * 7;
  const reach = { slime: 10, goblin: 16, mushroom: 6 }[kind], speed = { slime: 1400, goblin: 2600, mushroom: 4200 }[kind];
  // patrol: a slow loop around the spawn point
  let ox = Math.round(Math.sin(t / speed + ph) * reach), oy = Math.round(Math.cos(t / (speed * 1.3) + ph) * reach * 0.4);
  const vx = Math.cos(t / speed + ph);                        // sign of the patrol's horizontal velocity
  let flip = vx < 0, moving = Math.abs(vx) > 0.25, chase = false;
  if (near && near.dist < SENSE[kind]) {                      // chase: lean up to 14px toward the player (mushrooms stand still)
    if (kind !== "mushroom") { const lean = Math.min(14, near.dist * 0.2); ox += Math.round(Math.sign(near.dx) * lean); oy += Math.round(Math.sign(near.dy) * lean * 0.4); }
    flip = near.dx < 0; moving = kind !== "mushroom"; chase = true;
  }
  if (kind === "slime" && moving) oy -= Math.abs(Math.round(Math.sin(t / 150) * 3));          // hop
  let frame = moving && Math.floor(t / 260) % 2 === 0 ? FRAME.move : FRAME.idle, attackT = -1;
  if (chase && near.dist < STRIKE[kind]) {
    const c = (t % CYCLE[kind]);
    if (c < ATTACK_MS[kind]) { frame = FRAME.attack; attackT = c; if (kind === "slime") ox += Math.round(Math.sign(near.dx) * 4 * Math.sin(Math.PI * c / ATTACK_MS.slime)); }
  }
  if (hitSince < 220) frame = FRAME.hit;
  return { frame, ox, oy, flip, attackT, chase };
}
// The mushroom's spore: while attackT is inside this window a spore leaves the cap and flies toward the player (a pixel dot). Returns null or { x, y } as offsets from the feet.
export function sporeAt(attackT, near) {
  if (attackT < 120 || !near) return null;
  const k = Math.min(1, (attackT - 120) / 560), len = Math.max(1, near.dist);
  return { x: Math.round(near.dx / len * Math.min(len, 110) * k), y: Math.round(-14 + (near.dy / len * Math.min(len, 110) - -14 * 0) * k * 0.6) };
}
