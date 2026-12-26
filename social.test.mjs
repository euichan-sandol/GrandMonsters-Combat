import test from 'node:test';
import assert from 'node:assert/strict';
import { sendEmote, emoteView, QUICK_CHATS } from './social.mjs';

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

test('퀵 채팅은 정해진 문구만, 이모티콘과 쿨다운을 나눠 쓰고 2.5초 떠 있다', () => {
  const p = {};
  assert.equal(Object.keys(QUICK_CHATS).length, 5);
  assert.equal(sendEmote(p, 'boss', 1, 1000), 'ok');
  assert.equal(sendEmote(p, 'wave', 2, 2400), 'cooldown');
  assert.deepEqual(emoteView(p, 3499), { kind: 'boss', seq: 1, age: 2499 });
  assert.equal(emoteView(p, 3500), null);
});
