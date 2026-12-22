import { facingName } from "../../shared/actor-facing.mjs";
import { externalSheetFor, externalFrameFor, assetUrl } from "./art-slots.mjs";
import manifest from "./combat-actor-manifest.json";

const { frameSize, columns, directions, motions, species } = manifest;
export const COMBAT_ART_STYLE = manifest.styleId;
const kinds = Object.keys(motions);

export function preloadCombatActors(scene) {
  for (const [id, file] of Object.entries(species)) {
    if (!scene.textures.exists(combatTexture(id))) {
      scene.load.spritesheet(combatTexture(id), (externalSheetFor(id) ? assetUrl(externalSheetFor(id)) : "/assets/actors/" + file), {
        frameWidth: externalFrameFor(id)?.frame ?? frameSize, frameHeight: externalFrameFor(id)?.frame ?? frameSize
      });
    }
  }
}

export const combatTexture = id => "combat-actor-" + id;

export function combatFrame(facing, kind, elapsed, moving, speciesId) {
  const action = Object.hasOwn(motions, kind) ? kind : moving ? "walk" : "idle";
  const frames = motions[action];
  const total = frames.reduce((sum, ms) => sum + ms, 0);
  const age = Math.max(0, elapsed);
  const time = action === "idle" || action === "walk" ? age % total : Math.min(age, total - 1);
  let end = 0;
  const offset = frames.findIndex(ms => (end += ms) > time);
  const direction = facingName(facing);
  const directionRow = directions.indexOf(direction) * kinds.length;
  return {
    styleId: COMBAT_ART_STYLE, direction, action, offset, flipX: false,
    artDirection: direction,
    index: (directionRow + kinds.indexOf(action)) * columns + offset
  };
}
