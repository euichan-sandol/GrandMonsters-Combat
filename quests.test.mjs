import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createBoss } from './boss.mjs';
import { createQuests, HUNTS } from './quests.mjs';

const setup = (db = new DatabaseSync(':memory:')) => {
  const rewards = createRewards(db), quests = createQuests(db, rewards);
  return { db, rewards, quests };
};
const states = q => q.view('a').list.map(x => x.state);
const one = (q, id, who = 'a') => q.view(who).list.find(x => x.id === id);
const money = r => { const p = r.progress('a'); return [p.gold, p.xp, p.shards]; };

test('일곱 의뢰를 함께 받고, 모르는 의뢰·중복 수락은 거절한다', () => {
  const { quests } = setup();
  assert.deepEqual(HUNTS.map(h => [h.need, h.shards]), [[5, 5], [3, 10], [8, 20], [8, 40], [1, 25], [1, 35], [1, 60]]);
  assert.equal(quests.accept('a', 'nope').reason, 'unknown');
  for (const h of HUNTS) assert.equal(quests.accept('a', h.id).ok, true);
  assert.equal(quests.accept('a', 'meadow').reason, 'busy');
  assert.equal(quests.abandon('a', 'meadow').ok, true);
  assert.deepEqual(states(quests), ['open', 'active', 'active', 'active', 'active', 'active', 'active']);
});

test('처치를 세고, 보상은 다 채운 뒤 한 번만, 다시 받을 수 있다', () => {
  const { quests, rewards } = setup();
  quests.kill('a', 'slime');                       // 받기 전 처치는 세지 않는다
  quests.accept('a', 'meadow'); quests.accept('a', 'goblins');
  for (let i = 0; i < 4; i++) quests.kill('a', 'slime');
  assert.equal(quests.claim('a', 'meadow').reason, 'unfinished');
  for (let i = 0; i < 3; i++) quests.kill('a', 'slime');
  quests.kill('a', 'goblin'); quests.kill('a', 'armedGoblin');
  assert.deepEqual(['meadow', 'goblins', 'forest'].map(id => one(quests, id).count), [5, 2, 0]);
  assert.deepEqual(money(rewards), [0, 0, 0]);
  assert.equal(quests.claim('a', 'meadow', 1000).ok, true);
  assert.deepEqual(money(rewards), [40, 38, 5]);
  assert.equal(quests.view('a', 1000).done.shards, 5);
  assert.equal(quests.claim('a', 'meadow').reason, 'none');
  assert.deepEqual(money(rewards), [40, 38, 5]);
  assert.equal(quests.accept('a', 'meadow').ok, true);
  assert.equal(one(quests, 'meadow').count, 0);
});

test('전투 처치와 꾸르탄 공동 처치 참여가 의뢰에 반영된다', () => {
  const { quests, rewards } = setup();
  const battle = createBattle({ rewards, onKill: (by, mob) => quests.kill(by, mob.type) });
  const boss = createBoss({ battle, rewards, onClear: id => quests.kill(id, 'boss') });
  for (const id of ['a', 'b']) { quests.accept(id, 'kkurtan'); quests.accept(id, 'meadow'); }
  const slime = battle.mobs.find(m => m.type === 'slime' && !m.dummy);
  battle.damageMob(slime, { by: 'a', name: 'n', type: 'attack', seq: 1, amount: 9999, now: 0 });
  assert.equal(one(quests, 'meadow').count, 1);
  boss.mob.receive({ by: 'a', amount: 1, now: 0 });
  boss.mob.receive({ by: 'b', amount: 999999, now: 1 });
  assert.deepEqual(['a', 'b'].map(id => one(quests, 'kkurtan', id).state), ['ready', 'ready']);
});

test('진행 중·보상 대기 상태는 백업 DB에서 그대로 복원된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-quest-'));
  const { db, quests } = setup(new DatabaseSync(join(dir, 'a.sqlite')));
  quests.accept('a', 'meadow'); quests.accept('a', 'kkurtan');
  quests.kill('a', 'slime'); quests.kill('a', 'boss');
  await backup(db, join(dir, 'b.sqlite'));
  db.close();
  const restored = setup(new DatabaseSync(join(dir, 'b.sqlite')));
  assert.deepEqual(['meadow', 'goblins', 'kkurtan', 'spore'].map(id => [one(restored.quests, id).state, one(restored.quests, id).count]), [['active', 1], ['open', 0], ['ready', 1], ['open', 0]]);
  restored.db.close();
  rmSync(dir, { recursive: true, force: true });
});
