// 아누비스 방: 공격 대상 배열(mobs)이 빠져 원거리 공격 순간 서버가 죽던 문제, 그리고 빈 목록 방어
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createGrid } from './grid.mjs';
import { createProjectiles } from './combat.mjs';
import { createAnubis, ANUBIS_ID } from './anubis.mjs';

test('createGrid: 목록이 없거나 배열이 아니면 빈 그리드', () => {
  for (const bad of [undefined, null, 0, 'mobs', {}]) assert.deepEqual(createGrid(bad).near(0, 0, 500), []);
});

test('combat.step: 대상 배열이 없거나 빈 방에서 쏘고 장판을 깔아도 죽지 않는다', () => {
  for (const mobs of [undefined, null, []]) {
    const shots = createProjectiles({ mobs, hurt: () => assert.fail('맞을 대상이 없다') });
    shots.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a' }, from: { x: 50, y: 50 }, aim: [1, 0], damage: 10, now: 0 });
    shots.fire({ style: 'staff', type: 'skill', seq: 2, by: { id: 'a' }, from: { x: 50, y: 50 }, aim: [1, 0], damage: 10, now: 0 });
    shots.frost({ seq: 3, by: { id: 'a' }, x: 50, y: 50, r: 60, w: null, damage: 5, now: 0 });
    for (let t = 0; t <= 6000; t += 100) shots.step(t);
  }
});

test('아누비스는 다른 보스처럼 공격 대상 배열을 내준다', () => {
  const room = createAnubis({ battle: {}, rewards: {} });
  assert.ok(Array.isArray(room.mobs));
  assert.equal(room.mobs[0].id, ANUBIS_ID);
  assert.equal(room.mobs[0], room.mob);
});

test('서버: 아누비스 방에서 원거리 공격을 해도 살아 있고 보스가 맞는다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-anubis-')), file = join(dir, 'r.sqlite'), port = 8960 + Math.floor(Math.random() * 30);
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { ANUBIS } from '${url('balance.mjs')}';
Object.assign(ANUBIS, { radius: 2000, aggroRange: 2000, firstDelayMs: 600000 });`);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let server, log = '';
  const start = async () => {
    server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { cwd: import.meta.dirname, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    server.stderr.on('data', d => { log += d; });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  };
  const stop = async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  await start();
  const me = await post('/join', { nickname: '궁수', species: 10 });
  await stop();
  const db = new DatabaseSync(file); db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(me.self); db.close();
  await start();
  await post('/join', { id: me.token });
  const view = () => post('/move', { id: me.token, dx: 0, dy: 0 });
  assert.equal((await post('/gm', { id: me.token, cmd: 'warp', arg: 'boss5' })).ok, true);
  const before = (await view()).boss.hp;
  let hp = before;
  for (let i = 0; i < 10 && hp === before; i++) {
    await post('/attack', { id: me.token });
    await sleep(300);
    hp = (await view()).boss.hp;
  }
  assert.equal(server.exitCode, null, log);
  assert.ok(hp < before, '보스가 맞았다 ' + hp + '/' + before);
});
