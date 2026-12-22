import { test } from "node:test";
import assert from "node:assert/strict";
import { RAID } from "../shared/raid.mjs";
import { RAID_SKILLS } from "../shared/raid-skill.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";

function fight(damage = 10) {
  const events = [], combat = new RaidCombat({ damage: () => damage, emit: e => events.push(e) });
  const p = combat.add("s1", { id: "a", name: "A", species: 0 }, 0);
  return { combat, p, events };
}
const nearBoss = (c, p) => { p.x = c.bossX; p.y = c.bossY + 40; };

test("power strike does triple damage near the boss, is refused far away without spending the cooldown, then waits", () => {
  const { combat, p, events } = fight(10);
  p.x = 100; p.y = 100;
  assert.deepEqual(combat.skill("s1", 2, 1000), { ok: false, slot: 2, reason: "far" });
  nearBoss(combat, p);
  const r = combat.skill("s1", 2, 1000);
  assert.equal(r.ok, true); assert.equal(r.cooldownMs, RAID_SKILLS[2].cooldownMs);
  assert.equal(combat.hp, RAID.bossHp - 30);
  assert.equal(events.find(e => e.type === "skill-hit").damage, 30);
  const again = combat.skill("s1", 2, 2000);
  assert.equal(again.ok, false); assert.equal(again.reason, "skill-cooldown"); assert.equal(again.remainingMs, 5000);
  assert.equal(combat.skill("s1", 2, 1000 + RAID_SKILLS[2].cooldownMs).ok, true);
});

test("guard makes a charge miss and heal restores 40 percent without overhealing", () => {
  const { combat, p, events } = fight();
  const now = 5000;
  assert.equal(combat.skill("s1", 4, now).reason, "full", "full health is not wasted");
  p.hp = 30;
  const heal = combat.skill("s1", 4, now);
  assert.equal(heal.ok, true); assert.equal(heal.healed, 40); assert.equal(p.hp, 70);
  p.hp = 90; assert.equal(combat.skill("s1", 4, now + RAID_SKILLS[4].cooldownMs).healed, 10, "capped at max hp");
  assert.equal(combat.skill("s1", 3, now).ok, true);
  assert.ok(p.hitImmuneUntil >= now + RAID_SKILLS[3].durationMs);
  assert.ok(events.some(e => e.type === "skill-guard") && events.some(e => e.type === "skill-heal"));
});

test("ultimate hits for eight times the base damage in a wider range; unknown slots and downed players are refused", () => {
  const { combat, p } = fight(10);
  p.x = combat.bossX; p.y = combat.bossY + 150; // too far for the strike, inside the ultimate range
  assert.equal(combat.skill("s1", 2, 0).reason, "far");
  const r = combat.skill("s1", 5, 0);
  assert.equal(r.ok, true); assert.equal(combat.hp, RAID.bossHp - 80);
  assert.equal(combat.skill("s1", 9, 0).reason, "blocked");
  assert.equal(combat.skill("nobody", 3, 0).reason, "blocked");
  p.down = true; assert.equal(combat.skill("s1", 3, 99999).reason, "blocked");
});
