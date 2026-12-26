import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceShot, HIT_RADIUS } from './play/shot-impact.mjs';
import { createProjectiles, HIT_RADIUS as SERVER_RADIUS } from './combat.mjs';

const near = { id: 1, x: 140, y: 100 }, far = { id: 2, x: 190, y: 100 };
const arrow = extra => ({ x: 100, y: 100, ux: 1, uy: 0, ...extra });

test('화면과 서버의 몸통 반지름이 같다', () => assert.equal(HIT_RADIUS, SERVER_RADIUS));

test('비관통 투사체는 첫 대상의 몸통에 닿는 자리에서 멈춘다', () => {
  assert.equal(advanceShot(arrow(), 0, 20, [far, near]).stop, null);
  const { stop } = advanceShot(arrow(), 20, 200, [far, near]);
  assert.equal(stop.target, near);
  assert.equal(stop.at, 40 - HIT_RADIUS);
});

test('관통 화살은 멈추지 않고 대상마다 한 번씩만 알린다', () => {
  const s = arrow({ pierce: true });
  const a = advanceShot(s, 0, 35, [near, far]), b = advanceShot(s, 35, 200, [near, far]);
  assert.deepEqual([...a.passed, ...b.passed].map(h => h.target.id), [1, 2]);
  assert.equal(a.stop ?? b.stop, null);
});

for (const [label, style, type] of [['기본 화살', 'bow', 'attack'], ['에너지볼', 'staff', 'attack']]) {
  test(label + ': 서버도 첫 대상만 맞히고 멈춘다', () => {
    const at = x => ({ x: x / 4.8, y: 100 / 2.7, hp: 100 }), a = at(140), b = at(190), hits = [];
    const p = createProjectiles({ mobs: [a, b], hurt: m => hits.push(m) });
    p.fire({ style, type, seq: 1, by: { id: 'x' }, from: at(100), aim: [1, 0], damage: 5, now: 0 });
    for (let t = 0; t <= 1000; t += 30) p.step(t);
    assert.deepEqual(hits, [a]);
    assert.ok(Math.abs(p.view(500).shots[0]?.end ?? 27) - 27 < 0.001);
  });
}
