import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransfer, CODE_TTL_MS } from './transfer.mjs';

test('transfer code loads one character once and expires', () => {
  const transfer = createTransfer();
  const first = transfer.issue('t1', 0), code = transfer.issue('t1', 0);
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(transfer.peek(first, 1), null, '새 코드를 만들면 이전 코드는 무효');
  assert.equal(transfer.peek(' ' + code.slice(0, 4).toLowerCase() + '-' + code.slice(4), 1), 't1');
  transfer.consume(code);
  assert.equal(transfer.peek(code, 1), null);
  const late = transfer.issue('t1', 0);
  assert.equal(transfer.peek(late, CODE_TTL_MS), null);
});
