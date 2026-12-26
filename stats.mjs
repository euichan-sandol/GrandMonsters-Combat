// 수동 스탯. 레벨업마다 포인트가 생긴다(레벨에서 계산하므로 두 번 지급되지 않는다).
import { STATS, LUK_MAX } from './balance.mjs';

export const STAT_KEYS = ['str', 'dex', 'int', 'vit', 'luk'];

export function createStats(db, rewards) {
  db.exec('CREATE TABLE IF NOT EXISTS character_stats (character_id TEXT PRIMARY KEY, str INTEGER NOT NULL DEFAULT 0, dex INTEGER NOT NULL DEFAULT 0, int INTEGER NOT NULL DEFAULT 0, vit INTEGER NOT NULL DEFAULT 0)');
  // 예전 저장 파일에는 luk 열이 없다
  if (!db.prepare('PRAGMA table_info(character_stats)').all().some(c => c.name === 'luk')) db.exec('ALTER TABLE character_stats ADD COLUMN luk INTEGER NOT NULL DEFAULT 0');
  const find = db.prepare('SELECT str,dex,int,vit,luk FROM character_stats WHERE character_id=?');
  const add = db.prepare('INSERT INTO character_stats (character_id,str,dex,int,vit,luk) VALUES (?,?,?,?,?,?) ON CONFLICT(character_id) DO UPDATE SET str=str+excluded.str, dex=dex+excluded.dex, int=int+excluded.int, vit=vit+excluded.vit, luk=luk+excluded.luk');

  function get(id) {
    const spent = { str: 0, dex: 0, int: 0, vit: 0, luk: 0, ...find.get(id) };
    const total = (rewards.progress(id).level - 1) * STATS.pointsPerLevel;
    return { ...spent, statPoints: total - STAT_KEYS.reduce((sum, key) => sum + spent[key], 0) };
  }
  // request 예: { str: 2, vit: 1 }
  function allocate(id, request) {
    const fail = reason => ({ ok: false, reason, stats: get(id) });
    if (!request || typeof request !== 'object' || Array.isArray(request)) return fail('invalid');
    const entries = Object.entries(request);
    if (!entries.length || !entries.every(([key, n]) => STAT_KEYS.includes(key) && Number.isInteger(n) && n >= 0)) return fail('invalid');
    const sum = entries.reduce((total, [, n]) => total + n, 0);
    if (sum < 1) return fail('invalid');
    const done = rewards.transact(() => {
      if (sum > get(id).statPoints) return false;
      if (request.luk && get(id).luk + request.luk > LUK_MAX) return false;   // 치명타 상한을 넘는 투자는 받지 않는다
      add.run(id, ...STAT_KEYS.map(key => request[key] ?? 0));
      return true;
    });
    return done ? { ok: true, stats: get(id) } : fail('points');
  }
  const clear = db.prepare('DELETE FROM character_stats WHERE character_id=?');
  // 나눠 준 포인트가 하나라도 있는가
  const invested = id => STAT_KEYS.some(key => get(id)[key] > 0);
  return { get, allocate, invested, reset: id => { clear.run(id); return get(id); } };
}
