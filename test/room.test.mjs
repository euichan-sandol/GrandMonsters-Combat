// Real server + two real SDK clients: join, see each other, leave.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";

const TEST_PORT = 2570; // not the dev port (2567)
let server;

before(async () => {
  server = createServer();
  await server.listen(TEST_PORT, HOST);
});

after(async () => {
  await server.gracefullyShutdown(false);
});

async function waitFor(fn, label, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timeout waiting for: ${label}`);
}

test("two clients join and leave; server state follows", async () => {
  const url = `ws://${HOST}:${TEST_PORT}`;
  const a = await new Client(url).joinOrCreate("lobby");
  await waitFor(() => a.state?.players?.size === 1, "A sees itself");

  const b = await new Client(url).joinOrCreate("lobby");
  await waitFor(() => a.state.players.size === 2 && b.state.players.size === 2, "both see 2 players");

  // server decided positions: normalized, distinct, same view on both clients
  const pa = a.state.players.get(b.sessionId);
  const pb = b.state.players.get(b.sessionId);
  assert.ok(pa && pb);
  for (const p of [pa, pb]) {
    assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1);
  }
  const mine = a.state.players.get(a.sessionId);
  assert.ok(mine.x !== pa.x || mine.y !== pa.y, "dots do not overlap");

  await b.leave();
  await waitFor(() => a.state.players.size === 1 && !a.state.players.has(b.sessionId), "A sees B gone");

  await a.leave();
});
