import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createTasks, TASKS, periodOf, resetAt } from './tasks.mjs';
import { createRewards } from './rewards.mjs';

const kst = text => Date.parse(text + '+09:00');
const make = () => { const db = new DatabaseSync(':memory:'), rewards = createRewards(db); return { rewards, tasks: createTasks(db, rewards) }; };
const of = (tasks, id, now) => tasks.view('p', now).find(q => q.id === id);

test('일일 3종, 주간 3종', () => {
  assert.equal(TASKS.filter(q => q.board === 'daily').length, 3);
  assert.equal(TASKS.filter(q => q.board === 'weekly').length, 3);
});

test('기간은 한국 시간 0시, 주간은 월요일 0시에 바뀐다', () => {
  assert.equal(periodOf('daily', kst('2026-12-24T23:59:59')), '2026-12-24');
  assert.equal(periodOf('daily', kst('2026-12-25T00:00:00')), '2026-12-25');
  // 2026-12-28 은 월요일
  assert.equal(periodOf('weekly', kst('2026-12-27T23:59:59')), '2026-12-21');
  assert.equal(periodOf('weekly', kst('2026-12-28T00:00:00')), '2026-12-28');
  assert.equal(resetAt('daily', kst('2026-12-24T13:00:00')), kst('2026-12-25T00:00:00'));
  assert.equal(resetAt('weekly', kst('2026-12-24T13:00:00')), kst('2026-12-28T00:00:00'));
});

test('채우면 한 번만 받고 골드·경험치·마정석이 들어온다', () => {
  const { tasks, rewards } = make(), now = kst('2026-12-24T10:00:00');
  assert.equal(tasks.claim('p', 'd-boss', now).reason, 'unfinished');
  tasks.add('p', 'boss', now);
  assert.equal(of(tasks, 'd-boss', now).state, 'ready');
  const got = tasks.claim('p', 'd-boss', now);
  assert.equal(got.ok, true);
  assert.deepEqual([rewards.progress('p').gold, rewards.progress('p').xp, rewards.progress('p').shards], [200, 250, 20]);
  assert.equal(tasks.claim('p', 'd-boss', now).reason, 'claimed');
  tasks.add('p', 'boss', now);
  assert.equal(of(tasks, 'd-boss', now).state, 'claimed');
  assert.equal(tasks.claim('p', 'nope', now).reason, 'unknown');
});

test('일일은 다음 날, 주간은 다음 월요일에 처음부터', () => {
  const { tasks } = make(), thu = kst('2026-12-24T10:00:00');
  for (let i = 0; i < 40; i++) tasks.add('p', 'kill', thu);
  assert.equal(of(tasks, 'd-hunt', thu).count, 30);
  assert.equal(tasks.claim('p', 'd-hunt', thu).ok, true);
  const fri = kst('2026-12-25T00:00:01');
  assert.deepEqual([of(tasks, 'd-hunt', fri).count, of(tasks, 'd-hunt', fri).state, of(tasks, 'w-hunt', fri).count], [0, 'active', 40]);
  tasks.add('p', 'kill', fri);
  assert.equal(of(tasks, 'd-hunt', fri).count, 1);
  assert.equal(of(tasks, 'w-hunt', fri).count, 41);
  const mon = kst('2026-12-28T00:00:01');
  assert.equal(of(tasks, 'w-hunt', mon).count, 0);
  tasks.add('p', 'kill', mon);
  assert.equal(of(tasks, 'w-hunt', mon).count, 1);
});
