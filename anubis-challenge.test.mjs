// 아누비스 챌린지: 신전 안에서 전투 전에만 고르고, 안에 있는 모두가 일반 처치를 해야 한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ANUBIS, CHALLENGE, TITLES } from './balance.mjs';
import { liveConfig, applyDifficulty } from './challenge.mjs';

test('수치: 연속 베기까지 배율을 받고 끄면 되돌아온다', () => {
  const live = liveConfig(ANUBIS);
  applyDifficulty(live, ANUBIS, true, CHALLENGE, 'anubis');
  assert.equal(live.hp, Math.round(ANUBIS.hp * CHALLENGE.hp));
  assert.deepEqual(live.melee.map(m => m.damage), ANUBIS.melee.map(m => Math.round(m.damage * CHALLENGE.damage)));
  assert.equal(live.summon.extra, ANUBIS.summon.extra + 2);
  assert.equal(live.reward.gold, ANUBIS.reward.gold * CHALLENGE.reward.gold);
  assert.ok(CHALLENGE.berserk.afterMs.anubis > 0);
  assert.ok(TITLES.some(t => t.need.flag === CHALLENGE.bosses.anubis.flag));
  applyDifficulty(live, ANUBIS, false, CHALLENGE, 'anubis');
  assert.deepEqual(live, ANUBIS);
});

test('서버: 일반 처치 전에는 잠기고, 처치 후에는 챌린지와 일반을 오간다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'anubis-c-')), dbPath = join(dir, 'db.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); return; } catch { await sleep(100); } }
  };
  const offline = async change => { server.kill(); await sleep(400); const db = new DatabaseSync(dbPath); change(db); db.close(); await start(); };
  const post = async (path, body) => { const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) }); return { status: res.status, data: await res.json().catch(() => null) }; };
  t.after(() => server.kill());
  await start();
  const a = (await post('/join', { nickname: '도전자', species: 0 })).data;
  const move = async () => (await post('/move', { id: a.token, dx: 0, dy: 0 })).data;
  const self = (await move()).self;
  // 목적지 없이 챌린지를 보내 신전으로 건너뛸 수 없다
  const jump = await post('/travel', { id: a.token, action: 'go', difficulty: 'challenge' });
  assert.notEqual(jump.data?.ok, true);
  await offline(db => db.prepare("UPDATE characters SET zone='anubis',x=?,y=? WHERE id=?").run(124 / 4.8, 208 / 2.7, self));
  await post('/join', { id: a.token });
  let state = await move();
  assert.deepEqual([state.zone, state.boss.kind, state.boss.challenge, state.boss.pick], ['anubis', 'anubis', false, { unlocked: false }]);
  const locked = await post('/anubis-mode', { id: a.token, difficulty: 'challenge' });
  assert.deepEqual([locked.status, locked.data.reason], [400, 'challenge-locked']);
  await offline(db => db.prepare("INSERT INTO dex_kills VALUES (?,'anubis',1)").run(self));
  await post('/join', { id: a.token });
  assert.deepEqual((await move()).boss.pick, { unlocked: true });
  assert.equal((await post('/anubis-mode', { id: a.token, difficulty: 'challenge' })).data.ok, true);
  state = await move();
  assert.deepEqual([state.boss.challenge, state.boss.maxHp], [true, Math.round(ANUBIS.hp * CHALLENGE.hp)]);
  assert.equal((await post('/anubis-mode', { id: a.token, difficulty: 'normal' })).data.ok, true);
  state = await move();
  assert.deepEqual([state.boss.challenge, state.boss.maxHp], [false, ANUBIS.hp]);
});
