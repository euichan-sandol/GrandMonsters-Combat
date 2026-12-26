import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked, isWater, isBridge, waterCenter, waterHalf, TREES, moveInField, blocksProjectile, ROCKS, W, H, DECOR } from './field-terrain.mjs';
import { MONSTER, PLAYER } from './balance.mjs';

const pct = (px, py) => [px / 4.8, py / 2.7];

test('입구와 중앙, 기존 몬스터 위치는 이동 가능', () => {
  assert.equal(isBlocked(240, 269), false);
  assert.equal(isBlocked(...[50, 89].map((v, i) => v * (i ? 2.7 : 4.8))), false);
  assert.equal(isBlocked(240, 135), false);
  for (const [x, y] of [[27,35],[40,29],[63,42],[73,65],[45,60]]) assert.equal(isBlocked(x * 4.8, y * 2.7), false);
});
test('물은 막히고 다리는 지나간다', () => {
  assert.equal(isWater(waterCenter(60), 60), true);
  assert.equal(isBlocked(waterCenter(100), 100), true);
  assert.equal(isBridge(0, 133), true);
  assert.equal(isBlocked(waterCenter(133), 133), false);
});
test('나무 발밑은 막힌다', () => {
  for (const [x, y] of TREES) assert.equal(isBlocked(x, y), true);
});
test('물을 향한 이동은 통과하지 못한다', () => {
  let [x, y] = pct(waterCenter(100) + waterHalf(100) + 30, 100);
  for (let i = 0; i < 200; i++) ({ x, y } = moveInField(x, y, -0.7, 0));
  assert.equal(isBlocked(x * 4.8, y * 2.7), false);
  assert.ok(x * 4.8 > waterCenter(100));
});
test('다리를 통해 물을 건넌다', () => {
  let [x, y] = pct(90, 133);
  for (let i = 0; i < 200; i++) ({ x, y } = moveInField(x, y, -0.7, 0));
  assert.ok(x * 4.8 < waterCenter(133) - 20);
});
test('나무를 통과하지 못하고 큰 이동도 단계 검사', () => {
  const [tx, ty] = TREES[0];
  let [x, y] = pct(tx, ty - 25);
  ({ x, y } = moveInField(x, y, 0, 40));
  assert.equal(isBlocked(x * 4.8, y * 2.7), false);
  assert.ok(y * 2.7 < ty);
});
test('경계 이동은 막힘 없이 입구에서 위로 이동', () => {
  const r = moveInField(50, 96, 0, 1);
  assert.ok(r.y >= 96 && Number.isFinite(r.y));
  const up = moveInField(50, 89, 0, -0.7);
  assert.ok(up.y < 89);
});

test('투사체는 나무·바위·맵 끝에 막히고 물 위는 지나간다', () => {
  for (const [x, y] of TREES) assert.equal(blocksProjectile(x, y), true);
  assert.ok(ROCKS.length > 0);
  for (const [x, y] of ROCKS) assert.equal(blocksProjectile(x, y - 6), true);
  assert.equal(blocksProjectile(-1, 100), true);
  assert.equal(blocksProjectile(W + 1, 100), true);
  assert.equal(blocksProjectile(100, H + 1), true);
  assert.equal(blocksProjectile(waterCenter(60), 60), false);
  for (const [x, y] of [[27,35],[40,29],[63,42],[73,65],[45,60]]) assert.equal(blocksProjectile(x * 4.8, y * 2.7), false);
});

const towards = (x, y, dx, dy, steps) => {
  let p = { x: x / 4.8, y: y / 2.7 };
  for (let i = 0; i < steps; i++) p = moveInField(p.x, p.y, dx, dy);
  return [p.x * 4.8, p.y * 2.7];
};

test('바위를 사방에서 통과하지 못한다', () => {
  for (const [x, y] of ROCKS) {
    const cy = y - 6;
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [px, py] = towards(x - ux * 20, cy - uy * 20, ux * 0.2, uy * 0.2, 80);
      assert.equal(isBlocked(px, py), false);
      // 정면으로 밀면 바위 앞에서 멈춘다
      assert.ok((px - x) * ux + (py - cy) * uy < 0, `rock ${x},${y} from ${ux},${uy}`);
    }
  }
});
test('나무 밑동의 이동 판정은 투사체 판정과 같다', () => {
  for (const [x, y] of TREES) {
    for (const [dx, dy] of [[5, 0], [-5, 0], [0, 4], [0, -4]]) {
      assert.equal(isBlocked(x + dx, y + dy), true);
      assert.equal(blocksProjectile(x + dx, y + dy), true);
    }
  }
});
test('덤불·꽃·버섯은 통과한다', () => {
  for (const [kind, x, y] of DECOR) {
    if (kind !== 'rock' && !isWater(x, y - 4)) assert.equal(isBlocked(x, y - 4), false, `${kind} ${x},${y}`);
  }
});
test('몬스터 출현 위치·입구·부활 지점은 장애물 밖이다', () => {
  for (const [x, y] of [...MONSTER.spawns, [PLAYER.respawnAt.x, PLAYER.respawnAt.y], [50, 89]]) assert.equal(isBlocked(x * 4.8, y * 2.7), false);
});
