// 천공 성채의 입장 조건·하루 입장 횟수(00:00 KST 초기화)·깃털 교환. 수치는 balance.mjs SKY, 판정은 서버만 한다.
import { SKY } from './balance.mjs';

export const kstDay = now => new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const WHY = {
  party: '천공 성채는 정확히 4인 파티만 들어갈 수 있어요.',
  away: name => name + '님이 입구에 모여 있지 않아요.',
  down: name => name + '님은 지금 입장할 수 없는 상태예요.',
  level: name => name + '님은 Lv.99가 아니에요.',
  awakening: name => name + '님은 2차 각성이 필요해요.',
  clear: name => name + '님은 심해 감시자를 먼저 처치해야 해요.',
  daily: name => name + '님은 오늘 입장 횟수를 모두 썼어요. 00:00(KST)에 초기화돼요.',
};

export function createSkyEntry(db, { config = SKY } = {}) {
  db.exec('CREATE TABLE IF NOT EXISTS sky_daily (character_id TEXT PRIMARY KEY, day TEXT NOT NULL, used INTEGER NOT NULL)');
  const find = db.prepare('SELECT day,used FROM sky_daily WHERE character_id=?');
  const put = db.prepare('INSERT INTO sky_daily (character_id,day,used) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET day=excluded.day,used=excluded.used');
  const used = (id, now) => { const row = find.get(id); return row?.day === kstDay(now) ? row.used : 0; };
  const left = (id, now) => Math.max(0, config.daily - used(id, now));
  // members: [{ id, name, level, rebirth, awakening, cleared, ready, near }]. 들어갈 수 없으면 까닭을 돌려준다
  function check(members, now) {
    if (members.length !== config.partySize) return { reason: 'party', text: WHY.party };
    for (const m of members) {
      const why = !m.near ? 'away' : !m.ready ? 'down' : !(m.level >= config.level || m.rebirth > 0) ? 'level'
        : !m.awakening ? 'awakening' : !m.cleared ? 'clear' : !left(m.id, now) ? 'daily' : null;
      if (why) return { reason: why, text: WHY[why](m.name) };
    }
    return null;
  }
  // 입장하는 순간 모두의 횟수를 1회씩 쓴다(부르는 쪽이 트랜잭션으로 감싼다)
  function charge(ids, now) { for (const id of ids) put.run(id, kstDay(now), used(id, now) + 1); }
  return { left, check, charge };
}
