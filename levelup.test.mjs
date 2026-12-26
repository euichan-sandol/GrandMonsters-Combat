import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards, needFor } from './rewards.mjs';
import { createBattle } from './battle.mjs';

function world() {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const battle = createBattle({ rewards, speciesOf: () => 0 });
  return { rewards, battle };
}
const me = { id: 'a', name: 'a', zone: 'field', x: 10, y: 10 };
const gain = (rewards, xp) => rewards.transact(() => rewards.grant({ characterId: 'a', xp, gold: 0 }));

test('레벨업(연속 포함)하면 새 최대 HP·MP 의 100% 로 회복한다', () => {
  const { rewards, battle } = world();
  const before = battle.view('a', 1000);
  battle.damagePlayer(me, 60, 1000);
  battle.spendMp('a', 40, 1000);
  assert.ok(battle.view('a', 1000).hp < before.maxHp);
  gain(rewards, needFor(1) + needFor(2) + needFor(3));
  const after = battle.view('a', 1001);
  assert.equal(rewards.progress('a').level, 4);
  assert.ok(after.maxHp > before.maxHp);
  assert.equal(after.hp, after.maxHp);
  assert.equal(after.mp, battle.maxMp('a'));
});

test('레벨이 그대로면 회복하지 않는다', () => {
  const { rewards, battle } = world();
  battle.damagePlayer(me, 30, 1000);
  const hurt = battle.view('a', 1000).hp;
  gain(rewards, 1);
  assert.equal(battle.view('a', 1001).hp, hurt);
});

test('쓰러진 상태에서 레벨이 올라도 살아나지 않고, 나중에 공짜 회복이 남지 않는다', () => {
  const { rewards, battle } = world();
  battle.damagePlayer(me, 99999, 1000);
  assert.equal(battle.isDown('a'), true);
  gain(rewards, needFor(1));
  assert.equal(battle.isDown('a'), true);
  assert.equal(battle.view('a', 1001).hp, 0);
  assert.equal(rewards.takeLevelUp('a'), false);
});

test('처치 보상 경로(보스·바닥 드롭)에서도 레벨업이 잡힌다', () => {
  const { rewards } = world();
  rewards.rewardBoss({ characterId: 'a', xp: needFor(1), gold: 0 });
  assert.equal(rewards.takeLevelUp('a'), true);
  rewards.recordKill({ killId: 'k', characterId: 'a', name: 'a', x: 1, y: 1, xp: needFor(2) });
  assert.equal(rewards.takeLevelUp('a'), true);
});
