import { schema, t } from "@colyseus/schema";
export const RaidPlayer = schema({
  id: t.string(), name: t.string(), species: t.number(), x: t.number(), y: t.number(),
  facing: t.number(), moving: t.boolean(), invulnerable: t.boolean(),
  hp: t.number(), maxHp: t.number(), down: t.boolean(), bonus: t.boolean(),
  weapon: t.string(),
  job: t.string(), // "adventurer" | "warrior" | "mage": drives the aura and projectile effects
  hair: t.string(), // hair style chosen at creation ("" = derive from the id)
  style: t.string(), // class style chosen at creation: sword | bow | staff ("" = derive from the job)
  armor: t.string(), // equipped body item id ("" = none): drawn as a paper-doll layer
  helm: t.string(),  // equipped head item id ("" = none)
  shield: t.string(), // equipped off-hand item id ("" = none)
}, "RaidPlayer");
export const RaidState = schema({
  players: t.map(RaidPlayer), hp: t.number(), maxHp: t.number(), phase: t.string(),
  bossX: t.number(), bossY: t.number(), phaseAt: t.number(), targetId: t.string(),
  pathX: t.number(), pathY: t.number(), endX: t.number(), endY: t.number(), wall: t.boolean(),
  chargeNumber: t.number(),
}, "RaidState");
