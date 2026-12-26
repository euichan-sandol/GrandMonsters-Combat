import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createMobility } from './mobility.mjs';
import { DASH, MONSTER, dashFor } from './balance.mjs';
import { ZONES, ARENA, canStand, inRing } from './maps.mjs';
import { FIELD_OBJECTS } from './field-terrain.mjs';
const ROCK = FIELD_OBJECTS.find(o => o.kind === 'rock' && o.x === 225), TREE = FIELD_OBJECTS.find(o => o.kind === 'tree' && o.x === 130);

const setup = () => {
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
  return { battle, mobility: createMobility({ battle }) };
};
// 논리 px 위치에 선 캐릭터
const hero = (species, px, py, over = {}) => ({ id: 'a', species, zone: 'boss', x: px / 4.8, y: py / 2.7, dir: 'right', flip: false, facing: 1, ...over });
const px = p => [p.x * 4.8, p.y * 2.7];
const OPEN = [240, 190];   // 아레나의 빈 바닥
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1.01, `${a} ≠ ${b}`);

test('종족마다 이동기와 거리가 다르고 바라보는 방향으로 간다', () => {
  for (const [species, kind] of [[0, 'dash'], [10, 'roll'], [4, 'blink'], [7, 'dash']]) {
    const { mobility } = setup(), me = hero(species, ...OPEN, { dir: 'up' });
    const r = mobility.use(me, { now: 1000 });
    assert.deepEqual([r.ok, r.kind], [true, kind]);
    near(px(me)[0], OPEN[0]); near(px(me)[1], OPEN[1] - dashFor(species).distance);
  }
});

test('누르고 있는 방향이 있으면 그쪽으로 간다(대각선 거리도 같다)', () => {
  const { mobility } = setup(), me = hero(10, ...OPEN);
  mobility.use(me, { dx: -1, dy: -1, now: 0 });
  near(Math.hypot(px(me)[0] - OPEN[0], px(me)[1] - OPEN[1]), DASH.elf.distance);
  assert.ok(px(me)[0] < OPEN[0] && px(me)[1] < OPEN[1]);
  assert.equal(me.facing, -1);
});

test('쿨타임 4초: 그 전에는 거절하고 위치가 그대로다', () => {
  const { mobility } = setup(), me = hero(0, ...OPEN, { dir: 'up' });
  assert.equal(mobility.use(me, { now: 1000 }).cooldown, 4000);
  const at = px(me);
  assert.deepEqual(mobility.use(me, { now: 4999 }), { ok: false, reason: 'cooldown', cooldown: 1 });
  assert.deepEqual(px(me), at);
  assert.equal(mobility.use(me, { dx: 1, now: 5000 }).ok, true);
});

test('잘못된 방향 값과 쓰러진 상태는 거절한다', () => {
  const { mobility, battle } = setup(), me = hero(0, ...OPEN);
  for (const dx of [2, NaN, '1', Infinity, null]) assert.equal(mobility.use(me, { dx, now: 0 }).reason, 'invalid', String(dx));
  battle.damagePlayer(me, 9999, 100);
  assert.equal(mobility.use(me, { now: 200 }).reason, 'down');
});

test('돌진·구르기는 바위·나무·기둥 앞에서 멈춘다', () => {
  const pillar = ZONES.boss.objects.find(o => o.sprite === 'pillar_0');
  for (const [zone, ox, oy] of [['field', TREE.x, TREE.y - 4], ['field', ROCK.x, ROCK.y - 7], ['boss', pillar.x, pillar.y - 6]]) {
    for (const species of [0, 10]) {
      const { mobility } = setup(), me = hero(species, ox - 30, oy, { zone });
      mobility.use(me, { now: 0 });
      assert.ok(px(me)[0] < ox - 5, `${zone} ${species} ${px(me)}`);
      assert.equal(canStand(zone, me.x, me.y), true);
    }
  }
});

test('텔레포트도 장애물을 넘지 못하고 그 앞에서 멈춘다', () => {
  const rx = ROCK.x, ry = ROCK.y;
  const { mobility } = setup(), me = hero(4, rx - 30, ry - 7, { zone: 'field' });
  mobility.use(me, { now: 0 });
  assert.ok(px(me)[0] < rx - 5, String(px(me)));
  assert.equal(canStand('field', me.x, me.y), true);
});

test('텔레포트 벽 보정: 아레나·사냥터·마을 밖이나 강으로 나가지 않는다', () => {
  const cases = [['boss', ARENA.x + 195, ARENA.y + 30, 'right'], ['boss', ARENA.x - 205, 110, 'right', true],
    ['field', 1575, 300, 'right'], ['field', 300, 12, 'up'], ['village', 120, 40, 'up'], ['village', 12, 100, 'right', true]];
  for (const [zone, x, y, dir, flip = false] of cases) {
    const { mobility } = setup(), me = hero(4, x, y, { zone, dir, flip });
    const r = mobility.use(me, { now: 0 });
    assert.equal(r.ok, true);
    assert.equal(canStand(me.zone, me.x, me.y), true, `${zone} ${x},${y} → ${px(me)}`);
    assert.ok(r.moved < DASH.skeleton.distance, `${zone} ${x},${y} ${r.moved}`);
    if (zone === 'boss') assert.ok(inRing(...px(me)));
  }
});

test('관문 쪽으로 이동기를 써서 닿으면 구역이 바뀐다', () => {
  const { mobility } = setup(), me = hero(0, 440, 150, { zone: 'village' });
  mobility.use(me, { now: 0 });
  assert.equal(me.zone, 'field');
  assert.equal(canStand('field', me.x, me.y), true);
});

test('구르기는 0.3초 동안 피해를 받지 않는다', () => {
  const { mobility, battle } = setup(), me = hero(10, ...OPEN);
  mobility.use(me, { now: 1000 });
  assert.equal(battle.damagePlayer(me, 30, 1299), false);
  assert.equal(battle.view('a', 1299).hp, 100);
  assert.equal(battle.hurts.length, 0);
  battle.damagePlayer(me, 30, 1300);
  assert.equal(battle.view('a', 1300).hp, 70);
});

test('돌진·텔레포트에는 무적이 없고, 몬스터 반격도 구르기로만 피한다', () => {
  for (const [species, hp] of [[0, 100 - MONSTER.attack.damage], [4, 100 - MONSTER.attack.damage], [10, 100]]) {
    const { mobility, battle } = setup(), mob = battle.mobs[0];
    const me = hero(species, 0, 0, { zone: 'field', x: mob.x, y: mob.y });
    battle.step(1000, [me]);                     // 공격 예고
    const hit = 1000 + mob.windupMs;
    mobility.use(me, { now: hit - 100 });        // 판정 직전에 이동기
    Object.assign(me, { x: mob.x, y: mob.y });   // 다시 몬스터 바로 옆
    battle.step(hit, [me]);
    assert.equal(battle.view('a', hit).hp, hp, String(species));
  }
});
