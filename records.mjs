// 마을 명예의 전당: 보스 클리어 기록. 게임 DB 에 저장해 서버를 다시 켜도 남고 자동 백업에 담긴다.
import { FAME } from './balance.mjs';

export function createRecords(db, { top = FAME.top } = {}) {
  db.exec('CREATE TABLE IF NOT EXISTS boss_records (id INTEGER PRIMARY KEY AUTOINCREMENT, boss TEXT NOT NULL, challenge INTEGER NOT NULL, ms INTEGER NOT NULL, party TEXT NOT NULL, no_death INTEGER NOT NULL, dodges INTEGER NOT NULL, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS boss_records_time ON boss_records (boss, challenge, ms)');
  const insert = db.prepare('INSERT INTO boss_records (boss,challenge,ms,party,no_death,dodges,at) VALUES (?,?,?,?,?,?,?)');
  const best = db.prepare('SELECT min(ms) AS ms FROM boss_records WHERE boss=? AND challenge=?');
  const list = db.prepare('SELECT ms,party,no_death,dodges,at FROM boss_records WHERE boss=? AND challenge=? ORDER BY ms,at,id LIMIT ?');
  const ahead = db.prepare('SELECT count(*) AS n FROM boss_records WHERE boss=? AND challenge=? AND (ms<? OR (ms=? AND (at<? OR (at=? AND id<?))))');
  let seq = 1;
  const cache = new Map();   // 'boss:challenge' → 읽어 둔 TOP (기록이 바뀌면 비운다)
  return {
    seq: () => seq,
    // 돌려주는 값: first 서버 1위를 새로 썼는가(첫 기록 포함), rank TOP 안의 순위(밖이면 0)
    add({ boss, challenge, ms, names, noDeath, dodges, at }) {
      const before = best.get(boss, challenge ? 1 : 0).ms;
      const c = challenge ? 1 : 0, id = Number(insert.run(boss, c, ms, JSON.stringify(names), noDeath ? 1 : 0, dodges, at).lastInsertRowid);
      seq++; cache.clear();
      const rank = ahead.get(boss, c, ms, ms, at, at, id).n + 1;
      return { first: before === null || ms < before, rank: rank <= top ? rank : 0 };
    },
    top(boss, challenge) {
      const key = boss + ':' + (challenge ? 1 : 0);
      if (!cache.has(key)) cache.set(key, list.all(boss, challenge ? 1 : 0, top).map(r => ({ ms: r.ms, names: JSON.parse(r.party), noDeath: Boolean(r.no_death), dodges: r.dodges, at: r.at })));
      return cache.get(key);
    },
  };
}
