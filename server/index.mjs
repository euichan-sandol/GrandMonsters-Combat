import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { LobbyRoom } from "./rooms/LobbyRoom.mjs";

export const HOST = "127.0.0.1";
export const PORT = 2567;

// Local-only: greet/auth disabled (no banner, no auth routes, no telemetry).
export function createServer() {
  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    auth: false,
  });
  server.define("lobby", LobbyRoom);
  return server;
}

// Start only when run directly (`node server/index.mjs`), not when imported by tests.
import { fileURLToPath } from "node:url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = createServer();
  await server.listen(PORT, HOST);
  console.log(`[colyseus] listening on ws://${HOST}:${PORT}`);
}
