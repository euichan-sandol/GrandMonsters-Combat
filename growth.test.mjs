import test from 'node:test';
import assert from 'node:assert/strict';
import { growthLevels, soften, GROWTH, STATS } from './balance.mjs';
import { finalAttack } from './formulas.mjs';

test('성장 수확 체감: Lv.10 까지 그대로, 그 뒤에는 늘되 폭이 줄어든다', () => {
  for (let level = 1; level <= 10; level++) assert.equal(growthLevels(level), level - 1);
  assert.equal(GROWTH.statKnee, GROWTH.knee * STATS.pointsPerLevel);
  let last = 1;
  for (let level = 11; level <= 100; level++) {
    const gain = growthLevels(level) - growthLevels(level - 1);
    assert.ok(gain > 0 && gain < last, String(level));
    last = gain;
  }
  assert.equal(soften(27, GROWTH.statKnee, GROWTH.statK), 27);
  assert.equal(finalAttack({ base: 19, weapon: 2, stat: 27 }), 44);
  assert.ok(finalAttack({ base: 19, stat: 110 }) > finalAttack({ base: 19, stat: 100 }));
});
