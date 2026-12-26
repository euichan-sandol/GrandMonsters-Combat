// 원정 포탈의 심해 감시자: 처치 기록이 있어야 열리고, 챌린지는 보스방으로 바로 들어간다
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TRAVEL, travelList, travelTo, isBlocked, PLACES } from './maps.mjs';

test('심해 감시자 목적지: 1회 처치 뒤 신전 문 앞으로 이동', () => {
  const none = () => 0, killed = k => k === 'abyssal_warden' ? 1 : 0;
  assert.equal(travelList(none).find(t => t.id === 'abyss').unlocked, false);
  assert.equal(travelTo('abyss', none).reason, 'locked');
  const to = travelTo('abyss', killed);
  assert.equal(to.zone, 'desert');
  const t = TRAVEL.find(t => t.id === 'abyss');
  assert.equal(isBlocked('desert', t.x * 4.8, t.y * 2.7), false);
});

test('서버: 원정 포탈의 심해 챌린지는 처치 전에는 거절, 처치 뒤에는 보스방에 도전 난이도로 들어간다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-abyss-travel-')), file = join(dir, 'db'), port = 19377, url = 'http://127.0.0.1:' + port;
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'bk') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  };
  const stop = async () => { if (server && server.exitCode === null) { server.kill(); await once(server, 'exit'); } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const s = await (await fetch(url + path, { method: 'POST', body: JSON.stringify(body) })).text(); return s ? JSON.parse(s) : null; };
  const sql = fn => { const db = new DatabaseSync(file); try { return fn(db); } finally { db.close(); } };
  const atPortal = () => sql(db => db.prepare("UPDATE characters SET zone='village', x=?, y=?").run(PLACES.travel.x, PLACES.travel.y));
  await start();
  const token = (await post('/join', { nickname: '심해원정', species: 0 })).token;
  await post('/opening', { id: token }); await post('/tutorial', { id: token });
  await stop(); atPortal(); await start(); await post('/join', { id: token });
  await new Promise(r => setTimeout(r, 2500));
  const go = () => post('/travel', { id: token, action: 'go', dest: 'abyss', difficulty: 'challenge' });
  assert.equal((await go()).reason, 'challenge-locked');
  await stop(); atPortal();
  sql(db => db.prepare("INSERT OR IGNORE INTO dex_kills (character_id,kind,n) SELECT id,'abyssal_warden',1 FROM characters").run());
  await start(); await post('/join', { id: token });
  await new Promise(r => setTimeout(r, 2300));
  const row = (await post('/travel', { id: token, action: 'list' })).list.find(e => e.id === 'abyss');
  assert.equal(row.challenge.unlocked, true);
  // 일반 이동은 사막과 같은 2인 파티 조건을 따른다(챌린지는 보스방 직행)
  assert.equal((await post('/travel', { id: token, action: 'go', dest: 'abyss' })).reason, 'desert');
  assert.deepEqual(await go(), { ok: true, zone: 'abyssal_lair' });
  const state = await post('/move', { id: token, dx: 0, dy: 0 });
  assert.equal(state.zone, 'abyssal_lair');
  assert.equal(state.boss.challenge, true);
});
