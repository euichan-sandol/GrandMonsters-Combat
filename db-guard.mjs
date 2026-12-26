// 다른 프로세스(백업·점검 스크립트·드라이브 동기화)가 저장 파일을 잡고 있어도 서버가 꺼지지 않게 한다.
import { DatabaseSync } from 'node:sqlite';
import { DB_PRAGMA } from './balance.mjs';

export const BUSY_MS = Number(process.env.GM_BUSY_MS || DB_PRAGMA.busyMs);

// busy_timeout: 잠겨 있으면 바로 실패하지 않고 이 시간까지 기다렸다 다시 시도한다
export function openDatabase(path, busyMs = BUSY_MS) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=' + Math.max(0, Math.floor(busyMs)));
  // WAL: 쓰는 중에도 읽을 수 있고, 갑자기 꺼져도 저장 파일이 덜 상한다. 켜지 못하면 기존 방식 그대로 쓴다.
  try {
    const mode = db.prepare('PRAGMA journal_mode=WAL').get().journal_mode;
    if (mode !== 'wal' && mode !== 'memory') console.warn('WAL 모드를 켜지 못했습니다:', mode);
  } catch (error) { console.warn('WAL 모드를 켜지 못했습니다:', error.message); }
  // NORMAL: WAL 에서는 커밋마다 디스크를 기다리지 않는다. 파일은 안 깨지지만 정전 때 마지막 몇 건은 사라질 수 있다
  try { db.exec('PRAGMA synchronous=' + DB_PRAGMA.synchronous); } catch (error) { console.warn('synchronous 설정 실패:', error.message); }
  return db;
}

// 재화·아이템이 바뀌는 일은 여기로 묶는다. 겹쳐 불러도 되며(SAVEPOINT), 실패하면 그 묶음 전체를 되돌린다.
const depths = new WeakMap();
export const inTransaction = db => (depths.get(db) ?? 0) > 0;
export function transaction(db, fn) {
  const depth = depths.get(db) ?? 0, name = 'gm' + depth;
  db.exec(depth ? 'SAVEPOINT ' + name : 'BEGIN IMMEDIATE');
  depths.set(db, depth + 1);
  try {
    const result = fn();
    db.exec(depth ? 'RELEASE ' + name : 'COMMIT');
    return result;
  } catch (error) {
    try { db.exec(depth ? 'ROLLBACK TO ' + name + '; RELEASE ' + name : 'ROLLBACK'); } catch { /* 이미 되돌려진 경우 */ }
    throw error;
  } finally { depths.set(db, depth); }
}

export const isDbError = error => error?.code === 'ERR_SQLITE_ERROR';

// 주기 작업용: 저장소 오류는 경고만 남기고 다음 주기에 다시 한다(경고는 quietMs 에 한 번). 다른 오류는 그대로 던진다.
export function guarded(fn, label, { log = console.warn, quietMs = 5000, clock = Date.now } = {}) {
  let warnedAt = -Infinity;
  return (...args) => {
    try { return fn(...args); }
    catch (error) {
      if (!isDbError(error)) throw error;
      if (clock() - warnedAt >= quietMs) { warnedAt = clock(); log(label + ' 저장 실패(다음 주기에 다시 시도):', error.message); }
    }
  };
}
