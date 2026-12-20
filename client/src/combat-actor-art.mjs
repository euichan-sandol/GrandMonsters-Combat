import { facingName } from "../../shared/actor-facing.mjs";
import manifest from "./combat-actor-manifest.json";

const { frameSize, columns, directions, motions, species } = manifest;
const kinds = Object.keys(motions);

export function preloadCombatActors(scene) {
  for (const [id, file] of Object.entries(species)) {
    if (!scene.textures.exists(combatTexture(id))) {
      scene.load.spritesheet(combatTexture(id), "/assets/actors/" + file, {
        frameWidth: frameSize, frameHeight: frameSize
      });
    }
  }
}

export const combatTexture = id => "combat-actor-" + id;

export function combatFrame(facing, kind, elapsed, moving) {
  const action = Object.hasOwn(motions, kind) ? kind : moving ? "walk" : "idle";
  const frames = motions[action];
  const total = frames.reduce((sum, ms) => sum + ms, 0);
  const age = Math.max(0, elapsed);
  const time = action === "idle" || action === "walk" ? age % total : Math.min(age, total - 1);
  let end = 0;
  const offset = frames.findIndex(ms => (end += ms) > time);
  const direction = facingName(facing);
  return {
    direction, action, offset,
    index: (directions.indexOf(direction) * kinds.length + kinds.indexOf(action)) * columns + offset
  };
}
