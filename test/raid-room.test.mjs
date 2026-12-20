import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { openCharacterStore } from "../server/db/characters.mjs";
import { RAID, RAID_GATE, RAID_RETURN } from "../shared/raid.mjs";
import { SPAWN, toStored, toWorld } from "../shared/village.mjs";

const port = 2573, url = `ws://${HOST}:${port}`;
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const dbPath = pathJoin(mkdtempSync(pathJoin(base, "raid-")), "raid.sqlite");
const open = new Set();
let server, store;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function wait(fn, label, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { if (fn()) return; await sleep(20); }
  assert.fail(`timeout: ${label}`);
}
before(async () => { server = createServer({ dbPath }); await server.listen(port, HOST); store = openCharacterStore(dbPath); });
after(async () => {
  for (const r of open) await r.leave().catch(() => {});
  await server.gracefullyShutdown(false); store.close();
});
function character(name, pos = RAID_GATE) {
  const c = store.create(name, 1);
  store.savePosition(c.token, { ...toStored(pos), facing: 0, zone: "village" });
  return c;
}
async function join(name, opts) {
  const r = await new Client(url).joinOrCreate(name, opts);
  open.add(r); r.messages = [];
  for (const type of ["travel", "raid-action", "raid-info", "raid-event", "session"])
    r.onMessage(type, msg => r.messages.push({ type, msg }));
  await wait(() => r.state?.players?.has(r.sessionId), `${name} player`);
  return r;
}
async function leave(r) { await r.leave(); open.delete(r); await sleep(70); }
const messages = (r, type) => r.messages.filter(v => v.type === type).map(v => v.msg);
async function ask(r, type, data, response) {
  const n = messages(r, response).length;
  r.send(type, data);
  await wait(() => messages(r, response).length > n, response);
  return messages(r, response).at(-1);
}
async function ticket(r, kind, code) {
  const t = messages(r, "travel").length;
  r.send("raid-enter", { kind, code });
  await wait(() => messages(r, "travel").length > t, "raid travel");
  return messages(r, "travel").at(-1);
}
const me = r => r.state.players.get(r.sessionId);

test("gate, private parties, two-player cap, shared combat, return and safe reconnect", async () => {
  const a = character("RaidA"), b = character("RaidB"), c = character("RaidC"), d = character("RaidD");
  const far = character("RaidFar", SPAWN), stranger = character("RaidGuest");
  const va = await join("village", { token: a.token });
  const vb = await join("village", { token: b.token });
  const vc = await join("village", { token: c.token });
  const vd = await join("village", { token: d.token });
  const vf = await join("village", { token: far.token });
  assert.equal((await ask(vf, "raid-enter", { kind: "create" }, "raid-action")).reason, "far");
  const ta = await ticket(va, "create");
  await leave(va);
  const ra = await join("raid", { token: a.token, partyId: ta.partyId, ticket: ta.ticket });
  const n = messages(ra, "raid-info").length; ra.send("session");
  await wait(() => messages(ra, "raid-info").length > n, "party code");
  const code = messages(ra, "raid-info").at(-1).code;
  assert.match(code, /^[0-9A-F]{10}$/);
  assert.ok(!JSON.stringify(ra.state.toJSON()).includes(a.token));
  await assert.rejects(() => new Client(url).joinOrCreate("raid", {
    token: stranger.token, partyId: ta.partyId, ticket: ta.ticket,
  }), e => e.code === 4403);
  const tb = await ticket(vb, "join", code);
  assert.equal(tb.partyId, ta.partyId);
  await leave(vb);
  const rb = await join("raid", { token: b.token, partyId: tb.partyId, ticket: tb.ticket });
  await wait(() => ra.state.players.size === 2 && rb.state.players.size === 2, "same party");
  assert.equal(ra.roomId, rb.roomId);
  assert.equal((await ask(vc, "raid-enter", { kind: "join", code }, "raid-action")).reason, "party");
  const td = await ticket(vd, "create");
  await leave(vd);
  const rd = await join("raid", { token: d.token, partyId: td.partyId, ticket: td.ticket });
  assert.notEqual(ra.roomId, rd.roomId);
  assert.equal(rd.state.players.size, 1);
  assert.equal(ra.state.hp, RAID.bossHp);

  // Input is a direction only. Repeated input keeps movement alive while approaching.
  ra.send("move", { x: 100, y: 0, position: { x: RAID.bossX, y: RAID.bossY } });
  const start = me(ra).y; await sleep(100);
  assert.equal(me(ra).y, start);
  const timer = setInterval(() => {
    const p = me(ra), dx = ra.state.bossX-p.x, dy = ra.state.bossY-p.y, n = Math.hypot(dx,dy);
    if (n <= 50) { ra.send("move", { x: 0, y: 0 }); ra.send("raid-attack"); ra.send("raid-attack"); }
    else ra.send("move", { x: dx/n, y: dy/n });
  }, 80);
  try { await wait(() => rb.state.hp < RAID.bossHp, "shared hit", 12000); }
  finally { clearInterval(timer); ra.send("move", { x: 0, y: 0 }); }
  await wait(() => rb.state.hp === RAID.bossHp - 10, "shared hit");
  await sleep(100);
  assert.equal(ra.state.hp, RAID.bossHp - 10); // cooldown rejects the duplicate
  assert.equal(rd.state.hp, RAID.bossHp);
  ra.send("raid-dodge");
  await wait(() => rb.state.players.get(ra.sessionId).invulnerable, "dodge immunity");
  await wait(() => !rb.state.players.get(ra.sessionId).invulnerable, "dodge ends");
  const back = await ask(ra, "travel", {}, "travel");
  assert.equal(back.zone, "village");
  await leave(ra);
  const row = store.findByToken(a.token), pos = toWorld(row);
  assert.equal(row.zone, "village");
  assert.ok(Math.hypot(pos.x - RAID_RETURN.x, pos.y - RAID_RETURN.y) < 1e-6);
  const reconnect = await join("village", { token: a.token });
  assert.ok(Math.hypot(me(reconnect).x - RAID_RETURN.x, me(reconnect).y - RAID_RETURN.y) < 1e-6);
  await leave(reconnect); await leave(rb); await leave(rd); await leave(vc); await leave(vf);
});
