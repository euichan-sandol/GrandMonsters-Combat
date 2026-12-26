// 보스 소환석 제작·사용과 분수대 소원.
import { SUMMON_STONE, WISH } from './balance.mjs';
import { Refused } from './parcel.mjs';

export function createVillage(db, { rewards, dex, parcels, random = Math.random }) {
  db.exec('CREATE TABLE IF NOT EXISTS wish_buff (character_id TEXT PRIMARY KEY, kind TEXT NOT NULL, until INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS wish_total (character_id TEXT PRIMARY KEY, total INTEGER NOT NULL)');
  const find = db.prepare('SELECT kind,until FROM wish_buff WHERE character_id=?');
  const put = db.prepare('INSERT INTO wish_buff (character_id,kind,until) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET kind=excluded.kind, until=excluded.until');
  const give = db.prepare('INSERT INTO wish_total (character_id,total) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET total=total+excluded.total');
  const totalOf = db.prepare('SELECT total FROM wish_total WHERE character_id=?');
  const ranking = db.prepare('SELECT c.name, t.total FROM wish_total t JOIN characters c ON c.id=t.character_id ORDER BY t.total DESC, c.name LIMIT 5');
  const stones = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const addStone = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,1) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+1');
  const useStone = db.prepare('UPDATE potions SET qty=qty-1 WHERE character_id=? AND item_id=? AND qty>0');
  const buffs = new Map();   // 전투·이동에서 매번 읽는다
  const buff = (id, now) => {
    if (!buffs.has(id)) buffs.set(id, find.get(id) ?? null);
    const b = buffs.get(id);
    return b && b.until > now ? { kind: b.kind, until: b.until, ...WISH.buffs[b.kind] } : null;
  };
  const bonus = (id, kind, now) => { const b = buff(id, now); return b?.kind === kind ? b.value : 0; };
  const count = id => stones.get(id, SUMMON_STONE.id)?.qty ?? 0;

  return {
    buff, bonus, stones: count,
    view(player, now) {
      const b = buff(player.id, now);
      return { gold: WISH.gold, buff: b && { name: b.name, left: b.until - now }, total: totalOf.get(player.id)?.total ?? 0, ranking: ranking.all(), titleAt: WISH.titleAt };
    },
    wish(player, now) {
      const done = parcels.attempt(() => {
        if (!rewards.spendGold(player.id, WISH.gold)) throw new Refused('gold');
        const kinds = Object.keys(WISH.buffs), kind = kinds[Math.min(kinds.length - 1, Math.floor(random() * kinds.length))];
        put.run(player.id, kind, now + WISH.ms);
        give.run(player.id, WISH.gold);
        return { kind, name: WISH.buffs[kind].name };
      });
      buffs.delete(player.id);
      if (done.ok && totalOf.get(player.id).total >= WISH.titleAt) dex.flag(player.id, 'patron');
      return done;
    },
    stoneView: player => ({ ...SUMMON_STONE, have: count(player.id), myShards: rewards.progress(player.id).shards }),
    craftStone(player) {
      return parcels.attempt(() => {
        if (!rewards.spendShards(player.id, SUMMON_STONE.shards)) throw new Refused('shards');
        if (!rewards.spendGold(player.id, SUMMON_STONE.gold)) throw new Refused('gold');
        addStone.run(player.id, SUMMON_STONE.id);
        return { name: '보스 소환석' };
      });
    },
    // boss: 지금 서 있는 방의 보스. 쓰러져 있을 때만 다시 불러낸다.
    summon(player, boss, now) {
      if (!boss) return { ok: false, reason: 'room' };
      // 심해 신전의 감시자는 봉인 전(잠든 상태)에도 소환석으로 불러낼 수 있다
      if (boss.forceSpawn ? !boss.summonable() : !(boss.respawnAt() > now)) return { ok: false, reason: 'alive' };
      return parcels.attempt(() => {
        if (useStone.run(player.id, SUMMON_STONE.id).changes !== 1) throw new Refused('none');
        if (boss.forceSpawn) boss.forceSpawn(now); else boss.reset(now);
        return {};
      });
    },
  };
}
