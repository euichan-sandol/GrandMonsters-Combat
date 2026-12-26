import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKINS, AURAS, auraOf, iconUrl, rigUrl, SKIN_VERSION } from './weapon-skins.mjs';
import { ITEMS, SHOPS } from './balance.mjs';

const size = path => { const b = readFileSync(new URL(path, import.meta.url)); assert.equal(b.toString('ascii', 1, 4), 'PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('상점의 상위 무기 20종(바드 악기 제외)마다 전용 아이콘·손 그림·잡는 점이 있다', () => {
  const sold = SHOPS.blacksmith.items.filter(id => ITEMS[id].tier && ITEMS[id].slot === 'mainhand' && ITEMS[id].style !== 'bard');   // 바드 악기는 elf-bard.test.mjs
  assert.deepEqual(Object.keys(SKINS).filter(id => !SKINS[id].dir).sort(), [...sold].sort());   // dir: 제작 전용(crafted.test.mjs)
  for (const id of sold) {
    assert.deepEqual(size(`./assets/weapons-t2t3/${id}.png`), [96, 96], id);
    const [w, h] = size(`./assets/weapons-t2t3/rig/${id}.png`), [x, y] = SKINS[id].grip;
    assert.ok(x >= 0 && x < w && y >= 0 && y < h && w <= 66 && h <= 56, id);
    assert.equal(iconUrl(id), `/weapons/${id}.png?v=${SKIN_VERSION}`);
    assert.equal(rigUrl(id), `/weapons/rig/${id}.png?v=${SKIN_VERSION}`);
  }
});

test('강화 오라: +2 까지 없음, +3~4 하늘, +5 사파이어, +6 이상 금색', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9].map(n => auraOf(n)?.key ?? null), [null, null, null, 'sky', 'sky', 'sapphire', 'gold', 'gold']);
  assert.deepEqual(AURAS.map(a => a.color), ['#ffc21a', '#1fb4ff', '#a8e0ff']);
});
