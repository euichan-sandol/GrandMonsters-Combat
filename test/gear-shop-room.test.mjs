import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { openCharacterStore } from "../server/db/characters.mjs";

const port = 2575, url = `ws://${HOST}:${port}`;
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const dbPath = pathJoin(mkdtempSync(pathJoin(base, "gear-")), "gear.sqlite");
const open = new Set();
let server, store;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function wait(fn, label, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { if (fn()) return; await sleep(20); }
  assert.fail(`timeout: ${label}`);
}
before(async () => { server = createServer({ dbPath }); await server.listen(port, HOST); store = openCharacterStore(dbPath); });
after(async () => { for (const r of open) await r.leave().catch(() => {}); await server.gracefullyShutdown(false); store.close(); });
async function join(token) {
  const r = await new Client(url).joinOrCreate("village", { token });
  open.add(r); r.inbox = [];
  r.onMessage("shop-state", msg => r.inbox.push(msg));
  await wait(() => r.state?.players?.has(r.sessionId), "player");
  return r;
}
async function ask(r, message) {
  const n = r.inbox.length; r.send("shop", message);
  await wait(() => r.inbox.length > n, "shop reply");
  return r.inbox.at(-1);
}

test("village shop over the room: state, buy with shards, refuse repeats, and equipped weapons show in everyone's state", async () => {
  const c = store.create("Shopper", 1);
  const db = new DatabaseSync(dbPath);
  db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,12)").run(c.id);
  const v = await join(c.token);
  const first = await ask(v, { action: "state" });
  assert.equal(first.state.shards, 12);
  assert.ok(first.state.items.length >= 10);
  assert.equal(v.state.players.get(v.sessionId).weapon, "", "nothing equipped yet");
  const bought = await ask(v, { action: "buy", itemId: "wood-sword" });
  assert.equal(bought.result.ok, true); assert.equal(bought.state.shards, 7);
  assert.equal((await ask(v, { action: "buy", itemId: "wood-sword" })).result.reason, "owned");
  assert.equal((await ask(v, { action: "buy", itemId: "iron-sword" })).result.reason, "shards");
  assert.equal((await ask(v, { action: "buy", itemId: { bad: 1 } })).result.reason, "item");
  assert.equal((await ask(v, { action: "buy" })).result.reason, "item");
  await v.leave(); open.delete(v); await sleep(80);
  db.prepare("INSERT INTO equipment_slots (character_id,slot,item_id) VALUES (?,?,?)").run(c.id, "mainhand", "wood-sword");
  const again = await join(c.token);
  assert.equal(again.state.players.get(again.sessionId).weapon, "wood-sword");
  db.close();
});
