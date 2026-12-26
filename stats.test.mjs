import test from 'node:test';
import assert from 'node:assert/strict';
import { finalAttack } from './formulas.mjs';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRewards, KILL_XP, needFor } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createStats } from './stats.mjs';
import { createProjectiles } from './combat.mjs';
import { PLAYER, STATS, SPECIES } from './balance.mjs';

function setup(level = 1) {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), stats = createStats(db, rewards);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id) });
  let kills = 0;
  const levelUp = to => {
    while (rewards.progress('a').level < to) rewards.recordKill({ killId: 'k' + kills++, characterId: 'a', name: 'A', x: 1, y: 1 });
  };
  levelUp(level);
  return { db, rewards, stats, battle, levelUp };
}
const attack = (s, species) => s.battle.progress({ id: 'a', species }).attack;

test('레벨업할 때마다 3포인트를 받는다', () => {
  const s = setup();
  assert.equal(s.stats.get('a').statPoints, 0);
  s.levelUp(2);
  assert.equal(s.stats.get('a').statPoints, 3);
  s.levelUp(4);
  assert.equal(s.stats.get('a').statPoints, 9);
  assert.ok(needFor(1) >= KILL_XP);
});

test('투자하면 포인트가 줄고 다시 열어도 남는다', () => {
  const s = setup(3);
  assert.deepEqual(s.stats.allocate('a', { str: 2, vit: 1 }).stats, { str: 2, dex: 0, int: 0, vit: 1, luk: 0, statPoints: 3 });
  assert.equal(createStats(s.db, s.rewards).get('a').str, 2);
});

test('잘못된 요청은 거절하고 아무것도 바뀌지 않는다', () => {
  const s = setup(2);
  for (const bad of [undefined, null, 1, 'str', [], {}, { luck: 1 }, { str: -1 }, { str: 1.5 }, { str: '1' }, { str: 0 }, { str: 2, dex: -1 }, { statPoints: 5 }, JSON.parse('{"__proto__":1}')]) {
    assert.equal(s.stats.allocate('a', bad).reason, 'invalid', JSON.stringify(bad));
  }
  assert.equal(s.stats.allocate('a', { str: 4 }).reason, 'points');
  assert.equal(s.stats.allocate('a', { str: 2, dex: 2 }).reason, 'points');
  assert.deepEqual(s.stats.get('a'), { str: 0, dex: 0, int: 0, vit: 0, luk: 0, statPoints: 3 });
});

test('STR·DEX·INT 는 자기 전투 방식의 공격력만 올린다', () => {
  for (const [key, species] of [['str', 0], ['dex', 10], ['int', 4]]) {
    const s = setup(3), before = [0, 10, 4].map(sp => attack(s, sp));
    s.stats.allocate('a', { [key]: 5 });
    const after = [0, 10, 4].map(sp => attack(s, sp));
    assert.deepEqual(after, [0, 10, 4].map((sp, i) => finalAttack({ base: before[i], stat: sp === species ? 5 : 0 })), key);
  }
});

test('올린 공격력이 평타·스킬 피해에 반영된다', () => {
  const s = setup(3), mob = s.battle.mobs[0];
  s.stats.allocate('a', { str: 6 });
  for (const [type, multiplier] of [['attack', 1], ['skill', SPECIES.human.skill.multiplier]]) {
    Object.assign(mob, { hp: 999, maxHp: 999 });
    // server.mjs 와 같은 계산
    const amount = attack(s, 0) * multiplier;
    s.battle.damageMob(mob, { by: 'a', name: 'A', type, seq: 1, amount: Math.round(amount), dx: 1, dy: 0, now: 0 });
    assert.equal(s.battle.hits.at(-1).damage, Math.round(finalAttack({ base: 12, stat: 6 }) * multiplier));
  }
  const archer = setup(2);
  archer.stats.allocate('a', { dex: 3 });
  const target = archer.battle.mobs[0];
  const arrows = createProjectiles({ mobs: [target], hurt: (m, shot) => archer.battle.damageMob(m, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: shot.damage, dx: 1, dy: 0, now: 900 }) });
  arrows.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a' }, from: { x: target.x - 8, y: target.y }, aim: [1, 0], damage: attack(archer, 10), now: 0 });
  arrows.step(900);
  assert.equal(archer.battle.hits.at(-1).damage, finalAttack({ base: 11, stat: 3 }));
});

test('VIT 는 최대 HP 를 올린다(현재 HP 는 그대로)', () => {
  const s = setup(2), base = PLAYER.hp + PLAYER.hpPerLevel;
  assert.equal(s.battle.view('a', 0).hp, base);
  s.stats.allocate('a', { vit: 3 });
  assert.deepEqual([s.battle.view('a', 0).hp, s.battle.view('a', 0).maxHp], [base, base + 3 * STATS.vit.hp]);
  s.battle.heal('a', 999);
  assert.equal(s.battle.view('a', 0).hp, base + 3 * STATS.vit.hp);
});

test('서버: 이동기와 스탯 요청을 검증한다', async () => {
  const port = 18789, base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: ':memory:' }, stdio: 'ignore' });
  const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    const state = await (await post('/join', { nickname: 'Dasher', species: 0 })).json();
    const id = state.token;
    assert.deepEqual([state.stats.statPoints, state.dashCooldown], [0, 0]);
    assert.equal((await post('/dash', { id, dx: 5, dy: 0 })).status, 400);
    assert.equal((await post('/dash', { id, dx: 0, dy: 1 })).status, 200);
    assert.equal((await post('/dash', { id, dx: 0, dy: 1 })).status, 429);
    const next = await (await post('/move', { id, dx: 0, dy: 0 })).json();
    const me = next.players.find(p => p.id === next.self);
    assert.ok(me.y > state.players[0].y && me.dash.kind === 'dash');
    assert.ok(next.dashCooldown > 3000);
    assert.equal((await post('/stat', { id, stats: { str: 1 } })).status, 400);
    assert.equal((await post('/stat', { id: 'nobody', stats: { str: 1 } })).status, 404);
  } finally { child.kill(); await once(child, 'exit'); }
});
