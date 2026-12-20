import { Room } from "@colyseus/core";
import { LobbyState, Player } from "../../shared/schema.mjs";

export const MAX_PLAYERS = 10;

// Server-decided dot positions: fixed slots on an ellipse (normalized 0..1),
// so the same state renders at 480x270 or 640x360. Clients never send coordinates.
export function slotPosition(slot) {
  const a = (slot / MAX_PLAYERS) * Math.PI * 2 - Math.PI / 2;
  return { x: 0.5 + 0.32 * Math.cos(a), y: 0.5 + 0.32 * Math.sin(a) };
}

export class LobbyRoom extends Room {
  maxClients = MAX_PLAYERS;
  state = new LobbyState();

  // sessionId -> slot index
  #slots = new Map();

  onJoin(client) {
    const used = new Set(this.#slots.values());
    let slot = 0;
    while (used.has(slot)) slot++;
    this.#slots.set(client.sessionId, slot);

    const p = new Player();
    const pos = slotPosition(slot);
    p.x = pos.x;
    p.y = pos.y;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client) {
    this.#slots.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }
}
