import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { AGGRO } from './balance.mjs';
import * as DARK from './dark-terrain.mjs';
import { PORTALS, passGate, moveInZone, zoneSizeOf, DARK_GATE } from './maps.mjs';
import { findPath } from './path.mjs';
import { X } from './field-terrain.mjs';

const setup = () => createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
const at = (mob, dx, zone) => ({ id: 'a', species: 0, zone, x: mob.x + dx / 4.8, y: mob.y });
const run = (battle, players, from, ms) => { for (let t = from; t <= from + ms; t += 30) battle.step(t, players); return from + ms; };

test('선공: 인식 반경에 들어오면 ! 를 띄우고 쫓아오며, 420px 를 벗어나면 돌아간다', () => {
  for (const type of ['moss_goblin', 'poison_slime']) {
    const battle = setup(), mob = battle.darkMobs.find(m => m.type === type);
    const far = at(mob, AGGRO[type].aggroRange + 60, 'dark');
    let t = run(battle, [far], 1000, 600);
    assert.deepEqual([mob.state, mob.alertAt], ['idle', undefined], type);
    const near = at(mob, AGGRO[type].aggroRange - 20, 'dark');
    t = run(battle, [near], t + 30, 600);
    assert.equal(mob.state, 'chase', type);
    assert.ok(mob.alertAt > 0);
    const first = mob.alertAt;
    t = run(battle, [near], t + 30, 300);
    assert.equal(mob.alertAt, first, '쫓는 동안 다시 울리지 않는다');
    run(battle, [at(mob, 600, 'dark')], t + 30, 60);
    assert.notEqual(mob.state, 'chase', type);
  }
  const boars = setup(), boar = boars.mobs.find(m => m.type === 'boar');
  run(boars, [at(boar, -150, 'field')], 1000, 300);
  assert.equal(boar.state, 'chase');
});

test('비선공: 슬라임·도토리는 곁에 가도 먼저 덤비지 않고 맞으면 덤빈다', () => {
  for (const type of ['slime', 'acorn']) {
    const battle = setup(), mob = battle.mobs.find(m => m.type === type), me = at(mob, 40, 'field');
    let t = run(battle, [me], 1000, 900);
    assert.equal(mob.state, 'idle', type);
    battle.damageMob(mob, { by: 'a', name: 'a', amount: 1, now: t });
    run(battle, [me], t + 30, 120);
    assert.equal(mob.state, 'chase', type);
  }
});

test('어두운 숲: 길목 세 곳을 지나야 버섯킹 공터에 닿고, 입구는 안전하다', () => {
  assert.equal(DARK.CHOKES.length, 3);
  const door = [100, 368], lair = [DARK.LAIR.x, DARK.LAIR.y];
  assert.ok(findPath(door, lair, DARK.isBlocked));
  for (const { x, gap } of DARK.CHOKES) {
    assert.equal(DARK.isBlocked(x, (gap[0] + gap[1]) / 2), false);
    // 그 길목의 열린 곳을 막으면 공터까지 갈 수 없다
    assert.equal(findPath(door, lair, (px, py) => DARK.isBlocked(px, py) || (Math.abs(px - x) < 12 && py > gap[0] - 6 && py < gap[1] + 6)), null, String(x));
  }
  for (const [type, x, y] of DARK.SPAWNS) {
    assert.equal(DARK.isBlocked(x, y), false, `${type} ${x},${y}`);
    assert.ok(Math.hypot(x - 100, y - 368) > AGGRO[type].aggroRange + 40, `입구 근처 ${type}`);
  }
  assert.ok(zoneSizeOf('dark')[0] >= 1200 * 1.5 && zoneSizeOf('field')[0] >= 1600 * 1.3);
});

test('포탈: 마을 → 초원 → 어두운 숲 → 초원 → 꾸르탄의 둥지', () => {
  const me = { zone: 'village', x: 470 / 4.8, y: 150 / 2.7 };
  assert.deepEqual(passGate(me, 1, 0), { zone: 'field' });
  Object.assign(me, { x: (DARK_GATE.left + 20) / 4.8, y: 12 / 2.7 });
  assert.deepEqual(passGate(me, 0, -1), { zone: 'dark' });
  Object.assign(me, { x: 100 / 4.8, y: (DARK.H - 8) / 2.7 });
  assert.deepEqual(passGate(me, 0, 1), { zone: 'field' });
  Object.assign(me, { x: (zoneSizeOf('field')[0] - 10) / 4.8, y: 108 / 2.7 });
  assert.deepEqual(passGate(me, 1, 0), { zone: 'boss' });
  for (const zone of ['village', 'field', 'dark', 'boss']) assert.ok(PORTALS[zone].length >= 1);
});
