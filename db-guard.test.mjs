import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, guarded } from './db-guard.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));

test('busy_timeout 이 걸리고, 주기 작업의 저장 오류만 삼킨다', () => {
  const db = openDatabase(':memory:', 1234);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 1234);
  const logs = [];
  const locked = guarded(() => { throw Object.assign(new Error('database is locked'), { code: 'ERR_SQLITE_ERROR' }); }, '시험', { log: (...a) => logs.push(a), clock: () => 0 });
  locked(); locked();
  assert.equal(logs.length, 1);
  assert.throws(guarded(() => { throw new TypeError('버그'); }, '시험'), TypeError);
});

async function server(env, port) {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), ...env }, stdio: 'ignore' });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
  return { child, post: (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) }), stop: async () => { child.kill(); await once(child, 'exit'); } };
}

for (const [title, busy, port, expected] of [
  ['짧은 잠금은 기다렸다가 저장한다', 3000, 18795, 200],
  ['잠금이 길면 503 을 돌려주고 서버는 살아남아 복구된다', 100, 18796, 503],
]) test('서버: ' + title, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-db-')), file = join(dir, 'a.sqlite');
  const s = await server({ GM_DB: file, GM_BACKUP_DIR: join(dir, 'backups'), GM_BUSY_MS: String(busy) }, port);
  try {
    const { token: id } = await (await s.post('/join', { nickname: 'Locker', species: 0 })).json();
    const other = new DatabaseSync(file);
    other.exec('BEGIN EXCLUSIVE');
    const pending = s.post('/move', { id, dx: 1, dy: 0 });
    await wait(700);
    assert.equal(s.child.exitCode, null);
    other.exec('COMMIT'); other.close();
    assert.equal((await pending).status, expected);
    await wait(200);
    assert.equal((await s.post('/move', { id, dx: 0, dy: 0 })).status, 200);
    assert.equal(s.child.exitCode, null);
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); }
});
