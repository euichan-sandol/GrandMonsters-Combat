import test from 'node:test';
import assert from 'node:assert/strict';
import { sendEmote, emoteView } from './social.mjs';

test('이모티콘은 4종만 받고, 1.5초 안에는 다시 못 보내며 2초 뒤 사라진다', () => {
  const p = {};
  assert.equal(sendEmote(p, 'dance', 1, 1000), 'invalid');
  assert.equal(sendEmote(p, 'toString', 1, 1000), 'invalid');
  assert.equal(sendEmote(p, 'wave', 1, 1000), 'ok');
  assert.equal(sendEmote(p, 'like', 2, 2400), 'cooldown');
  assert.deepEqual(emoteView(p, 2999), { kind: 'wave', seq: 1, age: 1999 });
  assert.equal(emoteView(p, 3000), null);
  assert.equal(sendEmote(p, 'warn', 3, 2500), 'ok');
});
