import { test } from "node:test";
import assert from "node:assert/strict";
import { RAID, RAID_GATE, nearRaidGate, raidDirection, raidPoint, moveRaid } from "../shared/raid.mjs";
import { RaidParties } from "../server/rules/raid-parties.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";

test("gate and directions reject invalid input and normalize diagonals", () => {
  assert.ok(nearRaidGate(RAID_GATE.x, RAID_GATE.y));
  assert.equal(nearRaidGate(0, 0), false);
  assert.equal(nearRaidGate(NaN, 0), false);
  assert.equal(raidDirection(2, 0), null);
  assert.equal(raidDirection("1", 0), null);
  assert.ok(Math.abs(Math.hypot(...Object.values(raidDirection(1, 1))) - 1) < 1e-8);
});

test("arena edge and boss prevent walking through the painted boundary", () => {
  const p = raidPoint(2000, 270);
  assert.equal(p.x, 920); assert.equal(p.y, 270);
  const q = moveRaid(RAID.bossX, RAID.bossY + 40, 0, -100);
  assert.ok(q.y >= RAID.bossY + 27);
});

test("party tickets are private, single-use, bound to a token and limited to two", () => {
  const r = new RaidParties(), t = Date.now();
  const a = r.reserve("a", undefined, t);
  const b = r.reserve("b", a.code, t);
  assert.equal(r.reserve("c", a.code, t), null);
  assert.equal(r.claim(a.partyId, a.ticket, "b", "sa", t), false);
  assert.equal(r.claim(a.partyId, a.ticket, "a", "sa", t), true);
  assert.equal(r.claim(a.partyId, a.ticket, "a", "other", t), false);
  assert.equal(r.join(a.partyId, a.ticket, "wrong", t), false);
  assert.equal(r.join(a.partyId, a.ticket, "sa", t), true);
  assert.equal(r.join(a.partyId, a.ticket, "sa", t), false);
  assert.equal(r.claim(b.partyId, b.ticket, "b", "sb", t), true);
  assert.equal(r.join(b.partyId, b.ticket, "sb", t), true);
  r.leave(a.partyId, "sa");
  assert.ok(r.reserve("c", a.code, t));
});

test("expired and cancelled reservations cannot be claimed", () => {
  const r = new RaidParties(), t = Date.now();
  const a = r.reserve("a", undefined, t);
  assert.equal(r.claim(a.partyId, a.ticket, "a", "s", t + 15000), false);
  assert.equal(r.exists(a.partyId, t + 15000), false);
  const b = r.reserve("b", undefined, t);
  r.cancel(b.partyId, b.ticket);
  assert.equal(r.exists(b.partyId, t), false);
  assert.equal(r.reserve("c", "bad", t), null);
});

test("combat uses server positions, damage and cooldown, and ends once", () => {
  const events = [], r = new RaidCombat({ damage: id => id === "a" ? Math.ceil(RAID.bossHp / 3) : 1, emit: e => events.push(e) });
  const p = r.add("s", { id: "a" }, 0);
  assert.ok(r.attack("s", 0)); // out of range
  assert.equal(r.hp, RAID.bossHp);
  assert.equal(r.attack("s", 100), false);
  p.x = RAID.bossX; p.y = RAID.bossY;
  for (const t of [350, 700, 1050]) assert.ok(r.attack("s", t));
  assert.equal(r.hp, 0); assert.equal(r.phase, "defeated");
  assert.equal(r.attack("s", 1400), false);
  assert.equal(events.filter(e => e.damage > 0).length, 3);
});

test("dodge moves at most 40px over 180ms, grants 250ms immunity and cannot spam", () => {
  const r = new RaidCombat(), p = r.add("s", { id: "a" }, 0);
  assert.ok(r.input("s", 1, 0, 0));
  const x = p.x;
  assert.ok(r.dodge("s", 0)); assert.equal(r.dodge("s", 1), false);
  r.tick(16, 90); assert.ok(Math.abs(p.x - x - 20) < 1e-8); assert.equal(p.invulnerable, true);
  r.tick(16, 180); assert.ok(Math.abs(p.x - x - 40) < 1e-8);
  assert.equal(r.attack("s", 181), true); // dodge animation ended
  assert.equal(r.dodge("s", 249), false);
  r.tick(16, 250); assert.equal(p.invulnerable, false);
  assert.ok(r.dodge("s", 250));
});
