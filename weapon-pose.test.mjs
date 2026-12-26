import test from 'node:test';
import assert from 'node:assert/strict';
import { heldAngle, BOW_TILT, STAFF_DOWN_CAST } from './skin-rig.mjs';

test('활은 시전 중에도 서 있고, 정면 지팡이는 앞으로 든다', () => {
  for (const dir of ['down', 'down-right', 'right', 'up-right', 'up']) {
    for (const bow of ['bow_wood', 'bow_long']) assert.ok(Math.abs(heldAngle(bow, 90, dir, true)) <= 15);
    assert.equal(heldAngle('weapon_iron', 45, dir, true), 45);
  }
  assert.equal(heldAngle('staff_flame', 70, 'down', true), STAFF_DOWN_CAST);
  assert.equal(heldAngle('staff_bone', -20, 'right', true), -20);
  assert.equal(heldAngle('bow_long', 0, 'down', false), 0);
  assert.equal(BOW_TILT.right, 0);
});
