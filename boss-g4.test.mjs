// G4: 꾸르탄 수치 유지, 버섯킹 포자 고리, 골렘 핵 노출, 완벽 회피 보상, 치유진 해독
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createStats } from './stats.mjs';
import { createBattle } from './battle.mjs';
import { createMush } from './mush.mjs';
import { createGolem } from './golem.mjs';
import { createHoly } from './holy.mjs';
import { createContrib } from './contrib.mjs';
import { pose } from './play/boss-juice.mjs';
import { BOSS, MUSH, GOLEM, DODGE, DODGE_BONUS } from './balance.mjs';

function setup(create, random = () => 0.99) {
  const rewards = createRewards(new DatabaseSync(':memory:')), stats = createStats(new DatabaseSync(':memory:'), rewards);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id), hpBonus: () => 100000 });   // 긴 전투에도 쓰러지지 않게
  const boss = create({ battle, rewards, mobs: [], random });
  return { battle, boss };
}
const hero = (zone, px, py) => ({ id: 'a', species: 0, zone, x: px / 4.8, y: py / 2.7, dir: 'right', flip: false, facing: 1 });
const at = m => [m.mob.x * 4.8, m.mob.y * 2.7];
const hit = (battle, mob, amount, now) => battle.damageMob(mob, { by: 'a', name: 'a', type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });
const hp = (battle, now) => battle.view('a', now).hp;
function until(boss, players, want, from, each = () => {}) {
  for (let now = from; now <= from + 60000; now += 30) { boss.step(now, players); each(now); if (boss.view(now).state === want) return now; }
  assert.fail(want + ' 상태가 되지 않음: ' + boss.view(from + 60000).state);
}

test('꾸르탄 수치는 그대로이고 예고 동작만 늘었다', () => {
  assert.deepEqual([BOSS.charge.windupMs, BOSS.charge.damage, BOSS.flop.windupMs, BOSS.flop.crouchMs, BOSS.flop.damage, BOSS.enrage.leap.windupMs, BOSS.enrage.leap.damage, BOSS.reward.shards], [1000, 35, 1500, 500, 30, BOSS.enrage.leap.windupMs, BOSS.enrage.leap.damage, 10]);
  assert.ok([150, 480, 810].every(t => pose('charge_windup', t).sy < 0.95));              // 뒷발 긁기 세 번
  assert.ok(pose('flop_windup', 200, { plan: { crouchMs: 500 }, duration: 1500 }).sy > 1.07);   // 부풀었다가
  assert.ok(pose('flop_windup', 490, { plan: { crouchMs: 500 }, duration: 1500 }).sy < 0.85);   // 웅크린다
});

test('포자 고리: 2페이즈에만, 안쪽은 안전하고 바깥 도넛은 피해 + 중독', () => {
  const run = (distance, enraged) => {
    let roll = 0;
    const { battle, boss: mush } = setup(createMush, () => roll);
    const [bx, by] = at(mush), me = hero('mushroom', bx - 90, by);
    hit(battle, mush.mob, enraged ? MUSH.hp * MUSH.enrage.at + 1 : 1, 100);
    const seen = new Set();
    me.invulnUntil = Infinity;                                        // 앞의 패턴은 흘린다
    let now = 100;
    for (let n = 0; n < 2; n++) { now = until(mush, [me], 'recover', now, t => seen.add(mush.view(t).state)); now = until(mush, [me], 'idle', now); }
    roll = 0.99;                                                      // 셋 중 마지막(고리)
    if (!enraged) { for (let i = 0; i < 6; i++) { now = until(mush, [me], 'recover', now, t => seen.add(mush.view(t).state)); now = until(mush, [me], 'idle', now); } return seen; }
    now = until(mush, [me], 'ring_windup', now);
    assert.equal(mush.view(now).duration, Math.round(MUSH.ring.windupMs / MUSH.enrage.tempo));
    const plan = mush.view(now).plan;
    me.x = (plan.fromX + distance) / 4.8; me.y = plan.fromY / 2.7; me.invulnUntil = 0;   // 내려찍기 장판의 반대쪽
    for (const m of mush.mobs) if (m.add) m.hp = 0;
    const before = hp(battle, now);
    now = until(mush, [me], 'ring_impact', now + 30);
    return { lost: before - hp(battle, now), poisoned: mush.view(now).poisoned };
  };
  assert.ok(![...run(0, false)].some(s => s.startsWith('ring')));
  const safe = run(MUSH.ring.inner - 5, true), struck = run(100, true), far = run(MUSH.ring.outer + 5, true);
  assert.deepEqual([safe.poisoned, far.poisoned, struck.poisoned], [[], [], ['a']]);
  assert.ok(struck.lost > 0 && safe.lost === 0 && far.lost === 0);
});

test('핵 노출: 슬램 3번 뒤 룬 → 균열 3줄 → 4초 핵(×1.4, 패턴 없음) → 반복', () => {
  const { battle, boss: golem } = setup(createGolem), [bx, by] = at(golem), me = hero('altar', bx - 90, by);
  hit(battle, golem.mob, GOLEM.hp * GOLEM.enrage.at + 1, 100);
  me.invulnUntil = Infinity;
  let slams = 0, seq = 0;
  const count = t => { const v = golem.view(t); if (v.state === 'slam_windup' && v.seq !== seq) { seq = v.seq; slams++; } };
  let now = until(golem, [me], 'rune_windup', 100, count);
  assert.equal(slams, GOLEM.core.every);
  assert.equal(golem.view(now).duration, GOLEM.core.runeMs);
  now = until(golem, [me], 'crack_windup', now);
  const plan = golem.view(now).plan;
  assert.equal(plan.lines.length, 3);
  assert.equal(golem.view(now).duration, GOLEM.core.crackMs);
  const mid = plan.lines[1];
  me.x = (plan.fromX + mid.ux * 150) / 4.8; me.y = (plan.fromY + mid.uy * 150) / 2.7; me.invulnUntil = 0;
  const before = hp(battle, now);
  now = until(golem, [me], 'crack_impact', now + 30);
  assert.ok(before - hp(battle, now) > 0);
  assert.deepEqual(golem.view(now).burning, ['a']);
  me.invulnUntil = Infinity;
  now = until(golem, [me], 'core', now);
  const full = golem.mob.hp;
  hit(battle, golem.mob, 1000, now);
  assert.equal(full - golem.mob.hp, 1000 * GOLEM.core.multiplier);
  const end = until(golem, [me], 'recover', now + 30);
  assert.ok(end - now >= GOLEM.core.openMs - 30 && end - now <= GOLEM.core.openMs + 90);
  const closed = golem.mob.hp;
  hit(battle, golem.mob, 1000, end);
  assert.equal(closed - golem.mob.hp, 1000);
  slams = 0;
  until(golem, [me], 'rune_windup', end + 30, count);
  assert.equal(slams, GOLEM.core.every);
});

test('균열 줄 밖은 맞지 않는다', () => {
  const { battle, boss: golem } = setup(createGolem), [bx, by] = at(golem), me = hero('altar', bx - 90, by);
  hit(battle, golem.mob, GOLEM.hp * GOLEM.enrage.at + 1, 100);
  me.invulnUntil = Infinity;
  let now = until(golem, [me], 'crack_windup', 100);
  const plan = golem.view(now).plan, mid = plan.lines[1];
  me.x = (plan.fromX + mid.ux * (GOLEM.core.length + 30)) / 4.8; me.y = (plan.fromY + mid.uy * (GOLEM.core.length + 30)) / 2.7; me.invulnUntil = 0;
  const before = hp(battle, now);
  now = until(golem, [me], 'crack_impact', now + 30);
  assert.equal(hp(battle, now), before);
});

test('완벽 회피 횟수는 한 번의 회피당 한 번만 세고, 5회부터 마정석 +20%', () => {
  const contrib = createContrib(), battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
  battle.useLinks({ strike: () => null, dodge: (p, now) => contrib.dodge(p.zone, p.id) });
  const me = { id: 'a', zone: 'boss' };
  for (let i = 0; i < 5; i++) { battle.dodged(me, 1000 + i * (DODGE.windowMs + 50)); battle.dodged(me, 1001 + i * (DODGE.windowMs + 50)); }
  const [row] = contrib.report('boss', new Map([['a', 1]]));
  assert.equal(row.dodges, 5);
  assert.deepEqual([DODGE_BONUS.need, Math.round(BOSS.reward.shards * DODGE_BONUS.shards), Math.round(GOLEM.reward.shards * DODGE_BONUS.shards)], [5, 2, 8]);
});

test('치유진 첫 틱은 안에 있는 아군의 중독을 씻는다', () => {
  const { battle, boss: mush } = setup(createMush, () => 0), [bx, by] = at(mush), me = hero('mushroom', bx - 90, by);
  const holy = createHoly({ battle, cure: id => mush.cure(id) });
  let now = until(mush, [me], 'breath_impact', 0);
  assert.deepEqual(mush.view(now).poisoned, ['a']);
  holy.cast(me, 'cross-wood', now);
  holy.step(now + 1500, [me]);
  assert.deepEqual(mush.view(now).poisoned, []);
});
