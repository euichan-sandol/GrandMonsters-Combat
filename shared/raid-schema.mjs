import { schema, t } from "@colyseus/schema";
export const RaidPlayer = schema({
  id: t.string(), name: t.string(), species: t.number(), x: t.number(), y: t.number(),
  facing: t.number(), moving: t.boolean(), invulnerable: t.boolean(),
}, "RaidPlayer");
export const RaidState = schema({
  players: t.map(RaidPlayer), hp: t.number(), maxHp: t.number(), phase: t.string(),
}, "RaidState");
