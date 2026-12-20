import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createFieldHunts, DEFAULT_HUNT } from "../server/db/field-hunts.mjs";
import { FieldSimulation } from "../server/field-simulation.mjs";
import { createRewards } from "../server/rules/rewards.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { FIELD, FIELD_SPAWN } from "../shared/field.mjs";

test("defaults: disabled, at the field spawn, radius 60", () => {
  const db = new DatabaseSync(":memory:");
  const hunts = createFieldHunts(db);
  assert.deepEqual(hunts.get("nobody"), { enabled: false, centerX: FIELD_SPAWN.x, centerY: FIELD_SPAWN.y, radius: 60 });
  assert.deepEqual({ ...DEFAULT_HUNT }, hunts.get("anyone"));
  assert.deepEqual(hunts.get(undefined), { ...DEFAULT_HUNT });
  assert.deepEqual(hunts.get(""), { ...DEFAULT_HUNT });
  db.close();
});

test("settings survive a reopen, including a stopped hunt", () => {
  const db = new DatabaseSync(":memory:");
  let hunts = createFieldHunts(db);
  assert.deepEqual(hunts.save("c1", { enabled: true, centerX: 600.5, centerY: 170.25, radius: 90 }), {
    ok: true, config: { enabled: true, centerX: 600.5, centerY: 170.25, radius: 90 },
  });
  hunts = createFieldHunts(db); // "restart": new accessor on the same database
  assert.deepEqual(hunts.get("c1"), { enabled: true, centerX: 600.5, centerY: 170.25, radius: 90 });

  assert.equal(hunts.save("c1", { enabled: false, centerX: 600.5, centerY: 170.25, radius: 90 }).ok, true);
  assert.deepEqual(createFieldHunts(db).get("c1"), { enabled: false, centerX: 600.5, centerY: 170.25, radius: 90 });

  // characters are independent
  hunts.save("c2", { enabled: true, centerX: 10, centerY: 20, radius: 30 });
  assert.equal(hunts.get("c1").enabled, false);
  assert.equal(hunts.get("c2").enabled, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM field_hunts").get().n, 2);
  db.close();
});

test("out-of-range numbers are clamped; malformed input is rejected and changes nothing", () => {
  const db = new DatabaseSync(":memory:");
  const hunts = createFieldHunts(db);
  const good = { enabled: true, centerX: 500, centerY: 300, radius: 100 };
  hunts.save("c1", good);

  assert.deepEqual(hunts.save("c1", { ...good, radius: 5 }).config.radius, 30);
  assert.deepEqual(hunts.save("c1", { ...good, radius: 9999 }).config.radius, 240);
  const edge = hunts.save("c1", { enabled: true, centerX: -50, centerY: 99999, radius: 60 }).config;
  assert.equal(edge.centerX, 0);
  assert.equal(edge.centerY, FIELD.height);
  hunts.save("c1", good);

  const bad = [
    ["c1", { ...good, enabled: "yes" }, "enabled"],
    ["c1", { ...good, enabled: 1 }, "enabled"],
    ["c1", { ...good, centerX: NaN }, "center"],
    ["c1", { ...good, centerY: "5" }, "center"],
    ["c1", { ...good, centerX: Infinity }, "center"],
    ["c1", { ...good, radius: NaN }, "radius"],
    ["c1", { ...good, radius: null }, "radius"],
    ["c1", null, "config"],
    ["c1", "x", "config"],
    ["", good, "id"],
    [null, good, "id"],
  ];
  for (const [id, cfg, reason] of bad) assert.deepEqual(hunts.save(id, cfg), { ok: false, reason }, `${reason}: ${JSON.stringify(cfg)}`);
  assert.deepEqual(hunts.get("c1"), good, "rejected saves leave the stored value alone");
  db.close();
});

test("an existing table and its data are preserved; garbage rows read back as safe values", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE field_hunts (character_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, center_x REAL NOT NULL, center_y REAL NOT NULL, radius REAL NOT NULL)");
  db.prepare("INSERT INTO field_hunts VALUES (?,?,?,?,?)").run("old", 1, 123, 45, 77);
  db.prepare("INSERT INTO field_hunts VALUES (?,?,?,?,?)").run("weird", 7, 99999, -5, 1e9);
  const hunts = createFieldHunts(db);
  assert.deepEqual(hunts.get("old"), { enabled: true, centerX: 123, centerY: 45, radius: 77 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM field_hunts").get().n, 2);
  const weird = hunts.get("weird");
  assert.equal(weird.enabled, false, "only 1 means enabled");
  assert.equal(weird.centerX, FIELD.width);
  assert.equal(weird.centerY, 0);
  assert.equal(weird.radius, 240);
  db.close();
});

test("a saved hunt resumes: the simulation starts attacking with the stored circle", () => {
  const db = new DatabaseSync(":memory:");
  const rewards = createRewards(db);
  const equipment = createEquipment(db);
  const hunts = createFieldHunts(db);
  // first session: hunt around the first monster, then "log out"
  hunts.save("c1", { enabled: true, centerX: 720, centerY: 76, radius: 90 });

  // later session: a fresh simulation reads the stored settings
  const log = [];
  let n = 0;
  const sim = new FieldSimulation({ rewards, equipment, makeId: () => `m${++n}`, emit: (t, p) => log.push([t, p]) });
  const cfg = createFieldHunts(db).get("c1");
  const p = sim.addPlayer("s1", { id: "c1", name: "A", x: 720, y: 76, auto: cfg.enabled, centerX: cfg.centerX, centerY: cfg.centerY, radius: cfg.radius });
  assert.equal(p.auto, true);
  assert.equal(p.radius, 90);
  assert.equal(p.centerX, 720);
  for (let t = 1010; t <= 1200; t += 10) sim.tick(t, 10);
  assert.ok(log.some(([type]) => type === "windup"), "hunting resumed");
  assert.ok(log.some(([type]) => type === "hit"));

  // a stopped hunt stays stopped
  hunts.save("c2", { enabled: false, centerX: 720, centerY: 76, radius: 90 });
  const off = createFieldHunts(db).get("c2");
  const q = sim.addPlayer("s2", { id: "c2", name: "B", x: 700, y: 76, auto: off.enabled, centerX: off.centerX, centerY: off.centerY, radius: off.radius });
  assert.equal(q.auto, false);
  db.close();
});
