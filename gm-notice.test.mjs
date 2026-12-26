// GM 보고서 08: 상단 공지 배너·점검 카운트다운
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSiteNotice, NOTICE_MAX } from './gm-notice.mjs';
import { createGmCommands } from './gm-commands.mjs';
import { clockText, freeTop } from './play/notice-banner.mjs';

test('공지: endsAt 계산·남은 시간·해제', () => {
  const n = createSiteNotice(), now = 1_000_000;
  assert.match(n.command('300 점검 예정', now), /300초/);
  assert.deepEqual(n.get(), { message: '점검 예정', startedAt: now, endsAt: now + 300000 });
  assert.equal(n.view(now + 1000).left, 299000);
  assert.equal(n.view(now + 999999).left, 0);   // 0에 닿아도 해제 전까지 남는다
  n.command('--sec 60 재시작', now);
  assert.equal(n.get().endsAt, now + 60000);
  n.command('--sec=90', now);
  assert.equal(n.get().message, '서버 점검/재시작 안내');
  n.command('3시에 점검해요', now);             // 숫자로 시작하는 글은 문구다
  assert.deepEqual([n.get().message, n.get().endsAt], ['3시에 점검해요', null]);
  n.command('--sec 0 2026 신년 이벤트', now);    // 패널의 '없음'
  assert.deepEqual([n.get().message, n.get().endsAt], ['2026 신년 이벤트', null]);
  for (const bad of ['', '   ', '--sec 99999999 x', '--sec -5 x', '가'.repeat(NOTICE_MAX + 1)]) n.command(bad, now);
  assert.equal(n.get().message, '2026 신년 이벤트');
  n.command('off', now); assert.equal(n.view(now), null);
  n.command('다시', now); n.command('CLEAR', now); assert.equal(n.get(), null);
});

test('공지: 권한 없는 호출은 아무것도 바꾸지 않는다', () => {
  const notice = createSiteNotice();
  const gm = createGmCommands({ notice, gm: { isAdmin: id => id === 'gm' }, players: () => [], record() {} });
  assert.equal(gm.run({ id: 'x', name: 'x' }, 'notice', '장난', 1).ok, false);
  assert.equal(notice.get(), null);
  assert.equal(gm.run({ id: 'gm', name: 'gm' }, 'notice', '안내', 1).ok, true);
  assert.equal(notice.get().message, '안내');
});

test('배너 화면: MM:SS 와 HUD 비켜 앉기', () => {
  assert.deepEqual([clockText(300000), clockText(59001), clockText(1000), clockText(0), clockText(-5)], ['05:00', '01:00', '00:01', '00:00', '00:00']);
  const size = { view: 844, box: 400 };
  assert.equal(freeTop(size, 30, [{ left: 0, right: 200, top: 8, bottom: 90 }], 8), 8);          // 옆에 있는 것은 무시
  assert.equal(freeTop(size, 30, [{ left: 300, right: 500, top: 20, bottom: 60 }, { left: 300, right: 500, top: 70, bottom: 90 }], 8), 94);
});

test('서버: 채팅·패널 API 로 송출, 신규 접속자 동기화, clear, 일반 유저 403', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-notice-')), file = join(dir, 'n.sqlite'), port = 8900 + Math.floor(Math.random() * 90);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  };
  const stop = async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => {
    const r = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  const poll = async p => (await post('/move', { id: p.token, dx: 0, dy: 0 })).body.siteNotice;

  await start();
  const boss = (await post('/join', { nickname: '운영자', species: 0 })).body;
  await stop();
  const db = new DatabaseSync(file);
  db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(boss.self);
  db.close();
  await start();
  const me = (await post('/join', { id: boss.token })).body;
  assert.equal(me.self, boss.self, 'GM 재입장');
  const gm = (await post('/join', { nickname: '보조', species: 0 })).body;   // 일반 유저

  // 일반 유저는 두 경로 모두 403
  assert.equal((await post('/gm', { id: gm.token, cmd: 'notice', arg: '장난 공지' })).status, 403);
  assert.equal((await post('/chat', { id: gm.token, message: '/gm notice 장난 공지' })).status, 403);
  assert.equal(await poll(gm), null);

  // 채팅 명령
  assert.equal((await post('/chat', { id: me.token, message: '/gm notice 300 곧 점검해요' })).status, 204);
  let seen = await poll(gm);
  assert.equal(seen.message, '곧 점검해요');
  assert.equal(seen.endsAt - seen.startedAt, 300000);
  assert.ok(seen.left > 290000 && seen.left <= 300000);
  const late = (await post('/join', { nickname: '늦게온이', species: 0 })).body;
  assert.equal(late.siteNotice.message, '곧 점검해요');   // 입장 응답에 바로 실린다
  assert.equal(late.siteNotice.endsAt, seen.endsAt);

  // 패널 API: 20자가 넘는 문구도 잘리지 않는다
  const long = '오늘 밤 열두 시에 서버를 점검하니 마을에서 기다려 주세요';
  assert.equal((await post('/gm', { id: me.token, cmd: 'notice', arg: '--sec 600 ' + long })).status, 200);
  seen = await poll(late);
  assert.deepEqual([seen.message, seen.endsAt - seen.startedAt], [long, 600000]);
  await post('/gm', { id: me.token, cmd: 'notice', arg: '--sec 0 ' + long });
  assert.deepEqual([(await poll(gm)).endsAt, (await poll(gm)).left], [null, null]);
  assert.equal((await post('/gm', { id: gm.token, cmd: 'notice', arg: 'clear' })).status, 403);
  assert.ok(await poll(gm));
  assert.equal((await post('/gm', { id: me.token, cmd: 'notice', arg: 'clear' })).status, 200);
  assert.equal(await poll(gm), null);
});
