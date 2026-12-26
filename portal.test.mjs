import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test('원정 포탈: 입장 가능 → 파티 전투 중 → 처치한 사람만 재도전 대기 → 다시 입장 가능', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-')), port = 20000 + Math.floor(Math.random() * 20000);
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { BOSS, BOSS_PERSONAL_COOLDOWN, RECALL } from '${url('balance.mjs')}';
import { PLACES, SPAWN, TRAVEL } from '${url('maps.mjs')}';
Object.assign(BOSS, { hp: 30, radius: 2000, firstDelayMs: 600000 });
BOSS_PERSONAL_COOLDOWN.boss = 5000;
Object.assign(RECALL, { castMs: 50, cooldownMs: 0 });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });
TRAVEL.find(t => t.id === 'kkurtan').need = [];`);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { env: { ...process.env, GM_DB: join(dir, 'db.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await sleep(100); } }
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const a = await post('/join', { nickname: '도전자', species: 0 }), b = await post('/join', { nickname: '구경꾼', species: 0 });
  const view = () => post('/move', { id: a.token, dx: 0, dy: 0 });
  const rows = async (who = b) => { await view(); return (await post('/travel', { id: who.token, action: 'list' })).list; };
  for (const id of [a.token, b.token]) await post('/opening', { id });
  await view(); await post('/move', { id: b.token, dx: 0, dy: 0 });
  await sleep(2600);
  await post('/party', { id: a.token, action: 'invite', target: b.self });
  await post('/party', { id: b.token, action: 'accept' }).catch(() => {});
  const kkurtan = async () => (await rows()).find(r => r.id === 'kkurtan');

  const first = await rows();
  assert.deepEqual(first.filter(r => r.status).map(r => [r.id, r.status]), [['kkurtan', 'alive'], ['mush', 'alive'], ['golem', 'alive'], ['giant', 'alive'], ['anubis', 'alive'], ['abyss', 'alive']]);
  assert.equal((await post('/travel', { id: a.token, action: 'go', dest: 'kkurtan' })).zone, 'boss');
  await view(); await sleep(100);
  assert.equal((await kkurtan()).status, 'fighting');
  for (let i = 0; i < 40; i++) {
    await post('/attack', { id: a.token }).catch(() => {});
    await sleep(250);
    await post('/move', { id: b.token, dx: 0, dy: 0 });
    if ((await view()).boss.state === 'dead') break;
  }
  await post('/recall', { id: a.token });
  for (let i = 0; i < 40; i++) { await sleep(100); if ((await view()).zone === 'village') break; }
  const down = (await rows(a)).find(r => r.id === 'kkurtan');
  assert.equal(down.status, 'respawn');
  assert.ok(down.respawnRemainMs > 2000 && down.respawnRemainMs <= 5000, String(down.respawnRemainMs));
  assert.equal((await kkurtan()).status, 'alive', '처치에 참여하지 않은 파티원에게는 대기가 없다');
  await post('/move', { id: b.token, dx: 0, dy: 0 });
  await sleep(down.respawnRemainMs + 300);
  const back = (await rows(a)).find(r => r.id === 'kkurtan');
  assert.equal(back.status, 'alive');
  assert.equal(back.respawnRemainMs, undefined);
});
