import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { backupDatabase, KEEP, pruneBackups } from "../scripts/backup-db.mjs";

const base = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(base, { recursive: true });
const tmp = () => mkdtempSync(join(base, "backup-"));
function makeDb(dir, n = 3) {
  const path = join(dir, "game.sqlite"), db = new DatabaseSync(path);
  db.exec("CREATE TABLE characters (id TEXT PRIMARY KEY, name TEXT); CREATE TABLE reward_progress (character_id TEXT PRIMARY KEY, xp INTEGER)");
  for (let i = 0; i < n; i++) { db.prepare("INSERT INTO characters VALUES (?,?)").run("c" + i, "n" + i); db.prepare("INSERT INTO reward_progress VALUES (?,?)").run("c" + i, 100 * i); }
  db.close(); return path;
}

test("backup makes a verified copy with the same rows and leaves the live database untouched", () => {
  const dir = tmp(), dbPath = makeDb(dir);
  const before = new DatabaseSync(dbPath, { readOnly: true }); const rows = before.prepare("SELECT COUNT(*) AS n FROM characters").get().n; before.close();
  const r = backupDatabase({ dbPath, dir: join(dir, "b"), kind: "pre-update", now: Date.parse("2026-12-21T10:00:00Z") });
  assert.ok(existsSync(r.target) && r.target.includes("pre-update-2026-12-21T10-00-00-000Z"));
  assert.equal(r.counts.characters, 3); assert.equal(r.counts.reward_progress, 3); assert.equal(r.counts.raid_loot_awards, null);
  const copy = new DatabaseSync(r.target, { readOnly: true });
  assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM characters").get().n, rows);
  copy.close();
  assert.throws(() => backupDatabase({ dbPath, dir: join(dir, "b"), kind: "pre-update", now: Date.parse("2026-12-21T10:00:00Z") }), /already exists/);
});

test("old copies are pruned per kind and the external folder gets its own longer history", () => {
  const dir = tmp(), dbPath = makeDb(dir), b = join(dir, "b"), ext = join(dir, "ext");
  for (let i = 0; i < 12; i++) backupDatabase({ dbPath, dir: b, kind: "pre-update", external: ext, now: Date.UTC(2026, 11, 1 + i) });
  backupDatabase({ dbPath, dir: b, kind: "daily", now: Date.UTC(2026, 11, 20) });
  assert.equal(readdirSync(b).filter((f) => f.startsWith("pre-update-")).length, KEEP["pre-update"]);
  assert.equal(readdirSync(b).filter((f) => f.startsWith("daily-")).length, 1);
  assert.equal(readdirSync(ext).length, 12, "external keeps up to 30");
  assert.deepEqual(pruneBackups(b, "pre-update", 100), []);
});

test("a missing or damaged database is refused and nothing is left behind", () => {
  const dir = tmp();
  assert.throws(() => backupDatabase({ dbPath: join(dir, "none.sqlite"), dir: join(dir, "b") }), /not found/);
  const bad = join(dir, "bad.sqlite"); writeFileSync(bad, "this is not a database");
  assert.throws(() => backupDatabase({ dbPath: bad, dir: join(dir, "b") }));
  assert.equal(existsSync(join(dir, "b")) ? readdirSync(join(dir, "b")).length : 0, 0);
  assert.throws(() => backupDatabase({ dbPath: bad, dir: join(dir, "b"), kind: "external" }), /kind/);
});
