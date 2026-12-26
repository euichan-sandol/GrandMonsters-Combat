// 저장 파일 자동 백업: 서버를 켤 때와 켜 둔 동안 하루 1회 사본을 남기고 최근 7개만 둔다.
// 캐릭터가 하나도 없는 저장 파일은 백업하지 않는다(빈 파일이 예전 백업을 밀어내지 않게).
import { mkdirSync, readdirSync, unlinkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = /^save-\d{8}-\d{6}\.sqlite$/;

export function backupNow(db, dir, { keep = 7, now = new Date() } = {}) {
  if (!db.prepare('SELECT COUNT(*) AS n FROM characters').get().n) return null;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const name = 'save-' + stamp + '.sqlite';
  // 드라이브 폴더에 직접 쓰지 않고, 임시 폴더에 온전한 사본을 만든 뒤 복사한다.
  const temp = join(tmpdir(), 'grandmonsters-' + process.pid + '-' + name);
  db.exec("VACUUM INTO '" + temp.replaceAll("'", "''") + "'");
  try {
    mkdirSync(dir, { recursive: true });
    copyFileSync(temp, join(dir, name));
  } finally { unlinkSync(temp); }
  for (const old of readdirSync(dir).filter(f => NAME.test(f)).sort().slice(0, -keep)) unlinkSync(join(dir, old));
  return name;
}

export function startBackups(db, dir, everyMs = 24 * 60 * 60 * 1000) {
  const run = () => {
    try { const name = backupNow(db, dir); if (name) console.log('저장 파일 백업:', join(dir, name)); }
    catch (error) { console.warn('저장 파일 백업 실패:', error.message); }
  };
  run();
  setInterval(run, everyMs).unref();
}
