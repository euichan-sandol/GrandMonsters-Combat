import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, HOST, PORT } from "../server/index.mjs";

// Only the reward clock is overridden. Network, boss simulation, and cooldowns use real time.
const clockPath = process.argv[2];
assert.ok(clockPath && process.env.GM_NEXT_DB);
const server = createServer({
  raidRewardClock: () => {
    const now = Number(readFileSync(clockPath, "utf8"));
    assert.ok(Number.isSafeInteger(now) && now > 0);
    return now;
  }
});
await server.listen(PORT, HOST);
