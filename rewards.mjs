import { PROGRESSION, SPECIES, DROPS, LEVEL_CAP, growthLevels } from './balance.mjs';
import { transaction } from './db-guard.mjs';
import { once } from './pass.mjs';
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
  while (level < LEVEL_CAP && rest >= needFor(level)) { rest -= needFor(level); level++; }
  return { level, levelXp: Math.min(rest, needFor(level)), nextXp: needFor(level), attack: Math.round(BASE_ATTACK + growthLevels(level) * PROGRESSION.attackPerLevel) };
}
// 예전 곡선(50L+50)의 누적 경험치 → 같은 레벨·같은 진행 비율의 새 곡선 누적 경험치
export function fromOldCurve(xpTotal) {
  const old = level => 50 * level + 50;
  let level = 1, rest = xpTotal, total = 0;
  while (rest >= old(level)) { rest -= old(level); total += needFor(level); level++; }
  return total + Math.floor(rest / old(level) * needFor(level));
}
export const levelOf = xp => levelInfo(xp).level;
export const gearLevel = progress => progress.gearLevel ?? progress.level;
export const attackOf = xp => levelInfo(xp).attack;

export function createRewards(db) {
  db.exec('CREATE TABLE IF NOT EXISTS reward_progress (character_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0, shards INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE IF NOT EXISTS reward_drops (kill_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, picked_at INTEGER)');
  if (!db.prepare('PRAGMA table_info(reward_progress)').all().some(c => c.name === 'gold')) {
    db.exec('ALTER TABLE reward_progress ADD COLUMN gold INTEGER NOT NULL DEFAULT 0');
  }
  // 생성 시각(소멸용). 예전에 남아 있던 드롭은 지금부터 유지 시간을 센다.
  if (!db.prepare('PRAGMA table_info(reward_drops)').all().some(c => c.name === 'created_at')) db.exec('ALTER TABLE reward_drops ADD COLUMN created_at INTEGER');
  if (!db.prepare('PRAGMA table_info(reward_drops)').all().some(c => c.name === 'zone')) db.exec("ALTER TABLE reward_drops ADD COLUMN zone TEXT NOT NULL DEFAULT 'field'");
  db.prepare('UPDATE reward_drops SET created_at=? WHERE created_at IS NULL').run(Date.now());
  const expire = db.prepare('DELETE FROM reward_drops WHERE picked_at IS NULL AND created_at<=?');
  const trim = db.prepare('DELETE FROM reward_drops WHERE rowid IN (SELECT rowid FROM reward_drops WHERE picked_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)');
  const addGold = db.prepare('INSERT INTO reward_progress (character_id,xp,shards,gold) VALUES (?,0,0,?) ON CONFLICT(character_id) DO UPDATE SET gold=gold+excluded.gold');
  const takeGold = db.prepare('UPDATE reward_progress SET gold=gold-? WHERE character_id=? AND gold>=?');
  if (!db.prepare('PRAGMA table_info(reward_progress)').all().some(c => c.name === 'weak_until')) db.exec('ALTER TABLE reward_progress ADD COLUMN weak_until INTEGER NOT NULL DEFAULT 0');
  const takeDeath = db.prepare('UPDATE reward_progress SET xp=xp-?, gold=gold-?, weak_until=? WHERE character_id=?');
  const findWeak = db.prepare('SELECT weak_until FROM reward_progress WHERE character_id=?');
  const columns = db.prepare('PRAGMA table_info(reward_progress)').all().map(c => c.name);
  if (!columns.includes('food_id')) db.exec('ALTER TABLE reward_progress ADD COLUMN food_id TEXT');
  if (!columns.includes('food_until')) db.exec('ALTER TABLE reward_progress ADD COLUMN food_until INTEGER NOT NULL DEFAULT 0');
  const findFood = db.prepare('SELECT food_id AS item, food_until AS until FROM reward_progress WHERE character_id=?');
  const putFood = db.prepare('INSERT INTO reward_progress (character_id,xp,shards,food_id,food_until) VALUES (?,0,0,?,?) ON CONFLICT(character_id) DO UPDATE SET food_id=excluded.food_id, food_until=excluded.food_until');
  const dropFood = db.prepare('UPDATE reward_progress SET food_id=NULL, food_until=0 WHERE character_id=?');
  const dropWeak = db.prepare('UPDATE reward_progress SET weak_until=0 WHERE character_id=?');
  const insertDrop = db.prepare('INSERT OR IGNORE INTO reward_drops (kill_id,owner_id,owner_name,x,y,created_at,zone) VALUES (?,?,?,?,?,?,?)');
  const putXp = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=xp+excluded.xp');
  const xpOf = db.prepare('SELECT xp FROM reward_progress WHERE character_id=?');
  // 경험치가 들어오는 길은 모두 여기를 지난다. 레벨이 오른 캐릭터는 적어 두고, 전투(battle.mjs)가 HP·MP 를 채울 때 가져간다.
  const leveled = new Set();
  let rebirth = { count: () => 0, xpBonus: () => 0 };   // ascend.mjs 가 알려 준다
  const zeroXp = db.prepare('UPDATE reward_progress SET xp=0 WHERE character_id=?');
  const addXp = { run(id, amount) {
    const before = levelInfo(xpOf.get(id)?.xp ?? 0).level;
    // 환생자는 다시 키우는 동안 경험치를 더 받는다
    if (amount > 0) amount = Math.round(amount * (1 + rebirth.xpBonus(id)));
    putXp.run(id, amount);
    if (levelInfo(xpOf.get(id).xp).level > before) leveled.add(id);
  } };
  const addShard = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,1) ON CONFLICT(character_id) DO UPDATE SET shards=shards+1');
  const giveShards = db.prepare('UPDATE reward_progress SET shards=shards+? WHERE character_id=?');
  const takeShards = db.prepare('UPDATE reward_progress SET shards=shards-? WHERE character_id=? AND shards>=?');
  const findDrop = db.prepare('SELECT owner_id,x,y,picked_at,created_at,zone FROM reward_drops WHERE kill_id=?');
  const markPicked = db.prepare('UPDATE reward_drops SET picked_at=? WHERE kill_id=? AND picked_at IS NULL');
  const findProgress = db.prepare('SELECT xp,shards,gold FROM reward_progress WHERE character_id=?');
  const openDrops = db.prepare('SELECT kill_id AS id,owner_id AS ownerId,owner_name AS ownerName,x,y,created_at AS at,zone FROM reward_drops WHERE picked_at IS NULL');

  // 경험치 곡선이 가팔라지기 전에 쌓은 경험치는 레벨과 진행 비율이 그대로이도록 한 번만 환산한다
  db.exec('CREATE TABLE IF NOT EXISTS reward_meta (key TEXT PRIMARY KEY)');
  if (!db.prepare("SELECT 1 FROM reward_meta WHERE key='xp-curve-2'").get()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const put = db.prepare('UPDATE reward_progress SET xp=? WHERE character_id=?');
      for (const { character_id, xp } of db.prepare('SELECT character_id,xp FROM reward_progress').all()) {
        const next = fromOldCurve(xp);
        if (next !== xp) put.run(next, character_id);
      }
      db.exec("INSERT INTO reward_meta VALUES ('xp-curve-2'); COMMIT");
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  const transact = fn => transaction(db, fn);
  // 사냥 보상 배율([캠핑의 온기]). 서버가 setHuntBonus 로 알려 준다
  let huntBonus = () => ({ xp: 1, gold: 1 });
  const boosted = (id, xp, gold) => { const b = huntBonus(id); return [Math.round(xp * b.xp), Math.round(gold * b.gold)]; };
  // 대장간 재료(금속 파편·얼음 결정·보스 증표). 가방 칸을 쓰지 않는 지갑이다.
  db.exec('CREATE TABLE IF NOT EXISTS materials (character_id TEXT NOT NULL, item TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item))');
  const materialRows = db.prepare('SELECT item,qty FROM materials WHERE character_id=? AND qty>0');
  const materialRow = db.prepare('SELECT qty FROM materials WHERE character_id=? AND item=?');
  const addMaterial = db.prepare('INSERT INTO materials (character_id,item,qty) VALUES (?,?,?) ON CONFLICT(character_id,item) DO UPDATE SET qty=qty+excluded.qty');
  const takeMaterial = db.prepare('UPDATE materials SET qty=qty-? WHERE character_id=? AND item=? AND qty>=?');

  return {
    recordKill({ killId, characterId, name, x, y, gold = 0, xp = KILL_XP, now = Date.now(), zone = 'field', shards = 1 }) {
      return transact(() => {
        const inserted = insertDrop.run(killId, characterId, name, x, y, now, zone).changes === 1;
        if (inserted) {
          // 두 개째부터는 옆에 나란히
          for (let i = 1; i < shards; i++) insertDrop.run(killId + '#' + (i + 1), characterId, name, x + i * 14 / 4.8, y, now, zone);
          const [gotXp, gotGold] = boosted(characterId, xp, gold);
          addXp.run(characterId, gotXp); addGold.run(characterId, gotGold);
          expire.run(now - DROPS.ttlMs); trim.run(DROPS.max);   // 상한을 넘으면 오래된 것부터
        }
        return { awarded: inserted };
      });
    },
    transact,
    takeLevelUp: characterId => leveled.delete(characterId),
    material: (characterId, item) => materialRow.get(characterId, item)?.qty ?? 0,
    materials: characterId => Object.fromEntries(materialRows.all(characterId).map(r => [r.item, r.qty])),
    addMaterial(characterId, item, qty) { if (qty > 0) addMaterial.run(characterId, item, qty); },
    spendMaterial(characterId, item, qty) { return qty <= 0 || takeMaterial.run(qty, characterId, item, qty).changes === 1; },
    // 의뢰 보상. 트랜잭션은 부르는 쪽(transact)이 연다.
    setHuntBonus(fn) { huntBonus = fn; },
    setRebirth(hook) { rebirth = hook; },
    // 환생: 레벨만 1 로. 골드·마정석·재료는 그대로
    resetXp(characterId) { zeroXp.run(characterId); leveled.delete(characterId); },
    grant({ characterId, xp, gold, shards = 0, hunt = false }) {
      if (hunt) [xp, gold] = boosted(characterId, xp, gold);
      addXp.run(characterId, xp); addGold.run(characterId, gold); giveShards.run(shards, characterId);   // addXp 가 줄을 먼저 만든다
    },
    // 보스 처치: 드롭 없이 경험치·골드만. 한 번만 부르는 것은 보스 상태가 보장한다.
    rewardBoss({ characterId, xp, gold }) {
      transact(() => { const [gotXp, gotGold] = boosted(characterId, xp, gold); addXp.run(characterId, gotXp); addGold.run(characterId, gotGold); });
    },
    addGold(characterId, amount) { addGold.run(characterId, amount); },
    // 사망 패널티. 경험치는 이번 레벨 안에서만 깎여 레벨은 내려가지 않는다. 돌려주는 값: 잃은 양
    weakUntil: characterId => findWeak.get(characterId)?.weak_until ?? 0,
    cureWeak(characterId) { dropWeak.run(characterId); },
    // 음식 버프: 한 번에 하나. 새로 먹으면 덮어쓴다.
    foodOf: characterId => { const f = findFood.get(characterId); return f?.item ? f : null; },
    setFood(characterId, item, until) { putFood.run(characterId, item, until); },
    clearFood(characterId) { dropFood.run(characterId); },
    penalize(characterId, now = Date.now()) {
      return transact(() => {
        const { levelXp, nextXp, gold } = this.progress(characterId);
        const lost = { xp: Math.min(levelXp, Math.round(nextXp * PROGRESSION.death.xp)), gold: Math.floor(gold * PROGRESSION.death.gold) };
        db.prepare('INSERT OR IGNORE INTO reward_progress (character_id,xp,shards) VALUES (?,0,0)').run(characterId);
        takeDeath.run(lost.xp, lost.gold, now + PROGRESSION.death.weakMs, characterId);
        return lost;
      });
    },
    spendGold(characterId, amount) { return takeGold.run(amount, characterId, amount).changes === 1; },
    spendShards(characterId, amount) { return takeShards.run(amount, characterId, amount).changes === 1; },
    pickup({ dropId, characterId, x, y, now = Date.now(), zone = 'field' }) {
      return transact(() => {
        const drop = findDrop.get(dropId);
        if (!drop || drop.zone !== zone || (drop.picked_at === null && now - drop.created_at >= DROPS.ttlMs)) return { ok: false, reason: 'missing' };
        if (drop.owner_id !== characterId) return { ok: false, reason: 'owner' };
        if (drop.picked_at !== null) return { ok: false, reason: 'taken' };
        if (distance(drop.x, drop.y, x, y) > PICKUP_RANGE) return { ok: false, reason: 'far' };
        if (markPicked.run(now, dropId).changes !== 1) return { ok: false, reason: 'taken' };
        addShard.run(characterId);
        return { ok: true };
      });
    },
    progress(characterId) {
      const row = once(findProgress, characterId, () => findProgress.get(characterId) ?? { xp: 0, shards: 0, gold: 0 });
      // gearLevel: 환생자는 레벨이 1 이어도 장비·해금 제한은 만렙으로 본다
      return { xp: row.xp, shards: row.shards, gold: row.gold, ...levelInfo(row.xp), ...(rebirth.count(characterId) && { gearLevel: LEVEL_CAP }) };
    },
    inventory(characterId) {
      const { shards } = this.progress(characterId);
      return shards > 0 ? [{ id: 'acorn-shard', name: '마정석 조각', quantity: shards, description: '몬스터가 떨어뜨리는 푸른 마력 결정. 대장간에서 장비를 강화할 때 쓴다.' }] : [];
    },
    // left: 사라지기까지 남은 ms (화면 점멸용)
    drops(now = Date.now(), zone = 'field') {
      expire.run(now - DROPS.ttlMs);
      return openDrops.all().filter(d => d.zone === zone).map(({ at, zone: _, ...d }) => ({ ...d, left: at + DROPS.ttlMs - now }));
    }
  };
}
