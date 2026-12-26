import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createStats } from './stats.mjs';
import { createMush, MUSH_ID, inBreath } from './mush.mjs';
import { MUSH, DARK_MOBS, MONSTER, DROPS } from './balance.mjs';
import { SPAWNS, isBlocked } from './dark-terrain.mjs';
import { mushroom } from './rooms.mjs';
const { inLair } = mushroom;
import { inLair as inGlade } from './dark-terrain.mjs';
import { findPath } from './path.mjs';
import { passGate, moveInZone, isBlocked as blocked, ZONES, DARK_GATE } from './maps.mjs';

function setup({ random = () => 0 } = {}) {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), stats = createStats(db, rewards);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id) });
  const targets = [], mush = createMush({ battle, rewards, mobs: targets, random });
  return { db, rewards, battle, mush, targets };
}
const hero = (px, py, over = {}) => ({ id: 'a', species: 0, zone: 'mushroom', x: px / 4.8, y: py / 2.7, dir: 'right', flip: false, facing: 1, ...over });
const bossPx = mush => [mush.mob.x * 4.8, mush.mob.y * 2.7];
const hit = (battle, mob, amount, now, by = 'a') => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });
function until(mush, players, want, from = 0, limit = 30000) {
  for (let now = from; now <= from + limit; now += 30) { mush.step(now, players); if (mush.view(now).state === want) return now; }
  assert.fail(`${want} 상태가 되지 않음: ${mush.view(from + limit).state}`);
}

// (1) 포탈과 몬스터 스폰
test('사냥터 숲 북쪽과 어두운 숲 남쪽이 서로 이어진다', () => {
  const walk = (player, dx, dy) => {
    for (let i = 0; i < 400; i++) {
      Object.assign(player, moveInZone(player.zone, player.x, player.y, dx, dy));
      const zone = player.zone; passGate(player, dx, dy);
      if (player.zone !== zone) return true;
    }
    return false;
  };
  const p = { zone: 'field', x: (DARK_GATE.left + 20) / 4.8, y: 90 / 2.7 };
  assert.ok(walk(p, 0, -0.5), '사냥터 → 어두운 숲');
  assert.equal(p.zone, 'dark');
  assert.ok(!blocked('dark', p.x * 4.8, p.y * 2.7));
  assert.ok(walk(p, 0, 0.5), '어두운 숲 → 사냥터');
  assert.equal(p.zone, 'field');
  assert.ok(!blocked('field', p.x * 4.8, p.y * 2.7));
  assert.match(ZONES.dark.route, /Lv\.2/);
});
test('독 슬라임과 이끼 고블린이 구역에 고르게 있고 초원보다 강하다', () => {
  const { battle } = setup();
  assert.equal(battle.darkMobs.length, SPAWNS.length);
  for (const type of ['poison_slime', 'moss_goblin']) assert.ok(battle.darkMobs.filter(m => m.type === type).length >= 4, type);
  for (const m of battle.darkMobs) {
    assert.ok(!isBlocked(m.x * 4.8, m.y * 2.7), m.type + ' 자리');
    assert.ok(!inGlade(m.x * 4.8, m.y * 2.7), '보스방 입구 공터에는 없다');
    assert.ok(findPath([100, 368], [m.x * 4.8, m.y * 2.7], isBlocked), '입구에서 걸어갈 수 있다');
  }
  for (const own of Object.values(DARK_MOBS)) {
    assert.ok(own.hp > MONSTER.types.acorn.hp && own.damage > MONSTER.types.acorn.damage);
    assert.ok(own.xp > MONSTER.types.acorn.xp && own.gold > MONSTER.types.acorn.gold);
  }
});
test('어두운 숲 몬스터는 마정석 조각 2개를 그 구역에 떨어뜨리고 30초 뒤 사라진다', () => {
  const { battle, rewards } = setup(), mob = battle.darkMobs[0];
  hit(battle, mob, 9999, 1000);
  const now = Date.now();
  assert.equal(rewards.drops(now, 'field').length, 0);
  const drops = rewards.drops(now, 'dark');
  assert.equal(drops.length, 2);
  assert.notEqual(drops[0].x, drops[1].x);
  assert.equal(rewards.pickup({ dropId: drops[0].id, characterId: 'a', x: drops[0].x, y: drops[0].y, now, zone: 'field' }).ok, false);
  assert.equal(rewards.pickup({ dropId: drops[0].id, characterId: 'a', x: drops[0].x, y: drops[0].y, now, zone: 'dark' }).ok, true);
  assert.equal(rewards.drops(now + DROPS.ttlMs + 1000, 'dark').length, 0);
});
test('몬스터는 어두운 숲 사람만 쫓아 때린다', () => {
  const { battle } = setup(), mob = battle.darkMobs[0];
  const me = hero(mob.x * 4.8 + 16, mob.y * 2.7, { zone: 'dark' }), other = hero(mob.x * 4.8 + 16, mob.y * 2.7, { id: 'b', zone: 'village' });
  for (let now = 0; now < 3000; now += 30) battle.step(now, [me, other]);
  assert.ok(battle.view('a', 3000).hp < battle.view('a', 3000).maxHp);
  assert.equal(battle.view('b', 3000).hp, battle.view('b', 3000).maxHp);
  assert.ok(battle.hurts.every(h => h.zone === 'dark'));
});

// (2) 버섯킹 패턴과 독 장판
test('버섯킹은 가득 찬 체력으로 공터에서 기다린다', () => {
  const { mush, targets } = setup(), v = mush.view(0);
  assert.deepEqual([v.id, v.name, v.state, v.hp, v.kind], [MUSH_ID, '포자왕 버섯킹', 'idle', MUSH.hp, 'mush']);
  assert.ok(inLair(...bossPx(mush)));
  assert.ok(targets.includes(mush.mob));
});
test('독 포자 브레스는 0.68초 예고 뒤 부채꼴 안만 맞히고 중독시킨다', () => {
  const { mush, battle } = setup(), [bx, by] = bossPx(mush);
  const me = hero(bx - 90, by), behind = hero(bx + 90, by, { id: 'b' });
  const start = until(mush, [me, behind], 'breath_windup');
  assert.equal(mush.view(start).duration, MUSH.breath.windupMs);
  assert.equal(MUSH.breath.windupMs, 680);
  const plan = mush.view(start).plan;
  assert.ok(inBreath(bx - 90, by, plan) && !inBreath(bx + 90, by, plan));
  const impact = until(mush, [me, behind], 'breath_impact', start + 30);
  const full = battle.view('a', impact).maxHp, after = battle.view('a', impact).hp;
  assert.ok(after < full);
  assert.equal(battle.view('b', impact).hp, battle.view('b', impact).maxHp);
  assert.deepEqual(mush.view(impact).poisoned, ['a']);
  for (let now = impact; now < impact + 2600; now += 30) mush.step(now, [me, behind]);
  assert.equal(battle.view('a', impact + 2600).hp, after - MUSH.poison.damage * MUSH.poison.ticks);
  assert.deepEqual(mush.view(impact + 2600).poisoned, []);
});
test('내려찍기는 0.72초 예고 뒤 피해를 주고 3~4초 가는 독 장판을 남긴다', () => {
  const { mush, battle } = setup(), [bx, by] = bossPx(mush);
  const me = hero(bx - 90, by);
  const first = until(mush, [me], 'breath_windup');
  // 첫 패턴(브레스)은 구르기 무적으로 흘린다
  me.invulnUntil = first + 2000;
  const start = until(mush, [me], 'slam_windup', first + 30);
  assert.equal(mush.view(start).duration, 720);
  me.x = mush.view(start).plan.toX / 4.8; me.y = mush.view(start).plan.toY / 2.7;
  const impact = until(mush, [me], 'slam_impact', start + 30);
  const after = battle.view('a', impact).hp, pool = mush.view(impact).pools[0];
  assert.ok(after < battle.view('a', impact).maxHp);
  assert.ok(MUSH.pool.ms >= 3000 && MUSH.pool.ms <= 4000);
  assert.equal(pool.ms, MUSH.pool.ms);
  me.x = pool.x / 4.8; me.y = pool.y / 2.7;
  mush.step(impact + 510, [me]);
  assert.ok(battle.view('a', impact + 510).hp < after, '장판 위에 있으면 계속 아프다');
  mush.step(impact + MUSH.pool.ms + 30, [me]);
  assert.equal(mush.view(impact + MUSH.pool.ms + 30).pools.length, 0);
});
test('이동기로 직전에 장판을 빠져나가면 DODGE 가 된다', () => {
  const { mush } = setup(), [bx, by] = bossPx(mush);
  const me = hero(bx - 90, by);
  const start = until(mush, [me], 'breath_windup'), plan = mush.view(start).plan;
  me.dash = { from: { x: me.x, y: me.y }, at: start + 600 };
  me.y += 110 / 2.7;
  assert.ok(!inBreath(me.x * 4.8, me.y * 2.7, plan));
  until(mush, [me], 'breath_impact', start + 30);
  assert.ok(me.dodge);
});
test('체력 50% 이하에서 포효하고 슬라임 2마리를 부르며 30% 빨라진다. 4마리를 넘지 않는다', () => {
  const { mush, battle, targets } = setup(), [bx, by] = bossPx(mush);
  const me = hero(bx - 90, by, { invulnUntil: 1e9 });
  mush.step(0, [me]);
  hit(battle, mush.mob, Math.ceil(MUSH.hp / 2), 100);
  assert.equal(mush.view(100).state, 'roar');
  assert.equal(mush.view(100).enraged, true);
  for (let now = 130; now < 1500; now += 30) mush.step(now, [me]);
  const adds = () => targets.filter(m => m.add);
  assert.equal(adds().length, 2);
  assert.ok(adds().every(m => m.type === 'poison_slime' && m.zone === 'mushroom'));
  const at = until(mush, [me], 'slam_windup', 1500);
  assert.equal(mush.view(at).duration, Math.round(MUSH.slam.windupMs / MUSH.enrage.tempo));
  mush.summon(); mush.summon(); mush.summon();
  assert.equal(adds().length, 4);
});
test('함께 잡으면 피해를 준 모두가 보상을 받고 다시 나타난다', () => {
  const { mush, battle, rewards, targets } = setup(), [bx, by] = bossPx(mush);
  const a = hero(bx - 90, by), b = hero(bx - 100, by + 20, { id: 'b' });
  mush.step(0, [a, b]);
  assert.equal(mush.mob.maxHp, MUSH.hp + MUSH.hpPerExtraPlayer);
  hit(battle, mush.mob, 100, 100, 'b');
  hit(battle, mush.mob, 99999, 200, 'a');
  assert.equal(mush.view(200).state, 'dead');
  for (const id of ['a', 'b']) {
    assert.equal(rewards.progress(id).shards, MUSH.reward.shards);
    assert.equal(mush.clearFor(id, 300).name, '포자왕 버섯킹');
  }
  assert.equal(targets.filter(m => m.add).length, 0);
  mush.step(200 + MUSH.respawnMs, [a, b]);
  assert.equal(mush.view(200 + MUSH.respawnMs).hp, MUSH.hp);
});
