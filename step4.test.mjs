import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createFollow, goalStep, FOLLOW_SPOTS, RETRY_MS } from './follow.mjs';
import { canStand } from './maps.mjs';

test('목표 단계: 마을 준비 → 꾸르탄 → 버섯킹 → 골렘 로드 → 빙결 거인·대장간', () => {
  const step = (kills, xp) => goalStep(k => kills[k] ?? 0, xp);
  assert.equal(step({}, 0), 1);
  assert.equal(step({}, 5), 2);
  assert.equal(step({ kkurtan: 1 }, 50), 3);
  assert.equal(step({ kkurtan: 1, mush: 1 }, 50), 4);
  assert.equal(step({ kkurtan: 1, golem_lord: 1 }, 50), 3);
  assert.equal(step({ kkurtan: 1, mush: 1, golem_lord: 1 }, 50), 5);
  assert.equal(step({ frost_giant: 1 }, 50), 5);
});

function setup(over = {}) {
  const players = { me: { id: 'me', name: '나', zone: 'village', x: 40, y: 60 }, mate: { id: 'mate', name: '친구', zone: 'boss', x: 50, y: 50 } };
  const down = new Set(), flags = { alive: true, allowed: true, unlocked: true, party: ['me', 'mate'], ...over };
  const follow = createFollow({ party: { members: () => flags.party }, find: id => players[id], isDown: id => down.has(id),
    alive: () => flags.alive, fighting: () => flags.alive, allowed: () => flags.allowed, unlocked: () => flags.unlocked });
  return { follow, players, down, flags };
}

test('들어가는 자리는 모두 설 수 있는 곳', () => {
  for (const [zone, spot] of Object.entries(FOLLOW_SPOTS)) assert.ok(canStand(zone, spot.x, spot.y), zone);
});

test('재합류: 파티원이 보스전 중일 때만, 마을·여관에서만', () => {
  const s = setup(), { me, mate } = s.players;
  assert.equal(s.follow.option(me, 0).kind, 'follow');
  me.zone = 'field'; assert.equal(s.follow.go(me, 0).reason, 'where');
  me.zone = 'inn';
  s.down.add('mate'); assert.equal(s.follow.option(me, 0), null); s.down.clear();
  s.flags.party = ['me']; assert.equal(s.follow.go(me, 0).reason, 'none'); s.flags.party = ['me', 'mate'];
  for (const key of ['alive', 'allowed', 'unlocked']) { s.flags[key] = false; assert.equal(s.follow.option(me, 0), null, key); s.flags[key] = true; }
  assert.equal(s.follow.go(me, 0).ok, true);
  assert.equal(me.zone, mate.zone);
  assert.equal(me.x, FOLLOW_SPOTS.boss.x);
});

test('재도전: 보스전에서 쓰러진 뒤 10분 동안, 돌아가면 사라진다', () => {
  const s = setup({ party: ['me'] }), { me } = s.players;
  me.zone = 'altar'; s.down.add('me'); s.follow.step([me], 1000);
  s.down.clear(); me.zone = 'village'; s.follow.step([me], 9000);
  assert.deepEqual([s.follow.option(me, 9000).kind, s.follow.option(me, 9000).zone], ['retry', 'altar']);
  assert.equal(s.follow.option(me, 1000 + RETRY_MS), null);
  s.flags.alive = false; assert.equal(s.follow.option(me, 9000), null); s.flags.alive = true;
  assert.equal(s.follow.go(me, 9000).ok, true);
  s.follow.step([me], 9100);
  me.zone = 'village'; assert.equal(s.follow.option(me, 9200), null);
});

test('서버: 파티원 따라가기와 목표 단계', async t => {
  const dir = mkdtempSync(path(tmpdir(), 'gm-step4-')), port = 19900 + Math.floor(Math.random() * 500), base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, GM_DB: path(dir, 'w.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: path(dir, 'bk') };
  let server;
  const start = async () => { server = spawn(process.execPath, ['server.mjs'], { env, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(base); return; } catch { await new Promise(r => setTimeout(r, 100)); } } };
  const stop = async () => { server.kill(); await once(server, 'exit'); };
  t.after(async () => { if (server.exitCode === null && !server.signalCode) await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (url, body) => { const r = await fetch(base + url, { method: 'POST', body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null }; };
  const move = async id => (await post('/move', { id, dx: 0, dy: 0 })).body;
  await start();
  const a = (await post('/join', { nickname: '먼저간이', species: 0 })).body, b = (await post('/join', { nickname: '뒤따름', species: 0 })).body;
  for (const id of [a.token, b.token]) await post('/opening', { id });
  const first = await move(a.token);
  assert.equal(first.goal.step, 1);
  assert.equal(first.follow ?? null, null);
  await stop();
  const db = new DatabaseSync(env.GM_DB);
  db.prepare("UPDATE characters SET zone='village',x=?,y=?").run(240 / 4.8, 58 / 2.7);   // 원정 포탈 곁
  db.prepare("INSERT INTO dex_kills (character_id,kind,n) VALUES (?, 'kkurtan', 1)").run(a.self);
  db.close();
  await start();
  for (const id of [a.token, b.token]) await post('/join', { id });
  await new Promise(r => setTimeout(r, 2600));
  await move(a.token); await move(b.token);
  assert.equal((await post('/party', { id: a.token, action: 'invite', target: b.self })).status, 200);
  assert.equal((await post('/party', { id: b.token, action: 'accept' })).status, 200);
  assert.equal((await post('/travel', { id: a.token, action: 'go', dest: 'kkurtan' })).status, 200);
  await move(a.token);
  let view = await move(b.token);
  assert.equal(view.follow.kind, 'follow');
  assert.equal((await post('/follow', { id: b.token, action: 'go' })).status, 200);
  view = await move(b.token);
  assert.equal(view.zone, 'boss');
  assert.equal((await post('/follow', { id: b.token, action: 'go' })).status, 409);
});

test('화면: 배너 접기·끄기, 재합류 버튼, 설정 토글이 연결돼 있다', () => {
  const ui = readFileSync('play/step4-ui.mjs', 'utf8'), page = readFileSync('play/index.html', 'utf8');
  for (const word of ['goal-fold', 'goal-off', 'goal-toggle', 'follow-button', 'gm-goal']) assert.ok(ui.includes(word), word);
  assert.ok(page.includes("import('/step4-ui.mjs')"));
});
