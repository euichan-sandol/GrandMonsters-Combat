import test from 'node:test';
import assert from 'node:assert/strict';
import { aimed } from './combat.mjs';
import { AIM } from './balance.mjs';

const me = (dir, flip = false) => ({ x: 50, y: 50, dir, flip });
const mob = (deg, dist = 100, extra = {}) => ({ hp: 10, x: 50 + Math.cos(deg * Math.PI / 180) * dist / 4.8, y: 50 + Math.sin(deg * Math.PI / 180) * dist / 2.7, ...extra });

test('원거리 조준: 정면 좌우 범위 안만 겨누고, 옆과 뒤는 무시한다', () => {
  assert.equal(AIM.half, 60);
  const hit = (m, from = me('right')) => aimed([m], from, 190, AIM.half) === m;
  assert.ok(hit(mob(0)) && hit(mob(55)) && hit(mob(-55)));
  assert.ok(!hit(mob(70)) && !hit(mob(90)) && !hit(mob(180)));
  assert.ok(!hit(mob(0, 250)), '사거리 밖');
  assert.ok(hit(mob(180), me('right', true)), '왼쪽을 보면 왼쪽');
  assert.ok(hit(mob(90), me('down')) && !hit(mob(-90), me('down')));
  assert.ok(hit(mob(45, 120, { radius: 90 })), '몸집이 커서 조준선에 걸치면 맞는다');
});

test('원거리 조준: 옆의 가까운 적보다 정면의 먼 적을 고른다', () => {
  const side = mob(90, 40), front = mob(0, 150);
  assert.equal(aimed([side, front], me('right'), 190, AIM.half), front);
});
