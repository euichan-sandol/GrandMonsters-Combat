import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { EAST, WEST } from "../shared/actor-facing.mjs";
import { RAID } from "../shared/raid.mjs";
import { RAID_SPIN } from "../shared/raid-skill.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { createForge } from "../server/rules/forge.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";
import { createRaidSkills } from "../server/rules/raid-skills.mjs";
import { createRemount } from "../server/rules/remount.mjs";

test("only the equipped owned +20 compatible item enables the recovered stone and cooldown survives new store", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const equipment = createEquipment(db);
  const remount = createRemount(db);
  const forge = createForge(db, equipment, () => 0);
  const id = "hero", old = "training-weapon", next = "reserve-training-weapon";
  const stoneId = RAID_SPIN.supportedStoneId;
  const skills = createRaidSkills(db);
  forge.perform(id, { action: "claim", requestId: "claim" });
  for (const itemId of [old, next])
    for (let step = 0; step < 20; step++) {
      assert.equal(forge.perform(id, { action: "strengthen", requestId: itemId + step,
        itemId, expected: step }).after, step + 1);
    }
  assert.equal(remount.remount(id, { requestId: "old", itemId: old, stoneId }).ok, true);
  remount.acknowledge(id, "old");
  equipment.equip(id, "mainhand", old);
  assert.equal(skills.profile(id, 1000).awakened, true);
  assert.equal(forge.perform(id, {
    action: "dismantle", requestId: "extract", itemId: old, expected: 20, confirmed: true
  }).ok, true);
  assert.equal(skills.profile(id, 1000).awakened, false);
  assert.equal(remount.remount(id, { requestId: "new", itemId: next, stoneId }).ok, true);
  assert.equal(skills.profile(id, 1000).awakened, false);
  equipment.equip(id, "mainhand", next);
  assert.equal(skills.profile(id, 1000).awakened, true);
  assert.equal(skills.profile("other", 1000).awakened, false);
  assert.equal(skills.reserve(id, 1000), true);
  const restarted = createRaidSkills(db);
  assert.equal(restarted.profile(id, 1100).remainingMs, RAID_SPIN.cooldownMs - 100);
  assert.equal(restarted.reserve(id, 1100), false);
  assert.equal(restarted.reserve(id, 1000 + RAID_SPIN.cooldownMs), true);
  db.prepare("UPDATE awakening_targets SET enhancement=19 WHERE item_id=?").run(next);
  assert.equal(restarted.profile(id, 1000).awakened, false);
});

function raid(awakened) {
  let ready = 0;
  const events = [];
  const combat = new RaidCombat({
    damage: () => 12, emit: event => events.push(event),
    skills: {
      profile: (_id, now) => ({ awakened, remainingMs: Math.max(0, ready - now) }),
      reserve: (_id, now) => {
        if (now < ready) return false;
        ready = now + RAID_SPIN.cooldownMs;
        return true;
      }
    }
  });
  const p = combat.add("sid", { id: "p" }, 0);
  return { combat, p, events };
}

test("base spin stays put; awakened sweep travels and hits once inside the server radius", () => {
  for (const awakened of [false, true]) {
    const { combat, p, events } = raid(awakened);
    Object.assign(p, { x: combat.bossX - 95, y: combat.bossY, facing: EAST });
    const startX = p.x;
    assert.equal(combat.spin("sid", 1).ok, true);
    assert.equal(combat.attack("sid", 2), false);
    assert.equal(combat.dodge("sid", 2), false);
    for (let now = 17; now < 420; now += 16) combat.tick(16, now);
    assert.ok(Math.abs(p.x - startX - (awakened ? RAID_SPIN.awakenedTravel : 0)) < 1e-6);
    assert.equal(events.filter(e => e.type === "spin-hit").length, awakened ? 1 : 0);
    assert.equal(combat.hp, RAID.bossHp - (awakened ? 12 : 0));
    assert.equal(combat.spin("sid", 421).reason, "skill-cooldown");
  }
});

test("an outward sweep misses and respects arena bounds; a downed actor cannot finish their cast", () => {
  const { combat, p, events } = raid(true);
  Object.assign(p, { x: 46, y: 270, facing: WEST });
  assert.equal(combat.spin("sid", 1).ok, true);
  for (let now = 17; now < 420; now += 16) combat.tick(16, now);
  assert.equal(p.x, 40);
  assert.equal(combat.hp, RAID.bossHp);
  Object.assign(p, { x: combat.bossX - 70, y: combat.bossY, facing: EAST });
  assert.equal(combat.spin("sid", 3300).ok, true);
  p.down = true;
  combat.tick(16, 3316);
  assert.equal(p.spin, null);
  assert.equal(events.filter(e => e.type === "spin-hit").length, 0);
  assert.equal(combat.spin("sid", 6900).reason, "blocked");
});

test("only a normal raid spin uses the 64px radius", () => {
  for (const { awakened, y, expected } of [
    { awakened: false, y: 60, expected: 1 },
    { awakened: false, y: 64, expected: 1 },
    { awakened: false, y: 64.25, expected: 0 },
    { awakened: true, y: 60, expected: 0 },
    { awakened: true, y: 52.75, expected: 1 },
  ]) {
    const { combat, p, events } = raid(awakened);
    Object.assign(p, { x: combat.bossX, y: combat.bossY + y, facing: EAST });
    assert.equal(combat.spin("sid", 1).ok, true);
    for (let now = 17; now < 420; now += 16) combat.tick(16, now);
    assert.equal(events.find(e => e.type === "spin-start").radius, awakened ? 53 : 64);
    assert.equal(events.filter(e => e.type === "spin-hit").length, expected);
    assert.equal(combat.hp, RAID.bossHp - 12 * expected);
  }
});
