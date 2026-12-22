import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { SPAWN, toStored } from "../../shared/village.mjs";
import { cleanLook } from "../../shared/look.mjs";

export class CharacterError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = "CharacterError";
    this.code = code;
  }
}

const NAME_RE = /^[\p{L}\p{N}_-]{2,16}$/u;
const ZONE_RE = /^[A-Za-z0-9_-]{1,32}$/;

export function normalizeName(name) {
  if (typeof name !== "string") throw new CharacterError("BAD_NAME", "name must be a string");
  const n = name.normalize("NFKC").trim();
  if (!NAME_RE.test(n)) throw new CharacterError("BAD_NAME", "name must be 2-16 letters/digits/_/-");
  return n;
}

function checkSpecies(species) {
  if (!Number.isInteger(species) || species < 0 || species > 9) {
    throw new CharacterError("BAD_SPECIES", "species must be an integer 0..9");
  }
  return species;
}

function checkPosition(p) {
  if (typeof p !== "object" || p === null) throw new CharacterError("BAD_POSITION", "position required");
  const { x, y, facing, zone } = p;
  for (const v of [x, y]) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) {
      throw new CharacterError("BAD_POSITION", "x,y must be numbers in 0..100");
    }
  }
  // -1 is the legacy "facing left" value, so it must be storable.
  if (!Number.isInteger(facing) || facing < -1 || facing > 7) {
    throw new CharacterError("BAD_FACING", "facing must be an integer -1..7");
  }
  if (typeof zone !== "string" || !ZONE_RE.test(zone)) {
    throw new CharacterError("BAD_ZONE", "zone must match [A-Za-z0-9_-]{1,32}");
  }
  return { x, y, facing, zone };
}

export const CHARACTERS_DDL = `CREATE TABLE IF NOT EXISTS characters(
  token TEXT PRIMARY KEY,
  id TEXT,
  name TEXT UNIQUE,
  species INTEGER,
  x REAL,
  y REAL,
  facing INTEGER,
  zone TEXT
)`;

const toPlain = (row) => (row ? { ...row } : null);

export function openCharacterStore(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL");
  db.exec(CHARACTERS_DDL);
  db.exec("CREATE TABLE IF NOT EXISTS character_look(character_id TEXT PRIMARY KEY, hair TEXT NOT NULL DEFAULT '', style TEXT NOT NULL DEFAULT '')");

  const selByToken = db.prepare("SELECT token,id,name,species,x,y,facing,zone FROM characters WHERE token = ?");
  const selByName = db.prepare("SELECT token FROM characters WHERE name = ?");
  const ins = db.prepare(
    "INSERT INTO characters(token,id,name,species,x,y,facing,zone) VALUES (?,?,?,?,?,?,?,?)",
  );
  const selLook = db.prepare("SELECT hair, style FROM character_look WHERE character_id = ?");
  const putLook = db.prepare("INSERT INTO character_look(character_id,hair,style) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET hair=excluded.hair, style=excluded.style");
  const upd = db.prepare("UPDATE characters SET x = ?, y = ?, facing = ?, zone = ? WHERE token = ?");

  return {
    db,

    findByToken(token) {
      if (typeof token !== "string" || token.length === 0) return null;
      return toPlain(selByToken.get(token));
    },

    // Hair and class style chosen at creation ("" when none was chosen: the client derives a look from the id and the job).
    lookOf(id) { const r = typeof id === "string" ? selLook.get(id) : undefined; return { hair: r?.hair ?? "", style: r?.style ?? "" }; },
    saveLook(id, look) { const c = cleanLook(look); putLook.run(id, c.hair, c.style); return c; },

    create(name, species, look) {
      const n = normalizeName(name);
      checkSpecies(species);
      if (selByName.get(n)) throw new CharacterError("NAME_TAKEN", "name already in use");
      const token = randomUUID();
      const id = randomUUID();
      const pos = toStored(SPAWN);
      try {
        ins.run(token, id, n, species, pos.x, pos.y, 0, "village");
      } catch (err) {
        if (/UNIQUE/i.test(String(err?.message))) throw new CharacterError("NAME_TAKEN", "name already in use");
        throw err;
      }
      if (look) { const c = cleanLook(look); if (c.hair || c.style) putLook.run(id, c.hair, c.style); }
      return toPlain(selByToken.get(token));
    },

    // Returns true if the row changed, false if the values were already stored.
    savePosition(token, p) {
      const v = checkPosition(p);
      const cur = typeof token === "string" ? selByToken.get(token) : undefined;
      if (!cur) throw new CharacterError("UNKNOWN_TOKEN", "no such character");
      if (cur.x === v.x && cur.y === v.y && cur.facing === v.facing && cur.zone === v.zone) return false;
      upd.run(v.x, v.y, v.facing, v.zone, token);
      return true;
    },

    close() {
      db.close();
    },
  };
}
