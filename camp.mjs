// 모닥불 캠핑존: 곁에 있으면 빨리 낫고, 20초를 머물면 [캠핑의 온기](사냥 경험치·골드 +10%, 20분).
// 4명 이상이 함께 머물면 [축제의 온기](+15%, 30분)로 승급한다.
import { CAMP, FESTIVAL } from './balance.mjs';
import { SHORE } from './shore-layout.mjs';

export const nearFire = p => p.zone === 'shore' && Math.hypot(p.x * 4.8 - SHORE.fire.x, p.y * 2.7 - SHORE.fire.y) <= CAMP.radius;

export function createCamp(db) {
  db.exec('CREATE TABLE IF NOT EXISTS camp_buff (character_id TEXT PRIMARY KEY, until INTEGER NOT NULL)');
  const find = db.prepare('SELECT until FROM camp_buff WHERE character_id=?');
  const put = db.prepare('INSERT INTO camp_buff (character_id,until) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET until=excluded.until');
  const saved = new Map(), since = new Map();   // 캐릭터 id → 저장한 만료 시각 / 머물기 시작
  const until = id => { if (!saved.has(id)) saved.set(id, find.get(id)?.until ?? 0); return saved.get(id); };
  db.exec('CREATE TABLE IF NOT EXISTS camp_festival (character_id TEXT PRIMARY KEY, until INTEGER NOT NULL)');
  const findF = db.prepare('SELECT until FROM camp_festival WHERE character_id=?');
  const putF = db.prepare('INSERT INTO camp_festival (character_id,until) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET until=excluded.until');
  const feast = new Map();
  const feastUntil = id => { if (!feast.has(id)) feast.set(id, findF.get(id)?.until ?? 0); return feast.get(id); };
  const festival = (id, now = Date.now()) => Math.max(0, feastUntil(id) - now);
  const left = (id, now) => Math.max(0, until(id) - now, festival(id, now));
  return {
    left, festival,
    warm: id => since.has(id),
    bonus: (id, now = Date.now()) => festival(id, now) ? { xp: 1 + FESTIVAL.xp, gold: 1 + FESTIVAL.gold }
      : left(id, now) ? { xp: 1 + CAMP.xp, gold: 1 + CAMP.gold } : { xp: 1, gold: 1 },
    // active(p): 지금 쉴 수 있는 사람(접속 중·결투 중 아님·쓰러지지 않음)
    step(now, players, active = () => true) {
      const here = new Set();
      for (const p of players) {
        if (!nearFire(p) || !active(p)) continue;
        here.add(p.id);
        if (!since.has(p.id)) since.set(p.id, now);
        if (now - since.get(p.id) < CAMP.dwellMs) continue;
        const next = now + CAMP.buffMs;
        if (next - until(p.id) >= 5000) { put.run(p.id, next); saved.set(p.id, next); }   // 저장은 5초에 한 번
      }
      for (const id of since.keys()) if (!here.has(id)) since.delete(id);
      // 축제: 4명 이상이 모여 있으면, 온기를 가졌거나 20초를 채운 사람이 승급한다
      if (here.size >= FESTIVAL.count) for (const id of here) {
        if (!(until(id) > now || now - since.get(id) >= CAMP.dwellMs)) continue;
        const next = now + FESTIVAL.buffMs;
        if (next - feastUntil(id) >= 5000) { putF.run(id, next); feast.set(id, next); }
      }
    },
  };
}
