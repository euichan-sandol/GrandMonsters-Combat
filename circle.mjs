// 서클 = 이 서버의 모든 캐릭터. 공용 상자(24칸)·입출고 기록·주간 보스 합산 버프.
import { CIRCLE } from './balance.mjs';
import { Refused } from './parcel.mjs';

// 한국 시간 월요일 00:00 에 바뀌는 주 이름(그 주 월요일 날짜)
export function weekKey(now) {
  const kst = new Date(now + 9 * 3600000);
  kst.setUTCDate(kst.getUTCDate() - (kst.getUTCDay() + 6) % 7);
  return kst.toISOString().slice(0, 10);
}

export function createCircle(db, { parcels }) {
  db.exec('CREATE TABLE IF NOT EXISTS circle_chest (slot INTEGER PRIMARY KEY AUTOINCREMENT, part TEXT NOT NULL, by_name TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS circle_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL, action TEXT NOT NULL, item TEXT NOT NULL, qty INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS circle_week (week TEXT PRIMARY KEY, kills INTEGER NOT NULL)');
  const rows = db.prepare('SELECT slot,part,by_name AS byName FROM circle_chest ORDER BY slot');
  const row = db.prepare('SELECT part FROM circle_chest WHERE slot=?');
  const insert = db.prepare('INSERT INTO circle_chest (part,by_name) VALUES (?,?)');
  const erase = db.prepare('DELETE FROM circle_chest WHERE slot=?');
  const write = db.prepare('INSERT INTO circle_log (at,name,action,item,qty) VALUES (?,?,?,?,?)');
  const trim = db.prepare('DELETE FROM circle_log WHERE id NOT IN (SELECT id FROM circle_log ORDER BY id DESC LIMIT ?)');
  const logs = db.prepare('SELECT at,name,action,item,qty FROM circle_log ORDER BY id DESC');
  const killRow = db.prepare('SELECT kills FROM circle_week WHERE week=?');
  const addKill = db.prepare('INSERT INTO circle_week (week,kills) VALUES (?,1) ON CONFLICT(week) DO UPDATE SET kills=kills+1');
  const record = (now, name, action, part) => { write.run(now, name, action, part.name, part.qty); trim.run(CIRCLE.logs); };

  let cache = null;   // 이번 주 처치 수(전투에서 자주 읽는다)
  const kills = now => {
    const week = weekKey(now);
    if (cache?.week !== week) cache = { week, kills: killRow.get(week)?.kills ?? 0 };
    return cache.kills;
  };
  return {
    kills,
    bossKill(now) { addKill.run(weekKey(now)); cache = null; },
    attack: now => kills(now) >= CIRCLE.weeklyKills ? CIRCLE.attack : 0,
    view(player, now) {
      return { slots: CIRCLE.slots, items: rows.all().map(r => ({ slot: r.slot, by: r.byName, ...JSON.parse(r.part) })), logs: logs.all(),
        mine: parcels.list(player.id), kills: kills(now), need: CIRCLE.weeklyKills, attack: CIRCLE.attack };
    },
    deposit(player, request, now) {
      return parcels.attempt(() => {
        if (rows.all().length >= CIRCLE.slots) throw new Refused('full');
        const part = parcels.take(player, request);
        insert.run(JSON.stringify(part), player.name);
        record(now, player.name, 'in', part);
        return { name: part.name };
      });
    },
    withdraw(player, slot, now) {
      return parcels.attempt(() => {
        const found = Number.isSafeInteger(slot) && row.get(slot);
        if (!found) throw new Refused('gone');
        const part = JSON.parse(found.part);
        erase.run(slot);
        parcels.give(player, part);
        record(now, player.name, 'out', part);
        return { name: part.name };
      });
    },
  };
}
