// 원정 포탈: 처치 기록으로만 해금, 서버가 거절, 도착점은 비어 있는 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TRAVEL, travelList, travelTo, isBlocked, PLACES, near } from './maps.mjs';
import { GATE, GATE_FIRE, FIRE_RADIUS } from './snow-terrain.mjs';
import { FROST_GIANT } from './balance.mjs';

test('해금 규칙: 처치 전에는 모두 잠기고, 잡은 보스만 열린다(설원 입구는 선행 보스 3종)', () => {
  const none = () => 0, only = kind => k => k === kind ? 3 : 0;
  assert.deepEqual(TRAVEL.map(t => t.id), ['kkurtan', 'mush', 'golem', 'snow', 'giant', 'anubis', 'abyss', 'sky']);
  assert.ok(travelList(none).every(t => !t.unlocked && t.lock));
  const row = (count, id) => travelList(count).find(t => t.id === id);
  assert.equal(row(none, 'giant').lock, '서리바람 고개 안쪽 포탈에서 1회 처치 시 바로가기 해금');
  const two = k => k === 'kkurtan' || k === 'mush' ? 1 : 0;
  assert.equal(row(two, 'snow').lock, '선행 보스 3종 처치 필요 (꾸르탄 ✓ · 버섯킹 ✓ · 골렘 로드 ✗)');
  for (const missing of ['kkurtan', 'mush', 'golem_lord']) assert.equal(travelTo('snow', k => k === missing ? 0 : 1).reason, 'locked', missing);
  const all = k => k === 'frost_giant' ? 0 : 1;
  assert.equal(travelTo('snow', all).zone, 'snow');
  assert.equal(row(all, 'snow').name, '[신규 지역] 서리바람 고개 입구');
  assert.equal(row(all, 'giant').unlocked, false);
  for (const t of TRAVEL) assert.equal(travelTo(t.id, none).reason, 'locked');
  assert.deepEqual(travelList(only('golem_lord')).filter(t => t.unlocked).map(t => t.id), ['golem']);
  assert.equal(travelList(only('kkurtan'))[0].kills, 3);
  assert.equal(travelTo('giant', only('golem_lord')).reason, 'locked');
  assert.equal(travelTo('giant', only('frost_giant')).zone, 'snow');
  assert.equal(travelTo('inn', only('kkurtan')).reason, 'invalid');
});

test('도착 좌표: 충돌과 겹치지 않고, 빙결 거인은 얼음 왕좌 문 앞 모닥불 곁', () => {
  for (const t of TRAVEL) {
    const x = t.x * 4.8, y = t.y * 2.7;
    for (const [dx, dy] of [[0, 0], [8, 0], [-8, 0], [0, 6], [0, -6]]) assert.equal(isBlocked(t.zone, x + dx, y + dy), false, t.id);
  }
  const g = TRAVEL.find(t => t.id === 'giant'), x = g.x * 4.8, y = g.y * 2.7;
  assert.ok(((x - GATE.x) / 24) ** 2 + ((y - GATE.y) / 18) ** 2 > 1, '도착하자마자 문으로 빨려 들어가지 않는다');
  assert.ok(Math.hypot(x - GATE_FIRE[0], y - GATE_FIRE[1]) < FIRE_RADIUS);
});

test('서버: 억지로 눌러도 미처치는 거절, 처치 뒤에는 그 구역으로, 포탈에서 멀면 거절', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-travel-')), file = join(dir, 'db'), port = 19311, url = 'http://127.0.0.1:' + port;
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'bk') }, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  };
  const stop = async () => { if (server && server.exitCode === null) { server.kill(); await once(server, 'exit'); } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const r = await fetch(url + path, { method: 'POST', body: JSON.stringify(body) }); const s = await r.text(); return { status: r.status, body: s ? JSON.parse(s) : null }; };
  const sql = fn => { const db = new DatabaseSync(file); try { return fn(db); } finally { db.close(); } };
  const atPortal = () => sql(db => db.prepare("UPDATE characters SET zone='village', x=?, y=?").run(PLACES.travel.x, PLACES.travel.y));
  await start();
  const token = (await post('/join', { nickname: '원정대원', species: 0 })).body.token;
  await post('/opening', { id: token }); await post('/tutorial', { id: token });
  const go = dest => post('/travel', { id: token, action: 'go', dest });
  await post('/join', { id: token });
  await new Promise(r => setTimeout(r, 100));
  assert.equal((await go('kkurtan')).body.reason, 'far', '분수대 앞에서는 안 된다');
  await stop(); atPortal(); await start();
  await post('/join', { id: token });
  await new Promise(r => setTimeout(r, 2500));
  const list = (await post('/travel', { id: token, action: 'list' })).body.list;
  assert.ok(list.every(e => !e.unlocked));
  for (const e of list) { const r = await go(e.id); assert.equal(r.status, 400); assert.equal(r.body.reason, 'locked'); }
  for (const [dest, kind, zone] of [['kkurtan', 'kkurtan', 'boss'], ['mush', 'mush', 'dark'], ['golem', 'golem_lord', 'volcano'], ['giant', 'frost_giant', 'snow']]) {
    await stop(); atPortal();
    sql(db => db.prepare('INSERT OR IGNORE INTO dex_kills (character_id,kind,n) SELECT id,?,1 FROM characters').run(kind));
    await start(); await post('/join', { id: token });
    await new Promise(r => setTimeout(r, 2300));
    assert.equal((await go(dest)).body.ok, true, dest);
    const state = (await post('/move', { id: token, dx: 0, dy: 0 })).body;
    assert.equal(state.zone, zone, dest);
    // 골렘 로드까지 잡아도 앞선 두 종 중 하나라도 없으면 설원은 잠긴다(여기서는 셋 다 채워진 시점)
    if (dest === 'golem') {
      await stop(); atPortal(); sql(db => db.prepare("DELETE FROM dex_kills WHERE kind='mush'").run());
      await start(); await post('/join', { id: token }); await new Promise(r => setTimeout(r, 2300));
      assert.equal((await go('snow')).body.reason, 'locked', '2종만 잡으면 차단');
      await stop(); sql(db => db.prepare("INSERT INTO dex_kills (character_id,kind,n) SELECT id,'mush',1 FROM characters").run());
      await start(); await post('/join', { id: token }); await new Promise(r => setTimeout(r, 2300));
      assert.equal((await go('snow')).body.ok, true, '3종이면 이동');
      assert.equal((await post('/move', { id: token, dx: 0, dy: 0 })).body.zone, 'snow');
    }
  }
});
