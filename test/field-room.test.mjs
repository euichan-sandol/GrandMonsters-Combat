// Real Colyseus server (127.0.0.1, own port, in-memory DB) + real SDK clients against the meadow room.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client } from "@colyseus/sdk";
import { openCharacterStore } from "../server/db/characters.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { createFieldHunts } from "../server/db/field-hunts.mjs";
import { VillageHub, createVillageRoom } from "../server/rooms/VillageRoom.mjs";
import { createRemount } from "../server/rules/remount.mjs";
import { createRaidSkills } from "../server/rules/raid-skills.mjs";
import { createFieldRoom } from "../server/rooms/FieldRoom.mjs";
import { fieldToStored, fieldFromStored, FIELD_SPAWN } from "../shared/field.mjs";
import { toStored } from "../shared/village.mjs";

const HOST = "127.0.0.1";
const PORT = 2571; // not the dev port (2567) nor the village test port (2570)
const URL_ = `ws://${HOST}:${PORT}`;

const store = openCharacterStore(":memory:");
const rewards = createRewards(store.db);
const equipment = createEquipment(store.db);
const hunts = createFieldHunts(store.db);
const hub = new VillageHub(store);
hub.remount = createRemount(store.db);
let server;
const open = new Set();
let seq = 0;

const GHOST = { x: 560, y: 230 }; // an offline owner's drop, open space
const FAR = { x: 560, y: 240 }; // not at the exit
const EXIT = { x: FIELD_SPAWN.x, y: FIELD_SPAWN.y };

// A character already standing in the field (the village travel wiring is the next card).
function fieldChar(pos = FAR, name = `F${++seq}`) {
  const ch = store.create(name, 3);
  store.savePosition(ch.token, { ...fieldToStored(pos), facing: 1, zone: "field" });
  return store.findByToken(ch.token);
}

before(async () => {
  // planted before the first room exists: restored once at creation, visible to everyone
  rewards.recordKill({ killId: "ghost-drop", characterId: "ghost-id", name: "Ghost", ...fieldToStored(GHOST) });
  server = new Server({ transport: new WebSocketTransport(), greet: false, auth: false });
  server.define("village", createVillageRoom(hub));
  server.define("field", createFieldRoom(hub, { rewards, equipment, hunts, raidSkills: createRaidSkills(store.db) }));
  await server.listen(PORT, HOST);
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

// Collects every personal message type so we can check who received what.
async function join(token, extra = {}) {
  const room = await new Client(URL_).joinOrCreate("field", { token, ...extra });
  open.add(room);
  room.inbox = [];
  for (const type of ["session", "field-info", "field-action", "travel", "field-event"]) {
    room.onMessage(type, (msg) => room.inbox.push({ type, msg }));
  }
  await waitFor(() => room.state?.players?.has(room.sessionId), "own player in state");
  return room;
}
async function leave(room) {
  await room.leave();
  open.delete(room);
  await sleep(50);
}
const got = (room, type) => room.inbox.filter((m) => m.type === type).map((m) => m.msg);
async function ask(room, type, payload, label = type, reply = type) {
  const n = got(room, reply).length;
  room.send(type, payload);
  await waitFor(() => got(room, reply).length > n, label);
  return got(room, reply).at(-1);
}
const me = (room) => room.state.players.get(room.sessionId);
const rejectsWith = (code) => (err) => {
  assert.equal(err?.code, code, `expected ${code}, got ${err?.code} ${err?.message}`);
  return true;
};

test("auth: only a valid token of a field character; no creation, no coordinates, no duplicates", async () => {
  const village = store.create("Villager", 1); // zone=village
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: village.token }), rejectsWith(4403));
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: "nope" }), rejectsWith(4401));
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { nickname: "New", species: 2 }), rejectsWith(4400));
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", {}), rejectsWith(4400));

  const ch = fieldChar({ x: 600, y: 300 });
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: ch.token, x: 730, y: 18 }), rejectsWith(4400));
  assert.equal(hub.size, 0, "refused joins leave no reservation");

  const a = await join(ch.token);
  const pa = me(a);
  assert.ok(Math.abs(pa.x - 600) < 0.01 && Math.abs(pa.y - 300) < 0.01, "DB position restored in field coordinates");
  assert.equal(pa.id, ch.id);
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: ch.token }), rejectsWith(4409));
  await leave(a);
  assert.equal(hub.size, 0, "reservation released on leave");
});

test("privacy: session/info/actions only to the asker, no tokens in state, ghost drop seen but not takeable", async () => {
  const ca = fieldChar(GHOST);
  const cb = fieldChar({ x: 600, y: 260 });
  const a = await join(ca.token);
  const b = await join(cb.token);
  await waitFor(() => a.state.players.size === 2 && b.state.players.size === 2, "both see 2");

  const sa = await ask(a, "session");
  assert.deepEqual(sa, { token: ca.token, id: ca.id, name: ca.name, species: 3, zone: "field" });
  const info = await ask(a, "field-info");
  assert.deepEqual(Object.keys(info).sort(), ["combat", "economy", "equipment", "inventory", "progress", "skill"]);
  assert.deepEqual(info.equipment, equipment.state(ca.id));
  assert.deepEqual(info.skill, { awakened: false, name: "회전 베기", remainingMs: 0 });

  // the ghost drop (owner offline) is in both views; nobody else may take it
  await waitFor(() => a.state.drops.has("ghost-drop") && b.state.drops.has("ghost-drop"), "ghost drop visible");
  assert.equal(a.state.drops.get("ghost-drop").ownerId, "ghost-id");
  const r = await ask(a, "pickup", { id: "ghost-drop" }, "pickup reply", "field-action");
  assert.deepEqual(r, { action: "pickup", id: "ghost-drop", ok: false, reason: "owner" });
  await sleep(300);
  assert.ok(a.state.drops.has("ghost-drop"), "still there");
  assert.equal(rewards.drops().filter((d) => d.id === "ghost-drop").length, 1);

  await sleep(100);
  assert.equal(got(b, "session").length + got(b, "field-info").length + got(b, "field-action").length, 0, "nothing personal leaked to B");
  for (const room of [a, b]) {
    const json = JSON.stringify(room.state.toJSON());
    assert.ok(!json.includes(ca.token) && !json.includes(cb.token), "no token in state");
    assert.equal(room.state.monsters.size, 5);
  }
  for (const e of got(a, "field-event")) assert.ok(!JSON.stringify(e).includes(ca.token));
  await leave(a);
  await leave(b);
});

test("ten players at most across the hub", async () => {
  const rooms = [];
  for (let i = 0; i < 10; i++) rooms.push(await join(fieldChar({ x: 520 + i * 10, y: 240 }).token));
  await assert.rejects(() => new Client(URL_).joinOrCreate("field", { token: fieldChar().token }), rejectsWith(4429));
  for (const r of rooms) await leave(r);
  assert.equal(hub.size, 0);
});

test("auto: stop is immediate and saved; settings and position survive a reconnect; moves are saved", async () => {
  const ch = fieldChar({ x: 720, y: 76 }); // next to monster spawn 0
  let a = await join(ch.token);
  const on = await ask(a, "auto", { enabled: true, radius: 70 }, "auto on", "field-action");
  assert.equal(on.ok, true);
  assert.equal(on.saved, true);
  assert.deepEqual(hunts.get(ch.id), { enabled: true, centerX: 720, centerY: 76, radius: 70 });
  await waitFor(() => got(a, "field-event").some((e) => e.type === "hit" && e.actorId === ch.id), "auto attacks");

  const bad = await ask(a, "auto", { enabled: "yes" }, "bad auto", "field-action");
  assert.equal(bad.ok, false);
  const off = await ask(a, "auto", { enabled: false }, "auto off", "field-action");
  assert.equal(off.ok, true);
  assert.equal(hunts.get(ch.id).enabled, false);
  const hits = got(a, "field-event").filter((e) => e.type === "hit" && e.actorId === ch.id).length;
  await waitFor(() => me(a).auto === false && me(a).phase === "idle", "stopped in state");
  await sleep(500);
  assert.equal(got(a, "field-event").filter((e) => e.type === "hit" && e.actorId === ch.id).length, hits, "no attack after stop");

  // move: the position is saved while moving (every 250ms) and on leave
  a.send("move", { x: 0, y: 1 });
  await sleep(450);
  const mid = store.findByToken(ch.token);
  assert.equal(mid.zone, "field");
  assert.ok(fieldFromStored(mid).y > 80, `saved while moving: y=${fieldFromStored(mid).y}`);
  a.send("move", { x: 0, y: 0 });
  await sleep(100);
  const last = { x: me(a).x, y: me(a).y };
  await leave(a);
  const saved = fieldFromStored(store.findByToken(ch.token));
  assert.ok(Math.abs(saved.x - last.x) < 0.05 && Math.abs(saved.y - last.y) < 0.05, "saved on leave");

  a = await join(ch.token);
  assert.equal(me(a).auto, false, "a stopped hunt stays stopped");
  assert.ok(Math.abs(me(a).x - saved.x) < 0.05 && Math.abs(me(a).y - saved.y) < 0.05);
  const again = await ask(a, "auto", { enabled: true, radius: 90 }, "auto on again", "field-action");
  const c = { x: again.centerX, y: again.centerY }; // re-centred where this new hunt started
  assert.ok(Math.abs(c.x - saved.x) < 0.05 && Math.abs(c.y - saved.y) < 0.05);
  await leave(a);
  a = await join(ch.token);
  await waitFor(() => me(a).auto === true, "auto restored");
  assert.ok(Math.abs(me(a).centerX - c.x) < 1e-3 && Math.abs(me(a).centerY - c.y) < 1e-3, "centre restored (float wire precision)");
  assert.equal(me(a).radius, 90);
  await ask(a, "auto", { enabled: false }, "auto off", "field-action");
  await leave(a);
});

test("equipment: validated by the rules, result and info only to the owner", async () => {
  const ch = fieldChar();
  const a = await join(ch.token);
  const ok = await ask(a, "equip", { slot: "mainhand", itemId: "training-weapon" }, "equip", "field-action");
  assert.deepEqual(ok, { action: "equip", slot: "mainhand", ok: true });
  await waitFor(() => got(a, "field-info").some((i) => i.equipment.attackBonus === 2), "info after equip");
  assert.equal(equipment.attackBonus(ch.id), 2);

  const wrong = await ask(a, "equip", { slot: "head", itemId: "training-weapon" }, "mismatch", "field-action");
  assert.equal(wrong.ok, false);
  const junk = await ask(a, "equip", { slot: 3, itemId: null }, "junk", "field-action");
  assert.equal(junk.ok, false);
  const un = await ask(a, "unequip", { slot: "mainhand" }, "unequip", "field-action");
  assert.equal(un.ok, true);
  assert.equal(equipment.attackBonus(ch.id), 0);
  await leave(a);
});

test("travel: only at the exit; DB zone/position/hunt committed together, then frozen; not overwritten on leave", async () => {
  const far = fieldChar(FAR);
  const f = await join(far.token);
  const no = await ask(f, "travel", undefined, "far travel", "field-action");
  assert.deepEqual(no, { action: "travel", ok: false, reason: "far" });
  assert.equal(got(f, "travel").length, 0);
  assert.equal(store.findByToken(far.token).zone, "field");
  await leave(f);

  const ch = fieldChar(EXIT);
  const a = await join(ch.token);
  await waitFor(() => me(a).exitReady === true, "exitReady");
  await ask(a, "auto", { enabled: true, radius: 40 }, "auto on", "field-action");
  assert.equal(hunts.get(ch.id).enabled, true);

  const t = await ask(a, "travel", undefined, "travel");
  assert.deepEqual(t, { zone: "village" });
  const db = store.findByToken(ch.token);
  const back = toStored({ x: 640, y: 590 });
  assert.equal(db.zone, "village");
  assert.ok(Math.abs(db.x - back.x) < 1e-9 && Math.abs(db.y - back.y) < 1e-9);
  assert.equal(hunts.get(ch.id).enabled, false);

  // frozen: input is ignored and leaving does not write the old field position back
  a.send("move", { x: 0, y: 1 });
  await sleep(400);
  assert.ok(Math.abs(me(a).y - EXIT.y) < 1, "no movement after travel");
  await leave(a);
  const after = store.findByToken(ch.token);
  assert.equal(after.zone, "village");
  assert.ok(Math.abs(after.x - back.x) < 1e-9 && Math.abs(after.y - back.y) < 1e-9);
  assert.equal(hub.size, 0);

  // the village now accepts this token
  const v = await new Client(URL_).joinOrCreate("village", { token: ch.token });
  open.add(v);
  await waitFor(() => v.state?.players?.has(v.sessionId), "in village");
  await leave(v);
});

test("travel: a failed save rolls everything back and the player stays", async () => {
  const ch = fieldChar(EXIT);
  const a = await join(ch.token);
  await ask(a, "auto", { enabled: true, radius: 50 }, "auto on", "field-action");
  const real = store.savePosition;
  store.savePosition = () => { throw new Error("disk full (test)"); };
  let res;
  try {
    res = await ask(a, "travel", undefined, "travel refused", "field-action");
  } finally {
    store.savePosition = real;
  }
  assert.deepEqual(res, { action: "travel", ok: false, reason: "save" });
  assert.equal(got(a, "travel").length, 0);
  assert.equal(hunts.get(ch.id).enabled, true, "hunt change rolled back");
  assert.equal(store.findByToken(ch.token).zone, "field");
  assert.equal(store.db.isTransaction, false, "no transaction left open");

  // still live: the next travel works
  const t = await ask(a, "travel", undefined, "travel ok");
  assert.deepEqual(t, { zone: "village" });
  assert.equal(store.findByToken(ch.token).zone, "village");
  await leave(a);
});
