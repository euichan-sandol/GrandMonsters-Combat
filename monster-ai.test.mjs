import { exitFor } from './maps.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { findPath, clearLine } from './path.mjs';
import { gap, inStrike } from './monster-ai.mjs';
import { isBlocked, FIELD_OBJECTS, X } from './field-terrain.mjs';
import { MONSTER, PLAYER } from './balance.mjs';

const pct = (px, py) => ({ x: px / 4.8, y: py / 2.7 });
// 스폰 하나짜리 전장
function arena(spawnPx, over = {}) {
  const home = pct(...spawnPx);
  const monster = { ...MONSTER, spawns: [[home.x, home.y]], ...over };
  delete monster.types;
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), monster, aggro: {} });
  return { battle, mob: battle.mobs[0], home };
}
const player = (px, py, over = {}) => ({ id: 'a', species: 0, zone: 'field', ...pct(px, py), ...over });
// from 부터 ms 동안 30ms 간격으로 진행. 지나간 위치가 모두 이동 가능한지 확인한다.
function run(battle, players, from, ms) {
  for (let now = from; now <= from + ms; now += 30) {
    battle.step(now, players);
    for (const m of battle.mobs) assert.equal(isBlocked(m.x * 4.8, m.y * 2.7), false, `in obstacle at ${m.x},${m.y}`);
  }
  return from + ms + 30;
}
const ROCK = FIELD_OBJECTS.find(o => o.kind === 'rock' && o.x === X(225)), TREE = FIELD_OBJECTS.find(o => o.kind === 'tree' && o.x === X(130));
const OPEN = [240, 190];   // 입구(부활 지점)에서 인식 범위 밖

test('인식 범위 밖이면 가만히 있고 안에 들어오면 쫓아와 멈춘다', () => {
  const { battle, mob, home } = arena(OPEN);
  run(battle, [player(OPEN[0] + MONSTER.aggroRange + 5, OPEN[1])], 1000, 3000);
  assert.deepEqual([mob.x, mob.y, mob.state], [home.x, home.y, 'idle']);
  const near = player(OPEN[0] + 60, OPEN[1]);
  run(battle, [near], 5000, 4000);
  assert.equal(mob.state, 'chase');
  assert.ok(gap(mob, near) <= MONSTER.stopRange + 0.1 && gap(mob, near) > MONSTER.stopRange - 1);
});

test('추적 속도는 설정값을 넘지 않고 긴 공백 뒤에도 순간이동하지 않는다', () => {
  const { battle, mob, home } = arena(OPEN);
  const target = player(OPEN[0] + 70, OPEN[1]);
  battle.step(1000, [target]);
  battle.step(61000, [target]);
  assert.ok(Math.abs(gap(mob, home) - MONSTER.speed * 100) < 0.01);
});

test('바위와 나무를 돌아서 다가간다', () => {
  for (const [ox, oy] of [[ROCK.x, ROCK.y - 7], [TREE.x, TREE.y - 4]]) {
    const from = [ox - 25, oy], to = [ox + 25, oy];
    assert.equal(clearLine(from, to), false);
    assert.ok(findPath(from, to).length > 1);
    const { battle, mob } = arena(from);
    const target = player(...to);
    run(battle, [target], 1000, 8000);
    assert.ok(gap(mob, target) <= MONSTER.stopRange + 0.5, `stuck ${gap(mob, target)}`);
  }
});

test('길이 완전히 막히면 따라가지 않고 벽 너머로 때리지 않는다', () => {
  const wall = x => x >= 100 && x <= 110;
  assert.equal(findPath([60, 100], [160, 100], wall), null);
  // 바위 반대편: 거리는 사거리 안이지만 가려져 있다
  const rx = ROCK.x, ry = ROCK.y - 7;
  const { battle } = arena([rx - 13, ry], { speed: 0 });
  run(battle, [player(rx + 13, ry)], 1000, 5000);
  assert.equal(battle.view('a', 6000).hp, PLAYER.hp);
});

test('멀어지면 스폰으로 돌아간다', () => {
  const { battle, mob, home } = arena(OPEN);
  const now = run(battle, [player(OPEN[0] + 60, OPEN[1])], 1000, 3000);
  const gone = player(OPEN[0] + 60 + MONSTER.deaggroRange + 40, OPEN[1]);
  battle.step(now, [gone]);
  assert.equal(mob.state, 'return');
  run(battle, [gone], now + 30, 8000);
  assert.deepEqual([mob.x, mob.y, mob.state], [home.x, home.y, 'idle']);
});

test('스폰에서 너무 멀리 끌려가면 돌아가고 도착 전에는 다시 쫓지 않는다', () => {
  const { battle, mob, home } = arena(OPEN, { leashRange: 30 });
  const bait = player(OPEN[0] + 70, OPEN[1]);
  let now = 1000;
  while (!mob.leashed) { battle.step(now, [bait]); now += 30; assert.ok(now < 20000); }
  battle.step(now, [bait]);
  assert.equal(mob.state, 'return');
  while (mob.leashed) { assert.equal(mob.state, 'return'); battle.step(now += 30, [bait]); assert.ok(now < 40000); }
  assert.deepEqual([mob.x, mob.y], [home.x, home.y]);
});

test('처치되면 그 자리에 쓰러졌다가 스폰에서 다시 나온다', () => {
  const { battle, mob, home } = arena(OPEN);
  const now = run(battle, [player(OPEN[0] + 60, OPEN[1])], 1000, 3000);
  const at = mob.x;
  battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: 999, dx: 1, dy: 0, now });
  battle.step(now + 30, []);
  assert.equal(mob.x, at);
  battle.step(now + MONSTER.respawnMs, []);
  assert.deepEqual([mob.x, mob.y, mob.state, mob.hp], [home.x, home.y, 'idle', MONSTER.hp]);
});

test('반격은 설정한 간격마다 한 번씩', () => {
  const { battle } = arena(OPEN);
  const me = player(OPEN[0] + 10, OPEN[1]);
  const hp = () => battle.view('a', 0).hp, { damage, intervalMs } = MONSTER.attack;
  assert.equal(MONSTER.attack.enabled, true);
  battle.step(1000, [me]);
  assert.equal(hp(), PLAYER.hp - damage);
  battle.step(1000 + intervalMs - 1, [me]);
  assert.equal(hp(), PLAYER.hp - damage);
  battle.step(1000 + intervalMs, [me]);
  assert.equal(hp(), PLAYER.hp - 2 * damage);
});

test('응답 없는 접속자는 노리지 않는다', () => {
  const { battle, mob } = arena(OPEN);
  battle.step(10000, [player(OPEN[0] + 10, OPEN[1], { seen: 10000 - MONSTER.targetTimeoutMs - 1 })]);
  assert.equal(mob.state, 'idle');
  assert.equal(battle.view('a', 10000).hp, PLAYER.hp);
});

test('플레이어가 쓰러지면 몬스터는 스폰으로, 플레이어는 5초 뒤 입구에서 부활', () => {
  const { battle, mob, home } = arena(OPEN);
  const me = player(OPEN[0] + 60, OPEN[1]);
  let now = 1000;
  while (!battle.isDown('a')) { battle.step(now, [me]); now += 30; assert.ok(now < 60000); }
  const downAt = now - 30;
  battle.step(now, [me]);
  assert.equal(mob.state, 'return');
  assert.equal(PLAYER.respawnMs, 5000);
  battle.step(downAt + 4999, [me]);
  assert.equal(battle.isDown('a'), true);
  assert.deepEqual(battle.step(downAt + 5000, [me]), [me]);
  assert.equal(battle.view('a', downAt + 5000).hp, PLAYER.hp * 0.8);
  run(battle, [me], downAt + 5030, 8000);
  assert.deepEqual([mob.x, mob.y, mob.state], [home.x, home.y, 'idle']);
});

test('사냥터 입구는 모든 몬스터의 인식 범위 밖이다', () => {
  const entry = exitFor('village', 98, 55.5, 1, 0);
  for (const { x, y } of MONSTER.spawns) assert.ok(gap({ x, y }, entry) > MONSTER.aggroRange);
});

const poke = (battle, mob, now) => battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: 1, dx: 1, dy: 0, now });

test('인식 범위 밖에서 때려도 쫓아온다', () => {
  const { battle, mob } = arena(OPEN);
  const archer = player(OPEN[0] + 140, OPEN[1]);
  assert.ok(gap(mob, archer) > MONSTER.deaggroRange);
  battle.step(1000, [archer]);
  assert.equal(mob.state, 'idle');
  poke(battle, mob, 1000);
  run(battle, [archer], 1030, 4000);
  assert.deepEqual([mob.state, mob.targetId], ['chase', 'a']);
  run(battle, [archer], 5060, 6000);
  assert.ok(gap(mob, archer) <= MONSTER.stopRange + 0.5);
});

test('도발 시간이 끝나도록 멀리 달아나면 돌아간다', () => {
  const { battle, mob } = arena(OPEN);
  const runner = player(OPEN[0] + 230, OPEN[1]);
  poke(battle, mob, 1000);
  battle.step(1000, [runner]);
  battle.step(1000 + MONSTER.provokeMs - 1, [runner]);
  assert.equal(mob.state, 'chase');
  battle.step(1000 + MONSTER.provokeMs, [runner]);
  assert.equal(mob.state, 'return');
});

test('끌려나와 돌아가는 중에는 맞아도 다시 쫓지 않는다', () => {
  const { battle, mob } = arena(OPEN, { leashRange: 30 });
  const bait = player(OPEN[0] + 70, OPEN[1]);
  let now = 1000;
  while (!mob.leashed) { battle.step(now += 30, [bait]); assert.ok(now < 20000); }
  poke(battle, mob, now);
  battle.step(now += 30, [bait]);
  assert.equal(mob.state, 'return');
});

test('반격은 피격 기록을 남긴다', () => {
  const { battle, mob } = arena(OPEN);
  battle.step(1000, [player(OPEN[0] + 10, OPEN[1])]);
  assert.deepEqual(battle.hurts, [{ id: 1, player: 'a', mob: mob.id, damage: MONSTER.attack.damage, at: 1000 }]);
});

test('공격 예고: 끝날 때까지 피해가 없고, 장판을 벗어나면 피한다', () => {
  const home = MONSTER.spawns.find(m => m.type === 'slime');
  const make = () => createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), monster: { ...MONSTER, spawns: [home] } });
  for (const escape of [false, true]) {
    const battle = make(), mob = battle.mobs[0];
    const p = { id: 'a', species: 0, zone: 'field', x: mob.x + 15 / 4.8, y: mob.y };
    battle.step(1000, [p]);
    assert.ok(mob.windup, '예고 시작');
    assert.equal(battle.hurts.length, 0);
    if (escape) p.x = mob.x + 80 / 4.8;
    battle.step(1000 + mob.windupMs - 10, [p]);
    assert.equal(battle.hurts.length, 0, '판정 전');
    battle.step(1000 + mob.windupMs, [p]);
    assert.equal(mob.windup, null);
    assert.equal(battle.hurts.length, escape ? 0 : 1);
    assert.equal(mob.attackSeq, 1);
  }
});

test('부채꼴·띠 장판은 노린 방향만 맞힌다', () => {
  const mob = { x: 50, y: 50 }, at = (dx, dy) => ({ x: 50 + dx / 4.8, y: 50 + dy / 2.7 });
  const cone = { shape: 'cone', ux: 1, uy: 0, ...MONSTER.telegraph.cone };
  assert.equal(inStrike(mob, at(25, 0), cone), true);
  assert.equal(inStrike(mob, at(-25, 0), cone), false);
  assert.equal(inStrike(mob, at(0, 25), cone), false);
  const line = { shape: 'line', ux: 1, uy: 0, ...MONSTER.telegraph.line };
  assert.equal(inStrike(mob, at(40, 0), line), true);
  assert.equal(inStrike(mob, at(30, 20), line), false);
});
