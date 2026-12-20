// Auto-hunt settings per character (enabled flag + circle), kept in SQLite so hunting can resume.
import { FIELD, FIELD_SPAWN } from "../../shared/field.mjs";
import { RADIUS_DEFAULT, normalizeRadius } from "../field-simulation.mjs";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const DEFAULT_HUNT = Object.freeze({ enabled: false, centerX: FIELD_SPAWN.x, centerY: FIELD_SPAWN.y, radius: RADIUS_DEFAULT });

export function createFieldHunts(db) {
  // CREATE IF NOT EXISTS: existing data is never touched
  db.exec(`CREATE TABLE IF NOT EXISTS field_hunts (
    character_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    center_x REAL NOT NULL,
    center_y REAL NOT NULL,
    radius REAL NOT NULL
  )`);
  const find = db.prepare("SELECT enabled, center_x, center_y, radius FROM field_hunts WHERE character_id = ?");
  const upsert = db.prepare(
    `INSERT INTO field_hunts (character_id, enabled, center_x, center_y, radius) VALUES (?,?,?,?,?)
     ON CONFLICT(character_id) DO UPDATE SET enabled=excluded.enabled, center_x=excluded.center_x, center_y=excluded.center_y, radius=excluded.radius`,
  );

  return {
    // Always returns a safe config (defaults when nothing/garbage is stored).
    get(characterId) {
      const row = typeof characterId === "string" && characterId ? find.get(characterId) : undefined;
      if (!row) return { ...DEFAULT_HUNT };
      return {
        enabled: row.enabled === 1,
        centerX: isNum(row.center_x) ? clamp(row.center_x, 0, FIELD.width) : DEFAULT_HUNT.centerX,
        centerY: isNum(row.center_y) ? clamp(row.center_y, 0, FIELD.height) : DEFAULT_HUNT.centerY,
        radius: normalizeRadius(row.radius),
      };
    },

    // Rejects malformed input (stored value stays unchanged); clamps out-of-range numbers.
    save(characterId, cfg) {
      if (typeof characterId !== "string" || !characterId) return { ok: false, reason: "id" };
      if (typeof cfg !== "object" || cfg === null) return { ok: false, reason: "config" };
      if (typeof cfg.enabled !== "boolean") return { ok: false, reason: "enabled" };
      if (!isNum(cfg.centerX) || !isNum(cfg.centerY)) return { ok: false, reason: "center" };
      if (!isNum(cfg.radius)) return { ok: false, reason: "radius" };
      const config = {
        enabled: cfg.enabled, // a stopped hunt is stored too
        centerX: clamp(cfg.centerX, 0, FIELD.width),
        centerY: clamp(cfg.centerY, 0, FIELD.height),
        radius: normalizeRadius(cfg.radius),
      };
      upsert.run(characterId, config.enabled ? 1 : 0, config.centerX, config.centerY, config.radius);
      return { ok: true, config };
    },
  };
}
