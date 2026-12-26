// 실제 서버(임시 저장 파일): 각성·환생 API, /move 표시, 콜로세움 보너스 제외, 명예의 전당 표시
import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { needFor } from './rewards.mjs';
import { LEVEL_CAP, AWAKEN } from './balance.mjs';
import { SHORE } from './shore-layout.mjs';

const toCap = (() => { let sum = 0; for (let l = 1; l < LEVEL_CAP; l++) sum += needFor(l); return sum; })();
const port = 18961, base = 'http://127.0.0.1:' + port;
const call = async (path, body) => { const res = await fetch(base + path, { method: 'POST', body: JSON.stringify(body) }); const text = await res.text(); return { status: res.status, ...(text && JSON.parse(text)) }; };

test('각성·환생 서버 흐름', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-ascend-')), file = join(dir, 't.sqlite');
  const server = spawn('node', ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => { server.kill(); rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 100)); } }

  const a = await call('/join', { nickname: '환생용사', species: 0 }), b = await call('/join', { nickname: '구경꾼', species: 10 });
  for (const u of [a, b]) await call('/leave', { id: u.token });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=3000');
  const place = (u, x, y) => db.prepare("UPDATE characters SET zone='shore', x=?, y=? WHERE token=?").run(x / 4.8, y / 2.7, u.token);
  const setXp = (u, xp) => db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,?,0) ON CONFLICT(character_id) DO UPDATE SET xp=excluded.xp').run(u.self, xp);
  place(a, 600, 60); place(b, 620, 60);
  setXp(a, toCap - 1);
  for (const u of [a, b]) await call('/join', { id: u.token });
  const move = (u, extra = {}) => call('/move', { id: u.token, dx: 0, dy: 0, ...extra });
  const ascend = (u, action, extra) => call('/ascend', { id: u.token, action, ...extra });

  assert.equal((await ascend(a, 'awaken', { choice: 'war-guardian' })).reason, 'level');
  assert.equal((await ascend(a, 'rebirth', { confirm: true })).reason, 'level');
  setXp(a, toCap);
  assert.ok((await ascend(a, 'awaken', { choice: 'war-guardian' })).ok);
  assert.equal((await ascend(a, 'awaken', { choice: 'war-berserker' })).reason, 'gold');
  db.prepare('UPDATE reward_progress SET gold=? WHERE character_id=?').run(AWAKEN.changeCost, a.self);
  const changed = await ascend(a, 'awaken', { choice: 'war-berserker' });
  assert.ok(changed.ok);
  assert.equal(changed.gold, 0);

  assert.ok((await call('/stat', { id: a.token, stats: { vit: 50 } })).ok);
  const before = await move(a);
  const reborn = await ascend(a, 'rebirth', { confirm: true });
  assert.ok(reborn.ok, reborn.reason);
  assert.equal(reborn.level, 1);
  assert.equal(reborn.rebirth, 1);
  const after = await move(a);
  assert.equal(after.progress.level, 1);
  assert.equal(after.progress.gearLevel, LEVEL_CAP);
  assert.ok(after.life.maxHp < before.life.maxHp);
  assert.equal(after.life.hp, after.life.maxHp);
  assert.equal(after.stats.vit, 0);
  assert.equal(after.stats.statPoints, 0);
  setXp(a, needFor(1));
  assert.equal((await move(a)).stats.statPoints, 3, '다시 레벨업하면 포인트를 받는다');

  // 남의 화면: 처음에는 표시가 함께 오고, 그 뒤 움직임·대기에는 다시 오지 않는다
  const first = await move(b, { pv: 2, pk: [] });
  const seen = first.players.find(p => p.id === a.self);
  assert.equal(seen.rb, 1);
  assert.equal(seen.aw, 'war-berserker');
  const still = (await move(b, { pv: 2, pk: [seen.k] })).players.find(p => p.id === a.self);
  assert.ok(still.same && still.rb === undefined);
  await move(a, { dx: 1 });
  await new Promise(r => setTimeout(r, 80));
  await move(a, { dx: 1 });
  const walked = (await move(b, { pv: 2, pk: [seen.k] })).players.find(p => p.id === a.self);
  assert.ok(walked.rb === undefined && walked.aw === undefined, '자리만 바뀌면 표시를 다시 보내지 않는다');
  assert.equal(first.players.find(p => p.id === b.self).rb, undefined, '환생하지 않은 사람에게는 필드가 없다');

  // 콜로세움: 링에 둘이 들어가면 환생 보너스가 빠진다(최대 HP 로 확인)
  const bonus = (await move(a)).life.maxHp;
  for (const u of [a, b]) await call('/leave', { id: u.token });
  place(a, ...SHORE.starts[0]); place(b, ...SHORE.starts[1]);
  for (const u of [a, b]) await call('/join', { id: u.token });
  await move(b);
  const fighting = await move(a);
  assert.ok(fighting.shore.bout, '결투 시작');
  assert.ok(fighting.life.maxHp < bonus, '결투 중 최대 HP 는 보너스 없음: ' + fighting.life.maxHp + ' / ' + bonus);
  assert.ok(Math.abs(bonus / fighting.life.maxHp - 1.02) < 0.01);
  assert.equal((await ascend(a, 'rebirth', { confirm: true })).reason, 'duel');

  // 명예의 전당: 지금의 표시가 이름에 붙는다
  db.prepare('INSERT INTO boss_records (boss,challenge,ms,party,no_death,dodges,at) VALUES (?,0,1000,?,0,0,?)').run('boss', JSON.stringify(['환생용사', '구경꾼']), Date.now());
  const fame = await call('/fame', { id: a.token });
  const row = fame.fame.find(f => f.boss === 'boss').normal[0];
  assert.deepEqual(row.marks, [{ rb: 1, aw: '광전사' }, null]);
  db.close();
});
