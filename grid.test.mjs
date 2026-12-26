import test from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, CELL } from './grid.mjs';
import { createBattle } from './battle.mjs';

const at = o => [o.x, o.y];
test('near 는 반경 안의 것을 빠뜨리지 않고 원래 순서를 지킨다', () => {
  let seed = 7; const rand = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const items = Array.from({ length: 200 }, (_, i) => ({ i, x: rand() * 2000, y: rand() * 800 }));
  const grid = createGrid(items, CELL, at);
  for (let k = 0; k < 100; k++) {
    const x = rand() * 2000, y = rand() * 800, r = rand() * 300;
    const found = grid.near(x, y, r);
    const want = items.filter(o => Math.hypot(o.x - x, o.y - y) <= r);
    assert.deepEqual(want.filter(o => !found.includes(o)), []);
    assert.deepEqual(found.map(o => o.i), found.map(o => o.i).sort((a, b) => a - b));
  }
});
test('칸 크기 이하의 반경은 내 칸과 주변 8칸만 본다', () => {
  const items = [{ x: 10, y: 10 }, { x: CELL * 2 + 1, y: 10 }, { x: CELL + 1, y: 10 }];
  assert.deepEqual(createGrid(items, CELL, at).near(10, 10, CELL), [items[0], items[2]]);
});
test('새 상대 찾기를 나눠도 정한 시간 안에는 반드시 덤빈다', () => {
  const battle = createBattle({ lookMs: 150, rewards: { progress: () => ({ level: 1 }), weakUntil: () => 0 } });
  const boar = battle.mobs.find(m => m.type === 'boar');
  assert.ok(boar, '선공 몬스터');
  const player = { id: 'p', zone: 'field', x: boar.x - 120, y: boar.y, seen: 0 };
  battle.step(0, [player]);
  player.x = boar.x - 8;
  let now = 0;
  while (boar.state !== 'chase' && now < 1000) { now += 30; player.seen = now; battle.step(now, [player]); }
  assert.equal(boar.state, 'chase');
  assert.ok(now <= 180, '지연 ' + now);
});

test('모든 몬스터는 자기 이동 범위 안에서 태어난다', () => {
  const battle = createBattle({ rewards: { progress: () => ({ level: 1 }), weakUntil: () => 0 } });
  const outside = [...battle.mobs, ...battle.darkMobs, ...battle.volcanoMobs]
    .filter(m => m.minX !== undefined && (m.spawnX * 4.8 < m.minX || m.spawnX * 4.8 > m.maxX));
  assert.deepEqual(outside.map(m => m.id), []);
});
test('길목 지킴이는 덤빈 뒤 실제로 움직인다', () => {
  const battle = createBattle({ rewards: { progress: () => ({ level: 1 }), weakUntil: () => 0 } });
  const guard = battle.darkMobs.find(m => Math.round(m.spawnX * 4.8) === 1400);
  const player = { id: 'p', zone: 'dark', x: 1327 / 4.8, y: 150 / 2.7, seen: 0, invulnUntil: Infinity };
  guard.targetId = 'p'; guard.provokedUntil = Infinity;
  for (let now = 0; now <= 900; now += 30) { player.seen = now; battle.step(now, [player]); }
  assert.equal(guard.state, 'chase');
  assert.ok(Math.hypot(guard.x * 4.8 - 1400, guard.y * 2.7 - 240) > 5);
});
