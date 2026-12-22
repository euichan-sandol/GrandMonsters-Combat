// Shared state definitions (Schema 5 `schema()` style, plain JS — no decorators).
// The auth token is NEVER part of any state.
import { schema, t } from "@colyseus/schema";

// x/y are world px (village 1280x720). facing: -1 west, 1 east, 2 north, 3 south, 0 unset.
export const Player = schema({
  id: t.string(),
  name: t.string(),
  species: t.number(),
  x: t.number(),
  y: t.number(),
  facing: t.number(),
  moving: t.boolean(),
  exitReady: t.boolean(),
  weapon: t.string(), // equipped main-hand item id ("" = none), drawn in the hand by every client
  job: t.string(), // "adventurer" | "warrior" | "mage": drives the aura and projectile effects
  hair: t.string(), // hair style chosen at creation ("" = derive from the id)
  style: t.string(), // class style chosen at creation: sword | bow | staff ("" = derive from the job)
  armor: t.string(), // equipped body item id ("" = none): drawn as a paper-doll layer
  helm: t.string(),  // equipped head item id ("" = none)
  shield: t.string(), // equipped off-hand item id ("" = none)
}, "Player");

// Legacy N0 lobby state (still used by the old LobbyRoom).
export const LobbyState = schema({
  players: t.map(Player),
}, "LobbyState");

export const VillageState = schema({
  players: t.map(Player),
}, "VillageState");
