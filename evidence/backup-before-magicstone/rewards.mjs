import { PROGRESSION, SPECIES } from './balance.mjs';
export const KILL_XP = PROGRESSION.killXp;
export const PICKUP_RANGE = 45;
// 논리 좌표: 480x270 (백분율 좌표 x 4.8, y 2.7)
const distance = (ax, ay, bx, by) => Math.hypot((ax - bx) * 4.8, (ay - by) * 2.7);
export const BASE_ATTACK = SPECIES.human.baseAttack;
// 필요 경험치 곡선은 balance.mjs
export const needFor = PROGRESSION.needFor;
export function levelInfo(xpTotal) {
  const xp = Number.isFinite(xpTotal) && xpTotal > 0 ? Math.floor(xpTotal) : 0;
  let level = 1, rest = xp;
  while (rest >= needFor(level)) { rest -= needFor(level); level++; }
  return { level, levelXp: rest, nextXp: needFor(level), attack: BASE_ATTACK + (level - 1) * PROGRESSION.attackPerLevel };
}
export const levelOf = xp => levelInfo(xp).level;
export const attackOf = xp => levelInfo(xp).attack;

export function createRewards(db) {
  db.exec('CREATE TABLE IF NOT EXISTS reward_progress (character_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0, shards INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE IF NOT EXISTS reward_drops (kill_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, picked_at INTEGER)');
  if (!db.prepare('PRAGMA table_info(reward_progress)').all().some(c => c.name === 'gold')) {
    db.exec('ALTER TABLE reward_progress ADD COLUMN gold INTEGER NOT NULL DEFAULT 0');
  }
  const addGold = db.prepare('INSERT INTO reward_progress (character_id,xp,shards,gold) VALUES (?,0,0,?) ON CONFLICT(character_id) DO UPDATE SET gold=gold+excluded.gold');
  const takeGold = db.prepare('UPDATE reward_progress SET gold=gold-? WHERE character_id=? AND gold>=?');
  const insertDrop = db.prepare('INSERT OR IGNORE INTO reward_drops (kill_id,owner_id,owner_name,x,y) VALUES (?,?,?,?,?)');
  const addXp = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=xp+excluded.xp');
  const addShard = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,1) ON CONFLICT(character_id) DO UPDATE SET shards=shards+1');
  const takeShards = db.prepare('UPDATE reward_progress SET shards=shards-? WHERE character_id=? AND shards>=?');
  const findDrop = db.prepare('SELECT owner_id,x,y,picked_at FROM reward_drops WHERE kill_id=?');
  const markPicked = db.prepare('UPDATE reward_drops SET picked_at=? WHERE kill_id=? AND picked_at IS NULL');
  const findProgress = db.prepare('SELECT xp,shards,gold FROM reward_progress WHERE character_id=?');
  const openDrops = db.prepare('SELECT kill_id AS id,owner_id AS ownerId,owner_name AS ownerName,x,y FROM reward_drops WHERE picked_at IS NULL');

  const transact = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };

  return {
    recordKill({ killId, characterId, name, x, y, gold = 0, xp = KILL_XP }) {
      return transact(() => {
        const inserted = insertDrop.run(killId, characterId, name, x, y).changes === 1;
        if (inserted) { addXp.run(characterId, xp); addGold.run(characterId, gold); }
        return { awarded: inserted };
      });
    },
    transact,
    // 보스 처치: 드롭 없이 경험치·골드만. 한 번만 부르는 것은 보스 상태가 보장한다.
    rewardBoss({ characterId, xp, gold }) {
      transact(() => { addXp.run(characterId, xp); addGold.run(characterId, gold); });
    },
    addGold(characterId, amount) { addGold.run(characterId, amount); },
    spendGold(characterId, amount) { return takeGold.run(amount, characterId, amount).changes === 1; },
    spendShards(characterId, amount) { return takeShards.run(amount, characterId, amount).changes === 1; },
    pickup({ dropId, characterId, x, y, now = Date.now() }) {
      return transact(() => {
        const drop = findDrop.get(dropId);
        if (!drop) return { ok: false, reason: 'missing' };
        if (drop.owner_id !== characterId) return { ok: false, reason: 'owner' };
        if (drop.picked_at !== null) return { ok: false, reason: 'taken' };
        if (distance(drop.x, drop.y, x, y) > PICKUP_RANGE) return { ok: false, reason: 'far' };
        if (markPicked.run(now, dropId).changes !== 1) return { ok: false, reason: 'taken' };
        addShard.run(characterId);
        return { ok: true };
      });
    },
    progress(characterId) {
      const row = findProgress.get(characterId) ?? { xp: 0, shards: 0, gold: 0 };
      return { xp: row.xp, shards: row.shards, gold: row.gold, ...levelInfo(row.xp) };
    },
    inventory(characterId) {
      const { shards } = this.progress(characterId);
      return shards > 0 ? [{ id: 'acorn-shard', name: '도토리 조각', quantity: shards, description: '도토리 몬스터가 떨어뜨리는 단단한 조각. 모아 두면 쓸모가 있을지도 모른다.' }] : [];
    },
    drops() { return openDrops.all().map(d => ({ ...d })); }
  };
}
