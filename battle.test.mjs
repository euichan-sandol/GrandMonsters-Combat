import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createProjectiles } from './combat.mjs';
import { MONSTER, PLAYER, PROGRESSION, SPECIES, statsFor } from './balance.mjs';

// 티어와 무관한 AI·전투 규칙은 공통 수치 몬스터 5마리로 검사한다(티어 검사는 field-tiers.test.mjs).
const CLASSIC = { ...MONSTER, spawns: [[27, 35, 4], [40, 29, 4], [63, 42, 6], [73, 65, 8], [45, 60, 6]] };
const armed = { ...CLASSIC, attack: { enabled: true, damage: 40, range: 24, intervalMs: 1000 } };
const calm = { ...CLASSIC, attack: { ...MONSTER.attack, enabled: false } };
function setup(monster = CLASSIC) {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  let n = 0;
  const battle = createBattle({ rewards, monster, newId: () => 'spawn-' + n++ });
  return { rewards, battle };
}
const hero = (mob, over = {}) => ({ id: 'a', species: 0, x: mob.x, y: mob.y, zone: 'field', ...over });
const hit = (battle, mob, amount, now) => battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });

test('처치하면 경험치와 드롭을 한 번만 준다', () => {
  const { rewards, battle } = setup();
  const [mob] = battle.mobs;
  assert.equal(hit(battle, mob, MONSTER.hp - 1, 0), false);
  assert.equal(rewards.progress('a').xp, 0);
  assert.equal(hit(battle, mob, 999, 0), true);
  assert.equal(hit(battle, mob, 999, 0), false);
  assert.equal(rewards.progress('a').xp, PROGRESSION.killXp);
  assert.equal(rewards.drops().length, 1);
  assert.equal(battle.hits.at(-1).damage, 1);
});

test('몬스터는 정해진 시간 뒤 새 개체로 다시 나온다', () => {
  const { battle } = setup();
  const [mob] = battle.mobs, first = mob.spawnId;
  hit(battle, mob, 999, 1000);
  battle.step(1000 + MONSTER.respawnMs - 1);
  assert.equal(mob.hp, 0);
  battle.step(1000 + MONSTER.respawnMs);
  assert.deepEqual([mob.hp, mob.downAt], [MONSTER.hp, 0]);
  assert.notEqual(mob.spawnId, first);
});

test('처치를 반복하면 레벨업하고 공격력과 최대 체력이 오른다', () => {
  const { rewards, battle } = setup();
  const [mob] = battle.mobs, me = hero(mob);
  const before = battle.progress(me), hpBefore = battle.view('a', 0).maxHp;
  const kills = Math.ceil(PROGRESSION.needFor(1) / PROGRESSION.killXp);
  let now = 1000;   // downAt 0 은 '살아 있음'
  for (let i = 0; i < kills; i++) {
    battle.step(now);
    assert.equal(rewards.progress('a').level, 1);
    assert.equal(hit(battle, mob, 999, now), true);
    now += MONSTER.respawnMs;
  }
  const after = battle.progress(me);
  assert.equal(after.level, 2);
  assert.equal(after.attack, before.attack + PROGRESSION.attackPerLevel);
  assert.equal(battle.view('a', now).maxHp, hpBefore + PLAYER.hpPerLevel);
});

test('투사체 처치도 경험치로 이어진다', () => {
  const { rewards, battle } = setup();
  const [mob] = battle.mobs;
  const p = createProjectiles({ mobs: battle.mobs, hurt: (m, s, dx, dy) => battle.damageMob(m, { by: s.by.id, name: s.by.name, type: s.type, seq: s.seq, amount: s.damage, ranged: true, dx, dy, now: 500 }) });
  p.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a', name: 'A' }, from: { x: mob.x - 10, y: mob.y }, aim: [1, 0], damage: 999, now: 0 });
  p.step(500);
  assert.equal(mob.hp, 0);
  assert.equal(rewards.progress('a').xp, PROGRESSION.killXp);
});

test('반격을 끄면 붙어 있어도 피해가 없다', () => {
  const { battle } = setup(calm);
  const me = hero(battle.mobs[0]);
  for (let now = 0; now < 60000; now += 500) battle.step(now, [me]);
  assert.equal(battle.view('a', 60000).hp, PLAYER.hp);
});

test('피해를 받아 쓰러지고 시간이 지나면 입구에서 가득 찬 체력으로 부활한다', () => {
  const { battle } = setup(armed);
  const me = hero(battle.mobs[0]);
  assert.deepEqual(battle.step(0, [me]), []);
  assert.equal(battle.view('a', 0).hp, PLAYER.hp - 40);
  battle.step(999, [me]);
  assert.equal(battle.view('a', 999).hp, PLAYER.hp - 40);
  battle.step(1000, [me]);
  battle.step(2000, [me]);
  assert.equal(battle.isDown('a'), true);
  assert.deepEqual(battle.view('a', 2000), { hp: 0, maxHp: PLAYER.hp, mp: 70, maxMp: 70, respawnIn: PLAYER.respawnMs });   // 약화는 귀환할 때부터
  assert.equal(battle.damagePlayer(me, 10, 2500), false);
  assert.deepEqual(battle.step(2000 + PLAYER.respawnMs - 1, [me]), []);
  assert.equal(battle.isDown('a'), true);
  assert.deepEqual(battle.step(2000 + PLAYER.respawnMs, [me]), [me]);
  assert.equal(battle.isDown('a'), false);
  assert.deepEqual([me.x, me.y, me.zone], [PLAYER.respawnAt.x, PLAYER.respawnAt.y, 'village']);
  assert.equal(battle.view('a', 2000 + PLAYER.respawnMs).hp, PLAYER.hp * 0.8);   // 사망 후 5분 약화
  assert.equal(battle.view('a', 2000 + PLAYER.respawnMs + 300001).maxHp, PLAYER.hp);
});

test('나갔다가 다시 들어와도 쓰러진 상태가 남는다', () => {
  const { battle } = setup(armed);
  battle.damagePlayer(hero(battle.mobs[0]), 999, 100);
  assert.equal(battle.isDown('a'), true);
  battle.step(200, []);
  assert.equal(battle.isDown('a'), true);
});

test('마을에 있거나 범위 밖이면 공격받지 않는다', () => {
  const { battle } = setup(armed);
  const mob = battle.mobs[0];
  battle.step(0, [hero(mob, { zone: 'village' }), hero(mob, { id: 'b', x: 2, y: 97 })]);
  assert.equal(battle.view('a', 0).hp, PLAYER.hp);
  assert.equal(battle.view('b', 0).hp, PLAYER.hp);
});

test('밸런스 표: 종족별 조회와 기타 종족의 기본값', () => {
  assert.equal(statsFor(10), SPECIES.elf);
  assert.equal(statsFor(4), SPECIES.skeleton);
  assert.equal(statsFor(7), SPECIES.human);
});
