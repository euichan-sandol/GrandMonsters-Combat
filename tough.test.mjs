import test from 'node:test';
import assert from 'node:assert/strict';
import { freeze } from './cold.mjs';
import { TOUGH } from './balance.mjs';

test('전사 빙결 저항: 절반만 얼고, 풀린 뒤 3초 동안은 다시 얼지 않는다', () => {
  const warrior = { species: 0 };
  assert.equal(freeze(warrior, 1200, 1000), true);
  assert.equal(warrior.frozenUntil, 1600);
  for (const at of [1100, 1700, 2500, 4599]) assert.equal(freeze(warrior, 1200, at), false, String(at));
  assert.equal(warrior.frozenUntil, 1600);
  assert.equal(freeze(warrior, 1200, 1600 + TOUGH.immuneMs), true);
});

test('다른 직업의 빙결은 그대로', () => {
  const mage = { species: 4 };
  freeze(mage, 1200, 1000); freeze(mage, 1200, 1800);
  assert.equal(mage.frozenUntil, 3000);
});
