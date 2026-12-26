// 동시 접속 대비: 시야(AOI)·변화분 전송·정원·남의 효과 상한
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { budget, capOthers } from './play/crowd-fx.mjs';
import { AOI_RADIUS, CHANNEL_SOFT_CAP, MAX_PLAYERS } from './balance.mjs';

test('남의 효과 상한: 내 것은 모두 남기고, 남의 것은 상한까지, 그리던 것을 먼저 남긴다', () => {
  let t = 0;
  const take = budget(() => 2, () => t);
  assert.deepEqual([take(), take(), take()], [true, true, false]);
  t = 1000;
  assert.equal(take(), true);
  const list = [1, 2, 3, 4, 5].map(id => ({ id, by: id === 5 ? 'me' : 'x' })), mine = i => i.by === 'me', seen = new Set();
  assert.deepEqual(capOthers(list.slice(2), mine, 1, seen).map(i => i.id), [3, 5]);
  assert.deepEqual(capOthers(list, mine, 1, seen).map(i => i.id), [3, 5]);
  assert.equal(capOthers(list, mine, 9, seen), list);
});

test('서버: 시야 밖은 빠지고, 안 바뀐 사람은 지문만 오며, WAL 설정이 켜진다', async () => {
  assert.deepEqual([CHANNEL_SOFT_CAP, MAX_PLAYERS], [30, 30]);
  const dir = mkdtempSync(join(tmpdir(), 'gm-crowd-')), file = join(dir, 't.sqlite'), port = 25000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const post = async (path, body) => { const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) }), text = await res.text(); return text ? JSON.parse(text) : {}; };
  try {
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await wait(50); } }
    const a = await post('/join', { nickname: '가까이', species: 0 }), b = await post('/join', { nickname: '멀리', species: 4 });
    await post('/leave', { id: a.token }); await post('/leave', { id: b.token });
    const db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout=5000');
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    const put = db.prepare("UPDATE characters SET zone='field',x=?,y=? WHERE token=?");
    put.run(80 / 4.8, 160 / 2.7, a.token); put.run((80 + AOI_RADIUS + 200) / 4.8, 160 / 2.7, b.token);
    db.close();
    await post('/join', { id: a.token }); await post('/join', { id: b.token });
    const first = await post('/move', { id: a.token, dx: 0, dy: 0, pk: [] });
    assert.deepEqual(first.players.map(p => p.id), [a.self]);
    assert.equal(first.pop, 2);
    const again = await post('/move', { id: a.token, dx: 0, dy: 0, pk: [first.players[0].k] });
    assert.deepEqual(again.players, [{ id: a.self, same: first.players[0].k }]);
    assert.equal((await post('/move', { id: a.token, dx: 0, dy: 0 })).players[0].name, '가까이', 'pk 를 안 보내면 그대로 전부');
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});

test('새 화면(pv 2): 자리만 바뀐 사람은 m 으로 오고 복원하면 전부 받은 것과 같다. 채팅은 새 글만, 작은 응답도 정상', async () => {
  const port = 26000 + Math.floor(Math.random() * 900), here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: ':memory:' }, stdio: 'ignore' });
  const post = async (path, body) => { const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) }), text = await res.text(); return text ? JSON.parse(text) : {}; };
  try {
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await wait(50); } }
    const a = await post('/join', { nickname: '보는이', species: 0 }), b = await post('/join', { nickname: '걷는이', species: 4 });
    const view = extra => post('/move', { id: a.token, dx: 0, dy: 0, pv: 2, ...extra });
    const first = await view({ pk: [], mid: 0 }), had = first.players.find(p => p.id === b.self);
    await wait(120);
    await post('/move', { id: b.token, dx: 1, dy: 0 });
    const next = await view({ pk: first.players.map(p => p.k), mid: 0 }), moved = next.players.find(p => p.id === b.self);
    assert.ok(moved.m, '자리만 바뀌면 m');
    const [x, y, facing, moving, dir, flip] = moved.m;
    const rebuilt = { ...had, x, y, facing, moving: Boolean(moving), dir, flip: Boolean(flip) };
    const full = (await post('/move', { id: a.token, dx: 0, dy: 0 })).players.find(p => p.id === b.self);
    assert.ok(Math.abs(rebuilt.x - full.x) <= .05 && Math.abs(rebuilt.y - full.y) <= .05);
    assert.ok(full.x > had.x);
    delete rebuilt.k;
    assert.deepEqual({ ...rebuilt, x: 0, y: 0 }, { ...full, x: 0, y: 0 });
    await post('/chat', { id: b.token, message: '안녕' });
    const chat = await view({ pk: [], mid: 0 }), last = chat.messages.at(-1).id;
    assert.equal(chat.messages.at(-1).content, '안녕');
    assert.deepEqual((await view({ pk: [], mid: last })).messages, []);
    assert.ok((await view({ pk: [], mid: last + 100 })).messages.length, '화면이 앞서 있으면(서버 재시작) 전부 다시');
    const tiny = await fetch('http://127.0.0.1:' + port + '/move', { method: 'POST', headers: { 'Accept-Encoding': 'gzip' }, body: JSON.stringify({ id: a.token, dx: 0, dy: 0 }) });
    assert.equal(tiny.status, 200);
  } finally { child.kill(); await once(child, 'exit'); }
});
