import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { openCharacterStore } from "../server/db/characters.mjs";
import { RAID_GATE } from "../shared/raid.mjs";
import { toStored } from "../shared/village.mjs";
import { RAID_LOOT_ITEMS } from "../server/rules/raid-loot.mjs";

// Real two-player clear. The two characters are given enough XP that two hits defeat the boss.
const port = 2574, url = `ws://${HOST}:${port}`;
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const dbPath = pathJoin(mkdtempSync(pathJoin(base, "raid-loot-")), "loot.sqlite");
const open = new Set();
let server, store;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function wait(fn, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { if (fn()) return; await sleep(20); }
  assert.fail(`timeout: ${label}`);
}
before(async () => { server = createServer({ dbPath }); await server.listen(port, HOST); store = openCharacterStore(dbPath); });
after(async () => {
  for (const r of open) await r.leave().catch(() => {});
  await server.gracefullyShutdown(false); store.close();
});
const character = name => {
  const c = store.create(name, 1);
  store.savePosition(c.token, { ...toStored(RAID_GATE), facing: 0, zone: "village" });
  return c;
};
async function join(name, opts) {
  const r = await new Client(url).joinOrCreate(name, opts);
  open.add(r); r.messages = [];
  for (const type of ["travel", "raid-info", "raid-loot", "session"]) r.onMessage(type, msg => r.messages.push({ type, msg }));
  await wait(() => name === "village" || r.state?.players?.has(r.sessionId), `${name} player`);
  return r;
}
const messages = (r, type) => r.messages.filter(v => v.type === type).map(v => v.msg);
async function ticket(r, kind, code) {
  const n = messages(r, "travel").length;
  r.send("raid-enter", { kind, code });
  await wait(() => messages(r, "travel").length > n, "raid travel");
  return messages(r, "travel").at(-1);
}

test("a two-player clear opens a shared loot list, the server rolls, one winner per item, saved once", async () => {
  const a = character("LootA"), b = character("LootB");
  const db = new DatabaseSync(dbPath);
  for (const c of [a, b]) db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0)").run(c.id, 400_000_000);
  db.close();
  const va = await join("village", { token: a.token }), vb = await join("village", { token: b.token });
  const ta = await ticket(va, "create"); await va.leave(); open.delete(va);
  const ra = await join("raid", { token: a.token, partyId: ta.partyId, ticket: ta.ticket });
  ra.send("session");
  await wait(() => messages(ra, "raid-info").some(m => m.code), "code");
  const code = messages(ra, "raid-info").find(m => m.code).code;
  const tb = await ticket(vb, "join", code); await vb.leave(); open.delete(vb);
  const rb = await join("raid", { token: b.token, partyId: tb.partyId, ticket: tb.ticket });
  await wait(() => ra.state.players.size === 2, "party");
  const hit = r => setInterval(() => {
    const p = r.state.players.get(r.sessionId); if (!p) return;
    const dx = r.state.bossX - p.x, dy = r.state.bossY - p.y, n = Math.hypot(dx, dy);
    if (n <= 50) { r.send("move", { x: 0, y: 0 }); r.send("raid-attack"); }
    else r.send("move", { x: dx / n, y: dy / n });
  }, 80);
  const timers = [hit(ra), hit(rb)];
  try { await wait(() => messages(ra, "raid-loot").length && messages(rb, "raid-loot").length, "loot opened", 30000); }
  finally { timers.forEach(clearInterval); ra.send("move", { x: 0, y: 0 }); rb.send("move", { x: 0, y: 0 }); }
  const first = messages(ra, "raid-loot").at(-1);
  assert.equal(first.items.length, RAID_LOOT_ITEMS.length);
  assert.ok(first.items.every(i => !i.result));
  // B rolls for both items, A passes on the first and rolls for the second. Nobody sends a number.
  rb.send("raid-roll", { itemId: RAID_LOOT_ITEMS[0].id, roll: 100 });
  ra.send("raid-roll", { itemId: RAID_LOOT_ITEMS[0].id, pass: true });
  rb.send("raid-roll", { itemId: RAID_LOOT_ITEMS[1].id });
  ra.send("raid-roll", { itemId: RAID_LOOT_ITEMS[1].id });
  rb.send("raid-roll", { itemId: RAID_LOOT_ITEMS[2].id }); // the crown: B rolls, A passes
  ra.send("raid-roll", { itemId: RAID_LOOT_ITEMS[2].id, pass: true });
  ra.send("raid-roll", { itemId: "not-an-item" });
  await wait(() => messages(ra, "raid-loot").at(-1)?.done, "loot done");
  const done = messages(ra, "raid-loot").at(-1);
  assert.equal(done.items[0].result.winnerId, b.id);
  assert.ok(done.items[0].result.rolls.every(r => r.roll >= 0 && r.roll <= 100));
  assert.ok([a.id, b.id].includes(done.items[1].result.winnerId));
  assert.deepEqual(messages(rb, "raid-loot").at(-1).items.map(i => i.result.winnerId), done.items.map(i => i.result.winnerId));
  const check = new DatabaseSync(dbPath);
  const rows = check.prepare("SELECT item_id AS itemId, character_id AS owner FROM raid_loot_awards ORDER BY item_id").all();
  check.close();
  assert.equal(rows.length, 3);
  assert.equal(rows.find(r => r.itemId === RAID_LOOT_ITEMS[0].id).owner, b.id);
  // the crown is real gear: B owns it as an equipment item and A does not
  const gear = new DatabaseSync(dbPath);
  const owned = id => gear.prepare("SELECT 1 AS ok FROM equipment_items WHERE character_id=? AND item_id='kkureutan-crown'").get(id)?.ok === 1;
  assert.equal(owned(b.id), true); assert.equal(owned(a.id), false);
  gear.close();
});
