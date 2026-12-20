export const KILL_XP = 12;
// Trial personal clear reward. Rare materials and shared loot have separate rules.
export const RAID_CLEAR_XP = 12;
export const PICKUP_RANGE = 45;
// 논리 좌표: 480x270 (백분율 좌표 x 4.8, y 2.7)
const distance = (ax, ay, bx, by) => Math.hypot((ax - bx) * 4.8, (ay - by) * 2.7);
export const BASE_ATTACK = 10;
// 1→2 = 100, 2→3 = 150, ... 매 레벨 +50. 레벨 L→L+1 필요량 = 50*L + 50
export const needFor = level => 50 * level + 50;
export function levelInfo(xpTotal) {
  const xp = Number.isFinite(xpTotal) && xpTotal > 0 ? Math.floor(xpTotal) : 0;
  let level = 1, rest = xp;
  while (rest >= needFor(level)) { rest -= needFor(level); level++; }
  return { level, levelXp: rest, nextXp: needFor(level), attack: BASE_ATTACK + level - 1 };
}
export const levelOf = xp => levelInfo(xp).level;
export const attackOf = xp => levelInfo(xp).attack;

export function createRewards(db) {
  db.exec('CREATE TABLE IF NOT EXISTS reward_progress (character_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0, shards INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE IF NOT EXISTS reward_drops (kill_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, picked_at INTEGER)');
  db.exec(`CREATE TABLE IF NOT EXISTS raid_clear_rewards (
    clear_id TEXT NOT NULL, character_id TEXT NOT NULL, xp INTEGER NOT NULL,
    PRIMARY KEY (clear_id, character_id)
  )`);
  const insertRaidReward = db.prepare("INSERT INTO raid_clear_rewards VALUES (?,?,?) ON CONFLICT(clear_id, character_id) DO NOTHING");
  const findRaidReward = db.prepare("SELECT xp FROM raid_clear_rewards WHERE clear_id=? AND character_id=?");
  const insertDrop = db.prepare('INSERT OR IGNORE INTO reward_drops (kill_id,owner_id,owner_name,x,y) VALUES (?,?,?,?,?)');
  const addXp = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=xp+excluded.xp');
  const addShard = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,1) ON CONFLICT(character_id) DO UPDATE SET shards=shards+1');
  const findDrop = db.prepare('SELECT owner_id,x,y,picked_at FROM reward_drops WHERE kill_id=?');
  const markPicked = db.prepare('UPDATE reward_drops SET picked_at=? WHERE kill_id=? AND picked_at IS NULL');
  const findProgress = db.prepare('SELECT xp,shards FROM reward_progress WHERE character_id=?');
  const openDrops = db.prepare('SELECT kill_id AS id,owner_id AS ownerId,owner_name AS ownerName,x,y FROM reward_drops WHERE picked_at IS NULL');

  const transact = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };

  return {
    recordRaidClear(clearId, characterIds) {
      return transact(() => {
        for (const id of characterIds) {
          if (insertRaidReward.run(clearId, id, RAID_CLEAR_XP).changes) addXp.run(id, RAID_CLEAR_XP);
        }
      });
    },
    raidClearReward(clearId, characterId) {
      const receipt = findRaidReward.get(clearId, characterId);
      return receipt ? { xp: receipt.xp } : null;
    },
    recordKill({ killId, characterId, name, x, y }) {
      return transact(() => {
        const inserted = insertDrop.run(killId, characterId, name, x, y).changes === 1;
        if (inserted) addXp.run(characterId, KILL_XP);
        return { awarded: inserted };
      });
    },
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
      const row = findProgress.get(characterId) ?? { xp: 0, shards: 0 };
      return { xp: row.xp, shards: row.shards, ...levelInfo(row.xp) };
    },
    inventory(characterId) {
      const { shards } = this.progress(characterId);
      return shards > 0 ? [{ id: 'acorn-shard', name: '도토리 조각', quantity: shards, description: '도토리 몬스터가 떨어뜨리는 단단한 조각. 모아 두면 쓸모가 있을지도 모른다.' }] : [];
    },
    drops() { return openDrops.all().map(d => ({ ...d })); }
  };
}
