import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createBattle } from './battle.mjs';
import { createRewards } from './rewards.mjs';
import { hitStop, shakeSpec, damageLook, SHAKE, HITSTOP } from './play/feel.mjs';
import { DODGE, JUST } from './balance.mjs';

test('히트스톱은 치명타·분쇄자 강공격·그로기에만 40~70ms', () => {
  assert.equal(hitStop({}), 0);
  assert.equal(hitStop({ crit: true, tick: true }), 0);
  for (const key of ['crit', 'crusherHeavy', 'groggy']) {
    const ms = hitStop({ [key]: true });
    assert.ok(ms >= 40 && ms <= 70, key + ' ' + ms);
  }
  assert.equal(hitStop({ crit: true, groggy: true }), HITSTOP.groggy);
});

test('gm-lite·설정 끔·동작 줄이기에서는 화면이 흔들리지 않는다', () => {
  for (const spec of Object.values(SHAKE)) assert.ok(spec.px >= 1 && spec.px <= 7 && spec.ms >= 100 && spec.ms <= 250);
  assert.deepEqual(shakeSpec(SHAKE.crit, {}), SHAKE.crit);
  for (const flag of ['lite', 'off', 'reduced']) assert.equal(shakeSpec(SHAKE.crit, { [flag]: true }), null);
});

test('데미지 글꼴 종류: 일반·치명타·그로기', () => {
  assert.equal(damageLook({ kind: 'attack' }), 'plain');
  assert.equal(damageLook({ kind: 'attack', crit: true }), 'crit');
  assert.equal(damageLook({ kind: 'attack', groggy: true }), 'stagger');
  assert.equal(damageLook({ kind: 'skill', crit: true, groggy: true }), 'crit stagger');
});

test('히트스톱·흔들림은 서버 코드에서 쓰지 않는다(좌표·판정 영향 없음)', () => {
  for (const file of ['server.mjs', 'battle.mjs', 'boss.mjs', 'mush.mjs', 'golem.mjs', 'giant.mjs', 'snow-mobs.mjs', 'mobility.mjs']) {
    const source = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /hitStop|HITSTOP|shakeSpec|from '\.\/play\/feel/, file);
  }
  assert.ok(JUST.cooldownMs === 3000 && JUST.hasteMs === 1500 && JUST.speed === 1.15 && DODGE.windowMs > 0);
});

test('저스트 회피: 무적으로 겹쳐 흘리면 1.5초 가속, 3초 안에는 다시 주지 않는다', () => {
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), random: () => 0.5 });
  const me = { id: 'p', species: 10, zone: 'field' };
  battle.dodged(me, 1000);
  assert.deepEqual([me.hasteUntil, me.just.seq], [2500, 1000]);
  battle.dodged(me, 3999);                       // 내부 쿨 안: 보상 그대로
  assert.deepEqual([me.hasteUntil, me.just.seq], [2500, 1000]);
  battle.dodged(me, 4000);
  assert.deepEqual([me.hasteUntil, me.just.seq], [5500, 4000]);
});

test('장판 안에서 무적이면 보상, 맞으면 없음', () => {
  for (const invuln of [true, false]) {
    const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), random: () => 0.5 });
    const mob = battle.mobs.find(m => m.windupMs);
    const me = { id: 'p', species: 10, zone: 'field', x: mob.x + 2, y: mob.y, dir: 'right', flip: false };
    battle.step(10000, [me]);
    const end = 10000 + mob.windupMs;
    if (invuln) me.invulnUntil = end + 100;
    battle.step(end, [me]);
    assert.equal(Boolean(me.just), invuln);
  }
});
