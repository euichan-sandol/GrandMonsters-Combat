import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createQuests, HUNTS } from './quests.mjs';

const setup = () => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), quests = createQuests(db, rewards);
  return { rewards, quests };
};

test('게시된 의뢰만 수락하고 한 번에 하나만 진행한다', () => {
  const { quests } = setup();
  assert.equal(quests.view('a').offer.id, 'slime');
  assert.equal(quests.accept('a', 'mushroom').reason, 'not-offered');
  assert.equal(quests.accept('a', 'slime').ok, true);
  assert.equal(quests.accept('a', 'slime').reason, 'busy');
  assert.equal(quests.view('a').active.count, 0);
  assert.equal(quests.abandon('a').ok, true);
  assert.equal(quests.view('a').active, null);
});

test('대상만 세고 다 잡으면 보상 한 번, 다음 의뢰가 게시된다', () => {
  const { quests, rewards } = setup();
  quests.accept('a', 'slime');
  quests.kill('a', 'acorn');
  assert.equal(quests.view('a').active.count, 0);
  for (let i = 0; i < HUNTS[0].need; i++) quests.kill('a', 'slime', 1000);
  const view = quests.view('a', 1000);
  assert.deepEqual([view.active, view.offer.id, view.done.title], [null, 'acorn', '슬라임 처치']);
  assert.deepEqual([rewards.progress('a').gold, rewards.progress('a').xp], [30, 40]);
  quests.kill('a', 'slime');
  assert.equal(rewards.progress('a').gold, 30);
});

test('전투에서 쓰러뜨리면 퀘스트가 올라간다', () => {
  const { quests, rewards } = setup();
  const battle = createBattle({ rewards, onKill: (by, mob) => quests.kill(by, mob.type) });
  const mob = battle.mobs.find(m => m.type === 'slime' && !m.dummy);
  quests.accept('a', 'slime');
  battle.damageMob(mob, { by: 'a', name: 'n', type: 'attack', seq: 1, amount: 9999, now: 0 });
  assert.equal(quests.view('a').active.count, 1);
});
