import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRecords } from './records.mjs';
import { FAME } from './balance.mjs';
import { near, SHORE_PLACES, pct } from './maps.mjs';
import { SHORE } from './shore-layout.mjs';
import { fmtTime, partyText, wallPages, snapshot, rankMark, myLine, newLeader } from './play/fame-wall.mjs';

const row = (ms, ...names) => ({ ms, names: names.length ? names : ['가'], noDeath: false, dodges: 0, at: ms });
const boss = (id, normal = [], challenge = []) => ({ boss: id, name: id, normal, challenge });

test('기록: 저장할 때만 번호가 오르고, 읽은 TOP 은 다시 쓰며, TOP 5 안의 순위를 돌려준다(같은 시간은 먼저 세운 쪽이 앞)', () => {
  const records = createRecords(new DatabaseSync(':memory:'));
  const add = (ms, at) => records.add({ boss: 'boss', challenge: false, ms, names: ['가'], noDeath: false, dodges: 0, at });
  assert.equal(records.seq(), 1);
  assert.deepEqual(add(50, 1), { first: true, rank: 1 });
  assert.equal(records.seq(), 2);
  const cached = records.top('boss', false);
  assert.equal(records.top('boss', false), cached, '번호가 같으면 다시 읽지 않는다');
  assert.equal(records.seq(), 2);
  assert.deepEqual(add(50, 2), { first: false, rank: 2 });
  assert.notEqual(records.top('boss', false), cached);
  for (const ms of [60, 70, 80]) add(ms, ms);
  assert.equal(add(FAME.top * 100, 9).rank, 0);
  assert.equal(add(65, 10).rank, 4);
});

test('큰 게시판: 챌린지 → 일반 순서로 빈 면을 건너뛰고, 전부 비면 안내 한 면', () => {
  const pages = wallPages([boss('a', [row(1)], []), boss('b', [row(2)], [row(3), row(4), row(5), row(6)])]);
  assert.deepEqual(pages.map(p => p.mode + ':' + p.boss), ['challenge:b', 'normal:a', 'normal:b']);
  assert.equal(pages[0].ranks.length, FAME.wallTop);
  assert.deepEqual(wallPages([boss('a')]), [{ empty: true }]);
});

test('큰 게시판: 시간·이름 표기, 순위 변동, 내 기록 줄, 1위가 바뀐 면', () => {
  assert.equal(fmtTime(12345), '12.3초');
  assert.equal(fmtTime(72400), '1분 12.4초');
  assert.equal(partyText(['a', 'b', 'c', 'd', 'e']), 'a, b, c 외 2명');
  const before = [boss('a', [row(20, '나'), row(30, '너')])], after = [boss('a', [row(10, '새'), row(20, '나'), row(30, '너')])];
  const seen = snapshot(before);
  assert.equal(rankMark(null, 'a', 'normal', row(10, '새'), 1), '');
  assert.equal(rankMark(seen, 'a', 'normal', row(10, '새'), 1), 'NEW');
  assert.equal(rankMark(seen, 'a', 'normal', row(20, '나'), 2), '▼1');
  assert.equal(rankMark(seen, 'a', 'normal', row(30, '너'), 1), '▲1');
  assert.equal(myLine(after[0].normal, '새'), '지금 1위예요');
  assert.equal(myLine([row(72400, '새'), row(80500, '너')], '너'), '내 최고 1분 20.5초 · 1위까지 8.1초');
  assert.equal(myLine(after[0].normal, '남'), 'TOP 5에 아직 없어요 · 원정 포탈에서 도전해 보세요');
  assert.equal(newLeader(null, after), null);
  assert.deepEqual(newLeader(before, after), { boss: 'a', mode: 'normal' });
  assert.equal(newLeader(after, after), null);
});

test('큰 게시판: 판 너비 어디에서든 40px 안이면 자세히 볼 수 있다', () => {
  const at = (x, y) => ({ zone: 'shore', ...pct(x, y) });
  assert.equal(near(at(SHORE.board.x - 90, SHORE.board.y + 30), SHORE_PLACES.fame), true);
  assert.equal(near(at(SHORE.board.x, SHORE.board.y + 60), SHORE_PLACES.fame), false);
  assert.equal(near(at(SHORE.board.x - 150, SHORE.board.y), SHORE_PLACES.fame), false);
});

test('서버: /move 의 fameSeq 는 쉼터에 있는 사람에게만 붙고, 다른 구역 응답에는 없다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fame-')), dbPath = join(dir, 'db.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); return; } catch { await sleep(100); } }
  };
  t.after(() => server.kill());
  await start();
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const a = await post('/join', { nickname: '구경꾼', species: 0 });
  const village = await post('/move', { id: a.token, dx: 0, dy: 0 });
  assert.equal(village.zone, 'village');
  assert.equal(JSON.stringify(village).includes('fameSeq'), false);
  server.kill(); await once(server, 'exit');
  const db = new DatabaseSync(dbPath);
  db.prepare("update characters set zone='shore', x=?, y=?").run(pct(...SHORE.entry).x, pct(...SHORE.entry).y);
  db.close();
  await start();
  await post('/join', { id: a.token });
  const shore = await post('/move', { id: a.token, dx: 0, dy: 0 });
  assert.equal(shore.zone, 'shore');
  assert.equal(shore.shore.fameSeq, 1);
});

test('서버: 명예의 전당에 아누비스와 심해 감시자 기록도 나온다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fame-all-')), dbPath = join(dir, 'db.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const seed = new DatabaseSync(dbPath), records = createRecords(seed);
  for (const [boss, challenge] of [['anubis', false], ['anubis', true], ['abyssal_sanctum', false], ['abyssal_sanctum', true]])
    records.add({ boss, challenge, ms: 90000, names: ['가'], noDeath: true, dodges: 1, at: 1 });
  seed.close();
  const server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await sleep(100); } }
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  const a = await post('/join', { nickname: '기록꾼', species: 0 });
  const { fame } = await post('/fame', { id: a.token });
  assert.deepEqual(fame.map(b => b.boss), ['boss', 'mushroom', 'altar', 'throne', 'anubis', 'abyssal_sanctum']);
  const [anubis, abyss] = fame.slice(4);
  assert.deepEqual([anubis.name, anubis.normal.length, anubis.challenge.length], ['태양신 아누비스', 1, 1]);
  assert.deepEqual([abyss.name, abyss.normal.length, abyss.challenge.length], ['심해 감시자', 1, 1]);
  assert.deepEqual(wallPages(fame).map(p => p.mode + ':' + p.boss), ['challenge:anubis', 'challenge:abyssal_sanctum', 'normal:anubis', 'normal:abyssal_sanctum']);
});

