// One-shot import of legacy character data into a new store.
// The original DB is NEVER opened with SQLite: it is byte-copied (COPYFILE_EXCL) to a
// fresh path (plus its -wal if present) and only the copy is read.
//
// CLI: node server/db/import-legacy.mjs --source <legacy.db> --copy <new copy path> --target <new.db>
import { copyFileSync, constants, existsSync, statSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { openCharacterStore } from "./characters.mjs";

// Allow-list: table -> columns copied verbatim. Names are constants (never user input).
const OPTIONAL_TABLES = {
  reward_progress: {
    cols: ["character_id", "xp", "shards"],
    ddl: "CREATE TABLE IF NOT EXISTS reward_progress(character_id TEXT PRIMARY KEY, xp INTEGER, shards INTEGER)",
  },
  reward_drops: {
    cols: ["kill_id", "owner_id", "owner_name", "x", "y", "picked_at"],
    ddl: "CREATE TABLE IF NOT EXISTS reward_drops(kill_id TEXT PRIMARY KEY, owner_id TEXT, owner_name TEXT, x REAL, y REAL, picked_at INTEGER)",
  },
  equipment_items: {
    cols: ["character_id", "item_id"],
    ddl: "CREATE TABLE IF NOT EXISTS equipment_items(character_id TEXT, item_id TEXT, PRIMARY KEY(character_id, item_id))",
  },
  equipment_slots: {
    cols: ["character_id", "slot", "item_id"],
    ddl: "CREATE TABLE IF NOT EXISTS equipment_slots(character_id TEXT, slot TEXT, item_id TEXT, PRIMARY KEY(character_id, slot))",
  },
};
const CHARACTER_COLS = ["token", "id", "name", "species", "x", "y", "facing", "zone"];

function pathKey(p) {
  let r = path.resolve(p);
  if (existsSync(r)) r = realpathSync(r);
  return process.platform === "win32" ? r.toLowerCase() : r;
}

function meta(p) {
  if (!existsSync(p)) return null;
  const s = statSync(p);
  return { size: s.size, mtimeMs: s.mtimeMs };
}

function snapshot(source) {
  return JSON.stringify([meta(source), meta(`${source}-wal`)]);
}

function tableColumns(db, table) {
  const exists = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name = ?").get(table);
  if (!exists) return null;
  return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
}

function copyRows(src, dst, table, cols) {
  const sel = src.prepare(`SELECT ${cols.join(",")} FROM ${table}`);
  sel.setReadBigInts(true); // keep 64-bit integers exact
  const ins = dst.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`);
  let n = 0;
  for (const row of sel.all()) {
    ins.run(...cols.map((c) => row[c]));
    n++;
  }
  return n;
}

export function importLegacy({ source, copy, target }) {
  if (!source || !copy || !target) throw new Error("source, copy and target paths are required");
  if (!existsSync(source) || !statSync(source).isFile()) throw new Error(`source not found: ${source}`);

  const sk = pathKey(source);
  const ck = pathKey(copy);
  const tk = pathKey(target);
  if (sk === ck || sk === tk || ck === tk) throw new Error("source, copy and target must be three different paths");
  if (ck === `${sk}-wal` || tk === `${sk}-wal`) throw new Error("copy/target must not be the source WAL file");

  // Target must be new or have no characters; checked before anything is copied.
  const store = openCharacterStore(target);
  let src = null;
  try {
    const existing = store.db.prepare("SELECT COUNT(*) AS n FROM characters").get().n;
    if (existing > 0) throw new Error("target already has characters; refusing to overwrite");

    const before = snapshot(source);
    copyFileSync(source, copy, constants.COPYFILE_EXCL);
    if (existsSync(`${source}-wal`)) copyFileSync(`${source}-wal`, `${copy}-wal`, constants.COPYFILE_EXCL);
    if (snapshot(source) !== before) {
      throw new Error(`source changed while copying; aborted (partial copy left at ${copy})`);
    }

    src = new DatabaseSync(copy);
    const charCols = tableColumns(src, "characters");
    if (!charCols) throw new Error("legacy copy has no characters table");
    for (const c of CHARACTER_COLS) {
      if (!charCols.includes(c)) throw new Error(`legacy characters table lacks column ${c}`);
    }

    const plan = [];
    for (const [table, spec] of Object.entries(OPTIONAL_TABLES)) {
      const cols = tableColumns(src, table);
      if (!cols) continue;
      for (const c of spec.cols) {
        if (!cols.includes(c)) throw new Error(`legacy ${table} lacks column ${c}`);
      }
      plan.push([table, spec]);
    }

    const counts = {};
    const dst = store.db;
    dst.exec("BEGIN IMMEDIATE");
    try {
      counts.characters = copyRows(src, dst, "characters", CHARACTER_COLS);
      for (const [table, spec] of plan) {
        dst.exec(spec.ddl);
        counts[table] = copyRows(src, dst, table, spec.cols);
      }
      dst.exec("COMMIT");
    } catch (err) {
      dst.exec("ROLLBACK");
      throw err;
    }
    return counts;
  } finally {
    if (src) src.close();
    store.close();
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    if (!["--source", "--copy", "--target"].includes(k) || argv[i + 1] === undefined) {
      throw new Error("usage: import-legacy.mjs --source <legacy.db> --copy <new copy path> --target <new.db>");
    }
    out[k.slice(2)] = argv[i + 1];
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const counts = importLegacy(parseArgs(process.argv.slice(2)));
    console.log("[import-legacy] imported:", JSON.stringify(counts));
  } catch (err) {
    console.error("[import-legacy] failed:", err.message);
    process.exitCode = 1;
  }
}
