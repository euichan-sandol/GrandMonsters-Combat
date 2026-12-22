import { createRaidSkills } from "./rules/raid-skills.mjs";
import { createForge } from "./rules/forge.mjs";
import { createRemount } from "./rules/remount.mjs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { LobbyRoom } from "./rooms/LobbyRoom.mjs";
import { VillageHub, createVillageRoom } from "./rooms/VillageRoom.mjs";
import { createFieldRoom } from "./rooms/FieldRoom.mjs";
import { createRaidRoom } from "./rooms/RaidRoom.mjs";
import { openCharacterStore } from "./db/characters.mjs";
import { createFieldHunts } from "./db/field-hunts.mjs";
import { createRewards } from "./rules/rewards.mjs";
import { createEconomy } from "./rules/economy.mjs";
import { createEquipment } from "./rules/equipment.mjs";
import { createShop } from "./rules/shop.mjs";

export const HOST = "127.0.0.1";
export const PORT = 2567;

const DEFAULT_DB = fileURLToPath(new URL("../data/grand-monsters-next.sqlite", import.meta.url));

// Local-only: greet/auth disabled (no banner, no auth routes, no telemetry).
// dbPath: explicit > GM_NEXT_DB > data/grand-monsters-next.sqlite. Tests pass ":memory:" or a unique file.
// maxPlayers only applies to the private playtest (default 4 invited players); the normal server keeps the village size.
export function createServer({ dbPath, raidRewardClock = Date.now, privatePlaytest = false, maxPlayers = 4 } = {}) {
  const path = dbPath ?? process.env.GM_NEXT_DB ?? DEFAULT_DB;
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const store = openCharacterStore(path);
  const hub = new VillageHub(store, privatePlaytest ? maxPlayers : undefined);

  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    auth: false,
  });
  // One set of rules on the same database as the characters, so travel can commit in one transaction.
  const deps = { rewards: createRewards(store.db), equipment: createEquipment(store.db), hunts: createFieldHunts(store.db) };
  hub.remount = createRemount(store.db);
  deps.raidSkills = createRaidSkills(store.db);
  deps.economy = createEconomy(store.db, deps.rewards, deps.equipment);
  hub.forge = createForge(store.db, deps.equipment);
  hub.equipment = deps.equipment;
  hub.rewards = deps.rewards;
  hub.shop = createShop(store.db, deps.rewards, deps.equipment);
  const limitMessages = Room => privatePlaytest ? class extends Room {
    constructor() { super(); this.maxMessagesPerSecond = 60; }
  } : Room;
  server.define("village", limitMessages(createVillageRoom(hub)));
  server.define("field", limitMessages(createFieldRoom(hub, deps)));
  server.define("raid", limitMessages(createRaidRoom(hub, { ...deps, raidRewardClock }))).filterBy(["partyId"]);
  if (!privatePlaytest) server.define("lobby", LobbyRoom); // legacy local room

  // Save every online player while the DB is still open, then close it.
  server.onBeforeShutdown(() => hub.saveAll());
  server.onShutdown(() => {
    try {
      store.close();
    } catch {
      /* already closed */
    }
  });
  return server;
}

// Start only when run directly (`node server/index.mjs`), not when imported by tests.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const server = createServer();
  await server.listen(PORT, HOST);
  console.log(`[colyseus] listening on ws://${HOST}:${PORT}`);
}
