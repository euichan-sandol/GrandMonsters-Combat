import test from 'node:test';
import assert from 'node:assert/strict';
import { path } from './ground.mjs';

test('길 모양: 칸 나누기를 해도 가까운 점의 거리는 전 구간을 잰 값과 같다', () => {
  const points = [[0, 100], [90, 40], [210, 180], [420, 60], [421, 61], [700, 300]], shape = path(points, 30);
  const brute = (x, y) => 15 - Math.min(...points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = points[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  }));
  for (let y = -60; y <= 380; y += 3) for (let x = -60; x <= 760; x += 3) {
    const want = brute(x + .5, y + .5), got = shape(x + .5, y + .5);
    if (want > -40) assert.ok(Math.abs(got - want) < 1e-9, `${x},${y}: ${got} != ${want}`);
    else assert.ok(got <= -40 + 1e-9, `${x},${y}: ${got}`);
  }
});
