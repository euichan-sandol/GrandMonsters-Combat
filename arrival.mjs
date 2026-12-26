// 신규 캐릭터의 오프닝 감상 여부(seen_opening)와 첫 소환 시간. 값은 characters 표에 있어 보관 코드·백업에 함께 남는다.
export const SUMMON_MS = 1500;

export function createArrival(db) {
  if (!db.prepare('PRAGMA table_info(characters)').all().some(c => c.name === 'seen_opening')) {
    db.exec('ALTER TABLE characters ADD COLUMN seen_opening INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE characters SET seen_opening=1');   // 이미 하던 캐릭터에게는 띄우지 않는다
  }
  if (!db.prepare('PRAGMA table_info(characters)').all().some(c => c.name === 'seen_tutorial')) {
    db.exec('ALTER TABLE characters ADD COLUMN seen_tutorial INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE characters SET seen_tutorial=1');
  }
  const read = db.prepare('SELECT seen_opening AS seen FROM characters WHERE id=?');
  const readTutorial = db.prepare('SELECT seen_tutorial AS seen FROM characters WHERE id=?');
  const markDone = db.prepare('UPDATE characters SET seen_tutorial=1 WHERE id=?');
  const mark = db.prepare('UPDATE characters SET seen_opening=1 WHERE id=? AND seen_opening=0');
  return {
    seen: id => read.get(id)?.seen !== 0,
    seenTutorial: id => readTutorial.get(id)?.seen !== 0,
    markTutorial: id => { markDone.run(id); },
    markSeen: id => mark.run(id).changes === 1,   // 처음 한 번만 true → 그때만 소환 연출
  };
}
export const summoning = (player, now) => Boolean(player?.summon) && now - player.summon.at < SUMMON_MS;
