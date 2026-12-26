// 심해 무기 전용 아이콘: 파일 8종, ABYSS_ITEMS 무기 매핑, 기존 3단계 폴백 유지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ABYSS_ITEMS } from './balance.mjs';
import { artOf } from './equipment.mjs';
import { ABYSS_ART_IDS, ABYSS_ICON, abyssIconUrl, iconChain } from './weapon-skins.mjs';

test('심해 무기 아이콘 11종이 96×96 투명 PNG 로 있다', () => {
  assert.equal(ABYSS_ART_IDS.length, 11);
  for (const name of ABYSS_ART_IDS) {
    const png = readFileSync(new URL('assets/abyssal-weapons-v1/' + name + '.png', import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [96, 96, 6], name);
  }
});

test('ABYSS_ITEMS 의 모든 무기가 전용 아이콘에 빠짐없이 연결되고, 뒤에는 기존 폴백이 그대로 남는다', () => {
  const weapons = Object.keys(ABYSS_ITEMS).filter(id => ABYSS_ITEMS[id].slot === 'mainhand');
  assert.deepEqual(Object.keys(ABYSS_ICON).sort(), [...weapons].sort());
  for (const id of weapons) {
    assert.ok(ABYSS_ART_IDS.includes(ABYSS_ICON[id]), id);
    assert.ok(existsSync(new URL('assets/abyssal-weapons-v1/' + ABYSS_ICON[id] + '.png', import.meta.url)), id);
    const art = artOf(id), chain = iconChain(id, { art });
    assert.equal(chain[0].url, abyssIconUrl(ABYSS_ICON[id]), id);
    // 첫 칸 뒤에는 기존의 전용(빌린) 그림·무기군 그림이 남는다
    assert.ok(chain.slice(1).some(s => s.step === 'group'), id);
    assert.equal(chain.at(-1).step, 'emblem', id);
    assert.ok(chain.length >= 3, id);
  }
  assert.ok(!iconChain('greatsword-sun').some(s => s.url?.startsWith('/abyssal-weapons/')));
});

test('화면: 상점·강화·분해·가방·창고 아이콘이 심해 그림을 먼저 본다', () => {
  const html = readFileSync(new URL('play/index.html', import.meta.url), 'utf8');
  assert.match(html, /if\(abyssArt\(box,itemId,item\.art,item\.tier\)\)return box;/);
  assert.match(html, /if\(abyssArt\(ic,item\.id,item\.art\)\)return ic;/);
  assert.match(html, /ABYSS_ICON\?\.\[entry\.id\]/);
  assert.match(readFileSync(new URL('server.mjs', import.meta.url), 'utf8'), /\/abyssal-weapons\//);
});
