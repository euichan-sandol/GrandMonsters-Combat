import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LITE_KEY, lite, readLite, setLite, thinner, mapScale } from './play/lite.mjs';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('저사양 모드는 기본 꺼짐이고 켜고 끈 값이 저장돼 다시 읽힌다', () => {
  const s = memory();
  assert.equal(readLite(s), false);
  assert.equal(setLite(true, s), true);
  assert.equal(s.getItem(LITE_KEY), '1');
  assert.equal(readLite(s), true);
  setLite(false, s);
  assert.equal(readLite(s), false);
});

test('저장소가 막혀 있어도 이번 접속에는 적용된다', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readLite(broken), false);
  assert.equal(setLite(true, broken), true);
  assert.equal(lite.on, true);
  setLite(false, broken);
});

test('저사양이면 입자는 절반, 마을 바닥은 1배 / 기본이면 그대로', () => {
  const skip = thinner(), count = () => Array.from({ length: 100 }, skip).filter(v => !v).length;
  setLite(false, memory());
  assert.equal(count(), 100);
  assert.equal(mapScale(2.17), 2.5);
  assert.equal(mapScale(1.4), 1.5 * 1.4);   // 화면 1px 당 1.5 를 넘지 않는다
  setLite(true, memory());
  assert.equal(count(), 50);
  assert.equal(mapScale(2.17), 1);
  setLite(false, memory());
});

test('화면과 서버에 저사양 모드가 연결돼 있다', () => {
  const html = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="lite-toggle"/);
  assert.match(html, /localStorage\.getItem\('gm-lite'\)/);
  assert.match(html, /plain:liteOn\(\)/);
  assert.match(readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), /files\.set\('\/lite\.mjs'/);
});
