// Real server + real SDK clients against the village room.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { SPAWN, toStored, isWalkable } from "../shared/village.mjs";

const TEST_PORT = 2570; // not the dev port (2567)
const URL_ = `ws://${HOST}:${TEST_PORT}`;
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const dbPath = pathJoin(mkdtempSync(pathJoin(base, "room-")), "village.sqlite"); // kept, never deleted

let server;
const open = [];

before(async () => {
  server = createServer({ dbPath });
  await server.listen(TEST_PORT, HOST);
});

after(async () => {
  for (const r of open) await r.leave().catch(() => {});
  await server.gracefullyShutdown(false);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, label, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await sleep(20);
  }
  assert.fail(`timeout waiting for: ${label}`);
}

async function join(options) {
  const room = await new Client(URL_).joinOrCreate("village", options);
  open.push(room);
  await waitFor(() => room.state?.players?.has(room.sessionId), "own player in state");
  return room;
}

async function leave(room) {
  await room.leave();
  open.splice(open.indexOf(room), 1);
}

function getSession(room) {
  return new Promise((resolve) => {
    room.onMessage("session", resolve);
    room.send("session");
  });
}

const me = (room) => room.state.players.get(room.sessionId);

test("names, species and tokens: token only goes to its owner", async () => {
  const a = await join({ nickname: "Alice", species: 2 });
  const b = await join({ nickname: "Bob", species: 5 });
  await waitFor(() => a.state.players.size === 2 && b.state.players.size === 2, "both see 2");

  const seenByA = a.state.players.get(b.sessionId);
  assert.equal(seenByA.name, "Bob");
  assert.equal(seenByA.species, 5);
  assert.equal(b.state.players.get(a.sessionId).name, "Alice");
  assert.equal(me(a).x, SPAWN.x);
  assert.equal(me(a).y, SPAWN.y);

  const sa = await getSession(a);
  const sb = await getSession(b);
  assert.ok(sa.token && sb.token && sa.token !== sb.token);
  assert.equal(sa.name, "Alice");
  for (const room of [a, b]) {
    const json = JSON.stringify(room.state.toJSON());
    assert.ok(!json.includes(sa.token) && !json.includes(sb.token), "no token in synced state");
  }
  await leave(a);
  await leave(b);
});

test("server moves players: propagation, clamping, collision, ignored client coordinates", async () => {
  const a = await join({ nickname: "Runner", species: 1 });
  const b = await join({ nickname: "Watcher", species: 3 });
  await waitFor(() => b.state.players.size === 2, "B sees A");
  const seen = () => b.state.players.get(a.sessionId);

  // garbage input is ignored
  for (const bad of [{ x: 5, y: 0 }, { x: NaN, y: 0 }, { x: "1", y: 0 }, null, 7, { x: 0, y: -2 }, { px: 9999, py: 9999 }]) {
    a.send("move", bad);
  }
  a.send("move", { x: 1, y: 0, px: 5000, speed: 99999 }); // extra fields never used
  await sleep(600);
  a.send("move", { x: 0, y: 0 });
  await waitFor(() => seen().moving === false, "A stopped");
  const dx = seen().x - SPAWN.x;
  assert.ok(dx > 40 && dx < 130, `moved ~140px/s for ~0.6s, got ${dx}`);
  assert.equal(seen().y, SPAWN.y);
  assert.equal(seen().facing, 1);
  assert.ok(Math.abs(me(a).x - seen().x) < 0.001, "same position on both clients");

  // diagonal is normalized: ~140px/s total, not 198
  const x0 = seen().x, y0 = seen().y;
  a.send("move", { x: 1, y: 1 });
  await sleep(500);
  a.send("move", { x: 0, y: 0 });
  await waitFor(() => seen().moving === false, "A stopped (diagonal)");
  const dist = Math.hypot(seen().x - x0, seen().y - y0);
  assert.ok(dist > 30 && dist < 95, `diagonal distance ${dist}`);

  // walk up into the well: blocked at 374 (well bottom 368 + foot radius 6)
  a.send("move", { x: 0, y: -1 });
  await sleep(500);
  a.send("move", { x: -1, y: 0 });
  await sleep(1500);
  a.send("move", { x: 0, y: 0 });
  await waitFor(() => seen().moving === false, "A stopped (collision)");
  assert.ok(seen().x >= 6 && seen().x <= 1274 && seen().y >= 6 && seen().y <= 714);

  // keep pushing south: the tree line is blocked everywhere but the gate road
  b.send("move", { x: -1, y: 0 });
  await sleep(1800);
  b.send("move", { x: 0, y: 1 });
  await sleep(2500);
  b.send("move", { x: 0, y: 0 });
  await waitFor(() => me(b).moving === false, "B stopped at the tree line");
  assert.ok(me(b).y <= 609.0001, `B stopped north of the tree line, y=${me(b).y}`);
  assert.ok(me(b).x >= 6);

  await leave(a);
  await leave(b);
});

test("walls stop movement exactly (well)", async () => {
  const a = await join({ nickname: "Wallhit", species: 0 });
  a.send("move", { x: 0, y: -1 }); // x=640 is under the well (x 622..658)
  await sleep(1300);
  a.send("move", { x: 0, y: 0 });
  await waitFor(() => me(a).moving === false, "stopped");
  assert.ok(me(a).y >= 373.99 && me(a).y <= 377.1, `blocked under the well, y=${me(a).y}`);
  await leave(a);
});

test("invalid joins are rejected", async () => {
  for (const options of [
    { nickname: "x", species: 1 },
    { nickname: "bad name!", species: 1 },
    { nickname: "Okname", species: 10 },
    { nickname: "Okname", species: 1.5 },
    { nickname: "Okname" },
    { token: "does-not-exist" },
    {},
  ]) {
    await assert.rejects(() => new Client(URL_).joinOrCreate("village", options), undefined, JSON.stringify(options));
  }
  const first = await join({ nickname: "Taken", species: 4 });
  await assert.rejects(() => new Client(URL_).joinOrCreate("village", { nickname: "Taken", species: 4 }));
  await leave(first);
});

test("one connection per token, and 10 players maximum across rooms", async () => {
  const a = await join({ nickname: "Dupe", species: 0 });
  const { token } = await getSession(a);
  await assert.rejects(() => new Client(URL_).joinOrCreate("village", { token }), undefined, "token already online");

  const rooms = [a];
  for (let i = 1; i < 10; i++) rooms.push(await join({ nickname: `Crowd${i}`, species: i % 10 }));

  // all 10 new characters start on walkable ground, at least 56px apart
  await waitFor(() => a.state.players.size === 10, "all 10 visible");
  const spots = [];
  a.state.players.forEach((p) => spots.push({ x: p.x, y: p.y }));
  assert.equal(spots.length, 10);
  for (const s of spots) assert.ok(isWalkable(s.x, s.y), `start spot walkable: ${s.x},${s.y}`);
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      const d = Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y);
      assert.ok(d >= 56, `players ${i} and ${j} start ${d}px apart`);
    }
  }
  await assert.rejects(() => new Client(URL_).joinOrCreate("village", { nickname: "Eleventh", species: 1 }), undefined, "11th rejected");

  const extra = rooms.pop();
  await leave(extra);
  await waitFor(() => a.state.players.size <= 10, "state settles");
  const again = await join({ nickname: "Eleventh", species: 1 }); // a slot freed up
  rooms.push(again);
  for (const r of rooms) await leave(r);
});

test("reconnect with the token restores the saved position (also from the DB file and after a restart)", async () => {
  const a = await join({ nickname: "Returner", species: 7 });
  const { token } = await getSession(a);
  a.send("move", { x: 1, y: 0 });

  // saved while moving (<=250ms interval): a separate read-only connection sees it
  const reader = new DatabaseSync(dbPath, { readOnly: true });
  const stored = () => reader.prepare("SELECT x,y,facing FROM characters WHERE token = ?").get(token);
  const spawnPct = toStored(SPAWN);
  await waitFor(() => stored().x > spawnPct.x + 0.5, "periodic save while moving");
  await sleep(300);
  a.send("move", { x: 0, y: 0 });
  await waitFor(() => me(a).moving === false, "stopped");
  const finalX = me(a).x;
  const finalY = me(a).y;
  await sleep(200);
  assert.ok(Math.abs(stored().x - toStored({ x: finalX, y: finalY }).x) < 1e-3, `stop saved immediately (db ${stored().x} vs state ${toStored({ x: finalX, y: finalY }).x})`);
  assert.equal(stored().facing, 1);
  reader.close();

  const watcher = await join({ nickname: "Observer", species: 0 });
  await leave(a);
  await waitFor(() => watcher.state.players.size === 1, "A gone from state");

  const back = await join({ token });
  assert.equal(me(back).name, "Returner");
  assert.equal(me(back).species, 7);
  assert.ok(Math.abs(me(back).x - finalX) < 0.01 && Math.abs(me(back).y - finalY) < 0.01, "position restored");
  await leave(back);
  await leave(watcher);

  // server restart on the same DB file
  for (const r of open.splice(0)) await r.leave().catch(() => {});
  await server.gracefullyShutdown(false);
  server = createServer({ dbPath });
  await server.listen(TEST_PORT, HOST);
  const again = await join({ token });
  assert.equal(me(again).name, "Returner");
  assert.ok(Math.abs(me(again).x - finalX) < 0.01, "position survived a restart");
  await leave(again);
});

test("new characters get free spots; other zones are refused and left untouched; blocked spots are preserved", async () => {
  const a = await join({ nickname: "SpotA", species: 0 });
  const b = await join({ nickname: "SpotB", species: 0 });
  assert.equal(me(a).x, SPAWN.x);
  assert.ok(Math.hypot(me(b).x - me(a).x, me(b).y - me(a).y) >= 56, "B is placed at least 56px away from A");
  const { token: tokB } = await getSession(b);
  const db = new DatabaseSync(dbPath);
  try {
    const row = db.prepare("SELECT x,y FROM characters WHERE token = ?").get(tokB);
    assert.ok(Math.abs(row.x - toStored({ x: me(b).x, y: me(b).y }).x) < 1e-9, "new spot saved as percent");

    // character stored in another zone: join refused, row not overwritten
    const { token: tokA } = await getSession(a);
    await leave(a);
    await sleep(150);
    db.prepare("UPDATE characters SET zone='forest', x=12.3, y=45.6, facing=-1 WHERE token = ?").run(tokA);
    await assert.rejects(() => new Client(URL_).joinOrCreate("village", { token: tokA }), undefined, "non-village zone refused");
    assert.deepEqual({ ...db.prepare("SELECT x,y,facing,zone FROM characters WHERE token = ?").get(tokA) }, {
      x: 12.3, y: 45.6, facing: -1, zone: "forest",
    });

    // stored position now inside the hall: shown at SPAWN, but not rewritten if the player never moves
    db.prepare("UPDATE characters SET zone='village', x=50, y=25 WHERE token = ?").run(tokA);
    const back = await join({ token: tokA });
    assert.equal(me(back).x, SPAWN.x);
    await leave(back);
    await sleep(150);
    assert.deepEqual({ ...db.prepare("SELECT x,y FROM characters WHERE token = ?").get(tokA) }, { x: 50, y: 25 });
  } finally {
    db.close();
  }
  await leave(b);
});
