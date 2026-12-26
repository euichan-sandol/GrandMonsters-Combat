import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { screenFor, lastSeen, PER_PAGE } from './play/roster.mjs';

async function serve(t, port) {
  const dir = mkdtempSync(join(tmpdir(), 'gm-roster-'));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'r.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); return; } catch { await new Promise(done => setTimeout(done, 100)); } }
    throw new Error('server did not start');
  };
  const stop = () => new Promise(done => { child.once('exit', done); child.kill(); });
  await start();
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (url, body) => {
    const res = await fetch('http://127.0.0.1:' + port + url, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, ...(res.ok && res.status !== 204 ? await res.json() : {}) };
  };
  return { post, restart: async () => { await stop(); await start(); } };
}

test('캐릭터가 0개면 생성 화면, 1개 이상이면 내 캐릭터 목록이 기본이다', async t => {
  assert.equal(screenFor(0), 'create');
  assert.equal(screenFor(1), 'roster');
  const { post } = await serve(t, 18811);
  const empty = await post('/characters', { claim: [] });
  assert.deepEqual([empty.status, empty.account, empty.characters.length], [200, null, 0]);
  const unknown = await post('/characters', { account: 'no-such-account', claim: ['no-such-token'] });
  assert.equal(unknown.characters.length, 0);
  // 화면: 목록 자리가 있고, 생성 화면에는 돌아가기 버튼이 있다
  const page = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8');
  assert.ok(page.includes('id="roster"') && page.includes('← 내 캐릭터로 돌아가기'));
});

test('만든 캐릭터가 목록에 요약과 함께 나오고, 골라서 들어간다(새로고침·서버 재시작 뒤에도)', async t => {
  const { post, restart } = await serve(t, 18812);
  const first = await post('/join', { nickname: '로스터일', species: 0 });
  const second = await post('/join', { nickname: '로스터이', species: 12, account: first.account });
  assert.equal(second.account, first.account);
  await restart();
  const list = await post('/characters', { account: first.account });
  assert.deepEqual(list.characters.map(c => c.name).sort(), ['로스터이', '로스터일']);
  const bard = list.characters.find(c => c.species === 12);
  assert.equal(bard.level, 1);
  assert.equal(bard.zone, 'village');
  assert.equal(bard.zoneName, '초보자 마을');
  assert.ok(bard.updatedAt > 0 && bard.weapon && bard.id);
  assert.ok(!JSON.stringify(list).includes(second.token), '목록에 캐릭터 토큰을 싣지 않는다');
  const entered = await post('/join', { account: first.account, characterId: bard.id });
  assert.equal(entered.status, 200);
  assert.equal(entered.self, bard.id);
  assert.equal(entered.token, second.token);
});

test('다른 계정의 characterId 로는 들어갈 수 없다', async t => {
  const { post } = await serve(t, 18813);
  const mine = await post('/join', { nickname: '주인계정', species: 0 });
  const other = await post('/join', { nickname: '남의계정', species: 10 });
  assert.notEqual(mine.account, other.account);
  assert.equal((await post('/join', { account: other.account, characterId: mine.self })).status, 403);
  assert.equal((await post('/join', { characterId: mine.self })).status, 403);
  assert.equal((await post('/join', { account: 'fake', characterId: mine.self })).status, 403);
  // id 를 토큰 자리에 넣어 계정에 끌어와도 연결되지 않는다
  const grab = await post('/characters', { account: other.account, claim: [mine.self] });
  assert.deepEqual(grab.characters.map(c => c.name), ['남의계정']);
});

test('토큰을 가진 기기는 캐릭터를 연결하고, 다른 기기는 계정 코드로 같은 목록을 본다', async t => {
  const { post } = await serve(t, 18814);
  const a = await post('/join', { nickname: '예전캐릭', species: 4 });
  const b = await post('/join', { nickname: '예전캐릭둘', species: 2 });
  const device = await post('/characters', { claim: [b.token, a.token] });
  assert.equal(device.characters.length, 2);
  assert.equal(device.selected, b.self);
  assert.equal(device.accountCode.length, 20);
  const phone = await post('/characters', { code: device.accountCode.match(/.{1,5}/g).join('-').toLowerCase() });
  assert.equal(phone.account, device.account);
  assert.equal(phone.characters.length, 2);
  assert.equal((await post('/characters', { code: 'A'.repeat(20) })).status, 410);
});

test('마지막 접속 표시와 쪽 크기', () => {
  assert.equal(lastSeen(null), '접속 기록 없음');
  assert.equal(lastSeen(1000, 1000), '방금 접속');
  assert.equal(lastSeen(1, 1 + 5 * 60000), '5분 전');
  assert.equal(lastSeen(1, 1 + 3 * 3600000), '3시간 전');
  assert.equal(lastSeen(1, 1 + 50 * 3600000), '2일 전');
  assert.equal(PER_PAGE, 7);
});
