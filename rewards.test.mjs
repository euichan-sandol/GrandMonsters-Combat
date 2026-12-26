import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DROPS } from './balance.mjs';
import { createRewards, levelInfo } from './rewards.mjs';

const fresh = () => createRewards(new DatabaseSync(':memory:'));

test('duplicate kill id awards xp and drop once; new id awards again', () => {
  const r = fresh();
  const kill = { killId: 'k1', characterId: 'a', name: 'A', x: 40, y: 40 };
  assert.equal(r.recordKill(kill).awarded, true);
  assert.equal(r.recordKill(kill).awarded, false);
  assert.equal(r.progress('a').xp, 12);
  assert.equal(r.drops().length, 1);
  r.recordKill({ ...kill, killId: 'k2' });
  assert.equal(r.progress('a').xp, 24);
});

test('level boundaries, in-level xp, and attack derive from total xp', () => {
  const rows = [[0,1,0,100,10],[99,1,99,100,10],[100,2,0,150,11],[249,2,149,150,11],[250,3,0,200,12],[449,3,199,200,12],[450,4,0,250,13],[700,5,0,300,14],[1000,6,0,350,15]];
  for (const [xp, level, levelXp, nextXp, attack] of rows) {
    assert.deepEqual(levelInfo(xp), { level, levelXp, nextXp, attack }, 'xp ' + xp);
  }
});

test('progress exposes derived level fields and preserves total xp', () => {
  const r = fresh();
  for (let i = 0; i < 9; i++) r.recordKill({ killId: 'k' + i, characterId: 'a', name: 'A', x: 1, y: 1 });
  assert.deepEqual(r.progress('a'), { xp: 108, shards: 0, gold: 0, level: 2, levelXp: 8, nextXp: 150, attack: 11 });
});

test('pickup enforces owner, distance, and single use', () => {
  const r = fresh();
  r.recordKill({ killId: 'k1', characterId: 'a', name: 'A', x: 40, y: 40 });
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'b', x: 40, y: 40 }).reason, 'owner');
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'a', x: 60, y: 40 }).reason, 'far');
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'a', x: 41, y: 40 }).ok, true);
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'a', x: 40, y: 40 }).reason, 'taken');
  assert.equal(r.progress('a').shards, 1);
  assert.equal(r.drops().length, 0);
});

test('inventory is empty at zero shards and reflects picked-up quantity', () => {
  const r = fresh();
  assert.deepEqual(r.inventory('a'), []);
  for (const id of ['k1', 'k2']) {
    r.recordKill({ killId: id, characterId: 'a', name: 'A', x: 5, y: 5 });
    assert.equal(r.pickup({ dropId: id, characterId: 'a', x: 5, y: 5 }).ok, true);
  }
  assert.equal(r.inventory('a').length, 1);
  const [item] = r.inventory('a');
  assert.equal(item.id, 'acorn-shard');
  assert.equal(item.name, '마정석 조각');
  assert.equal(item.quantity, 2);
  assert.ok(item.description.length > 0);
  assert.deepEqual(r.inventory('b'), []);
  assert.deepEqual(r.progress('a'), { xp: 24, shards: 2, gold: 0, level: 1, levelXp: 24, nextXp: 100, attack: 10 });
});

test('state survives closing and reopening a real SQLite file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-rewards-'));
  const file = join(dir, 'test.sqlite');
  let db = new DatabaseSync(file);
  let r = createRewards(db);
  r.recordKill({ killId: 'k1', characterId: 'a', name: 'A', x: 5, y: 5 });
  r.recordKill({ killId: 'k2', characterId: 'a', name: 'A', x: 6, y: 5 });
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'a', x: 5, y: 5 }).ok, true);
  db.close();

  db = new DatabaseSync(file);
  r = createRewards(db);
  assert.deepEqual(r.progress('a'), { xp: 24, shards: 1, gold: 0, level: 1, levelXp: 24, nextXp: 100, attack: 10 });
  assert.deepEqual(r.drops().map(d => d.id), ['k2']);
  assert.equal(r.recordKill({ killId: 'k1', characterId: 'a', name: 'A', x: 5, y: 5 }).awarded, false);
  assert.equal(r.pickup({ dropId: 'k1', characterId: 'a', x: 5, y: 5 }).reason, 'taken');
  assert.deepEqual(r.progress('a'), { xp: 24, shards: 1, gold: 0, level: 1, levelXp: 24, nextXp: 100, attack: 10 });
  db.close();
});

test('바닥 드롭: 30초 뒤 사라지고 주울 수 없으며, 60개를 넘으면 오래된 것부터 지운다', () => {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const kill = (i, now) => rewards.recordKill({ killId: 'k' + i, characterId: 'a', name: 'A', x: 10, y: 10, now });
  kill(0, 1000);
  assert.equal(rewards.drops(1000)[0].left, DROPS.ttlMs);
  assert.equal(rewards.pickup({ dropId: 'k0', characterId: 'a', x: 10, y: 10, now: 1000 + DROPS.ttlMs }).reason, 'missing');
  assert.equal(rewards.drops(1000 + DROPS.ttlMs - 1).length, 1);
  assert.equal(rewards.drops(1000 + DROPS.ttlMs).length, 0);
  for (let i = 1; i <= DROPS.max + 5; i++) kill(i, 100000 + i);
  const open = rewards.drops(100100);
  assert.equal(open.length, DROPS.max);
  assert.ok(!open.some(d => d.id === 'k5') && open.some(d => d.id === 'k6') && open.some(d => d.id === 'k' + (DROPS.max + 5)));
});

test('예전 DB 의 드롭은 지금부터 30초를 센다', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE reward_drops (kill_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, picked_at INTEGER)');
  db.exec("INSERT INTO reward_drops VALUES ('old','a','A',1,1,NULL)");
  const [drop] = createRewards(db).drops();
  assert.ok(drop.left > DROPS.ttlMs - 2000);
});
