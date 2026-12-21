import { GOBLIN_POSES } from "../../art-src/actors/goblin.poses.mjs";
import { facingName } from "../../shared/actor-facing.mjs";
import manifest from "./combat-actor-manifest.json";

const { frameSize, columns, directions, motions, species } = manifest;
export const COMBAT_ART_STYLE = manifest.styleId;
const kinds = Object.keys(motions);
const goblin = Object.freeze({
  id: 2,
  file: "goblin.png",
  timings: Object.fromEntries(kinds.map((kind, index) => [kind, GOBLIN_POSES[index].durations]))
});

export function preloadCombatActors(scene) {
  const files = { ...species, [goblin.id]: goblin.file };
  for (const [id, file] of Object.entries(files)) {
    if (!scene.textures.exists(combatTexture(id))) {
      scene.load.spritesheet(combatTexture(id), "/assets/actors/" + file, {
        frameWidth: frameSize, frameHeight: frameSize
      });
    }
  }
}

export const combatTexture = id => "combat-actor-" + id;

export function combatFrame(facing, kind, elapsed, moving, speciesId, previousFlipX = false) {
  const action = Object.hasOwn(motions, kind) ? kind : moving ? "walk" : "idle";
  const originalGoblin = speciesId === goblin.id;
  const frames = (originalGoblin ? goblin.timings : motions)[action];
  const total = frames.reduce((sum, ms) => sum + ms, 0);
  const age = Math.max(0, elapsed);
  const time = action === "idle" || action === "walk" ? age % total : Math.min(age, total - 1);
  let end = 0;
  const offset = frames.findIndex(ms => (end += ms) > time);
  const direction = facingName(facing);
  // The approved goblin sheet has one view. Keep the last horizontal orientation on vertical movement.
  const flipX = originalGoblin && (direction === "west" ||
    ((direction === "north" || direction === "south") && previousFlipX));
  const directionRow = originalGoblin ? 0 : directions.indexOf(direction) * kinds.length;
  return {
    styleId: originalGoblin ? "GM-07" : COMBAT_ART_STYLE, direction, action, offset, flipX,
    artDirection: originalGoblin ? (flipX ? "west" : "east") : direction,
    index: (directionRow + kinds.indexOf(action)) * columns + offset
  };
}
