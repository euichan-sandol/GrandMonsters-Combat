import test from 'node:test';
import assert from 'node:assert/strict';
import { findPath, clearLine, stats, MAX_NODES } from './path.mjs';
import { moveMob, resetMob, canReach } from './monster-ai.mjs';
import * as DARK from './dark-terrain.mjs';

const walk = (from, path, blocked) => { let at = from; for (const p of path) { assert.ok(clearLine(at, p, blocked), `${at} → ${p}`); at = p; } };
const FROM = [100, 368], TO = [1420, 240];

test('어두운 숲 긴 길: 모든 구간이 안 막혀 있고 같은 요청은 같은 길이 나온다', () => {
  const path = findPath(FROM, TO, DARK.isBlocked, MAX_NODES);
  walk(FROM, path, DARK.isBlocked);
  assert.deepEqual(path.at(-1), TO);
  assert.ok(!stats.capped && stats.nodes < MAX_NODES, String(stats.nodes));
  findPath([50, 100], [900, 300], DARK.isBlocked);      // 버퍼를 돌려 써도 앞 탐색이 섞이지 않는다
  assert.deepEqual(findPath(FROM, TO, DARK.isBlocked, MAX_NODES), path);
});

test('탐색 상한에 닿으면 목표에 가까워지는 데까지만 돌려준다', () => {
  const path = findPath(FROM, TO, DARK.isBlocked, 600);
  assert.ok(stats.capped && path.length);
  walk(FROM, path, DARK.isBlocked);
  const left = p => Math.hypot(TO[0] - p[0], TO[1] - p[1]);
  assert.ok(left(path.at(-1)) < left(FROM));
});

test('길이 없으면 null', () => {
  assert.equal(findPath([60, 100], [160, 100], x => x > 100 && x < 112), null);
});

test('몬스터는 나무 벽 길목을 돌아 목표에 닿고, 목표가 가만히 있으면 길을 다시 찾지 않는다', () => {
  const ground = { move: DARK.move, solid: DARK.isSolid, blocked: DARK.isBlocked };
  const config = { speed: 60, stopRange: 12, aggroRange: 1e6, deaggroRange: 1e6, leashRange: 1e6 };
  const mob = { x: FROM[0] / 4.8, y: FROM[1] / 2.7 };
  Object.assign(mob, { homeX: mob.x, homeY: mob.y });
  resetMob(mob);
  const target = { id: 1, x: TO[0] / 4.8, y: TO[1] / 2.7 };
  const made = new Set();
  let now = 0;
  for (; now < 90000 && !canReach(mob, target, 12, ground); now += 50) {
    moveMob(mob, [target], config, 0.05, now, ground);
    if (mob.pathMade !== undefined) made.add(mob.pathMade);
  }
  assert.ok(canReach(mob, target, 12, ground), `${mob.x * 4.8},${mob.y * 2.7}`);
  assert.ok(made.size <= Math.ceil(now / 2000) + 2, `${made.size}번 / ${now}ms`);
});
