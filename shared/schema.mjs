// Shared state definitions (Schema 5 `schema()` style, plain JS — no decorators).
import { schema, t } from "@colyseus/schema";

// Positions are normalized (0..1) so the same state renders at 480x270 or 640x360.
export const Player = schema({
  x: t.number(),
  y: t.number(),
}, "Player");

export const LobbyState = schema({
  players: t.map(Player),
}, "LobbyState");
