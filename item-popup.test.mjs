// 아이템 상세 팝업: 비교 증감, 부위별 폴백, 모든 장비가 빈칸 없이 그려지는 조건
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { statRows, fallbackSrc } from './play/item-popup.mjs';

test('비교: 끼고 있는 것과의 증감, 비교하지 않을 때', () => {
  const rows = statRows({ attack: 30, hp: 40, crit: 0.05 }, { attack: 18, defense: 4, crit: 0.08 });
  assert.deepEqual(rows.map(r => [r.label, r.value, r.diff]), [['공격력', '30', '+12'], ['방어력', '0', '-4'], ['최대 체력', '40', '+40'], ['치명타', '5%', '-3%']]);
  assert.deepEqual(statRows({ defense: 9 }, null).map(r => r.diff), ['+9']);   // 빈 부위
  assert.equal(statRows({ defense: 9 })[0].diff, undefined);   // 착용 중인 물건
  assert.deepEqual(statRows({}, undefined), []);
});

test('폴백: 부위·물약·재료마다 그림이 있고, 팝업 모듈과 심해 방어구 그림이 배포된다', () => {
  const seen = new Set();
  for (const slot of ['mainhand', 'offhand', 'head', 'body', 'boots', 'ring', 'necklace', 'potion', 'material']) {
    const src = decodeURIComponent(fallbackSrc(slot, 'x-' + slot, 2));
    assert.match(src, /^data:image\/svg\+xml,<svg .*<path d="M/, slot);
    seen.add(src.match(/<path d="([^"]+)"/)[1]);
  }
  assert.equal(seen.size, 9);
  const server = readFileSync(new URL('server.mjs', import.meta.url), 'utf8');
  assert.ok(server.includes("'/item-popup.mjs'"));
  for (const id of ['abyss-armor', 'abyss-crown']) assert.ok(existsSync(new URL('assets/crafted-v1/' + id + '.png', import.meta.url)), id);
});

test('무기·방패가 아닌 장비는 모두 전용 그림이 있다', async () => {
  const { CATALOG } = await import('./equipment.mjs'), { GEAR_ICONS } = await import('./weapon-skins.mjs');
  for (const item of Object.values(CATALOG)) {
    if (['mainhand', 'offhand'].includes(item.slot)) continue;
    assert.ok(GEAR_ICONS.includes(item.id) && existsSync(new URL('assets/crafted-v1/' + item.id + '.png', import.meta.url)), item.id);
  }
});
