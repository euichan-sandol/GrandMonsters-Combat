// 방어구·장신구: 정의, 드롭, 제작 트랜잭션, 장착·해제 시 스탯 원복, 세트 효과
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { COMMON_GEAR, DESERT_GEAR, DEEP_GEAR, GEAR_DROPS, SMITH_ITEMS, SHOPS, SUN_SET } from './balance.mjs';
import { createEquipment, CATALOG } from './equipment.mjs';
import { createGearDrop } from './gear-drop.mjs';
import { createRewards } from './rewards.mjs';
import { createForge } from './forge.mjs';
import { GEAR_ICONS } from './weapon-skins.mjs';

const ALL = { ...COMMON_GEAR, ...DESERT_GEAR, ...DEEP_GEAR };

test('정의: 기존 부위만 쓰고, 아이콘이 있고, 상점·제작·드롭에 연결된다', () => {
  assert.equal(Object.keys(ALL).length, 13);
  for (const [id, item] of Object.entries(ALL)) {
    assert.ok(['head', 'body', 'boots', 'ring', 'necklace'].includes(item.slot), id);
    assert.equal(CATALOG[id].slot, item.slot);
    assert.ok(GEAR_ICONS.includes(id) && existsSync(new URL('assets/crafted-v1/' + id + '.png', import.meta.url)), id);
  }
  for (const id of Object.keys(COMMON_GEAR)) assert.ok(SHOPS.blacksmith.items.includes(id), id);
  for (const id of Object.keys({ ...DESERT_GEAR, ...DEEP_GEAR })) assert.ok(SMITH_ITEMS[id], id);
  for (const zone of ['field', 'oasis', 'abyssal_sanctum']) assert.ok(GEAR_DROPS[zone].items.every(id => ALL[id]), zone);
});

test('장착하면 HP·방어력·치명타가 오르고 해제하면 원래대로, 2부위 세트', () => {
  const equipment = createEquipment(new DatabaseSync(':memory:'));
  equipment.ensure('a');
  const now = () => [equipment.hpBonus('a'), equipment.defenseBonus('a'), equipment.critBonus('a')];
  const before = now();
  equipment.grant('a', 'anubis-hood');
  assert.ok(equipment.equip('a', 'head', 'anubis-hood'));
  assert.deepEqual(now(), [before[0] + 150, before[1] + 22, before[2] + 0.04]);
  equipment.grant('a', 'coral-plate');
  assert.ok(equipment.equip('a', 'body', 'coral-plate'));
  assert.equal(now()[0], before[0] + 150 + 360 + SUN_SET[2].hp);
  equipment.unequip('a', 'head'); equipment.unequip('a', 'body');
  assert.deepEqual(now(), before);
});

test('제작: 재료가 모자라면 그대로, 충분하면 한 번에 빠지고 장비를 받는다', () => {
  const db = new DatabaseSync(':memory:'), equipment = createEquipment(db), rewards = createRewards(db);
  const forge = createForge({ rewards, equipment, random: () => 0.9 });
  const player = { id: 'a', species: 0, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y, name: '가' };
  rewards.grant({ characterId: 'a', xp: 0, gold: 10000, shards: 0 });
  equipment.ensure('a');
  const cost = DESERT_GEAR['oasis-necklace'].cost;
  forge.bossClear('a', 'anubis', cost.tokens.anubis, { sunshard: cost.sunshard, seal: cost.seal });
  const craft = () => forge.craft({ player, id: 'oasis-necklace' });
  const fail = craft();
  assert.equal(fail.ok, false);
  assert.equal(equipment.owns('a', 'oasis-necklace'), false);
  assert.equal(rewards.material('a', 'sunshard'), cost.sunshard);
  rewards.addMaterial('a', 'metal', cost.metal);
  assert.equal(craft().ok, true);
  assert.equal(equipment.owns('a', 'oasis-necklace'), true);
  assert.deepEqual([rewards.material('a', 'sunshard'), rewards.material('a', 'metal'), rewards.material('a', 'seal'), rewards.progress('a').gold], [0, 0, 0, 10000 - cost.gold]);
});

test('드롭: 확률대로 주고, 가진 장비는 다시 주지 않는다', () => {
  const db = new DatabaseSync(':memory:'), equipment = createEquipment(db), rewards = createRewards(db);
  const drop = createGearDrop({ rewards, equipment, random: () => 0 });
  const got = new Set();
  for (let i = 0; i < 4; i++) got.add(drop.roll('a', 'field').item);
  assert.deepEqual([...got].sort(), Object.keys(COMMON_GEAR).sort());
  assert.deepEqual(drop.roll('a', 'field'), {});
  assert.equal(drop.roll('a', 'oasis').material, 'sunshard');
  assert.equal(rewards.material('a', 'sunshard'), 1);
  assert.deepEqual(drop.roll('a', 'village'), {});
  assert.deepEqual(createGearDrop({ rewards, equipment, random: () => 0.99 }).roll('a', 'abyssal_sanctum'), {});
});
