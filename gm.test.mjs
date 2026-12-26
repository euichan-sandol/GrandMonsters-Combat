import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGm } from './gm.mjs';
import { gmFrame, dir8, turn, newFace, bob, DIRS, FACE_MS, ATTACK_ROW, HURT_ROW } from './play/gm-skin.mjs';

test('GM 권한은 DB 표에만 있고, hide·god 은 권한 없이는 켜지지 않으며 새로 시작하면 꺼져 있다', () => {
  const db = new DatabaseSync(':memory:'), gm = createGm(db);
  assert.equal(gm.set('a', 'god'), false); assert.equal(gm.god('a'), false);
  db.prepare('INSERT INTO gm_admins VALUES (?)').run('a');
  assert.equal(gm.set('a', 'god'), true); assert.equal(gm.set('a', 'hide'), true);
  assert.equal(createGm(db).god('a'), false);
  db.prepare('DELETE FROM gm_admins').run();   // 해제하면 토글도 바로 무효
  assert.equal(gm.god('a'), false); assert.equal(gm.hidden('a'), false);
});

test('GM 8방향: 45도 판정, 경계와 대각선 키 떼기에서 방향이 떨리지 않는다', () => {
  const at = (deg, prev) => DIRS[dir8(Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), prev)];
  assert.deepEqual([90, 45, 0, -45, -90, -135, 180, 135].map(d => at(d)), DIRS);   // 화면 좌표: 아래가 +
  assert.equal(at(28, DIRS.indexOf('e')), 'e'); assert.equal(at(35, DIRS.indexOf('e')), 'se');   // 경계 ±10도는 유지
  const face = newFace();
  assert.equal(DIRS[turn(face, 1, 1, 1000)], 'se');   // 서 있다가 출발: 바로
  assert.equal(DIRS[turn(face, 1, 0, 1050)], 'se');   // 키 하나를 먼저 뗀 순간: 유지
  assert.equal(DIRS[turn(face, 1, 0, 1140)], 'e');    // 계속 이어지면 전환
  assert.equal(DIRS[turn(face, -1, 0, 1180)], 'w');   // 반대로 돌기: 바로
});

test('GM 컷 고르기: 8방향 대기·걷기, 공격·피격·KO 줄, 정면 대기만 표정 순환', () => {
  assert.deepEqual([0, 130, 260, 390, 520].map(t => gmFrame('walk', t, 180, 3)), [[3, 0], [3, 1], [3, 2], [3, 3], [3, 0]]);
  assert.deepEqual([0, FACE_MS, FACE_MS * 3, FACE_MS * 4].map(t => gmFrame('idle', t)[1]), [0, 1, 3, 0]);
  assert.deepEqual(gmFrame('idle', FACE_MS, 180, 5), [5, 0]);
  assert.ok(FACE_MS >= 1800 && FACE_MS <= 2500);
  assert.deepEqual(gmFrame('attack', 190, 180), [ATTACK_ROW, 2]);
  assert.deepEqual(gmFrame('hit', 10), [HURT_ROW, 0]); assert.deepEqual(gmFrame('down', 5000), [HURT_ROW, 3]);
  assert.deepEqual([bob('walk', 1), bob('walk', 2), bob('idle', 1)], [-1, 0, 0]);
  const png = readFileSync('assets/gm-v2.3/gm_body_48x48.png');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [48 * 4, 48 * 10]);
});

test('서버: /gm 은 채팅에 올라가지 않고, 투명 GM 은 다른 사람 목록에서 빠진다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-')), dbPath = join(dir, 'g.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await new Promise(ok => setTimeout(ok, 100)); } }
  const post = async (path, body) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
  };
  const boss = (await post('/join', { nickname: '운영자', species: 0 })).body;
  const guest = (await post('/join', { nickname: '손님', species: 0 })).body;
  const move = async who => (await post('/move', { id: who.token, dx: 0, dy: 0 })).body;
  const say = async (who, message) => { await new Promise(ok => setTimeout(ok, 520)); return post('/chat', { id: who.token, message }); };
  const seenBy = async who => (await move(who)).players.find(p => p.name === '운영자');

  assert.equal((await seenBy(guest)).isAdmin, undefined);
  await say(boss, '/gm hide');   // 아직 권한 없음
  assert.ok(await seenBy(guest));
  execFileSync(process.execPath, ['gm-grant.mjs', '운영자'], { env: { ...process.env, GM_DB: dbPath } });
  assert.equal((await seenBy(guest)).isAdmin, true);
  await say(guest, '/gm hide'); await say(guest, '/gm god');
  assert.equal((await move(guest)).players.find(p => p.name === '손님').isAdmin, undefined);
  await say(boss, '/gm hide');
  assert.equal(await seenBy(guest), undefined);
  assert.equal((await seenBy(boss)).hidden, true);
  await say(boss, '/gm god');
  assert.equal((await seenBy(boss)).god, true);
  assert.ok((await move(guest)).messages.every(m => !String(m.content).startsWith('/gm')));
  await say(boss, '/gm hide');
  assert.ok(await seenBy(guest));

  const gm = async (who, cmd, arg) => post('/gm', { id: who.token, cmd, arg });
  const me = async who => (await move(who)).players.find(p => p.id === who.self);
  const selfId = async who => (await move(who)).self;
  boss.self = await selfId(boss); guest.self = await selfId(guest);
  // 일반 계정은 툴바 API 가 거절되고 채팅 명령도 아무 일이 없다
  for (const [cmd, arg] of [['bring', '운영자'], ['watch', '운영자'], ['healall'], ['sorry'], ['bonk'], ['warp', 'inn'], ['rare'], ['boss'], ['cold']]) assert.equal((await gm(guest, cmd, arg)).status, 403, cmd);
  await say(guest, '/gm warp inn');
  assert.equal((await move(guest)).zone, 'village');

  assert.equal((await gm(boss, 'warp', 'inn')).status, 200);
  assert.equal((await move(boss)).zone, 'inn');
  await gm(boss, 'bring', '손님');
  assert.equal((await move(guest)).zone, 'inn');
  await gm(boss, 'warp', 'village'); await gm(boss, 'watch', '손님');
  const watching = await move(boss);
  assert.equal(watching.zone, 'inn'); assert.equal((await me(boss)).hidden, true);
  await gm(boss, 'hide');

  // 뿅망치: 피해 없이 1초 동안 조금 밀려난다
  await gm(boss, 'warp', 'village'); await gm(boss, 'bring', '손님');
  const before = await me(guest), hp = (await move(guest)).life.hp, hurts = (await move(guest)).hurts.length;
  assert.match((await gm(boss, 'bonk')).body.text, /1명/);
  assert.equal((await me(boss)).pose.kind, 'bonk');
  for (let i = 0; i < 14; i++) { await new Promise(ok => setTimeout(ok, 100)); await move(guest); }
  const after = await me(guest), moved = Math.hypot((after.x - before.x) * 4.8, (after.y - before.y) * 2.7);
  assert.ok(moved > 8 && moved <= 25, 'knockback ' + moved);
  assert.equal((await move(guest)).life.hp, hp); assert.equal((await move(guest)).hurts.length, hurts);

  await gm(boss, 'sorry');
  assert.equal((await me(boss)).pose.kind, 'sorry');
  await post('/move', { id: boss.token, dx: 1, dy: 0 });
  assert.equal((await me(boss)).pose, undefined);

  // 전원 회복: 한기 해제
  await gm(boss, 'god'); await gm(boss, 'warp', 'snow'); await gm(boss, 'bring', '손님'); await gm(boss, 'cold');
  assert.equal((await me(boss)).dbg.cold, 3);
  assert.equal((await me(guest)).dbg, undefined);
  assert.match((await gm(boss, 'healall')).body.text, /2명/);
  assert.equal((await me(boss)).dbg.cold, 0);
  const full = (await move(boss)).life; assert.equal(full.hp, full.maxHp);
  assert.match((await gm(boss, 'rare')).body.text, /지급/);
});
