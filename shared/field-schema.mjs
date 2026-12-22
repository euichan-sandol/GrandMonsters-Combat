// Meadow (field) room state. Schema 5 `schema()` style. The auth token is NEVER part of any state.
// All x/y are field world px (960x540).
import { schema, t } from "@colyseus/schema";

// Same common fields as the village Player, plus the auto-hunt view.
export const FieldPlayer = schema({
  id: t.string(),
  name: t.string(),
  species: t.number(),
  x: t.number(),
  y: t.number(),
  facing: t.number(),
  moving: t.boolean(),
  exitReady: t.boolean(),
  weapon: t.string(), // equipped main-hand item id ("" = none)
  job: t.string(), // "adventurer" | "warrior" | "mage": drives the aura and projectile effects
  hair: t.string(), // hair style chosen at creation ("" = derive from the id)
  style: t.string(), // class style chosen at creation: sword | bow | staff ("" = derive from the job)
  armor: t.string(), // equipped body item id ("" = none): drawn as a paper-doll layer
  helm: t.string(),  // equipped head item id ("" = none)
  shield: t.string(), // equipped off-hand item id ("" = none)
  auto: t.boolean(),
  paused: t.boolean(),
  centerX: t.number(),
  centerY: t.number(),
  radius: t.number(),
  phase: t.string(), // idle | windup | strike | recover
  targetId: t.string(), // "" when none
}, "FieldPlayer");

export const FieldMonster = schema({
  id: t.string(),
  spawnIndex: t.number(),
  x: t.number(),
  y: t.number(),
  hp: t.number(),
  maxHp: t.number(),
  state: t.string(), // alive | dying
}, "FieldMonster");

export const FieldDrop = schema({
  id: t.string(),
  ownerId: t.string(),
  x: t.number(),
  y: t.number(),
}, "FieldDrop");

export const FieldState = schema({
  players: t.map(FieldPlayer),
  monsters: t.map(FieldMonster),
  drops: t.map(FieldDrop),
}, "FieldState");
