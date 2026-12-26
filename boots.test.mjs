import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { SMITH_ITEMS, GEAR_SKILLS, GEAR_DROPS, DESERT_GEAR, DEEP_GEAR } from './balance.mjs';
import { GEAR_ICONS } from './weapon-skins.mjs';

test('상위 신발: 사막 4단계·심해 5단계가 제작·드랍·아이콘에 모두 연결된다', () => {
  const tiers = [['kkur-boots', 3], ['sandstorm-boots', 4], ['tide-boots', 5]];
  let last = { hp: 0, defense: 0, move: 0, dashCut: 0 };
  for (const [id, tier] of tiers) {
    const item = SMITH_ITEMS[id], skill = GEAR_SKILLS[id];
    assert.equal(item.slot, 'boots');
    assert.equal(item.tier, tier);
    for (const [key, value] of [['hp', item.hp], ['defense', item.defense], ['move', skill.move], ['dashCut', skill.dashCut]]) {
      assert.ok(value > last[key], id + ' ' + key);
      last[key] = value;
    }
    assert.ok(GEAR_ICONS.includes(id), id);
    assert.ok(existsSync(new URL('./assets/crafted-v1/' + id + '.png', import.meta.url)), id);
  }
  assert.ok(DESERT_GEAR['sandstorm-boots'] && GEAR_DROPS.oasis.items.includes('sandstorm-boots'));
  assert.ok(DEEP_GEAR['tide-boots'] && GEAR_DROPS.abyssal_sanctum.items.includes('tide-boots'));
});
