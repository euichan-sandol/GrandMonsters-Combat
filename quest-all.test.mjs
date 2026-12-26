import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createQuests, HUNTS } from './quests.mjs';
import { createTasks, TASKS } from './tasks.mjs';

function setup() {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db);
  return { rewards, quests: createQuests(db, rewards), tasks: createTasks(db, rewards) };
}
const gold = s => s.rewards.progress('a').gold;
const now = Date.parse('2026-12-24T12:00:00+09:00');

test('한 번에 받기: 안 받은 의뢰를 모두 수락하고, 다시 누르면 할 일이 없다', () => {
  const s = setup();
  const first = s.quests.claimAll('a', s.tasks, now);
  assert.deepEqual([first.ok, first.claimed, first.accepted, first.gold], [true, 0, HUNTS.length, 0]);
  assert.ok(s.quests.view('a', now).list.every(q => q.state === 'active'));
  assert.deepEqual(s.quests.claimAll('a', s.tasks, now), { ok: false, reason: 'nothing' });
});

test('한 번에 받기: 끝낸 의뢰·과제 보상을 한 번씩만 받고 반복 의뢰는 바로 다시 수락한다', () => {
  const s = setup();
  s.quests.accept('a', 'meadow');
  for (let i = 0; i < 5; i++) s.quests.kill('a', 'slime');
  for (let i = 0; i < 30; i++) s.tasks.add('a', 'kill', now);
  const meadow = HUNTS.find(q => q.id === 'meadow'), errand = TASKS.find(q => q.id === 'd-quest'), hunt = TASKS.find(q => q.id === 'd-hunt');
  const got = s.quests.claimAll('a', s.tasks, now);
  // 의뢰 하나를 받으면 '게시판 심부름'도 같은 번에 끝난다
  assert.deepEqual([got.claimed, got.accepted, got.gold], [3, HUNTS.length, meadow.gold + errand.gold + hunt.gold]);
  assert.equal(gold(s), got.gold);
  assert.equal(s.quests.view('a', now).done.gold, got.gold);
  assert.equal(s.quests.view('a', now).list.find(q => q.id === 'meadow').count, 0);
  assert.equal(s.quests.claimAll('a', s.tasks, now).ok, false);
  assert.equal(gold(s), got.gold);
});
