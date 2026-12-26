import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createStats } from './stats.mjs';
import { createBoss } from './boss.mjs';
import { createMobility } from './mobility.mjs';
import { CRIT, LUK_MAX, critChance, critMultiplier, DODGE, MONSTER, BOSS, PLAYER } from './balance.mjs';
import { WINDUP, IMPACT_MS, meleePose, chargeAt } from './skin-rig.mjs';

const setup = (random = () => 0.5) => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), stats = createStats(db, rewards);
  return { db, rewards, stats, battle: createBattle({ rewards, statsOf: id => stats.get(id), random }) };
};
const hit = (battle, mob, crit) => battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: 10, dx: 1, dy: 0, now: 100, crit });

test('치명타 확률: 5% 에서 LUK 1당 2%, 상한 50%', () => {
  assert.deepEqual([0, 1, 10, LUK_MAX, 99].map(critChance), [0.05, 0.07, 0.25, 0.5, 0.5]);
  assert.deepEqual([critMultiplier('iron-sword'), critMultiplier('greatsword')], [CRIT.multiplier, CRIT.greatswordMultiplier]);
});

test('치명타는 피해를 곱하고 타격 기록에 남는다. 확정 치명타는 확률과 무관', () => {
  const s = setup(() => 0.3), dummy = s.battle.dummies[0];
  hit(s.battle, dummy, { chance: 0.5, multiplier: 1.5 });
  hit(s.battle, dummy, { chance: 0.1, multiplier: 1.5 });
  hit(s.battle, dummy, { chance: 0, multiplier: 1.5, sure: true });
  assert.deepEqual(s.battle.hits.map(h => [h.damage, Boolean(h.crit)]), [[15, true], [10, false], [15, true]]);
});

test('예전 저장 파일에 luk 열을 더하고, 상한을 넘는 투자는 거절한다', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE character_stats (character_id TEXT PRIMARY KEY, str INTEGER NOT NULL DEFAULT 0, dex INTEGER NOT NULL DEFAULT 0, int INTEGER NOT NULL DEFAULT 0, vit INTEGER NOT NULL DEFAULT 0); INSERT INTO character_stats VALUES ('a',2,0,0,1)");
  const rewards = createRewards(db), stats = createStats(db, rewards);
  assert.deepEqual([stats.get('a').str, stats.get('a').luk], [2, 0]);
  for (let i = 0; rewards.progress('a').level < 12; i++) rewards.recordKill({ killId: 'k' + i, characterId: 'a', name: 'A', x: 1, y: 1 });
  assert.equal(stats.allocate('a', { luk: LUK_MAX + 1 }).ok, false);
  assert.equal(stats.allocate('a', { luk: 3 }).stats.luk, 3);
});

// 몬스터 하나가 예고를 시작하게 만든 뒤, 플레이어가 어떻게 행동했는지에 따라 판정을 본다
function telegraphed(species) {
  const s = setup(), mob = s.battle.mobs.find(m => m.windupMs);
  const player = { id: 'p', species, zone: 'field', x: mob.x + 2, y: mob.y, dir: 'right', flip: false };
  s.battle.step(10000, [player]);
  assert.ok(mob.windup, '예고 시작');
  return { ...s, mob, player, end: 10000 + mob.windupMs };
}
const away = (p, from, at) => Object.assign(p, { x: p.x + 20, dash: { from, at } });

test('장판 직전에 이동기로 빠지면 DODGE, 가만히 있으면 맞는다', () => {
  const stay = telegraphed(0);
  stay.battle.step(stay.end, [stay.player]);
  assert.equal(stay.player.dodge, undefined);
  assert.ok(stay.battle.view('p', stay.end).hp < PLAYER.hp);

  const out = telegraphed(0), from = { x: out.player.x, y: out.player.y };
  away(out.player, from, out.end - 200);
  out.battle.step(out.end, [out.player]);
  assert.equal(out.player.sureCritUntil, out.end + DODGE.critMs);
  assert.equal(out.player.dodge.at, out.end);
  assert.equal(out.battle.view('p', out.end).hp, PLAYER.hp);
});

test('예고 전에 쓴 이동기나 걸어서 벗어난 것은 DODGE 가 아니다', () => {
  const early = telegraphed(0), from = { x: early.player.x, y: early.player.y };
  away(early.player, from, 9999);
  early.battle.step(early.end, [early.player]);
  const walk = telegraphed(0);
  walk.player.x += 20;
  walk.battle.step(walk.end, [walk.player]);
  assert.deepEqual([early.player.dodge, walk.player.dodge], [undefined, undefined]);
});

test('엘프 구르기 무적으로 장판 안에서 흘려도 DODGE', () => {
  const s = telegraphed(10);
  s.player.invulnUntil = s.end + 100;
  s.battle.step(s.end, [s.player]);
  assert.ok(s.player.dodge);
  assert.equal(s.battle.view('p', s.end).hp, PLAYER.hp);
});

test('보스 내려앉기: 직전에 빠져나간 사람만 DODGE', () => {
  const s = setup(), boss = createBoss({ battle: s.battle, rewards: s.rewards, random: () => 0.9 });
  const base = { species: 0, zone: 'boss', x: boss.mob.x, y: boss.mob.y + 14, dir: 'down', flip: false };
  const quick = { ...base, id: 'q' };
  let t = 1000, seenFlop = false;
  for (; t < 30000; t += 50) {
    boss.step(t, [quick]);
    const v = boss.view(t);
    if (v.state === 'flop_windup') { seenFlop = true; break; }
    s.battle.heal('q', 999); Object.assign(quick, { x: base.x, y: base.y });
  }
  assert.ok(seenFlop);
  const land = t + BOSS.flop.windupMs;
  for (t += 50; t < land; t += 50) boss.step(t, [quick]);
  Object.assign(quick, { dash: { from: { x: quick.x, y: quick.y }, at: land - 200 }, x: quick.x + (BOSS.flop.radius + 40) / 4.8 });
  boss.step(land, [quick]);
  assert.equal(quick.dodge?.at, land);
});

test('예비 동작: 무기별 ms 안에서 당기고, 타격 시점은 그대로', () => {
  assert.deepEqual(Object.values(WINDUP), [70, 80, 110, 70, 90, 90, 100, 90, 90, 120, 80, 80, 90]);
  assert.ok(Object.values(WINDUP).every(ms => ms < IMPACT_MS.attack));
  assert.ok(meleePose('weapon_iron', 60).back > 0.9);
  assert.equal(meleePose('weapon_iron', 60).lunge, 0);
  assert.equal(meleePose('weapon_iron', IMPACT_MS.attack).lunge, 1);
  assert.equal(chargeAt('bow_wood', 'attack', IMPACT_MS.attack - 100), 0);
  assert.ok(chargeAt('bow_wood', 'attack', IMPACT_MS.attack - 10) > 0.8);
  assert.equal(chargeAt('staff_bone', 'skill', 100), 0);
});
