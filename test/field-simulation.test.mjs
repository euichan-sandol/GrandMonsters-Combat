import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { FieldSimulation, SPEED } from "../server/field-simulation.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { FIELD_SPAWN, MOB_SPAWNS, fieldToStored, fieldFromStored } from "../shared/field.mjs";

// Fake clock: every event is stamped with the simulated time at which it was emitted.
function setup(before, skills = null) {
  const db = new DatabaseSync(":memory:");
  const rewards = createRewards(db);
  const equipment = createEquipment(db);
  before?.({ db, rewards, equipment }); // e.g. drops already in the DB before the room starts
  const clock = { now: 1000 };
  const log = [];
  let n = 0;
  const sim = new FieldSimulation({
    rewards, equipment, skills, makeId: () => `m${++n}`, mobAi: false,
    emit: (type, payload) => log.push({ type, p: payload, at: clock.now }),
  });
  return { db, rewards, equipment, clock, log, sim };
}
function run(env, ms, step = 10) {
  const end = env.clock.now + ms;
  while (env.clock.now < end) {
    env.clock.now += step;
    env.sim.tick(env.clock.now, step);
  }
}
const of = (env, type) => env.log.filter((e) => e.type === type);
const M0 = MOB_SPAWNS[0]; // (700,76): monster m1
const NEAR = { x: 720, y: 76 }; // 20px from m1 => attacks immediately

test("attack timeline: windup 80ms -> hit once -> 50ms strike + 120ms recover; 3 hits kill; XP and drop once", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "Hero", ...NEAR, auto: true });
  run(env, 1000);

  const windups = of(env, "windup");
  const hits = of(env, "hit");
  assert.deepEqual(windups.map((e) => e.at).slice(0, 3), [1010, 1260, 1510]);
  assert.deepEqual(hits.map((e) => e.at), [1090, 1340, 1590]);
  for (const [i, h] of hits.entries()) {
    assert.equal(h.at - windups[i].at, 80, "the hit lands exactly 80ms after the windup starts");
    assert.equal(h.p.damage, 10, "level 1 attack, no gear");
    assert.equal(h.p.targetId, "m1");
    assert.equal(h.p.actorId, "c1");
  }
  assert.deepEqual(hits.map((h) => h.p.hp), [20, 10, 0]);
  assert.equal(windups[1].at - hits[0].at, 170, "50ms strike + 120ms recover");

  assert.equal(of(env, "death").length, 1);
  assert.equal(of(env, "death")[0].at, 1590);
  assert.equal(of(env, "drop").length, 1);
  assert.equal(env.rewards.progress("c1").xp, 12);

  // the drop is collected automatically 250ms after the kill (1590 + 250)
  const pick = of(env, "pickup");
  assert.equal(pick.length, 1);
  assert.equal(pick[0].at, 1840);
  assert.equal(env.rewards.progress("c1").shards, 1);
  assert.equal(env.sim.drops.size, 0);
  assert.equal(env.rewards.drops().length, 0);
});

test("no hit before the windup ends, and a hit only on the strike", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "Hero", ...NEAR, auto: true });
  run(env, 80); // 1010 windup .. 1080
  assert.equal(of(env, "hit").length, 0);
  assert.equal(env.sim.players.get("s1").phase, "windup");
  run(env, 10); // 1090
  assert.equal(of(env, "hit").length, 1);
  assert.equal(env.sim.players.get("s1").phase, "strike");
  run(env, 60); // 1150: past the strike
  assert.equal(env.sim.players.get("s1").phase, "recover");
  assert.equal(of(env, "hit").length, 1);
});

test("two players on the same monster: one kill, one XP award, one drop", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", x: 720, y: 76, auto: true });
  env.sim.addPlayer("s2", { id: "c2", name: "B", x: 680, y: 76, auto: true });
  run(env, 500);
  assert.equal(of(env, "death").length, 1);
  assert.equal(of(env, "drop").length, 1);
  assert.equal(of(env, "hit").length, 3, "the second killer's blow on a dying monster does nothing");
  assert.equal(env.rewards.progress("c1").xp + env.rewards.progress("c2").xp, 12);
  assert.equal(env.rewards.progress("c1").xp, 12, "the player who lands the killing blow owns the reward");
  assert.equal(env.rewards.drops().length + of(env, "pickup").length, 1);
});

test("both strike the last HP in the same tick: only one hit, one death", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", x: 720, y: 76, auto: true });
  env.sim.addPlayer("s2", { id: "c2", name: "B", x: 680, y: 76, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 200);
  assert.equal(of(env, "hit").length, 1);
  assert.equal(of(env, "death").length, 1);
  assert.equal(env.rewards.progress("c1").xp + env.rewards.progress("c2").xp, 12);
  assert.equal(env.sim.players.get("s2").phase === "idle" || env.sim.players.get("s2").targetId === null, true);
  // recordKill with the same kill id again must not award twice
  assert.deepEqual(env.rewards.recordKill({ killId: "m1", characterId: "c2", name: "B", x: 1, y: 1 }), { awarded: false });
});

test("pickup: others are refused, distance is checked, single use", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.addPlayer("s2", { id: "c2", name: "B", x: 500, y: 400 });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 100); // kill at 1090, before the auto-collect time
  const dropId = [...env.sim.drops.keys()][0];
  assert.equal(dropId, "m1");

  assert.deepEqual(env.sim.pickup("s2", dropId), { ok: false, reason: "owner" });
  assert.ok(env.sim.drops.has(dropId));
  assert.equal(env.rewards.drops().length, 1);

  const owner = env.sim.players.get("s1");
  owner.x = 500; // far away
  assert.deepEqual(env.sim.pickup("s1", dropId), { ok: false, reason: "far" });
  owner.x = 720;
  assert.deepEqual(env.sim.pickup("s1", dropId), { ok: true });
  assert.equal(env.rewards.progress("c1").shards, 1);
  assert.deepEqual(env.sim.pickup("s1", dropId), { ok: false, reason: "missing" });
  assert.equal(env.rewards.progress("c1").shards, 1);
  assert.deepEqual(env.sim.pickup("nobody", dropId), { ok: false, reason: "player" });
  assert.equal(of(env, "pickup").length, 1);
});

test("damage = level attack + equipment bonus", () => {
  const env = setup();
  for (let i = 0; i < 9; i++) env.rewards.recordKill({ killId: `pre${i}`, characterId: "c1", name: "A", x: 5, y: 5 }); // 108 xp => level 2
  assert.equal(env.rewards.progress("c1").level, 2);
  assert.deepEqual(env.equipment.equip("c1", "mainhand", "training-weapon"), { ok: true }); // +2
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env, 100);
  const hit = of(env, "hit")[0];
  assert.equal(hit.p.damage, 13, "level 2 attack 11 + weapon 2");
  assert.equal(env.sim.monsters.get("m1").hp, 17);

  const env2 = setup(); // same level, no gear
  for (let i = 0; i < 9; i++) env2.rewards.recordKill({ killId: `pre${i}`, characterId: "c2", name: "B", x: 5, y: 5 });
  env2.sim.addPlayer("s1", { id: "c2", name: "B", ...NEAR, auto: true });
  run(env2, 100);
  assert.equal(of(env2, "hit")[0].p.damage, 11);
});

test("level event fires when a kill raises the level", () => {
  const env = setup();
  for (let i = 0; i < 8; i++) env.rewards.recordKill({ killId: `pre${i}`, characterId: "c1", name: "A", x: 5, y: 5 }); // 96 xp
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 150);
  const lv = of(env, "level");
  assert.equal(lv.length, 1);
  assert.equal(lv[0].p.level, 2);
  assert.equal(lv[0].p.actorId, "c1");
  assert.equal(env.rewards.progress("c1").level, 2);
});

test("stopping auto cancels an attack in progress (windup and recover)", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env, 30); // inside the windup
  assert.equal(env.sim.players.get("s1").phase, "windup");
  assert.equal(env.sim.setAuto("s1", false), true);
  assert.equal(env.sim.players.get("s1").phase, "idle");
  run(env, 600);
  assert.equal(of(env, "hit").length, 0);
  assert.equal(env.sim.monsters.get("m1").hp, 30);

  const env2 = setup();
  env2.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env2, 100); // first hit at 1090, now in strike/recover
  assert.equal(of(env2, "hit").length, 1);
  env2.sim.setAuto("s1", false);
  run(env2, 600);
  assert.equal(of(env2, "hit").length, 1, "no second attack after stopping");
  assert.equal(of(env2, "windup").length, 1);
});

test("manual input pauses auto and cancels the attack; auto resumes 600ms after release", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env, 30);
  assert.equal(env.sim.players.get("s1").phase, "windup");
  assert.equal(env.sim.setDirection("s1", -1, 0, env.clock.now), true);
  const p = env.sim.players.get("s1");
  assert.equal(p.paused, true);
  assert.equal(p.phase, "idle");
  run(env, 200);
  assert.ok(p.x < 720 - 25 && p.moving, `moved west manually, x=${p.x}`);
  assert.equal(of(env, "hit").length, 0);

  env.sim.setDirection("s1", 0, 0, env.clock.now);
  const released = env.clock.now;
  run(env, 590);
  assert.equal(p.paused, true, "still paused before 600ms");
  assert.equal(of(env, "windup").length, 1, "no new attack yet");
  run(env, 20);
  assert.equal(p.paused, false);
  const w = of(env, "windup");
  assert.equal(w.length, 2);
  assert.ok(w[1].at >= released + 600 && w[1].at <= released + 610, `resumed at ${w[1].at - released}ms`);
});

test("manual movement: 140px/s, delta capped at 100ms, validated and normalized", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", x: 560, y: 230 });
  assert.equal(env.sim.setDirection("s1", NaN, 0), false);
  assert.equal(env.sim.setDirection("s1", 2, 0), false);
  assert.equal(env.sim.setDirection("s1", "1", 0), false);
  assert.equal(env.sim.setDirection("nobody", 1, 0), false);
  assert.equal(env.sim.setDirection("s1", 1, 1), true);
  const p = env.sim.players.get("s1");
  assert.ok(Math.abs(p.dirX - Math.SQRT1_2) < 1e-12 && Math.abs(p.dirY - Math.SQRT1_2) < 1e-12);

  env.sim.setDirection("s1", 1, 0);
  run(env, 1000);
  assert.ok(Math.abs(p.x - (560 + SPEED)) < 1.5, `x=${p.x}`);
  assert.equal(p.y, 230);
  assert.equal(p.facing, 1);

  const x0 = p.x;
  env.sim.tick(env.clock.now + 5000, 5000); // a huge delta only counts 100ms
  assert.ok(p.x - x0 <= SPEED * 0.1 + 0.01, `moved ${p.x - x0}`);
  env.sim.tick(env.clock.now + 6000, NaN);
  assert.ok(Number.isFinite(p.x));
});

test("collision: walking into the river stops at the bank", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", x: 400, y: 100 });
  env.sim.setDirection("s1", -1, 0);
  run(env, 4000);
  const p = env.sim.players.get("s1");
  assert.ok(p.x > 90 && p.x < 400, `x=${p.x}`);
  assert.equal(p.moving, false);
});

test("monsters respawn 4000ms after death with a new unique id; dead ones vanish after 300ms", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 100); // death at 1090
  env.sim.setAuto("s1", false);
  assert.equal(env.sim.monsters.get("m1").state, "dying");
  assert.equal(env.sim.monsters.size, 5);
  run(env, 280); // 1380
  assert.equal(env.sim.monsters.has("m1"), true);
  run(env, 20); // 1400 >= 1390
  assert.equal(env.sim.monsters.has("m1"), false);
  assert.equal(env.sim.monsters.size, 4);
  run(env, 3680); // 5080 < 5090
  assert.equal(env.sim.monsters.size, 4);
  run(env, 10); // 5090
  assert.equal(env.sim.monsters.size, 5);
  const fresh = [...env.sim.monsters.values()].find((m) => m.spawnIndex === 0);
  assert.ok(fresh && fresh.id !== "m1" && fresh.hp === 30 && fresh.state === "alive");
  assert.equal(fresh.x, M0.x);
  // the old kill id cannot be reused: the new life has a different id and can be rewarded separately
  assert.equal(env.rewards.progress("c1").xp, 12);
});

test("all unclaimed DB drops are restored once at creation and stay visible to everyone", () => {
  const s = fieldToStored(M0);
  const env = setup(({ rewards }) => {
    rewards.recordKill({ killId: "old1", characterId: "c9", name: "Old", x: s.x, y: s.y });
    rewards.recordKill({ killId: "other", characterId: "c8", name: "Other", x: s.x, y: s.y });
  });
  assert.deepEqual([...env.sim.drops.keys()].sort(), ["old1", "other"], "restored before anyone joins");
  const w = fieldFromStored(s);
  assert.ok(Math.abs(env.sim.drops.get("old1").x - w.x) < 1e-9 && Math.abs(env.sim.drops.get("old1").y - w.y) < 1e-9);
  assert.equal(of(env, "drop").length, 0, "restoring is silent: clients read drops from the room state");

  // another player standing on the drops can never take them
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR });
  assert.deepEqual(env.sim.pickup("s1", "old1"), { ok: false, reason: "owner" });
  run(env, 300);
  assert.equal(env.sim.drops.size, 2);

  // the owner logs in far away, then leaves: the drop stays visible
  env.sim.addPlayer("s9", { id: "c9", name: "Old", x: 500, y: 400 });
  assert.deepEqual(env.sim.pickup("s9", "old1"), { ok: false, reason: "far" });
  assert.equal(env.sim.removePlayer("s9"), true);
  assert.ok(env.sim.drops.has("old1"), "an offline owner's drop is still shown to others");
  assert.deepEqual(env.sim.pickup("s1", "old1"), { ok: false, reason: "owner" });
  assert.equal(env.rewards.drops().length, 2, "the DB keeps the drops");

  // back online on top of it: not collected with auto off, collected once auto is on
  env.sim.addPlayer("s9", { id: "c9", name: "Old", x: M0.x + 40, y: M0.y });
  run(env, 300);
  assert.ok(env.sim.drops.has("old1"), "auto off: not collected");
  env.sim.setAuto("s9", true, 30);
  run(env, 20);
  assert.ok(!env.sim.drops.has("old1"));
  assert.equal(env.rewards.progress("c9").shards, 1);
  assert.ok(env.sim.drops.has("other"));

  // an offline player's attack does not continue
  const env2 = setup();
  env2.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env2, 30);
  env2.sim.removePlayer("s1");
  run(env2, 600);
  assert.equal(of(env2, "hit").length, 0);
  assert.equal(env2.sim.monsters.get("m1").hp, 30);
});

test("after stopping auto (or while paused) drops are not auto-collected; manual pickup still works", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 100); // kill at 1090
  assert.ok(env.sim.drops.has("m1"));
  env.sim.setAuto("s1", false);
  run(env, 1000);
  assert.ok(env.sim.drops.has("m1"), "stopped: not collected");
  assert.equal(of(env, "pickup").length, 0);

  env.sim.setAuto("s1", true);
  env.sim.setDirection("s1", 0, -1, env.clock.now); // held input pauses auto
  env.sim.tick(env.clock.now + 10, 0);
  assert.equal(env.sim.players.get("s1").paused, true);
  assert.ok(env.sim.drops.has("m1"), "paused: not collected");

  assert.deepEqual(env.sim.pickup("s1", "m1"), { ok: true }, "manual pickup still works");
  assert.equal(env.rewards.progress("c1").shards, 1);
});

test("setAuto(true) while already on keeps the centre and only changes the radius", () => {
  const env = setup();
  const p = env.sim.addPlayer("s1", { id: "c1", name: "A", x: 560, y: 230 });
  env.sim.setAuto("s1", true, 60);
  assert.deepEqual([p.centerX, p.centerY], [560, 230]);
  p.x = 600;
  p.y = 260;
  env.sim.setAuto("s1", true, 120);
  assert.deepEqual([p.centerX, p.centerY, p.radius], [560, 230, 120]);
  env.sim.setAuto("s1", false);
  env.sim.setAuto("s1", true);
  assert.deepEqual([p.centerX, p.centerY], [600, 260], "a fresh start re-centres");
});

test("auto circle: starts at the current position, radius 30..240, targets only inside the circle", () => {
  const env = setup();
  const a = env.sim.addPlayer("s1", { id: "c1", name: "A", x: 640, y: 100, radius: 5 });
  assert.equal(a.radius, 30);
  assert.equal(env.sim.addPlayer("s2", { id: "c2", name: "B", x: 500, y: 400, radius: 999 }).radius, 240);
  assert.equal(env.sim.addPlayer("s3", { id: "c3", name: "C", x: 520, y: 400, radius: NaN }).radius, 60);
  assert.equal(env.sim.addPlayer("s1", { id: "cx", name: "X" }), null, "duplicate sid");
  assert.equal(env.sim.addPlayer("s4", { id: "c1", name: "X" }), null, "duplicate character");
  assert.equal(env.sim.addPlayer("s5", { id: "c5", name: "E", x: 0, y: 0 }).x, FIELD_SPAWN.x, "unwalkable start falls back to the field spawn");

  assert.equal(env.sim.setAuto("s1", true, 60), true);
  assert.equal(a.centerX, 640);
  assert.equal(a.centerY, 100);
  assert.equal(a.radius, 60);
  assert.equal(env.sim.setAuto("s1", true, "big"), false);
  assert.equal(env.sim.setAuto("s1", true, 1000), true);
  assert.equal(a.radius, 240);
  assert.equal(env.sim.setAuto("s1", "yes"), false);

  // m1 is ~64.6px away: outside radius 60, inside radius 70
  env.sim.setAuto("s1", true, 60);
  run(env, 500);
  assert.equal(of(env, "windup").length, 0);
  assert.equal(a.targetId, null);
  assert.equal(a.x, 640);
  env.sim.setAuto("s1", true, 70);
  run(env, 800);
  const w = of(env, "windup")[0];
  assert.ok(w, "walks to the monster and attacks");
  assert.ok(Math.hypot(w.p.x - M0.x, w.p.y - M0.y) <= 24, "attacks from within 24px");
  assert.equal(w.p.targetId, "m1");
});

test("events carry no tokens and a failing listener does not break the simulation", () => {
  const env = setup();
  const sim = new FieldSimulation({
    rewards: env.rewards, equipment: env.equipment, makeId: () => "x" + Math.random(),
    emit: () => { throw new Error("listener bug"); },
  });
  sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  assert.doesNotThrow(() => { for (let t = 1010; t <= 1500; t += 10) sim.tick(t, 10); });
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  run(env, 400);
  for (const e of env.log) assert.ok(!JSON.stringify(e.p).toLowerCase().includes("token"));
});

// ---- reward save failures (N2i) ----
function failKills(env, times) {
  const real = env.rewards.recordKill;
  const state = { calls: 0 };
  env.rewards.recordKill = (arg) => {
    state.calls++;
    if (state.calls <= times) throw new Error("disk full (test)");
    return real.call(env.rewards, arg);
  };
  return state;
}
function quiet(fn) {
  const real = console.error;
  console.error = () => {};
  try { return fn(); } finally { console.error = real; }
}

test("a failed save of the fatal blow changes nothing; the retry pays out exactly once", () => {
  const env = setup();
  const kills = failKills(env, 1);
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10; // the next blow is fatal

  quiet(() => run(env, 100)); // the strike at 1090 hits the failing save: no exception leaves the tick
  const m = env.sim.monsters.get("m1");
  assert.equal(kills.calls, 1);
  assert.equal(m.hp, 10, "hp is not spent");
  assert.equal(m.state, "alive");
  assert.equal(of(env, "hit").length, 0);
  assert.equal(of(env, "death").length, 0);
  assert.equal(of(env, "drop").length, 0);
  assert.equal(env.sim.drops.size, 0);
  assert.equal(env.rewards.progress("c1").xp, 0);
  assert.equal(env.rewards.drops().length, 0);
  assert.equal(env.sim.respawns.length, 0, "no respawn is scheduled for a monster that did not die");

  quiet(() => run(env, 400)); // the next attack: the save works
  assert.equal(kills.calls, 2);
  assert.equal(of(env, "hit").length, 1);
  assert.equal(of(env, "death").length, 1);
  assert.equal(of(env, "drop").length, 1);
  assert.equal(env.rewards.progress("c1").xp, 12, "XP paid once");
  assert.equal(env.rewards.drops().length + of(env, "pickup").length, 1, "one drop in total");
  assert.equal(env.sim.respawns.length, 1, "exactly one respawn is scheduled");
});

test("a normal (non-fatal) blow does not touch the reward save, even when it is failing", () => {
  const env = setup();
  const kills = failKills(env, 99);
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  assert.doesNotThrow(() => quiet(() => run(env, 100)));
  assert.equal(kills.calls, 0);
  assert.equal(of(env, "hit").length, 1);
  assert.equal(env.sim.monsters.get("m1").hp, 20);
});

test("a duplicate kill id pays no second XP but brings back an unclaimed drop", () => {
  const env = setup();
  const s = fieldToStored(M0);
  env.rewards.recordKill({ killId: "m1", characterId: "c1", name: "A", x: s.x, y: s.y }); // saved before, drop still open
  assert.equal(env.rewards.progress("c1").xp, 12);
  assert.equal(env.sim.drops.size, 0, "the sim was built before this save, so the drop is not in memory");
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 100);
  assert.equal(of(env, "death").length, 1);
  assert.equal(env.rewards.progress("c1").xp, 12, "no second XP");
  assert.ok(env.sim.drops.has("m1"), "the open drop is visible again");
  assert.equal(of(env, "level").length, 0);
});

test("a failing pickup save leaves the drop in place and does not throw", () => {
  const env = setup();
  env.sim.addPlayer("s1", { id: "c1", name: "A", ...NEAR, auto: true });
  env.sim.monsters.get("m1").hp = 10;
  run(env, 100);
  const real = env.rewards.pickup;
  env.rewards.pickup = () => { throw new Error("disk full (test)"); };
  assert.deepEqual(quiet(() => env.sim.pickup("s1", "m1")), { ok: false, reason: "save" });
  assert.ok(env.sim.drops.has("m1"));
  env.rewards.pickup = real;
  assert.deepEqual(env.sim.pickup("s1", "m1"), { ok: true });
  assert.equal(env.rewards.progress("c1").shards, 1);
});

test("meadow whirl hits each living target once and preserves the cooldown when the equipment profile changes", () => {
  let awakened = true;
  let ready = 0;
  const env = setup(null, {
    profile: (_id, now) => ({ awakened, remainingMs: Math.max(0, ready - now) }),
    reserve: (_id, now) => { ready = now + 3200; return true; }
  });
  const player = env.sim.addPlayer("s1", { id: "c1", name: "Hero", ...NEAR, facing: 1 });
  Object.assign(env.sim.monsters.get("m2"), { x: 800, y: 76 });
  assert.equal(env.sim.spin("s1", env.clock.now).ok, true);
  run(env, 400);
  assert.equal(Math.round(player.x - NEAR.x), 52);
  assert.deepEqual(of(env, "hit").map(e => [e.p.targetId, e.p.damage, e.p.hp]), [
    ["m1", 10, 20], ["m2", 10, 20]
  ]);
  awakened = false;
  assert.equal(env.sim.spin("s1", env.clock.now).reason, "skill-cooldown");
  run(env, 2800);
  assert.equal(env.sim.spin("s1", env.clock.now).ok, true);
  run(env, 400);
  assert.equal(Math.round(player.x - NEAR.x), 52);
  assert.equal(of(env, "spin-end").at(-1).p.awakened, false);
  env.db.close();
});
