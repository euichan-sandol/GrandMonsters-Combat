// 처치 퀘스트. 한 번에 하나, 완료하면 보상을 바로 주고 다음 의뢰가 게시된다.
export const HUNTS = [
  { id: 'slime', title: '슬라임 처치', type: 'slime', need: 6, gold: 30, xp: 40 },
  { id: 'acorn', title: '도토리 처치', type: 'acorn', need: 6, gold: 40, xp: 50 },
  { id: 'mushroom', title: '버섯 처치', type: 'mushroom', need: 6, gold: 90, xp: 120 },
];

export function createQuests(db, rewards) {
  db.exec('CREATE TABLE IF NOT EXISTS quests (character_id TEXT PRIMARY KEY, active TEXT, count INTEGER NOT NULL DEFAULT 0, cleared INTEGER NOT NULL DEFAULT 0)');
  const find = db.prepare('SELECT active,count,cleared FROM quests WHERE character_id=?');
  const save = db.prepare('INSERT INTO quests (character_id,active,count,cleared) VALUES (?,?,?,?) ON CONFLICT(character_id) DO UPDATE SET active=excluded.active,count=excluded.count,cleared=excluded.cleared');
  const row = id => find.get(id) ?? { active: null, count: 0, cleared: 0 };
  const done = new Map();   // 방금 끝낸 퀘스트(화면 알림용)
  let seq = Date.now();
  const hunt = id => HUNTS.find(q => q.id === id);

  return {
    view(id, now = Date.now()) {
      const r = row(id), active = hunt(r.active), last = done.get(id);
      return {
        active: active ? { ...active, count: r.count } : null,
        offer: active ? null : HUNTS[r.cleared % HUNTS.length],
        done: last && now - last.at < 4000 ? { seq: last.seq, title: last.title, gold: last.gold, xp: last.xp } : null,
      };
    },
    // 게시 중인 의뢰만 받을 수 있다
    accept(id, questId) {
      const r = row(id);
      if (r.active) return { ok: false, reason: 'busy' };
      if (HUNTS[r.cleared % HUNTS.length].id !== questId) return { ok: false, reason: 'not-offered' };
      save.run(id, questId, 0, r.cleared);
      return { ok: true };
    },
    abandon(id) {
      const r = row(id);
      if (!r.active) return { ok: false, reason: 'none' };
      save.run(id, null, 0, r.cleared);
      return { ok: true };
    },
    kill(id, type, now = Date.now()) {
      const r = row(id), q = hunt(r.active);
      if (!q || q.type !== type) return false;
      if (r.count + 1 < q.need) { save.run(id, q.id, r.count + 1, r.cleared); return false; }
      save.run(id, null, 0, r.cleared + 1);
      rewards.rewardBoss({ characterId: id, xp: q.xp, gold: q.gold });
      done.set(id, { seq: ++seq, title: q.title, gold: q.gold, xp: q.xp, at: now });
      return true;
    },
  };
}
