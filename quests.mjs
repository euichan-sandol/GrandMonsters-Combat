// 마을 게시판 반복 의뢰. 함께 받을 수 있고, 다 채운 뒤 게시판에서 보상을 받으면 바로 다시 받는다.
// zone 이 있으면 그 지역 몬스터(types 생략 시 전부)만 센다. board: 'hunt' 반복 의뢰, 'boss' 현상수배.
export const HUNTS = [
  { id: 'meadow', board: 'hunt', title: '초원 정리', target: '초원 몬스터', unit: '마리', types: ['slime', 'acorn', 'mushroom', 'goblin', 'armedGoblin', 'boar', 'golem', 'skeletonKnight'], need: 5, gold: 40, xp: 38, shards: 5 },
  { id: 'goblins', board: 'hunt', title: '고블린 소탕', target: '고블린', unit: '마리', types: ['goblin', 'armedGoblin'], need: 3, gold: 90, xp: 90, shards: 10 },
  { id: 'forest', board: 'hunt', title: '어두운 숲 순찰', target: '숲 선공 몬스터', unit: '마리', zone: 'dark', need: 8, gold: 220, xp: 220, shards: 20 },
  { id: 'volcano', board: 'hunt', title: '화산 유적 돌파', target: '유적 몬스터', unit: '마리', zone: 'volcano', need: 8, gold: 450, xp: 450, shards: 40 },
  { id: 'kkurtan', board: 'boss', title: '멧돼지 현상수배', target: '꾸르탄', unit: '회', types: ['boss'], need: 1, gold: 150, xp: 150, shards: 25 },
  { id: 'spore', board: 'boss', title: '포자왕 현상수배', target: '버섯킹', unit: '회', types: ['mush'], need: 1, gold: 250, xp: 240, shards: 35 },
  { id: 'golem', board: 'boss', title: '용암 군주 현상수배', target: '골렘 로드', unit: '회', types: ['golem_lord'], need: 1, gold: 500, xp: 500, shards: 60 },
];
const counts = (q, type, zone) => (!q.zone || q.zone === zone) && (!q.types || q.types.includes(type));

export function createQuests(db, rewards) {
  // 줄이 있으면 받은 의뢰. 캐릭터 DB 안이라 자동 백업에 함께 들어간다.
  db.exec('CREATE TABLE IF NOT EXISTS quest_board (character_id TEXT NOT NULL, quest TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (character_id, quest))');
  const find = db.prepare('SELECT count FROM quest_board WHERE character_id=? AND quest=?');
  const insert = db.prepare('INSERT OR IGNORE INTO quest_board (character_id,quest,count) VALUES (?,?,0)');
  const bump = db.prepare('UPDATE quest_board SET count=count+1 WHERE character_id=? AND quest=? AND count<?');
  const remove = db.prepare('DELETE FROM quest_board WHERE character_id=? AND quest=?');
  const done = new Map();   // 방금 받은 보상(화면 알림용)
  let seq = Date.now();
  const hunt = id => HUNTS.find(q => q.id === id);

  return {
    view(id, now = Date.now()) {
      const last = done.get(id);
      return {
        list: HUNTS.map(({ types, zone, ...q }) => {
          const row = find.get(id, q.id), count = row?.count ?? 0;
          return { ...q, count, state: !row ? 'open' : count >= q.need ? 'ready' : 'active' };
        }),
        done: last && now - last.at < 4000 ? { seq: last.seq, title: last.title, gold: last.gold, xp: last.xp, shards: last.shards } : null,
      };
    },
    // 일일·주간 과제 보상도 같은 완료 알림으로 보여 준다
    announce(id, reward, now = Date.now()) { done.set(id, { seq: ++seq, ...reward, at: now }); },
    accept(id, questId) {
      if (!hunt(questId)) return { ok: false, reason: 'unknown' };
      return insert.run(id, questId).changes === 1 ? { ok: true } : { ok: false, reason: 'busy' };
    },
    abandon(id, questId) {
      return remove.run(id, questId ?? '').changes === 1 ? { ok: true } : { ok: false, reason: 'none' };
    },
    claim(id, questId, now = Date.now()) {
      const q = hunt(questId);
      if (!q) return { ok: false, reason: 'unknown' };
      return rewards.transact(() => {
        const row = find.get(id, q.id);
        if (!row) return { ok: false, reason: 'none' };
        if (row.count < q.need) return { ok: false, reason: 'unfinished' };
        remove.run(id, q.id);
        rewards.grant({ characterId: id, xp: q.xp, gold: q.gold, shards: q.shards });
        done.set(id, { seq: ++seq, title: q.title, gold: q.gold, xp: q.xp, shards: q.shards, at: now });
        return { ok: true };
      });
    },
    // 한 번에 받기: 끝낸 의뢰·과제 보상을 모두 받고, 안 받은 의뢰를 모두 수락한다
    claimAll(id, tasks, now = Date.now()) {
      return rewards.transact(() => {
        const total = { gold: 0, xp: 0, shards: 0 };
        let claimed = 0, accepted = 0;
        const add = reward => { claimed++; for (const key in total) total[key] += reward[key]; };
        // 의뢰를 먼저 받아야 '게시판 심부름' 과제도 같은 번에 끝난다
        for (const q of HUNTS) if (this.claim(id, q.id, now).ok) { add(q); tasks.add(id, 'quest', now); }
        for (const t of tasks.view(id, now)) if (t.state === 'ready' && tasks.claim(id, t.id, now).ok) add(t);
        for (const q of HUNTS) accepted += Number(insert.run(id, q.id).changes);
        if (claimed) done.set(id, { seq: ++seq, title: '한 번에 받기', ...total, at: now });
        return claimed || accepted ? { ok: true, claimed, accepted, ...total } : { ok: false, reason: 'nothing' };
      });
    },
    kill(id, type, zone = 'field') {
      for (const q of HUNTS) if (counts(q, type, zone)) bump.run(id, q.id, q.need);
    },
  };
}
