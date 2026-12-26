// G1: 전사의 위협도·투지·도발 함성, 수녀의 기도
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createBoss } from './boss.mjs';
import { createParty } from './party.mjs';
import { createRevive } from './revive.mjs';
import { BOSS, FURY, REVIVE, PLAYER } from './balance.mjs';
import { BOSS_SPAWN } from './maps.mjs';

const SPECIES = { w: 0, e: 10, n: 11 };
function world() {
  const rewards = createRewards(new DatabaseSync(':memory:')), lost = [];
  const penalize = rewards.penalize;
  rewards.penalize = (id, now) => { lost.push({ id, now }); return penalize.call(rewards, id, now); };
  const party = createParty();
  let revive = null, players = [];
  const battle = createBattle({ rewards, speciesOf: id => SPECIES[id], waiting: p => revive.waiting(p, players, p.clock ?? 0) });
  revive = createRevive({ battle, party });
  return { rewards, lost, party, battle, revive, set: list => (players = list) };
}
const at = (id, x, y, over = {}) => ({ id, species: SPECIES[id], zone: 'boss', x: x / 4.8, y: y / 2.7, facing: 1, ...over });
const HOME = [BOSS_SPAWN.x * 4.8, BOSS_SPAWN.y * 2.7];
const hit = (battle, mob, by, amount, now) => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });

test('위협도 2배로 전사가 표적이 되고, 보상 비율은 실제 피해 그대로', () => {
  const w = world(), boss = createBoss({ battle: w.battle, rewards: w.rewards, random: () => 0 });
  const warrior = at('w', HOME[0] - 60, HOME[1] + 60), elf = at('e', HOME[0] + 60, HOME[1] + 60);
  boss.step(100, [warrior, elf]);
  hit(w.battle, boss.mob, 'e', 100, 110); hit(w.battle, boss.mob, 'w', 60, 120);
  boss.step(130, [warrior, elf]);
  assert.equal(boss.view(130).target, 'w');          // 60×2 > 100
  hit(w.battle, boss.mob, 'e', 999999, 140);
  const damage = boss.lastClear().damage;
  assert.equal(damage.get('w'), 60);                  // 보상·기여도는 두 배가 아니다
});

test('도발 함성: 4초 강제 표적, 끝나거나 전사가 쓰러지면 풀림', () => {
  const w = world(), boss = createBoss({ battle: w.battle, rewards: w.rewards, random: () => 0 });
  const warrior = at('w', HOME[0] - 60, HOME[1] + 60), elf = at('e', HOME[0] + 60, HOME[1] + 60);
  boss.step(100, [warrior, elf]);
  hit(w.battle, boss.mob, 'e', 100, 110);
  Object.assign(boss.mob, { tauntBy: 'w', tauntUntil: 120 + FURY.tauntMs });
  boss.step(130, [warrior, elf]);
  assert.equal(boss.view(130).target, 'w');
  w.battle.damagePlayer(warrior, 99999, 140);
  for (let t = 160; t <= 200; t += 30) boss.step(t, [warrior, elf]);
  assert.deepEqual([boss.mob.tauntUntil, boss.view(200).target], [0, 'e']);
});

test('일반 몹: 전사가 때리면 3초 붙잡고, 도발은 4초', () => {
  const w = world(), mob = w.battle.mobs[0];
  mob.hp = mob.maxHp = 100000;
  hit(w.battle, mob, 'w', 1, 1000); hit(w.battle, mob, 'e', 1, 1100);
  assert.equal(mob.targetId, 'w');
  hit(w.battle, mob, 'e', 1, 1000 + FURY.holdMs + 1);
  assert.equal(mob.targetId, 'e');
  Object.assign(mob, { tauntBy: 'w', tauntUntil: 9000 });
  hit(w.battle, mob, 'e', 1, 8000);
  assert.equal(mob.targetId, 'w');
});

test('투지: 받은 피해의 60%, 비전투 3.5초 뒤 초당 8 감소, 쓰면 0', () => {
  const w = world(), me = at('w', 100, 100, { zone: 'field' });
  const hp = w.battle.view('w', 0).hp;
  w.battle.damagePlayer(me, 40, 1000);
  const taken = hp - w.battle.view('w', 1000).hp;
  assert.equal(w.battle.fury('w'), Math.floor(taken * FURY.takenRate));
  const full = w.battle.fury('w');
  w.battle.regen('w', 'field', 2000); w.battle.regen('w', 'field', 3000);
  assert.equal(w.battle.fury('w'), full);
  for (let t = 4600; t <= 5600; t += 500) w.battle.regen('w', 'field', t);
  assert.ok(w.battle.fury('w') < full);
  w.battle.useFury('w');
  assert.equal(w.battle.fury('w'), 0);
});

test('기도: 2초 완료, 패널티 면제, 재사용 30초 / 끊기면 대기 없음', () => {
  const w = world();
  w.party.invite('w', 'n', 0); w.party.accept('n', 0);
  const down = at('w', 100, 100), nun = at('n', 120, 100), all = w.set([down, nun]);
  w.battle.damagePlayer(down, 99999, 1000);
  assert.equal(w.lost.length, 0);                                   // HP 0 순간에는 매기지 않는다
  assert.ok(w.revive.start(nun, all, 1100));
  nun.x += 1;
  assert.deepEqual(w.revive.step(1200, all, []), []);
  assert.equal(w.revive.cooldownLeft('n', 1200), 0);                // 움직여 끊겨도 쿨타임 없음
  assert.ok(w.revive.start(nun, all, 1300));
  w.revive.step(1400, all, [{ player: 'n', at: 1350 }]);
  assert.equal(w.revive.praying('n'), null);                        // 맞아도 끊김
  assert.ok(w.revive.start(nun, all, 1500));
  assert.deepEqual(w.revive.step(1500 + REVIVE.castMs - 1, all, []), []);
  assert.deepEqual(w.revive.step(1500 + REVIVE.castMs, all, []), [down]);
  const view = w.battle.view('w', 4000);
  assert.deepEqual([view.hp, view.mp, view.respawnIn], [Math.round(view.maxHp * REVIVE.hp), Math.round(view.maxMp * REVIVE.mp), 0]);
  assert.equal(w.lost.length, 0);
  assert.equal(w.revive.cooldownLeft('n', 1500 + REVIVE.castMs), REVIVE.cooldownMs);
  w.battle.damagePlayer(down, 99999, 5000);
  assert.equal(w.revive.start(nun, all, 5100), null);
});

test('귀환: 수녀가 있으면 12초, 바로 귀환, 없으면 5초. 패널티는 귀환 때 한 번', () => {
  const w = world();
  w.party.invite('w', 'n', 0); w.party.accept('n', 0);
  const down = at('w', 100, 100), nun = at('n', 300, 100);
  w.set([down, nun]);
  w.battle.damagePlayer(down, 99999, 1000);
  assert.deepEqual(w.battle.step(1000 + PLAYER.respawnMs, [down, nun]), []);
  assert.equal(w.battle.view('w', 1000 + PLAYER.respawnMs).respawnIn, REVIVE.waitMs - PLAYER.respawnMs);
  assert.deepEqual(w.battle.step(1000 + REVIVE.waitMs, [down, nun]), [down]);
  assert.equal(w.lost.length, 1);
  Object.assign(down, at('w', 100, 100));
  w.battle.damagePlayer(down, 99999, 20000);
  w.battle.giveUp('w');
  assert.deepEqual(w.battle.step(20100, [down, nun]), [down]);
  assert.equal(w.lost.length, 2);
  // 수녀까지 쓰러지면 5초
  Object.assign(down, at('w', 100, 100));
  w.battle.damagePlayer(down, 99999, 40000); w.battle.damagePlayer(nun, 99999, 40000);
  assert.equal(w.battle.step(40000 + PLAYER.respawnMs, [down, nun]).length, 2);
});

const port = 18811, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
const json = async (url, body) => (await post(url, body)).json();

test('두 접속자 화면에 투지와 기도가 함께 보인다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-guard-')), file = join(dir, 'g.sqlite');
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
    const w = await json('/join', { nickname: 'Tank', species: 0 }), n = await json('/join', { nickname: 'Sister', species: 11 });
    const move = id => json('/move', { id, dx: 0, dy: 0 });
    assert.equal((await post('/party', { id: w.token, action: 'invite', target: n.self })).status, 200);
    assert.equal((await post('/party', { id: n.token, action: 'accept' })).status, 200);
    const seen = (await move(n.token)).players;
    assert.equal(seen.find(p => p.id === w.self).fury, 0);
    assert.equal(seen.find(p => p.id === n.self).fury, undefined);
    assert.equal((await move(w.token)).life.fury, 0);
    assert.equal((await post('/giveup', { id: w.token })).status, 409);   // 쓰러지지 않았으면 거절
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});
