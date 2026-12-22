// Real server (createServer) + real SDK clients: village south bridge <-> meadow, on a temp DB, 127.0.0.1 only.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { openCharacterStore } from "../server/db/characters.mjs";
import { FIELD_SPAWN, fieldToStored } from "../shared/field.mjs";
import { toStored } from "../shared/village.mjs";

const PORT = 2572; // not 2567 (dev), 2570 (village test), 2571 (field room test)
const URL_ = `ws://${HOST}:${PORT}`;
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const dbPath = pathJoin(mkdtempSync(pathJoin(base, "travel-")), "travel.sqlite"); // kept, never deleted

let server;
let store; // second connection to the same file: prepares characters, reads results
let raw;
const open = new Set();
let seq = 0;

before(async () => {
  server = createServer({ dbPath });
  await server.listen(PORT, HOST);
  store = openCharacterStore(dbPath);
  raw = store.db;
});

after(async () => {
  for (const r of open) await r.leave().catch(() => {});
  await server.gracefullyShutdown(false);
  store.close();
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

function character(zone, world, name = `T${++seq}`) {
  const ch = store.create(name, 2);
  const s = zone === "field" ? fieldToStored(world) : toStored(world);
  store.savePosition(ch.token, { ...s, facing: 1, zone });
  return store.findByToken(ch.token);
}

async function join(roomName, token) {
  const room = await new Client(URL_).joinOrCreate(roomName, { token });
  open.add(room);
  room.inbox = [];
  for (const type of ["session", "travel", "field-action"]) room.onMessage(type, (msg) => room.inbox.push({ type, msg }));
  await waitFor(() => room.state?.players?.has(room.sessionId), "own player in state");
  return room;
}
async function leave(room) {
  await room.leave();
  open.delete(room);
  await sleep(80);
}
const got = (room, type) => room.inbox.filter((m) => m.type === type).map((m) => m.msg);
async function ask(room, type, payload, reply = type) {
  const n = got(room, reply).length;
  room.send(type, payload);
  await waitFor(() => got(room, reply).length > n, `reply to ${type}`);
  return got(room, reply).at(-1);
}
const me = (room) => room.state.players.get(room.sessionId);
const rejectsWith = (code) => (err) => {
  assert.equal(err?.code, code, `expected ${code}, got ${err?.code} ${err?.message}`);
  return true;
};
const row = (token) => store.findByToken(token);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const BEFORE_EXIT = { x: 640, y: 690 }; // on the bridge, just before the south exit (y >= 704)

test("village -> field: walking onto the exit saves zone=field first, then travel; the old room lets go", async () => {
  const ch = character("village", BEFORE_EXIT);
  const v = await join("village", ch.token);
  const s = await ask(v, "session");
  assert.equal(s.zone, "village");
  assert.equal(s.token, ch.token);

  v.send("move", { x: 0, y: 1 });
  await waitFor(() => got(v, "travel").length === 1, "travel message");
  assert.deepEqual(got(v, "travel")[0], { zone: "field" });
  const dest = fieldToStored(FIELD_SPAWN);
  const db = row(ch.token);
  assert.equal(db.zone, "field");
  assert.ok(near(db.x, dest.x) && near(db.y, dest.y), "stored at the field spawn");

  // frozen: further input is ignored and leaving does not overwrite the field position
  await sleep(200); // let the last state patch arrive
  const y = me(v).y;
  v.send("move", { x: 0, y: -1 });
  await sleep(300);
  assert.ok(Math.abs(me(v).y - y) < 1, "no movement after travel");
  await leave(v);
  const after = row(ch.token);
  assert.equal(after.zone, "field");
  assert.ok(near(after.x, dest.x) && near(after.y, dest.y), "leave did not overwrite");

  // the token is free again: the field accepts it, at the spawn point
  const f = await join("field", ch.token);
  assert.ok(Math.abs(me(f).x - FIELD_SPAWN.x) < 0.01 && Math.abs(me(f).y - FIELD_SPAWN.y) < 0.01);
  assert.equal((await ask(f, "session")).zone, "field");
  await leave(f);
});

test("field -> village: travel at the exit returns to the village, hunt disabled, position kept", async () => {
  const ch = character("field", FIELD_SPAWN);
  const f = await join("field", ch.token);
  await waitFor(() => me(f).exitReady === true, "exitReady");
  const on = await ask(f, "auto", { enabled: true, radius: 40 }, "field-action");
  assert.equal(on.ok, true);
  assert.equal(raw.prepare("SELECT enabled FROM field_hunts WHERE character_id = ?").get(ch.id).enabled, 1);

  await ask(f, "travel");
  assert.deepEqual(got(f, "travel")[0], { zone: "village" });
  const db = row(ch.token);
  const back = toStored({ x: 640, y: 590 });
  assert.equal(db.zone, "village");
  assert.ok(near(db.x, back.x) && near(db.y, back.y));
  assert.equal(raw.prepare("SELECT enabled FROM field_hunts WHERE character_id = ?").get(ch.id).enabled, 0);
  await leave(f);
  assert.equal(row(ch.token).zone, "village", "leaving the field did not write the old position back");

  const v = await join("village", ch.token);
  assert.ok(Math.abs(me(v).x - 640) < 0.5 && Math.abs(me(v).y - 590) < 0.5, "back on the village side of the bridge");
  await leave(v);
});

test("wrong zone and concurrent tokens are refused", async () => {
  const vc = character("village", { x: 640, y: 492 });
  const fc = character("field", { x: 560, y: 240 });
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: vc.token }), rejectsWith(4403));
  await assert.rejects(() => new Client(URL_).joinOrCreate("village", { token: fc.token }), rejectsWith(4403));
  assert.equal(row(vc.token).zone, "village");
  assert.equal(row(fc.token).zone, "field", "refused joins never touch the stored zone");

  const v = await join("village", vc.token);
  await assert.rejects(() => new Client(URL_).joinOrCreate("village", { token: vc.token }), rejectsWith(4409));
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: vc.token }), rejectsWith(4409));
  const f = await join("field", fc.token);
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: fc.token }), rejectsWith(4409));
  await leave(v);
  await leave(f);
});

test("a failed travel save keeps the player in the village and retries", async () => {
  const ch = character("village", BEFORE_EXIT);
  raw.exec("CREATE TRIGGER block_field BEFORE UPDATE ON characters WHEN NEW.zone = 'field' BEGIN SELECT RAISE(ABORT, 'blocked (test)'); END");
  const v = await join("village", ch.token);
  try {
    v.send("move", { x: 0, y: 1 });
    await waitFor(() => me(v).exitReady === true, "reached the exit");
    await sleep(800); // several retry windows
    assert.equal(got(v, "travel").length, 0, "no travel without a saved field zone");
    assert.equal(row(ch.token).zone, "village");
  } finally {
    raw.exec("DROP TRIGGER block_field");
  }
  await waitFor(() => got(v, "travel").length === 1, "travel after the DB recovers", 3000);
  assert.equal(row(ch.token).zone, "field");
  await leave(v);
  assert.equal(row(ch.token).zone, "field");
});

test("field -> village: the recall button works from anywhere, plain travel still needs the exit", async () => {
  const ch = character("field", { x: 600, y: 400 }); // well away from the entrance
  const f = await join("field", ch.token);
  const denied = await ask(f, "travel", undefined, "field-action");
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, "far");
  assert.equal(got(f, "travel").length, 0, "no travel without home");
  await ask(f, "auto", { enabled: true, radius: 40 }, "field-action");
  f.send("travel", { home: true });
  await waitFor(() => got(f, "travel").length === 1, "recall travel message");
  assert.deepEqual(got(f, "travel")[0], { zone: "village" });
  const db = row(ch.token), back = toStored({ x: 640, y: 590 });
  assert.equal(db.zone, "village");
  assert.ok(near(db.x, back.x) && near(db.y, back.y));
  assert.equal(raw.prepare("SELECT enabled FROM field_hunts WHERE character_id = ?").get(ch.id).enabled, 0, "hunting stops on recall");
  await leave(f);
  const v = await join("village", ch.token);
  assert.ok(Math.abs(me(v).x - 640) < 0.5 && Math.abs(me(v).y - 590) < 0.5);
  await leave(v);
});
