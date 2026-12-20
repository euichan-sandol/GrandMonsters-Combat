import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { openCharacterStore } from "../server/db/characters.mjs";
import { importLegacy } from "../server/db/import-legacy.mjs";
import { SPAWN, toStored } from "../shared/village.mjs";

// Unique sub-folder under gitignored test-results/. Never deleted.
const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const tmp = (label) => mkdtempSync(join(base, `${label}-`));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const plain = (rows) => rows.map((r) => ({ ...r }));

test("create, spawn position, and recovery after reopen", () => {
  const p = join(tmp("chars"), "c.db");
  let store = openCharacterStore(p);
  const c = store.create("  Hero_1 ", 3);
  assert.match(c.token, UUID);
  assert.match(c.id, UUID);
  assert.notEqual(c.token, c.id);
  assert.equal(c.name, "Hero_1");
  assert.equal(c.species, 3);
  const s = toStored(SPAWN);
  assert.equal(c.x, s.x);
  assert.equal(c.y, s.y);

  assert.equal(store.savePosition(c.token, { x: 12.5, y: 80, facing: 2, zone: "village" }), true);
  assert.equal(store.savePosition(c.token, { x: 12.5, y: 80, facing: 2, zone: "village" }), false); // unchanged
  store.close();

  store = openCharacterStore(p);
  const back = store.findByToken(c.token);
  assert.deepEqual(back, { ...c, x: 12.5, y: 80, facing: 2, zone: "village" });
  assert.equal(store.findByToken("nope"), null);
  assert.equal(store.findByToken(undefined), null);
  store.close();
});

test("duplicate and NFKC-equivalent names are rejected", () => {
  const store = openCharacterStore(join(tmp("chars"), "c.db"));
  store.create("ABC", 0);
  assert.throws(() => store.create("ABC", 1), { code: "NAME_TAKEN" });
  assert.throws(() => store.create("ＡＢＣ", 1), { code: "NAME_TAKEN" }); // fullwidth -> ABC
  assert.throws(() => store.create(" ABC ", 1), { code: "NAME_TAKEN" });
  assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM characters").get().n, 1);
  store.close();
});

test("invalid names, species, and positions are rejected", () => {
  const store = openCharacterStore(join(tmp("chars"), "c.db"));
  for (const bad of ["a", "x".repeat(17), "bad name", "x!", "", "  ", "a.b", 5, null, undefined]) {
    assert.throws(() => store.create(bad, 0), { code: "BAD_NAME" }, `name ${String(bad)}`);
  }
  assert.ok(store.create("한글이름", 0)); // letters of any script
  for (const bad of [-1, 10, 1.5, "3", NaN, null, undefined]) {
    assert.throws(() => store.create("okname", bad), { code: "BAD_SPECIES" }, `species ${String(bad)}`);
  }
  assert.ok(store.create("edge9", 9));

  const c = store.create("mover", 0);
  const ok = { x: 10, y: 10, facing: 1, zone: "village" };
  for (const patch of [{ x: -0.1 }, { x: 100.1 }, { y: NaN }, { x: "5" }, { y: Infinity }]) {
    assert.throws(() => store.savePosition(c.token, { ...ok, ...patch }), { code: "BAD_POSITION" });
  }
  for (const f of [1.5, -2, 8, "1", undefined]) {
    assert.throws(() => store.savePosition(c.token, { ...ok, facing: f }), { code: "BAD_FACING" });
  }
  for (const z of ["", "a b", "x".repeat(33), 7, undefined, "../x"]) {
    assert.throws(() => store.savePosition(c.token, { ...ok, zone: z }), { code: "BAD_ZONE" });
  }
  assert.throws(() => store.savePosition("no-such-token", ok), { code: "UNKNOWN_TOKEN" });
  // nothing invalid was stored
  assert.equal(store.findByToken(c.token).x, toStored(SPAWN).x);
  store.close();
});

function makeLegacy(dir) {
  const p = join(dir, "legacy.db");
  const db = new DatabaseSync(p);
  db.exec("PRAGMA journal_mode=WAL");
  db.exec(`
    CREATE TABLE characters(token TEXT PRIMARY KEY,id TEXT,name TEXT UNIQUE,species INTEGER,x REAL,y REAL,facing INTEGER,zone TEXT);
    CREATE TABLE reward_progress(character_id TEXT,xp INTEGER,shards INTEGER);
    CREATE TABLE reward_drops(kill_id TEXT,owner_id TEXT,owner_name TEXT,x REAL,y REAL,picked_at INTEGER);
    CREATE TABLE equipment_items(character_id TEXT,item_id TEXT);
    CREATE TABLE equipment_slots(character_id TEXT,slot TEXT,item_id TEXT);
    CREATE TABLE secrets(k TEXT, v TEXT);
  `);
  db.prepare("INSERT INTO characters VALUES (?,?,?,?,?,?,?,?)").run("tok-a", "id-a", "Alpha", 4, 33.3333333, 66.6666667, 3, "village");
  db.prepare("INSERT INTO characters VALUES (?,?,?,?,?,?,?,?)").run("tok-b", "id-b", "베타", 0, 1, 2, 0, "forest");
  db.prepare("INSERT INTO reward_progress VALUES (?,?,?)").run("id-a", 12345, 7);
  db.prepare("INSERT INTO reward_drops VALUES (?,?,?,?,?,?)").run("k1", "id-a", "Alpha", 12.5, 99.25, null);
  db.prepare("INSERT INTO reward_drops VALUES (?,?,?,?,?,?)").run("k2", "id-b", "베타", 0, 0, 1700000000000);
  db.prepare("INSERT INTO equipment_items VALUES (?,?)").run("id-a", "sword");
  db.prepare("INSERT INTO equipment_slots VALUES (?,?,?)").run("id-a", "weapon", "sword");
  db.prepare("INSERT INTO secrets VALUES (?,?)").run("k", "must not be copied");
  return { p, db };
}

const sha = (p) => (existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex") : null);

test("legacy import copies raw values and leaves the original untouched", () => {
  const dir = tmp("import");
  const { p: source, db: legacy } = makeLegacy(dir); // stays open: data lives in the WAL
  try {
    const copy = join(dir, "copy.db");
    const target = join(dir, "new.db");
    const before = [sha(source), sha(`${source}-wal`)];
    assert.ok(before[1], "fixture should have a WAL file");

    const counts = importLegacy({ source, copy, target });
    assert.deepEqual(counts, {
      characters: 2, reward_progress: 1, reward_drops: 2, equipment_items: 1, equipment_slots: 1,
    });
    assert.deepEqual([sha(source), sha(`${source}-wal`)], before, "original bytes unchanged");
    assert.ok(existsSync(copy), "the copy is kept");

    const store = openCharacterStore(target);
    assert.deepEqual(
      plain(store.db.prepare("SELECT * FROM characters ORDER BY token").all()),
      [
        { token: "tok-a", id: "id-a", name: "Alpha", species: 4, x: 33.3333333, y: 66.6666667, facing: 3, zone: "village" },
        { token: "tok-b", id: "id-b", name: "베타", species: 0, x: 1, y: 2, facing: 0, zone: "forest" },
      ],
    );
    assert.deepEqual(plain(store.db.prepare("SELECT * FROM reward_progress").all()), [
      { character_id: "id-a", xp: 12345, shards: 7 },
    ]);
    assert.deepEqual(plain(store.db.prepare("SELECT * FROM reward_drops ORDER BY kill_id").all()), [
      { kill_id: "k1", owner_id: "id-a", owner_name: "Alpha", x: 12.5, y: 99.25, picked_at: null },
      { kill_id: "k2", owner_id: "id-b", owner_name: "베타", x: 0, y: 0, picked_at: 1700000000000 },
    ]);
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM equipment_items").get().n, 1);
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM equipment_slots").get().n, 1);
    assert.equal(
      store.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'secrets'").get().n,
      0,
      "non-allow-listed tables are not copied",
    );
    // imported characters work with the store
    assert.equal(store.findByToken("tok-a").name, "Alpha");
    store.close();

    // never overwrites: a populated target is refused, copy path must be new
    assert.throws(() => importLegacy({ source, copy: join(dir, "copy2.db"), target }), /already has characters/);
    assert.equal(existsSync(join(dir, "copy2.db")), false, "refused before copying anything");
    assert.throws(() => importLegacy({ source, copy, target: join(dir, "other.db") }), /EEXIST|exists/i);
    assert.deepEqual([sha(source), sha(`${source}-wal`)], before);
  } finally {
    legacy.close();
  }
});

test("legacy left-facing -1 is storable", () => {
  const store = openCharacterStore(join(tmp("chars"), "c.db"));
  const c = store.create("lefty", 0);
  assert.equal(store.savePosition(c.token, { x: 10, y: 10, facing: -1, zone: "village" }), true);
  assert.equal(store.findByToken(c.token).facing, -1);
  store.close();
});

test("imported tables carry the legacy primary keys so ON CONFLICT works", () => {
  const dir = tmp("import");
  const { p: source, db: legacy } = makeLegacy(dir);
  try {
    const target = join(dir, "new.db");
    importLegacy({ source, copy: join(dir, "copy.db"), target });
    const store = openCharacterStore(target);
    const pk = (t) =>
      store.db.prepare(`PRAGMA table_info(${t})`).all().filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    assert.deepEqual(pk("reward_progress"), ["character_id"]);
    assert.deepEqual(pk("reward_drops"), ["kill_id"]);
    assert.deepEqual(pk("equipment_items"), ["character_id", "item_id"]);
    assert.deepEqual(pk("equipment_slots"), ["character_id", "slot"]);

    store.db
      .prepare("INSERT INTO reward_progress(character_id,xp,shards) VALUES(?,?,?) ON CONFLICT(character_id) DO UPDATE SET xp=excluded.xp, shards=shards+excluded.shards")
      .run("id-a", 99, 1);
    assert.deepEqual({ ...store.db.prepare("SELECT xp,shards FROM reward_progress WHERE character_id='id-a'").get() }, { xp: 99, shards: 8 });

    store.db.prepare("INSERT INTO reward_drops(kill_id,owner_id) VALUES('k1','zzz') ON CONFLICT(kill_id) DO NOTHING").run();
    assert.equal(store.db.prepare("SELECT owner_id FROM reward_drops WHERE kill_id='k1'").get().owner_id, "id-a");

    store.db.prepare("INSERT INTO equipment_items(character_id,item_id) VALUES('id-a','sword') ON CONFLICT(character_id,item_id) DO NOTHING").run();
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM equipment_items").get().n, 1);

    store.db
      .prepare("INSERT INTO equipment_slots(character_id,slot,item_id) VALUES('id-a','weapon','axe') ON CONFLICT(character_id,slot) DO UPDATE SET item_id=excluded.item_id")
      .run();
    assert.equal(store.db.prepare("SELECT item_id FROM equipment_slots WHERE slot='weapon'").get().item_id, "axe");
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM equipment_slots").get().n, 1);
    store.close();
  } finally {
    legacy.close();
  }
});

test("legacy import rejects identical paths and missing sources", () => {
  const dir = tmp("import");
  const { p: source, db: legacy } = makeLegacy(dir);
  try {
    const a = join(dir, "a.db");
    assert.throws(() => importLegacy({ source, copy: source, target: a }), /different paths/);
    assert.throws(() => importLegacy({ source, copy: a, target: source }), /different paths/);
    assert.throws(() => importLegacy({ source, copy: a, target: a }), /different paths/);
    assert.throws(() => importLegacy({ source: join(dir, "missing.db"), copy: a, target: join(dir, "t.db") }), /not found/);
    assert.throws(() => importLegacy({ source, copy: a }), /required/);
  } finally {
    legacy.close();
  }
});
