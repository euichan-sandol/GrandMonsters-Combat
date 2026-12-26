import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TRAVEL, travelList, travelTo, isBlocked, PLACES } from './maps.mjs';

test('원정 포탈: 아누비스는 1회 처치 뒤 신전 문 앞(사막)으로 간다', () => {
  const none = () => 0, killed = kind => kind === 'anubis' ? 1 : 0;
  assert.equal(travelList(none).find(t => t.id === 'anubis').unlocked, false);
  assert.equal(travelTo('anubis', none).reason, 'locked');
  const to = travelTo('anubis', killed);
  assert.equal(to.zone, 'desert');
  const t = TRAVEL.find(t => t.id === 'anubis');
  assert.equal(isBlocked('desert', t.x * 4.8, t.y * 2.7), false);
  assert.ok(existsSync(new URL('./assets/pack2-v1/boss/anubis.png', import.meta.url)));
});

test('서버: 처치 기록이 있어도 파티 2명 조건은 그대로이고, 챌린지로는 포탈에서 못 들어간다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-anubis-travel-')), file = join(dir, 'db'), port = 19379, url = 'http://127.0.0.1:' + port;
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'bk') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  };
  const stop = async () => { if (server && server.exitCode === null) { server.kill(); await once(server, 'exit'); } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const s = await (await fetch(url + path, { method: 'POST', body: JSON.stringify(body) })).text(); return s ? JSON.parse(s) : null; };
  const sql = fn => { const db = new DatabaseSync(file); try { return fn(db); } finally { db.close(); } };
  await start();
  const token = (await post('/join', { nickname: '태양원정', species: 0 })).token;
  await post('/opening', { id: token }); await post('/tutorial', { id: token });
  await stop();
  sql(db => {
    db.prepare("UPDATE characters SET zone='village', x=?, y=?").run(PLACES.travel.x, PLACES.travel.y);
    for (const kind of ['anubis', 'golem_lord']) db.prepare('INSERT OR IGNORE INTO dex_kills (character_id,kind,n) SELECT id,?,1 FROM characters').run(kind);
  });
  await start(); await post('/join', { id: token });
  await new Promise(r => setTimeout(r, 2500));
  const row = (await post('/travel', { id: token, action: 'list' })).list.find(e => e.id === 'anubis');
  assert.equal(row.unlocked, true);
  assert.ok(row.status);
  assert.equal(row.challenge, undefined);
  assert.equal((await post('/travel', { id: token, action: 'go', dest: 'anubis', difficulty: 'challenge' })).reason, 'invalid');
  const solo = await post('/travel', { id: token, action: 'go', dest: 'anubis' });
  assert.equal(solo.ok, false);
  assert.equal(solo.reason, 'desert');
  assert.equal((await post('/move', { id: token, dx: 0, dy: 0 })).zone, 'village');
});
