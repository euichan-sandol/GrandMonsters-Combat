import { RAID_LOOT_ITEMS } from "./raid-loot.mjs";
import { GOLD_PER_KILL, GOLD_PER_RAID_CLEAR } from "../../shared/economy.mjs";
import { STAT_KEYS, JOB_MIN_LEVEL, isJob, pointsEarned, pointsSpent, buildEffects } from "../../shared/stats.mjs";
export const KILL_XP = 12;
// Provisional personal XP. Shared loot and rare-material caps use separate rules.
export const RAID_CLEAR_XP = Object.freeze({ lifetime: 36, weekly: 24, repeat: 12 });
export const RAID_FIRST_CLEAR_ASSIST_XP = 6;
export const RAID_RARE_MATERIAL = Object.freeze({
  id: "kkureutan-fragment", name: "꾸르탄의 결정 조각", perClear: 1, weeklyCap: 2
});
const RAID_BOSS = "kkureutan";
const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function raidWeekKey(now) {
  const kstDay = Math.floor((now + KST_OFFSET_MS) / DAY_MS) * DAY_MS;
  const daysSinceMonday = (new Date(kstDay).getUTCDay() + 6) % 7;
  return new Date(kstDay - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}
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
  // Stat points are only stored when SPENT; unspent points are derived from the level, so old characters start with their full share.
  db.exec("CREATE TABLE IF NOT EXISTS character_stats (character_id TEXT PRIMARY KEY, str INTEGER NOT NULL DEFAULT 0, vit INTEGER NOT NULL DEFAULT 0, agi INTEGER NOT NULL DEFAULT 0, job TEXT NOT NULL DEFAULT 'adventurer')");
  for (const col of ["dex", "int"]) { try { db.exec(`ALTER TABLE character_stats ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`); } catch { /* already there */ } }
  db.exec('CREATE TABLE IF NOT EXISTS character_gold (character_id TEXT PRIMARY KEY, gold INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE IF NOT EXISTS rare_spent (character_id TEXT PRIMARY KEY, spent INTEGER NOT NULL DEFAULT 0)');
  const goldRow = db.prepare('SELECT gold FROM character_gold WHERE character_id=?');
  const addGoldRow = db.prepare('INSERT INTO character_gold (character_id,gold) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET gold=gold+excluded.gold');
  const spendGoldRow = db.prepare('UPDATE character_gold SET gold=gold-? WHERE character_id=? AND gold>=?');
  const rareSpentRow = db.prepare('SELECT spent FROM rare_spent WHERE character_id=?');
  const addRareSpent = db.prepare('INSERT INTO rare_spent (character_id,spent) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET spent=spent+excluded.spent');
  const findStats = db.prepare('SELECT str,dex,int,vit,agi,job FROM character_stats WHERE character_id=?');
  const ensureStats = db.prepare('INSERT OR IGNORE INTO character_stats (character_id) VALUES (?)');
  const setJobRow = db.prepare("UPDATE character_stats SET job=? WHERE character_id=? AND job='adventurer'");
  db.exec('CREATE TABLE IF NOT EXISTS reward_drops (kill_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, picked_at INTEGER)');
  db.exec(`CREATE TABLE IF NOT EXISTS raid_clear_rewards (
    clear_id TEXT NOT NULL, character_id TEXT NOT NULL, xp INTEGER NOT NULL,
    boss_id TEXT NOT NULL DEFAULT 'kkureutan', tier TEXT NOT NULL DEFAULT 'legacy', week_key TEXT, assist_xp INTEGER NOT NULL DEFAULT 0, rare_quantity INTEGER,
    PRIMARY KEY (clear_id, character_id)
  )`);
  // Earlier receipts have no timestamp. They prove a lifetime clear without consuming a dated week.
  const columns = new Set(db.prepare("PRAGMA table_info(raid_clear_rewards)").all().map(row => row.name));
  if (!columns.has("boss_id")) db.exec("ALTER TABLE raid_clear_rewards ADD COLUMN boss_id TEXT NOT NULL DEFAULT 'kkureutan'");
  if (!columns.has("tier")) db.exec("ALTER TABLE raid_clear_rewards ADD COLUMN tier TEXT NOT NULL DEFAULT 'legacy'");
  if (!columns.has("week_key")) db.exec("ALTER TABLE raid_clear_rewards ADD COLUMN week_key TEXT");
  if (!columns.has("assist_xp")) db.exec("ALTER TABLE raid_clear_rewards ADD COLUMN assist_xp INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("rare_quantity")) db.exec("ALTER TABLE raid_clear_rewards ADD COLUMN rare_quantity INTEGER");
  db.exec("CREATE INDEX IF NOT EXISTS raid_clear_reward_history ON raid_clear_rewards(character_id, boss_id, week_key)");
  const insertRaidReward = db.prepare(`INSERT INTO raid_clear_rewards (clear_id,character_id,xp,boss_id,tier,week_key,assist_xp,rare_quantity)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(clear_id, character_id) DO NOTHING`);
  const findRaidReward = db.prepare("SELECT xp,tier,week_key AS weekKey,assist_xp AS assistXp,rare_quantity AS rareQuantity FROM raid_clear_rewards WHERE clear_id=? AND character_id=?");
  const hasRaidClear = db.prepare("SELECT 1 FROM raid_clear_rewards WHERE character_id=? AND boss_id=? LIMIT 1");
  const hasWeeklyRaidClear = db.prepare("SELECT 1 FROM raid_clear_rewards WHERE character_id=? AND boss_id=? AND week_key=? LIMIT 1");
  const weeklyRare = db.prepare("SELECT COALESCE(SUM(rare_quantity),0) AS total FROM raid_clear_rewards WHERE character_id=? AND week_key=?");
  const totalRare = db.prepare("SELECT COALESCE(SUM(rare_quantity),0) AS total FROM raid_clear_rewards WHERE character_id=?");
  db.exec("CREATE INDEX IF NOT EXISTS raid_clear_reward_character_week ON raid_clear_rewards(character_id, week_key)");
  db.exec(`CREATE TABLE IF NOT EXISTS raid_loot_awards (
    clear_id TEXT NOT NULL, item_id TEXT NOT NULL, character_id TEXT NOT NULL, roll INTEGER NOT NULL,
    PRIMARY KEY (clear_id, item_id)
  )`);
  db.exec("CREATE INDEX IF NOT EXISTS raid_loot_award_owner ON raid_loot_awards(character_id, item_id)");
  const insertLoot = db.prepare("INSERT INTO raid_loot_awards (clear_id,item_id,character_id,roll) VALUES (?,?,?,?) ON CONFLICT(clear_id,item_id) DO NOTHING");
  const lootOwned = db.prepare("SELECT item_id AS itemId, COUNT(*) AS quantity FROM raid_loot_awards WHERE character_id=? GROUP BY item_id");
  const insertDrop = db.prepare('INSERT OR IGNORE INTO reward_drops (kill_id,owner_id,owner_name,x,y) VALUES (?,?,?,?,?)');
  const addXp = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=xp+excluded.xp');
  const addShard = db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,1) ON CONFLICT(character_id) DO UPDATE SET shards=shards+1');
  const findDrop = db.prepare('SELECT owner_id,x,y,picked_at FROM reward_drops WHERE kill_id=?');
  const markPicked = db.prepare('UPDATE reward_drops SET picked_at=? WHERE kill_id=? AND picked_at IS NULL');
  const spend = db.prepare('UPDATE reward_progress SET shards=shards-? WHERE character_id=? AND shards>=?');
  const findProgress = db.prepare('SELECT xp,shards FROM reward_progress WHERE character_id=?');
  const openDrops = db.prepare('SELECT kill_id AS id,owner_id AS ownerId,owner_name AS ownerName,x,y FROM reward_drops WHERE picked_at IS NULL');

  const transact = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };

  return {
    recordRaidClear(clearId, characterIds, now = Date.now()) {
      const week = raidWeekKey(now);
      return transact(() => {
        const recipients = [...new Set(characterIds)].filter(id => !findRaidReward.get(clearId, id))
          .map(id => ({
            id,
            tier: !hasRaidClear.get(id, RAID_BOSS) ? "lifetime" :
              hasWeeklyRaidClear.get(id, RAID_BOSS, week) ? "repeat" : "weekly"
          }));
        // Classify the whole party before inserting any of this clear's receipts.
        const firstTimerPresent = recipients.some(({ tier }) => tier === "lifetime");
        for (const { id, tier } of recipients) {
          const xp = RAID_CLEAR_XP[tier];
          const assistXp = firstTimerPresent && tier !== "lifetime" ? RAID_FIRST_CLEAR_ASSIST_XP : 0;
          const remaining = Math.max(0, RAID_RARE_MATERIAL.weeklyCap - weeklyRare.get(id, week).total);
          const rareQuantity = Math.min(remaining, RAID_RARE_MATERIAL.perClear);
          if (insertRaidReward.run(clearId, id, xp, RAID_BOSS, tier, week, assistXp, rareQuantity).changes) {
            addXp.run(id, xp + assistXp);
            addGoldRow.run(id, GOLD_PER_RAID_CLEAR);
          }
        }
      });
    },
    awardRaidLoot({ clearId, itemId, characterId, roll }) {
      const def = RAID_LOOT_ITEMS.find(item => item.id === itemId);
      if (!def) return { ok: false };
      return transact(() => {
        const fresh = insertLoot.run(clearId, itemId, characterId, roll).changes === 1;
        if (fresh && def.equipmentId) db.prepare("INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)").run(characterId, def.equipmentId);
        return { ok: fresh };
      });
    },
    raidClearReward(clearId, characterId) {
      const receipt = findRaidReward.get(clearId, characterId);
      return receipt ? { ...receipt, rareName: RAID_RARE_MATERIAL.name } : null;
    },
    recordKill({ killId, characterId, name, x, y }) {
      return transact(() => {
        const inserted = insertDrop.run(killId, characterId, name, x, y).changes === 1;
        if (inserted) { addXp.run(characterId, KILL_XP); addGoldRow.run(characterId, GOLD_PER_KILL); }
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
    gold(characterId) { return goldRow.get(characterId)?.gold ?? 0; },
    addGold(characterId, n) { if (Number.isInteger(n) && n > 0) addGoldRow.run(characterId, n); },
    spendGold(characterId, n) { return Number.isInteger(n) && n >= 0 && (n === 0 || spendGoldRow.run(n, characterId, n).changes === 1); },
    // Kkureutan fragments still owned (earned from clears minus crafted/enhanced away).
    rareOwned(characterId) { return Math.max(0, totalRare.get(characterId).total - (rareSpentRow.get(characterId)?.spent ?? 0)); },
    spendRare(characterId, n) {
      if (!Number.isInteger(n) || n < 0) return false;
      if (n === 0) return true;
      if (this.rareOwned(characterId) < n) return false;
      addRareSpent.run(characterId, n); return true;
    },
    // Takes `n` shards only if the character has them. Call inside the caller's transaction when it also grants something.
    spendShards(characterId, n) {
      if (!Number.isInteger(n) || n <= 0) return false;
      return spend.run(n, characterId, n).changes === 1;
    },
    progress(characterId) {
      const row = findProgress.get(characterId) ?? { xp: 0, shards: 0 };
      const info = levelInfo(row.xp), st = findStats.get(characterId) ?? { str: 0, dex: 0, int: 0, vit: 0, agi: 0, job: "adventurer" };
      const stats = { str: st.str, dex: st.dex ?? 0, int: st.int ?? 0, vit: st.vit, agi: st.agi }, job = isJob(st.job) ? st.job : "adventurer";
      const fx = buildEffects({ ...stats, job });
      return { xp: row.xp, shards: row.shards, ...info, attack: info.attack + fx.attackBonus, baseAttack: info.attack,
        stats, job, statPoints: Math.max(0, pointsEarned(info.level) - pointsSpent(stats)) };
    },
    // Spends one stat point. The server checks the points; the client only asks.
    allocate(characterId, stat) {
      if (!STAT_KEYS.includes(stat)) return { ok: false, reason: "stat" };
      return transact(() => {
        const p = this.progress(characterId);
        if (p.statPoints <= 0) return { ok: false, reason: "points" };
        ensureStats.run(characterId);
        db.prepare(`UPDATE character_stats SET ${stat}=${stat}+1 WHERE character_id=?`).run(characterId); // stat is whitelisted above
        return { ok: true };
      });
    },
    // Test helper: all spent points go back to the pool. The job and the level are untouched.
    resetStats(characterId) {
      return transact(() => { ensureStats.run(characterId); db.prepare("UPDATE character_stats SET str=0, dex=0, int=0, vit=0, agi=0 WHERE character_id=?").run(characterId); return { ok: true }; });
    },
    // One-way first job change for this trial: only from the adventurer, at JOB_MIN_LEVEL or above.
    changeJob(characterId, job) {
      if (!isJob(job) || job === "adventurer") return { ok: false, reason: "job" };
      return transact(() => {
        const p = this.progress(characterId);
        if (p.level < JOB_MIN_LEVEL) return { ok: false, reason: "level" };
        if (p.job !== "adventurer") return { ok: false, reason: "already" };
        ensureStats.run(characterId);
        return setJobRow.run(job, characterId).changes === 1 ? { ok: true } : { ok: false, reason: "already" };
      });
    },
    effects(characterId) { const p = this.progress(characterId); return buildEffects({ ...p.stats, job: p.job }); },
    inventory(characterId) {
      const { shards } = this.progress(characterId);
      const items = shards > 0 ? [{ id: 'acorn-shard', name: '도토리 조각', quantity: shards, description: '도토리 몬스터가 떨어뜨리는 단단한 조각. 모아 두면 쓸모가 있을지도 모른다.' }] : [];
      const quantity = Math.max(0, totalRare.get(characterId).total - (rareSpentRow.get(characterId)?.spent ?? 0));
      if (quantity > 0) items.push({ id: RAID_RARE_MATERIAL.id, name: RAID_RARE_MATERIAL.name, quantity,
        description: "레이드 클리어 개인 보상으로 받은 희귀 재료." });
      for (const row of lootOwned.all(characterId)) {
        const def = RAID_LOOT_ITEMS.find(item => item.id === row.itemId);
        if (def && !def.equipmentId) items.push({ id: def.id, name: def.name, quantity: row.quantity, description: def.description });
      }
      return items;
    },
    drops() { return openDrops.all().map(d => ({ ...d })); }
  };
}
