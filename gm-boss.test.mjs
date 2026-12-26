// GM 투명(hide·watch) 상태로 보스를 때리면 '방에 아무도 없음'으로 보고 체력이 다시 차던 버그
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

test('서버: GM 이 투명 상태로 계속 때려도 보스 체력이 다시 차지 않고, 손을 떼면 처음으로 돌아간다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-hide-')), file = join(dir, 'r.sqlite'), port = 8700 + Math.floor(Math.random() * 200);
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { BOSS } from '${url('balance.mjs')}';
import { PLACES, SPAWN, TRAVEL } from '${url('maps.mjs')}';
Object.assign(BOSS, { hp: 100000, radius: 2000, aggroRange: 2000, firstDelayMs: 600000, resetMs: 900 });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });
TRAVEL.find(t => t.id === 'kkurtan').need = [];`);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  };
  const stop = async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  await start();
  const me = await post('/join', { nickname: '운영자', species: 0 });
  await stop();
  const db = new DatabaseSync(file); db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(me.self); db.close();
  await start();
  await post('/join', { id: me.token });
  const view = () => post('/move', { id: me.token, dx: 0, dy: 0 });
  assert.equal((await post('/gm', { id: me.token, cmd: 'hide' })).ok, true);
  assert.equal((await post('/travel', { id: me.token, action: 'go', dest: 'kkurtan' })).zone, 'boss');
  await view();
  const seen = [];
  for (let i = 0; i < 16; i++) {   // 4초 = 초기화 대기(0.9초)의 네 배
    await post('/attack', { id: me.token }).catch(() => {});
    await sleep(250);
    seen.push((await view()).boss.hp);
  }
  assert.ok(seen.at(-1) < 100000, '맞았다 ' + seen.join(','));
  assert.ok(seen.every((hp, i) => !i || hp <= seen[i - 1]), '체력이 다시 차지 않는다 ' + seen.join(','));
  let hp = seen.at(-1);
  for (let i = 0; i < 20 && hp < 100000; i++) { await sleep(200); hp = (await view()).boss.hp; }
  assert.equal(hp, 100000, '아무도 때리지 않으면 처음으로');
});
