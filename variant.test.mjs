import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VARIANTS, RARITY } from './balance.mjs';
import { createVariants, variantFor } from './variants.mjs';
import { createLoot } from './loot.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { VARIANT_LOOK } from './weapon-skins.mjs';
import { diet, HEAVY } from './diet.mjs';

const make = (random, path = ':memory:') => {
  const db = new DatabaseSync(path), rewards = createRewards(db), equipment = createEquipment(db), variants = createVariants(db);
  return { db, rewards, equipment, variants, loot: createLoot({ rewards, equipment, variants, random }) };
};

test('직업마다 변형이 하나씩 있고 색이 정해져 있다', () => {
  assert.equal(Object.keys(VARIANTS).length, 5);
  assert.deepEqual([0, 10, 4, 2, 11].map(variantFor), ['abyss', 'sakura', 'nebula', 'magma', 'moon']);
  for (const id of Object.keys(VARIANTS)) assert.ok(VARIANT_LOOK[id].hex, id);
});

test('5종 모두 자기 보스에게서 5% 로 떨어지고, 다른 보스·확률 밖에서는 안 나온다', () => {
  const hit = make(() => 0.049), miss = make(() => 0.05);
  for (const [id, v] of Object.entries(VARIANTS)) {
    assert.equal(miss.loot.rollVariant('a' + id, v.boss, v.species), null);
    assert.equal(hit.loot.rollVariant('a' + id, v.boss === 'mush' ? 'golem' : 'mush', v.species), null);
    const drop = hit.loot.rollVariant('a' + id, v.boss, v.species);
    assert.equal(drop.variant, id);
    assert.equal(drop.duplicate, false);
    assert.equal(hit.variants.active('a' + id, v.species), id);
  }
});

test('이미 가진 변형은 마정석 조각 30개로 바뀐다', () => {
  const { loot, rewards } = make(() => 0);
  loot.rollVariant('p', 'kkurtan', 0);
  const before = rewards.progress('p').shards;
  const again = loot.rollVariant('p', 'kkurtan', 0);
  assert.equal(again.duplicate, true);
  assert.equal(RARITY.variant.shards, 30);
  assert.equal(rewards.progress('p').shards - before, 30);
});

test('켬/끔은 가진 사람만 바꿀 수 있고 백업 파일에서 그대로 복원된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'variant-'));
  try {
    const a = make(() => 0, join(dir, 'a.sqlite'));
    assert.equal(a.variants.setOn('p', 0, true).ok, false);
    a.loot.rollVariant('p', 'kkurtan', 0);
    assert.equal(a.variants.setOn('p', 0, false).ok, true);
    assert.equal(a.variants.active('p', 0), null);
    await backup(a.db, join(dir, 'copy.sqlite'));
    const copy = createVariants(new DatabaseSync(join(dir, 'copy.sqlite')));
    assert.deepEqual(copy.view('p', 0), { id: 'abyss', name: '심연의 흑염', bossName: '꾸르탄', owned: true, on: false });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('화면이 같은 내용을 갖고 있으면 큰 필드는 다시 보내지 않는다', () => {
  const state = () => ({ equipment: { a: 1 }, quest: { list: [] }, x: 1 });
  const first = diet(state());
  assert.ok(HEAVY.includes('equipment') && first.equipment && first.v.equipment);
  const second = diet(state(), first.v);
  assert.equal('equipment' in second, false);
  assert.equal(second.x, 1);
  assert.equal(diet({ equipment: { a: 2 } }, first.v).equipment.a, 2);
});
