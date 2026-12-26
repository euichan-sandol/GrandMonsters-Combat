// 수동 스탯. 레벨업마다 포인트가 생긴다(레벨에서 계산하므로 두 번 지급되지 않는다).
import { STATS } from './balance.mjs';

export const STAT_KEYS = ['str', 'dex', 'int', 'vit'];

export function createStats(db, rewards) {
  db.exec('CREATE TABLE IF NOT EXISTS character_stats (character_id TEXT PRIMARY KEY, str INTEGER NOT NULL DEFAULT 0, dex INTEGER NOT NULL DEFAULT 0, int INTEGER NOT NULL DEFAULT 0, vit INTEGER NOT NULL DEFAULT 0)');
  const find = db.prepare('SELECT str,dex,int,vit FROM character_stats WHERE character_id=?');
  const add = db.prepare('INSERT INTO character_stats (character_id,str,dex,int,vit) VALUES (?,?,?,?,?) ON CONFLICT(character_id) DO UPDATE SET str=str+excluded.str, dex=dex+excluded.dex, int=int+excluded.int, vit=vit+excluded.vit');

  function get(id) {
    const spent = { str: 0, dex: 0, int: 0, vit: 0, ...find.get(id) };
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
      add.run(id, ...STAT_KEYS.map(key => request[key] ?? 0));
      return true;
    });
    return done ? { ok: true, stats: get(id) } : fail('points');
  }
  return { get, allocate };
}
