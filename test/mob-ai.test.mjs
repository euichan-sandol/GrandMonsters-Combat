import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { FieldSimulation, HURT_GRACE_MS } from "../server/field-simulation.mjs";
import { MOB_SPAWNS } from "../shared/field.mjs";

function setup() {
  const db = new DatabaseSync(":memory:"); const rewards = createRewards(db), equipment = createEquipment(db); const clock = { now: 1000 }, log = []; let n = 0;
  const sim = new FieldSimulation({ rewards, equipment, makeId: () => `m${++n}`, emit: (type, p) => log.push({ type, p, at: clock.now }) });
  const run = (ms, step = 10) => { const end = clock.now + ms; while (clock.now < end) { clock.now += step; sim.tick(clock.now, step); } };
  return { sim, clock, log, run };
}
const kinds = (sim) => [...sim.monsters.values()].map(m => m.kind);
test("spawns are slime, acorn, goblin, mushroom, acorn and every monster starts idle", () => {
  const { sim } = setup(); assert.deepEqual(kinds(sim), ["slime", "acorn", "goblin", "mushroom", "acorn"]);
});
test("a slime patrols near its spawn, then chases a player who comes close and lunges for damage", () => {
  const { sim, run, log } = setup(); const slime = sim.monsters.get("m1"), home = MOB_SPAWNS[0];
  const p = sim.addPlayer("s1", { id: "c1", name: "A", x: MOB_SPAWNS[4].x, y: MOB_SPAWNS[4].y }); // far away
  run(4000); assert.ok(Math.hypot(slime.x - home.x, slime.y - home.y) <= 45, "patrol stays near the spawn");
  p.x = slime.x + 60; p.y = slime.y;                        // inside sensing range, outside attack range
  run(1200); assert.ok(["chase", "windup", "strike", "cooldown"].includes(slime.ai), slime.ai);
  run(2500);
  const hurt = log.filter(e => e.type === "hurt"); assert.ok(hurt.length >= 1, "the lunge hurt the player"); assert.equal(hurt[0].p.by, "slime");
  assert.equal(p.hp, p.maxHp - hurt.reduce((a, e) => a + e.p.damage, 0));
});
test("a rolling player is untouched, the same hit lands once the roll is over, and hits are spaced by the grace time", () => {
  const { sim, run, log, clock } = setup(); const m = sim.monsters.get("m3");   // goblin
  const p = sim.addPlayer("s1", { id: "c1", name: "A", x: m.x + 20, y: m.y });
  p.invulnUntil = clock.now + 4000; run(3000);
  assert.equal(log.filter(e => e.type === "hurt").length, 0, "invulnerable: no damage"); assert.equal(p.hp, p.maxHp);
  p.invulnUntil = 0; run(6000);
  const hits = log.filter(e => e.type === "hurt"); assert.ok(hits.length >= 2);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i].at - hits[i - 1].at >= HURT_GRACE_MS);
});
test("a mushroom fires a spore that flies and hits; the player can step out of its line", () => {
  const { sim, run, log } = setup(); const m = sim.monsters.get("m4");
  const p = sim.addPlayer("s1", { id: "c1", name: "A", x: m.x + 100, y: m.y });
  run(1200); assert.ok(log.some(e => e.type === "spore"), "a spore was fired");
  run(1500); assert.ok(log.some(e => e.type === "hurt" && e.p.by === "spore"), "and it hit the standing player");
  const { sim: s2, run: r2, log: l2 } = setup(); const m2 = s2.monsters.get("m4"); const q = s2.addPlayer("s1", { id: "c1", name: "A", x: m2.x + 100, y: m2.y });
  r2(650); q.y = m2.y + 80; r2(2500);                          // dodged sideways after the spore left
  assert.equal(l2.filter(e => e.type === "hurt" && e.p.by === "spore").length, 0, "the sidestep avoided it");
});
test("hp reaching zero downs the player; revive stands them up at the entrance with grace", () => {
  const { sim, run, log, clock } = setup(); const m = sim.monsters.get("m3");
  const p = sim.addPlayer("s1", { id: "c1", name: "A", x: m.x + 20, y: m.y }); p.hp = 5;
  run(3000); assert.equal(p.dead, true); assert.ok(log.some(e => e.type === "player-down"));
  assert.equal(sim.revive("s1", clock.now), true); assert.equal(p.dead, false); assert.equal(p.hp, p.maxHp); assert.ok(p.invulnUntil > clock.now);
});
