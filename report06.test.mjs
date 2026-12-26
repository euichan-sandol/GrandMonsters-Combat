// GM 보고서 06: 쉼터 게시판 +24px·배너 숨김, 협곡 모래폭풍 CSS 레이어, 성능/버그 제보
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SHORE, nearBoard } from './shore-layout.mjs';
import { SHORE_PLACES, isBlocked } from './maps.mjs';
import { createPerfLog, PERF_LOG } from './perf-log.mjs';
import { createSampler } from './play/perf-report.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');

test('명예의 전당 게시판은 24px 내려갔고 충돌·상호작용·그림이 같이 옮겨졌다', () => {
  const { x, y, w, h } = SHORE.board;
  assert.equal(y, 204 + 24);
  assert.equal(isBlocked('shore', x, y - 4), true);
  assert.equal(isBlocked('shore', x, y - 30), false);
  assert.ok(Math.abs(SHORE_PLACES.fame.y * 2.7 - y) < 0.01);
  const css = read('./play/fame-wall.mjs');
  assert.ok(css.includes('top:' + ((y - h) / 2.7).toFixed(3) + '%') && css.includes('Math.round(' + y + ' / 2.7 * 10)'));
  // 배너: 게시판에서 60px 안이면 숨김
  assert.equal(nearBoard(x, y + 60), true);
  assert.equal(nearBoard(x, y + 61), false);
  assert.equal(nearBoard(x - w / 2 - 60, y - 50), true);
  assert.equal(nearBoard(x, y - h - 61), false);
  assert.equal(nearBoard(...SHORE.entry), false);
  assert.match(read('./play/step4-ui.mjs'), /bar\.classList\.toggle\('faded', state\.zone === 'shore'/);
});

test('모래폭풍은 transform 으로만 흐르고, 저사양은 정적 틴트다', () => {
  const html = read('./play/index.html');
  assert.match(html, /@keyframes sandblow\{to\{transform:translateX\(/);
  assert.doesNotMatch(html, /@keyframes sandblow\{to\{background-position/);
  assert.match(html, /#desert-storm::before,#temple-storm::before\{[^}]*animation:sandblow[^}]*will-change:transform/);
  assert.match(html, /body\.lite #desert-storm::before,body\.lite #temple-storm::before\{display:none\}/);
});

test('성능 수집: 긴 공백은 빼고 평균을 내며, 에러는 최근 3개만 주소 뒤를 지워 남긴다', () => {
  const s = createSampler();
  for (const t of [0, 20, 40, 5000, 5020]) s.frame(t);
  for (const n of [1, 2, 3, 4]) s.error('e' + n + ' http://x/a.mjs?token=secret:3');
  const out = s.summary();
  assert.deepEqual([out.fps, out.ms, out.worst, out.errors.length], [50, 20, 20, 3]);
  assert.ok(!out.errors.join().includes('secret') && out.errors[0].startsWith('e2'));
});

test('perf_log: 기록하고 쿨타임 안에는 거절한다. 이상한 값은 버린다', () => {
  const db = new DatabaseSync(':memory:'), log = createPerfLog(db), p = { id: 'a', name: '갑', zone: 'canyon' };
  assert.deepEqual(log.add(p, { fps: 41.5, ms: 24.1, worst: 90, w: 844, h: 390, dpr: 3, lite: true, errors: ['x'], memo: '끊겨요\n' + '가'.repeat(200) }, 1000), { ok: true });
  assert.deepEqual(log.add(p, {}, 1000 + PERF_LOG.cooldownMs - 1), { ok: false, reason: 'cooldown', wait: 1 });
  assert.equal(log.add(p, { fps: 'no', w: -1, errors: 'bad' }, 1000 + PERF_LOG.cooldownMs).ok, true);
  const rows = db.prepare('SELECT * FROM perf_log ORDER BY id').all();
  assert.deepEqual([rows.length, rows[0].name, rows[0].zone, rows[0].fps, rows[0].lite, [...rows[0].memo].length], [2, '갑', 'canyon', 41.5, 1, PERF_LOG.memo]);
  assert.deepEqual([rows[1].fps, rows[1].width, rows[1].errors], [null, null, '[]']);
});

test('서버: /perf-report 는 캐릭터명·서버의 구역으로 남기고 다시 보내면 429', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-r06-')), file = join(dir, 'r.sqlite'), port = 8800 + Math.floor(Math.random() * 90);
  const server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
  t.after(async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await fetch('http://127.0.0.1:' + port + '/perf-report.mjs')).status, 200);
  const me = await (await post('/join', { nickname: '제보자', species: 0 })).json();
  assert.equal((await post('/perf-report', { id: 'nobody', report: {} })).status, 404);
  assert.equal((await post('/perf-report', { id: me.token, report: { fps: 58, zone: 'fake', memo: '테스트' } })).status, 200);
  const again = await post('/perf-report', { id: me.token, report: {} });
  assert.equal(again.status, 429);
  assert.equal((await again.json()).reason, 'cooldown');
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = db.prepare('SELECT name,zone,fps,memo FROM perf_log').all().map(r => ({ ...r }));
  db.close();
  assert.deepEqual(rows, [{ name: '제보자', zone: 'village', fps: 58, memo: '테스트' }]);
});
