import test from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from './pool.mjs';

test('풀은 만들어 둔 객체만 돌려쓰고 크기를 넘지 않는다', () => {
  const pool = createPool(3, { n: 0 });
  const seen = new Set();
  for (let n = 0; n < 50; n++) { const item = pool.take(); item.n = n; seen.add(item); }
  assert.equal(seen.size, 3);
  assert.deepEqual(pool.items.map(i => i.n), [47, 48, 49]);
});

test('가운데를 반납해도 순서가 남고, 반납한 객체를 다시 쓴다', () => {
  const pool = createPool(4, { n: 0 });
  for (let n = 0; n < 4; n++) pool.take().n = n;
  const gone = pool.items[1];
  pool.release(1);
  assert.deepEqual(pool.items.map(i => i.n), [0, 2, 3]);
  assert.equal(pool.take(), gone);
  pool.clear();
  assert.equal(pool.length, 0);
});
