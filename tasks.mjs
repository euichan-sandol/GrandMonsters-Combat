// 일일·주간 과제. 따로 받지 않아도 저절로 세고, 게시판에서 보상을 한 번 받는다.
// 초기화는 한국 시간 기준: 일일은 매일 00:00, 주간은 월요일 00:00.
const KST = 9 * 3600000, DAY = 86400000;

export const TASKS = [
  { id: 'd-hunt', board: 'daily', title: '오늘의 사냥', target: '몬스터', unit: '마리', verb: '처치', on: 'kill', need: 30, gold: 200, xp: 200, shards: 15 },
  { id: 'd-boss', board: 'daily', title: '오늘의 원정', target: '보스', unit: '회', verb: '처치 참여', on: 'boss', need: 1, gold: 200, xp: 250, shards: 20 },
  { id: 'd-quest', board: 'daily', title: '게시판 심부름', target: '반복·현상수배 의뢰 보상', unit: '회', verb: '받기', on: 'quest', need: 1, gold: 100, xp: 100, shards: 10 },
  { id: 'w-hunt', board: 'weekly', title: '주간 토벌', target: '몬스터', unit: '마리', verb: '처치', on: 'kill', need: 300, gold: 1000, xp: 1000, shards: 100 },
  { id: 'w-boss', board: 'weekly', title: '보스 사냥꾼', target: '보스', unit: '회', verb: '처치 참여', on: 'boss', need: 5, gold: 1500, xp: 1500, shards: 150 },
  { id: 'w-party', board: 'weekly', title: '함께라면 든든', target: '파티로 보스', unit: '회', verb: '처치', on: 'partyboss', need: 1, gold: 800, xp: 800, shards: 80 },
];

// 이번 기간의 이름(한국 날짜). 주간은 그 주 월요일 날짜
export function periodOf(board, now) {
  const local = new Date(now + KST), day = board === 'weekly' ? (local.getUTCDay() + 6) % 7 : 0;
  return new Date(local.getTime() - day * DAY).toISOString().slice(0, 10);
}
// 다음 초기화 시각(ms)
export const resetAt = (board, now) => Date.parse(periodOf(board, now) + 'T00:00:00+09:00') + (board === 'weekly' ? 7 : 1) * DAY;

export function createTasks(db, rewards) {
  db.exec('CREATE TABLE IF NOT EXISTS quest_period (character_id TEXT NOT NULL, quest TEXT NOT NULL, period TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (character_id,quest))');
  const find = db.prepare('SELECT period,count,claimed FROM quest_period WHERE character_id=? AND quest=?');
  // 기간이 바뀌었으면 처음부터 다시 센다
  const bump = db.prepare(`INSERT INTO quest_period (character_id,quest,period,count) VALUES (?,?,?,1)
    ON CONFLICT(character_id,quest) DO UPDATE SET
      count=CASE WHEN quest_period.period=excluded.period THEN MIN(quest_period.count+1, ?) ELSE 1 END,
      claimed=CASE WHEN quest_period.period=excluded.period THEN quest_period.claimed ELSE 0 END,
      period=excluded.period`);
  const mark = db.prepare('UPDATE quest_period SET claimed=1 WHERE character_id=? AND quest=?');
  const current = (id, q, now) => { const row = find.get(id, q.id); return row?.period === periodOf(q.board, now) ? row : null; };

  return {
    has: questId => TASKS.some(q => q.id === questId),
    add(id, on, now = Date.now()) {
      for (const q of TASKS) if (q.on === on) bump.run(id, q.id, periodOf(q.board, now), q.need);
    },
    view(id, now = Date.now()) {
      return TASKS.map(({ on, ...q }) => {
        const row = current(id, { ...q }, now), count = row?.count ?? 0;
        return { ...q, count, state: row?.claimed ? 'claimed' : count >= q.need ? 'ready' : 'active', resetAt: resetAt(q.board, now) };
      });
    },
    claim(id, questId, now = Date.now()) {
      const q = TASKS.find(t => t.id === questId);
      if (!q) return { ok: false, reason: 'unknown' };
      return rewards.transact(() => {
        const row = current(id, q, now);
        if (row?.claimed) return { ok: false, reason: 'claimed' };
        if (!row || row.count < q.need) return { ok: false, reason: 'unfinished' };
        mark.run(id, q.id);
        rewards.grant({ characterId: id, xp: q.xp, gold: q.gold, shards: q.shards });
        return { ok: true, reward: { title: q.title, gold: q.gold, xp: q.xp, shards: q.shards } };
      });
    },
  };
}
