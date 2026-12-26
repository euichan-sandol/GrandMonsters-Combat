import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFold, FOLD_KEY } from './play/quest-fold.mjs';

const storage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const q = (id, state = 'active') => ({ id, state });

test('접기/펴기 상태는 저장돼 다시 열어도 유지된다', () => {
  const store = storage(), a = createFold(store);
  assert.equal(a.folded, false);
  assert.equal(a.view([q('slime')]).label, '퀘스트 (1) ▲');
  a.toggle();
  assert.equal(store.getItem(FOLD_KEY), '1');
  const b = createFold(store);   // 새로고침
  assert.equal(b.folded, true);
  assert.deepEqual(b.view([q('slime')]), { label: '퀘스트 (1) ▼', badge: '' });
  b.toggle();
  assert.equal(createFold(store).folded, false);
});

test('접힌 동안 새 수락은 +n, 완료는 ! 로 알리고 펴면 지운다', () => {
  const fold = createFold(storage());
  fold.view([q('a')]); fold.toggle();
  assert.equal(fold.view([q('a'), q('b')]).badge, '+1');
  assert.equal(fold.view([q('a', 'ready'), q('b')]).badge, '!');
  fold.toggle();
  assert.equal(fold.view([q('a', 'ready'), q('b')]).badge, '');
});

test('저장소가 막혀 있어도 접기는 된다', () => {
  const fold = createFold({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } });
  assert.equal(fold.toggle(), true);
});

test('화면에 토글 단추와 목록, 서버 경로가 있다', () => {
  const html = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="quest-toggle"/); assert.match(html, /id="quest-lines"/);
  const server = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(server, /\/quest-fold\.mjs/); assert.match(server, /\/glow-cache\.mjs/);
});
