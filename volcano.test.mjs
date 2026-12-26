import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createGolem } from './golem.mjs';
import { GOLEM, MUSH, VOLCANO_MOBS } from './balance.mjs';
import * as VOLCANO from './volcano-terrain.mjs';
import { altar } from './rooms.mjs';
import { passGate, moveInZone, canStand, VOLCANO_DOOR, PORTALS, ZONE_TITLES, zoneSizeOf } from './maps.mjs';
import { findPath } from './path.mjs';

function setup() {
  const rewards = createRewards(new DatabaseSync(':memory:')), battle = createBattle({ rewards });
  const targets = [], cleared = [];
  const golem = createGolem({ battle, rewards, mobs: targets, onClear: id => cleared.push(id) });
  return { rewards, battle, golem, targets, cleared };
}
const hero = (px, py, over = {}) => ({ id: 'a', species: 0, zone: 'altar', x: px / 4.8, y: py / 2.7, ...over });
const gx = golem => [golem.mob.x * 4.8, golem.mob.y * 2.7];
const hit = (battle, mob, amount, now, by = 'a') => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });
function until(golem, players, want, from, limit = 30000, each = () => {}) {
  for (let now = from; now <= from + limit; now += 30) { golem.step(now, players); each(now); if (golem.view(now).state === want) return now; }
  assert.fail(want + ' 상태가 되지 않음');
}
const adds = targets => targets.filter(m => m.add && m.hp > 0);

test('ZONE 6 포탈: 어두운 숲 동쪽 끝 ↔ 화산 유적, 도착 지점은 다시 넘어가지 않는다', () => {
  const p = { zone: 'dark', x: (VOLCANO_DOOR.x - 30) / 4.8, y: VOLCANO_DOOR.y / 2.7 };
  let gate = null;
  for (let i = 0; i < 40 && !gate; i++) { Object.assign(p, moveInZone(p.zone, p.x, p.y, 0.5, 0)); gate = passGate(p, 1, 0); }
  assert.deepEqual(gate, { zone: 'volcano' });
  assert.ok(canStand('volcano', p.x, p.y));
  assert.equal(passGate(p, -1, 0), null);
  gate = null;
  for (let i = 0; i < 40 && !gate; i++) { Object.assign(p, moveInZone(p.zone, p.x, p.y, -1, 0)); gate = passGate(p, -1, 0); }
  assert.deepEqual(gate, { zone: 'dark' });
  assert.ok(canStand('dark', p.x, p.y));
  assert.equal(passGate(p, 1, 0), null);
  assert.deepEqual(zoneSizeOf('volcano'), [VOLCANO.W, VOLCANO.H]);
  assert.match(ZONE_TITLES.volcano, /Lv\.3/);
  assert.ok(PORTALS.dark.some(([, , name]) => name.includes('화산')) && PORTALS.volcano.length === 2);
});

test('ZONE 6 지형: 입구에서 돌다리를 건너 제단까지 걸어갈 수 있고 용암은 못 걷지만 화살은 넘어간다', () => {
  assert.ok(findPath([52, 210], [VOLCANO.LAIR.x, VOLCANO.LAIR.y], VOLCANO.isBlocked));
  assert.ok(VOLCANO.isBlocked(825, 120) && !VOLCANO.blocksProjectile(825, 120));
  assert.ok(!VOLCANO.isBlocked(825, 210));
  for (const [type, x, y] of VOLCANO.SPAWNS) assert.ok(!VOLCANO.isBlocked(x, y), type + ' ' + x + ',' + y);
  const battle = setup().battle;
  assert.equal(battle.volcanoMobs.length, VOLCANO.SPAWNS.length);
  for (const m of battle.volcanoMobs) assert.equal(m.maxHp, VOLCANO_MOBS[m.type].hp);
});

test('골렘 로드: 버섯킹보다 강하고, 인원에 따라 체력이 는다', () => {
  assert.ok(GOLEM.hp >= 3800 && GOLEM.hp > MUSH.hp && GOLEM.slam.damage > MUSH.slam.damage);
  const { golem } = setup(), [x, y] = gx(golem);
  golem.step(1000, [hero(x - 100, y), hero(x - 110, y + 20, { id: 'b' })]);
  assert.equal(golem.mob.maxHp, GOLEM.hp + GOLEM.hpPerExtraPlayer);
});

test('골렘 로드: 슬램 뒤 군단 소환, 살아 있는 소환수는 상한을 넘지 않는다', () => {
  const { battle, rewards, golem, targets } = setup(), [x, y] = gx(golem);
  rewards.grant({ characterId: 'a', xp: 40000, gold: 0, shards: 0 });   // 슬램을 버티는 레벨
  const me = hero(x - 90, y);
  const keep = () => battle.heal('a', 999);
  let t = until(golem, [me], 'slam_windup', 1000, 30000, keep);
  assert.equal(golem.view(t).plan.radius, GOLEM.slam.radius);
  t = until(golem, [me], 'summon_windup', t, 30000, keep);
  assert.equal(adds(targets).length, 0);
  t = until(golem, [me], 'summon_impact', t, 30000, keep);
  assert.equal(adds(targets).length, 2);
  for (let i = 0; i < 6; i++) golem.summon(t);
  assert.equal(adds(targets).length, GOLEM.summon.cap);
  assert.deepEqual([...new Set(adds(targets).map(m => m.type))].sort(), ['moss_goblin', 'poison_slime']);
  for (let now = t; now < t + 60000; now += 30) { golem.step(now, [me]); keep(); assert.ok(adds(targets).length <= GOLEM.summon.cap); }
});

test('골렘 로드: 슬램은 화상을 남기고, 무적으로 흘리면 DODGE', () => {
  const run = over => {
    const { battle, rewards, golem } = setup(), [x, y] = gx(golem), me = hero(x - 90, y, over);
    rewards.grant({ characterId: 'a', xp: 40000, gold: 0, shards: 0 });   // 슬램을 버티는 레벨
    const t = until(golem, [me], 'slam_impact', 1000);
    return { battle, golem, me, t };
  };
  const hurt = run({});
  assert.deepEqual(hurt.golem.view(hurt.t).burning, ['a']);
  const safe = run({ invulnUntil: 1e9 });
  assert.deepEqual(safe.golem.view(safe.t).burning, []);
  assert.ok(safe.me.dodge);
});

test('골렘 로드: 2페이즈는 빨라지고 소환수를 잡으면 회복 구슬과 마정석, 처치 보상은 참여자 모두', () => {
  const { battle, rewards, golem, targets, cleared } = setup(), [x, y] = gx(golem), me = hero(x - 90, y);
  golem.step(1000, [me]);
  hit(battle, golem.mob, golem.mob.maxHp / 2 + 1, 1100);
  assert.equal(golem.view(1100).state, 'roar');
  assert.equal(golem.view(1100).enraged, true);
  golem.summon(1100);
  const add = adds(targets)[0];
  battle.damagePlayer(me, 40, 1200);
  const before = [battle.view('a', 1200).hp, rewards.progress('a').shards];
  hit(battle, add, 9999, 1200);
  golem.step(1230, [me]);
  assert.ok(battle.view('a', 1230).hp > before[0]);
  assert.equal(rewards.progress('a').shards, before[1] + GOLEM.enrage.orb.shards);
  assert.equal(golem.view(1230).orbs.length, 1);
  const t = until(golem, [me], 'slam_windup', 1260, 30000, () => battle.heal('a', 999));
  assert.ok(golem.view(t).duration < GOLEM.slam.windupMs);
  hit(battle, golem.mob, 1, t, 'b');
  const xp = rewards.progress('b').shards;
  hit(battle, golem.mob, 1e9, t + 30);
  assert.deepEqual(cleared.sort(), ['a', 'b']);
  assert.equal(rewards.progress('b').shards, xp + GOLEM.reward.shards);
  assert.equal(adds(targets).length, 0);
  assert.equal(golem.clearFor('b', t + 60).count, 2);
  golem.step(t + 30 + GOLEM.respawnMs + 30, []);
  assert.equal(golem.view(t + GOLEM.respawnMs + 60).state, 'idle');
});
