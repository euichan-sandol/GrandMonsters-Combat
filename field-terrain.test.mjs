import test from 'node:test';
import assert from 'node:assert/strict';
import { W, H, TIERS, ROAD, PONDS, FIELD_OBJECTS, FIELD_SPAWNS, MOB_BOUNDS, MOB_LOOK, tierAt, isSolid, isBlocked, blocksProjectile, moveInField, X } from './field-terrain.mjs';
import { findPath } from './path.mjs';

const move = (px, py, dx, dy) => { const p = moveInField(px / 4.8, py / 2.7, dx / 4.8, dy / 2.7); return [p.x * 4.8, p.y * 2.7]; };
const center = o => o.box ? [o.x + o.box[0] + o.box[2] / 2, o.y + o.box[1] + o.box[3] / 2] : [o.x + o.oval[0], o.y + o.oval[1]];

test('서쪽부터 동쪽까지 4개 티어가 빈틈없이 이어진다', () => {
  assert.deepEqual(TIERS.map(t => t.en), ['MEADOW', 'WOODS', 'DEEP GROVE', 'RUINS']);
  assert.equal(TIERS[0].x0, 0); assert.equal(TIERS[3].x1, W);
  for (let i = 1; i < 4; i++) assert.equal(TIERS[i].x0, TIERS[i - 1].x1);
  for (const [px, id] of [[0, 1], [X(400) - 1, 1], [X(400), 2], [X(800) - 1, 2], [X(800), 3], [X(1200) - 1, 3], [X(1200), 4], [W - 1, 4]]) assert.equal(tierAt(px).id, id, String(px));
});

test('울타리·통나무·큰 바위·나무 밑동·기둥·성벽은 이동과 투사체를 모두 막는다', () => {
  for (const kind of ['fence', 'log', 'rock', 'tree', 'pillar', 'wall']) {
    const found = FIELD_OBJECTS.filter(o => o.kind === kind);
    assert.ok(found.length, kind);
    for (const item of found) {
      const [x, y] = center(item);
      if (y > H || y < 0 || x > W) continue;
      assert.equal(isSolid(x, y), true, `${kind} ${item.x},${item.y}`);
      assert.equal(blocksProjectile(x, y), true);
    }
  }
});

test('물·덤불·꽃·버섯은 지나갈 수 있다', () => {
  for (const [x, y] of PONDS) assert.equal(isBlocked(x, y), false, 'pond');
  for (const item of FIELD_OBJECTS.filter(o => /bush|mushroom/.test(o.sprite))) assert.equal(isBlocked(item.x, item.y - 5), false, `${item.sprite} ${item.x}`);
});

test('울타리·통나무·기둥에 부딪히면 그 앞에서 멈춘다', () => {
  for (const kind of ['fence', 'log', 'pillar']) {
    const item = FIELD_OBJECTS.find(o => o.kind === kind), [x, y] = center(item);
    const [nx, ny] = move(x, y + 30, 0, -60);
    assert.ok(ny > y + 2, `${kind} ${nx},${ny}`);
    assert.equal(isBlocked(nx, ny), false);
  }
});

test('서→동, 동→서로 길이 이어진다(티어 구간별)', () => {
  const stops = [[20, 220], [200, 200], [400, 228], [600, 200], [800, 222], [1000, 216], [1200, 226], [1400, 200], [1552, 110]].map(([x, y]) => [X(x), y]);
  for (const way of [stops, [...stops].reverse()]) for (let i = 1; i < way.length; i++) {
    assert.equal(isBlocked(...way[i]), false, `stop ${way[i]}`);
    assert.ok(findPath(way[i - 1], way[i]), `path ${way[i - 1]} → ${way[i]}`);
  }
  for (let i = 1; i < ROAD.length - 1; i++) assert.equal(isBlocked(...ROAD[i]), false, `road ${ROAD[i]}`);
});

test('스폰 자리는 비어 있고 자기 티어의 배회 범위 안이다', () => {
  const tierOf = { slime: 1, acorn: 1, mushroom: 2, goblin: 2, armedGoblin: 3, boar: 3, golem: 4, skeletonKnight: 4 };
  for (const [type, x, y] of FIELD_SPAWNS) {
    const tier = tierOf[type], [min, max] = MOB_BOUNDS[tier - 1];
    assert.equal(tierAt(x).id, tier, `${type} ${x}`);
    assert.ok(x >= min && x <= max, `${type} ${x}`);
    assert.equal(isBlocked(x, y), false, `${type} ${x},${y}`);
    assert.ok(MOB_LOOK[type][1] >= 30 && MOB_LOOK[type][1] <= 80);
  }
});
