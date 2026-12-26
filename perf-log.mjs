// 설정의 [성능/버그 제보]: 단말이 보낸 수치를 perf_log 에 남긴다. 구역·이름·시각은 서버 것을 쓴다.
export const PERF_LOG = { cooldownMs: 60000, keep: 2000, memo: 100, errors: 3, errorText: 160 };

const num = (value, max) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value * 100) / 100 : null;
const text = (value, max) => typeof value === 'string' ? [...value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim()].slice(0, max).join('') : '';

export function createPerfLog(db, config = PERF_LOG) {
  db.exec('CREATE TABLE IF NOT EXISTS perf_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, character_id TEXT NOT NULL, name TEXT NOT NULL, zone TEXT NOT NULL, fps REAL, frame_ms REAL, worst_ms REAL, width INTEGER, height INTEGER, dpr REAL, lite INTEGER NOT NULL, errors TEXT NOT NULL, memo TEXT NOT NULL)');
  const last = db.prepare('SELECT MAX(at) AS at FROM perf_log WHERE character_id=?');
  const insert = db.prepare('INSERT INTO perf_log (at,character_id,name,zone,fps,frame_ms,worst_ms,width,height,dpr,lite,errors,memo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const trim = db.prepare('DELETE FROM perf_log WHERE id <= (SELECT MAX(id) FROM perf_log) - ?');
  return {
    add(player, report, now) {
      const wait = config.cooldownMs - (now - (last.get(player.id).at ?? -Infinity));
      if (wait > 0) return { ok: false, reason: 'cooldown', wait };
      const r = report && typeof report === 'object' ? report : {};
      const errors = (Array.isArray(r.errors) ? r.errors : []).slice(-config.errors).map(e => text(e, config.errorText)).filter(Boolean);
      insert.run(now, player.id, player.name, player.zone, num(r.fps, 1000), num(r.ms, 60000), num(r.worst, 60000),
        num(r.w, 20000), num(r.h, 20000), num(r.dpr, 16), r.lite ? 1 : 0, JSON.stringify(errors), text(r.memo, config.memo));
      trim.run(config.keep);
      return { ok: true };
    },
  };
}
