// 마을 귀환: 마을에서는 불가, 시전·취소·쿨타임, 보스방 귀환 시 잠금 해제
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRecall } from './recall.mjs';
import { createRaid } from './raid.mjs';
import { RECALL } from './balance.mjs';
import { SPAWN } from './maps.mjs';

const hero = (zone = 'field') => ({ id: 'a', zone, x: 20, y: 50 });

test('마을에서는 귀환할 수 없다', () => {
  assert.deepEqual(createRecall().start(hero('village'), { now: 0, hp: 100 }), { ok: false, reason: 'village' });
});

test('시전 시간이 지나면 분수대로 옮기고 재사용 대기가 돈다', () => {
  const recall = createRecall(), me = hero();
  assert.equal(recall.start(me, { now: 1000, hp: 100 }).ok, true);
  assert.equal(recall.update(me, { now: 1000 + RECALL.castMs - 1, hp: 100 }), 'casting');
  assert.equal(recall.update(me, { now: 1000 + RECALL.castMs, hp: 100 }), 'done');
  assert.deepEqual([me.zone, me.x, me.y], ['village', SPAWN.x, SPAWN.y]);
  me.zone = 'field';
  const again = recall.start(me, { now: 1000 + RECALL.castMs + 1, hp: 100 });
  assert.deepEqual([again.ok, again.reason], [false, 'cooldown']);
  assert.equal(recall.start(me, { now: 1000 + RECALL.castMs + RECALL.cooldownMs, hp: 100 }).ok, true);
});

test('움직이거나 맞거나 다시 누르면 취소되고 대기 시간은 없다', () => {
  for (const change of [{ input: true }, { hurt: true }, { hp: 90 }, { down: true }, { moved: true }]) {
    const recall = createRecall(), me = hero();
    recall.start(me, { now: 0, hp: 100 });
    if (change.moved) me.x += 1;
    assert.equal(recall.update(me, { now: 100, hp: 100, ...change }), 'canceled', JSON.stringify(change));
    assert.deepEqual(recall.view('a', 100), { cast: 0, cooldown: 0 });
  }
  const recall = createRecall(), me = hero();
  recall.start(me, { now: 0, hp: 100 });
  assert.deepEqual(recall.start(me, { now: 100, hp: 100 }), { ok: true, canceled: true });
});

test('보스방에서 귀환해 모두 나가면 그 방이 사라진다', () => {
  const removed = [];
  const raid = createRaid({ db: new DatabaseSync(':memory:'), party: { members: () => [] }, create: () => ({ boss: { respawnAt: () => 0 } }), remove: inst => removed.push(inst.key) });
  const recall = createRecall(), me = hero('boss'), other = { id: 'b', zone: 'village', x: 50, y: 50 };
  raid.update(0, [me, other]);
  assert.equal(me.zone, 'boss#1');
  recall.start(me, { now: 0, hp: 100 });
  assert.equal(recall.update(me, { now: RECALL.castMs, hp: 100 }), 'done');
  raid.update(RECALL.castMs + 30, [me, other]);
  assert.deepEqual([removed, raid.all().length], [['boss#1'], 0]);
});

test('서버: 마을은 거절, 사냥터에서는 시전 뒤 마을로, 응답은 압축된다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-recall-')), port = 8900 + Math.floor(Math.random() * 500), base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, GM_DB: join(dir, 'db.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'bk') };
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { env, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) { try { await fetch(base); return; } catch { await new Promise(r => setTimeout(r, 50)); } }
  };
  const stop = async () => { server.kill(); await once(server, 'exit'); };
  t.after(async () => { if (server.exitCode === null && !server.signalCode) await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
  await start();
  const joined = await (await post('/join', { nickname: '귀환자', species: 0 })).json();
  await post('/opening', { id: joined.token });
  const refused = await post('/recall', { id: joined.token });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).reason, 'village');
  await stop();
  const db = new DatabaseSync(env.GM_DB);
  db.prepare("UPDATE characters SET zone='field', x=?, y=?").run(64 / 4.8, 190 / 2.7);   // 마을 쪽 입구(몬스터 없음)
  db.close();
  await start();
  await post('/join', { id: joined.token });
  assert.equal((await post('/recall', { id: joined.token })).status, 200);
  let state, encoding;
  for (let i = 0; i < 40; i++) {
    const res = await post('/move', { id: joined.token, dx: 0, dy: 0 });
    encoding = res.headers.get('content-encoding');
    state = await res.json();
    if (state.zone === 'village') break;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.equal(state.zone, 'village');
  assert.equal(state.recall.cast, 0);
  assert.ok(state.recall.cooldown > 0);
  assert.equal(encoding, 'gzip');
});

test('화면에 귀환 버튼과 서버 경로가 있다', () => {
  const html = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="recall-open"/);
  assert.match(html, /fetch\('\/recall'/);
});
