// ZONE 2 티어별 스폰·보상·leash·포탈
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { MONSTER } from './balance.mjs';
import { tierAt, isBlocked, MOB_BOUNDS, MOB_LOOK } from './field-terrain.mjs';
import { exitFor, canStand, blocksShot, moveInZone } from './maps.mjs';

const setup = (over = {}) => {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  return { rewards, battle: createBattle({ rewards, monster: { ...MONSTER, ...over } }) };
};
const at = (px, py, over = {}) => ({ id: 'a', species: 0, zone: 'field', x: px / 4.8, y: py / 2.7, ...over });
const kill = (battle, mob, now = 1000, by = 'a') => battle.damageMob(mob, { by, name: 'A', type: 'attack', seq: 1, amount: 9999, dx: 1, dy: 0, now });
const avg = list => list.reduce((a, b) => a + b, 0) / list.length;

test('좌표의 티어에 맞는 몬스터가 스폰된다', () => {
  const { battle } = setup();
  const kinds = [new Set(), new Set(), new Set(), new Set()];
  for (const m of battle.mobs) {
    assert.equal(m.tier, tierAt(m.x * 4.8).id);
    kinds[m.tier - 1].add(m.type);
  }
  assert.deepEqual(kinds.map(k => [...k].sort()), [['acorn', 'slime'], ['goblin', 'mushroom'], ['armedGoblin', 'boar'], ['golem', 'skeletonKnight']]);
});

test('체력·공격력·골드·경험치·리스폰 시간이 티어를 따라 오른다', () => {
  const byTier = [1, 2, 3, 4].map(t => Object.values(MONSTER.types).filter(v => v.tier === t));
  for (const key of ['hp', 'damage', 'gold', 'xp', 'respawnMs'])
    for (let i = 1; i < 4; i++) {
      assert.ok(Math.min(...byTier[i].map(v => v[key])) >= Math.max(...byTier[i - 1].map(v => v[key])), `${key} tier ${i + 1}`);
      assert.ok(avg(byTier[i].map(v => v[key])) > avg(byTier[i - 1].map(v => v[key])), `${key} avg ${i + 1}`);
    }
  assert.deepEqual(Object.keys(MONSTER.types).sort(), Object.keys(MOB_LOOK).sort());
});

test('처치 즉시 몬스터별 골드와 경험치를 준다', () => {
  const { battle, rewards } = setup();
  let gold = 0, xp = 0;
  for (const tier of [1, 2, 3, 4]) {
    const mob = battle.mobs.find(m => m.tier === tier);
    kill(battle, mob); kill(battle, mob);
    gold += MONSTER.types[mob.type].gold; xp += MONSTER.types[mob.type].xp;
    assert.deepEqual([rewards.progress('a').gold, rewards.progress('a').xp], [gold, xp]);
  }
});

test('티어마다 반격 피해가 다르다', () => {
  for (const tier of [1, 4]) {
    const { battle } = setup();
    const mob = battle.mobs.find(m => m.tier === tier);
    battle.step(1000, [at(mob.x * 4.8 + 6, mob.y * 2.7)]);
    assert.equal(battle.hurts[0].damage, mob.damage);
  }
});

test('리스폰 자리는 장애물·플레이어를 피하고 티어 안이다', () => {
  let seed = 7;
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const battle = createBattle({ rewards, random: () => (seed = (seed * 48271) % 2147483647) / 2147483647 });
  let now = 1000, moved = 0;
  for (let round = 0; round < 20; round++) {
    for (const m of battle.mobs) kill(battle, m, now);
    now += 20000;
    const me = at(150, 135);
    battle.step(now, [{ ...me, seen: 0 }]);
    for (const m of battle.mobs) {
      assert.equal(m.hp, m.maxHp);
      assert.equal(isBlocked(m.x * 4.8, m.y * 2.7), false, `${m.type} ${m.x * 4.8},${m.y * 2.7}`);
      assert.equal(tierAt(m.x * 4.8).id, m.tier);
      if (m.x !== m.spawnX) moved++;
    }
    now += 1000;
  }
  assert.ok(moved > 100, String(moved));
});

test('몬스터는 다른 티어로 따라 나오지 않고 제자리로 돌아간다', () => {
  for (const tier of [1, 2, 3, 4]) {
    const { battle } = setup({ attack: { ...MONSTER.attack, enabled: false } });
    const [min, max] = MOB_BOUNDS[tier - 1];
    const mob = battle.mobs.filter(m => m.tier === tier).sort((a, b) => a.x - b.x)[0];
    // 서쪽 경계 밖으로 도망가는 플레이어를 따라간다
    let px = mob.x * 4.8 - 50, now = 1000;
    for (; now < 30000; now += 30) {
      battle.step(now, [at(Math.max(20, px -= 0.6), mob.y * 2.7)]);
      for (const m of battle.mobs) assert.ok(m.x * 4.8 >= MOB_BOUNDS[m.tier - 1][0] - 0.01 && m.x * 4.8 <= MOB_BOUNDS[m.tier - 1][1] + 0.01, `tier ${m.tier} ${m.x * 4.8}`);
    }
    assert.ok(min < max);
    for (; now < 60000; now += 30) battle.step(now, []);
    assert.deepEqual([mob.x, mob.y, mob.state], [mob.homeX, mob.homeY, 'idle'], `tier ${tier}`);
  }
});

test('ZONE 1 ↔ ZONE 2 ↔ ZONE 3 포탈', () => {
  const step = (zone, px, py, dx, dy) => exitFor(zone, px / 4.8, py / 2.7, dx, dy);
  const arrive = e => canStand(e.zone, e.x, e.y);
  const west = step('village', 470, 150, 1, 0);
  assert.equal(west.zone, 'field'); assert.ok(arrive(west)); assert.ok(west.x * 4.8 < 100);
  assert.equal(step('field', 12, 220, -1, 0).zone, 'village');
  assert.equal(step('field', 12, 220, 1, 0), null);
  const east = step('field', 1588, 108, 1, 0);
  assert.equal(east.zone, 'boss'); assert.ok(arrive(east)); assert.ok(east.x * 4.8 > 240 && east.y * 2.7 < 135);
  assert.equal(step('field', 1588, 300, 1, 0), null);
  const back = step('boss', 418, 72, 1, 0);
  assert.equal(back.zone, 'field'); assert.ok(arrive(back)); assert.ok(back.x * 4.8 > 1500);
  // 도착하자마자 되돌아가지 않는다
  assert.equal(exitFor('boss', east.x, east.y, 0, 0), null);
  assert.equal(exitFor('field', back.x, back.y, -1, 1), null);
});

test('실제로 걸어서 폐허 끝에서 보스방으로, 다시 폐허로 간다', () => {
  const walk = (p, dx, dy, until) => { for (let i = 0; i < 200 && !until(); i++) {
    Object.assign(p, moveInZone(p.zone, p.x, p.y, dx / 4.8, dy / 2.7));
    const e = exitFor(p.zone, p.x, p.y, dx, dy);
    if (e) Object.assign(p, { zone: e.zone, x: e.x, y: e.y });
  } };
  const me = at(1552, 108);
  walk(me, 4, 0, () => me.zone === 'boss');
  assert.equal(me.zone, 'boss');
  walk(me, 3, -2, () => me.zone === 'field');
  assert.equal(me.zone, 'field', `${me.x * 4.8},${me.y * 2.7}`);
  assert.equal(blocksShot('field', 1560, 108), false);
});

test('임시 몬스터 그림 파일이 있다(1~2티어)', () => {
  for (const type of ['slime', 'mushroom', 'goblin']) assert.ok(existsSync(new URL(`assets/field-mobs-placeholder/${type}.png`, import.meta.url)), type);
});
