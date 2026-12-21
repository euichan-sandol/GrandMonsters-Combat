// Backs up the game save database (grown characters) before an update.
//   node scripts/backup-db.mjs [--kind pre-update|daily] [--db <file>] [--dir <backup dir>] [--external <dir>]
// The copy is made with SQLite's own VACUUM INTO (safe while the server runs), then reopened and checked
// (integrity_check + the same character and progress row counts as the source). Only a verified copy counts.
// Old copies are pruned per kind (defaults: pre-update 10, daily 7, external 30). The live database is only read.
// Defaults: db = GM_NEXT_DB or data/grand-monsters-next.sqlite, dir = GM_BACKUP_DIR or data/backups,
// external = GM_BACKUP_EXTERNAL (an unshared folder such as a synced Drive folder; optional).
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

export const KEEP = Object.freeze({ "pre-update": 10, daily: 7, external: 30 });
const TABLES = ["characters", "reward_progress", "raid_clear_rewards", "raid_loot_awards"];

function counts(db) {
  const out = {};
  for (const t of TABLES) {
    const exists = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=?").get(t);
    out[t] = exists ? db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n : null;
  }
  return out;
}
const stamp = (now) => new Date(now).toISOString().replace(/[:.]/g, "-");

export function pruneBackups(dir, kind, keep = KEEP[kind]) {
  const files = readdirSync(dir).filter((f) => f.startsWith(`${kind}-`) && f.endsWith(".sqlite")).sort();
  const old = files.slice(0, Math.max(0, files.length - keep));
  for (const f of old) rmSync(join(dir, f));
  return old;
}

export function backupDatabase({ dbPath, dir, kind = "pre-update", external = null, now = Date.now(), keep = KEEP } = {}) {
  if (!KEEP[kind] || kind === "external") throw new Error(`kind must be pre-update or daily, got ${kind}`);
  if (!dbPath || !existsSync(dbPath)) throw new Error(`database not found: ${dbPath}`);
  mkdirSync(dir, { recursive: true });
  const target = join(dir, `${kind}-${stamp(now)}.sqlite`);
  if (existsSync(target)) throw new Error(`backup already exists: ${target}`);
  const source = new DatabaseSync(dbPath, { readOnly: true });
  let expected;
  try {
    expected = counts(source);
    source.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } finally { source.close(); }
  const copy = new DatabaseSync(target, { readOnly: true });
  let ok = false, problem = "";
  try {
    const check = copy.prepare("PRAGMA integrity_check").get();
    const got = counts(copy);
    ok = Object.values(check)[0] === "ok" && JSON.stringify(got) === JSON.stringify(expected);
    if (!ok) problem = `verification failed: integrity=${Object.values(check)[0]} counts=${JSON.stringify(got)} expected=${JSON.stringify(expected)}`;
  } finally { copy.close(); }
  if (!ok) { rmSync(target, { force: true }); throw new Error(problem); }
  const pruned = pruneBackups(dir, kind, keep[kind]);
  let externalCopy = null, externalPruned = [];
  if (external) {
    mkdirSync(external, { recursive: true });
    externalCopy = join(external, basename(target));
    copyFileSync(target, externalCopy);
    externalPruned = pruneBackups(external, kind, keep.external);
  }
  return { target, bytes: statSync(target).size, counts: expected, pruned, externalCopy, externalPruned };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const root = fileURLToPath(new URL("..", import.meta.url));
  const dbPath = opt("--db") ?? process.env.GM_NEXT_DB ?? join(root, "data", "grand-monsters-next.sqlite");
  const dir = opt("--dir") ?? process.env.GM_BACKUP_DIR ?? join(root, "data", "backups");
  const external = opt("--external") ?? process.env.GM_BACKUP_EXTERNAL ?? null;
  try {
    const r = backupDatabase({ dbPath, dir, kind: opt("--kind") ?? "pre-update", external });
    console.log(`backup ok: ${r.target} (${r.bytes} bytes), rows ${JSON.stringify(r.counts)}`);
    if (r.pruned.length) console.log(`pruned ${r.pruned.length} old copy(ies)`);
    if (r.externalCopy) console.log(`external copy: ${r.externalCopy}`);
  } catch (err) {
    console.error("backup FAILED:", err.message);
    process.exitCode = 1;
  }
}
