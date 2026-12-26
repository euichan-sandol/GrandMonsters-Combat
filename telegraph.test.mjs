import test from 'node:test';
import assert from 'node:assert/strict';
import { drawTelegraph, inBlink, blinkOn, circle, capsule, rect, cone, ring, lane, BLINK_MS } from './play/telegraph.mjs';
import { badgeList, KINDS, MAX_BADGES } from './play/status-badges.mjs';

const canvas = () => { const log = [], g = new Proxy({}, { get: (o, k) => k in o ? o[k] : (...a) => { assert.ok(a.flat().every(v => typeof v !== 'number' || Number.isFinite(v)), String(k)); log.push([k, ...a]); }, set: (o, k, v) => { o[k] = v; if (k === 'strokeStyle') log.push(['color', v]); return true; } }); return { g, log }; };

test('전조: 발동 직전 0.25초만 점멸', () => {
  assert.equal(BLINK_MS, 250);
  assert.equal(inBlink(251), false); assert.equal(inBlink(250), true); assert.equal(inBlink(0), false);
  assert.equal(blinkOn(100, 0), true); assert.equal(blinkOn(100, 60), false); assert.equal(blinkOn(100, 60, true), true);
});

test('전조: 모든 모양이 그려지고 차오르는 반지름은 k 를 따른다', () => {
  for (const shape of [circle(10, 10, 100), capsule(0, 0, 200, 0, 30), rect(0, 0, 1, 0, 200, 30), cone(0, 0, 100, 0, 1), cone(0, 0, 100, 0, Math.PI), ring(0, 0, 100, 40)]) {
    const { g } = canvas();
    drawTelegraph(g, shape, { k: .5, left: 100, now: 0, flow: lane(0, 0, 200, 0, 30) });
  }
  const { g, log } = canvas();
  drawTelegraph(g, circle(0, 0, 100), { k: .25, left: 1000 });
  assert.ok(log.some(([op, , , r]) => op === 'arc' && r === 25));
  assert.ok(!log.some(([op, v]) => op === 'color' && v === '#ffffff'), '아직 점멸하지 않는다');
});

test('상태 배지: 정해진 순서로 최대 4개', () => {
  assert.deepEqual(badgeList(undefined), []);
  const list = badgeList({ shield: 900, slow: 0, curse: 0, burn: 300, stun: 500, poison: 100 });
  assert.equal(list.length, MAX_BADGES);
  assert.deepEqual(list.map(b => b.kind), ['stun', 'burn', 'poison', 'curse']);
  assert.equal(list[0].left, 500);
  for (const [name, , rows] of Object.values(KINDS)) { assert.ok(name); assert.equal(rows.length, 7); assert.ok(rows.every(r => r.length === 7)); }
});
