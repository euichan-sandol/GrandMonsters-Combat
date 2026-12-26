import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { createQuests } from './quests.mjs';
import { createBattle } from './battle.mjs';
import { createMush } from './mush.mjs';
import { createLoot, lootLine } from './loot.mjs';
import { BOSS_LOOT, RARITY, SHOPS, MUSH } from './balance.mjs';

const setup = (db = new DatabaseSync(':memory:'), random = () => 0) => {
  const rewards = createRewards(db), equipment = createEquipment(db);
  return { db, rewards, equipment, loot: createLoot({ rewards, equipment, random }), quests: createQuests(db, rewards) };
};

test('보스마다 전용 장비를 장비별 확률로 뽑는다', () => {
  assert.deepEqual([RARITY.rare.chance, RARITY.legend.chance], [0.22, 0.09]);
  assert.deepEqual(setup().loot.roll('a', 'kkurtan').map(d => d.item), ['kkur-hide-armor', 'kkur-rage-ring']);
  assert.deepEqual(setup().loot.roll('a', 'mush').map(d => d.item), ['spore-crown-necklace', 'mush-lord-ring']);
  assert.deepEqual(setup(undefined, () => 0.1).loot.roll('a', 'mush').map(d => d.rarity), ['rare']);   // 0.1 은 전설에는 빗나간다
  assert.deepEqual(setup(undefined, () => 0.5).loot.roll('a', 'mush'), []);
  assert.ok(Object.keys(BOSS_LOOT).every(id => Object.values(SHOPS).every(shop => !shop.items.includes(id))));   // 상점에서 사고팔 수 없다
  assert.equal(lootLine('용사', { rarity: 'legend', name: '꾸르탄의 분노 반지' }), '용사님이 [전설] 꾸르탄의 분노 반지를 획득했습니다!');
});

test('착용하면 능력치가 반영되고 +5까지 강화된다', () => {
  const { loot, equipment, rewards } = setup();
  loot.roll('a', 'kkurtan'); loot.roll('a', 'mush');
  const attack = equipment.attackBonus('a'), hp = equipment.hpBonus('a');
  assert.equal(equipment.equip('a', 'body', 'kkur-hide-armor').ok, true);
  assert.equal(equipment.equip('a', 'ring', 'kkur-rage-ring').ok, true);
  assert.equal(equipment.equip('a', 'necklace', 'spore-crown-necklace').ok, true);
  assert.equal(equipment.hpBonus('a') - hp, 80);
  assert.equal(equipment.defenseBonus('a'), 14);
  assert.equal(equipment.attackBonus('a') - attack, 5);
  assert.equal(equipment.critBonus('a'), 0.08);
  assert.deepEqual([equipment.skillPower('a'), equipment.mpBonus('a')], [0.12, 30]);
  const enhance = createEnhance({ rewards, equipment, random: () => 0 });
  rewards.grant({ characterId: 'a', xp: 0, gold: 9999, shards: 999 }); rewards.addMaterial('a', 'metal', 100); rewards.addMaterial('a', 'ice', 100);
  const player = { id: 'a', species: 0, zone: 'village', hp: 1, x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
  for (const slot of ['body', 'ring', 'necklace']) for (let level = 0; level < 5; level++)
    assert.equal(enhance.attempt({ player, shop: 'blacksmith', slot, level }).success, true, slot + level);
  assert.equal(equipment.hpBonus('a') - hp, 152);
  assert.equal(equipment.attackBonus('a') - attack, 12);
  assert.equal(Math.round(equipment.skillPower('a') * 100), 24);
  assert.equal(equipment.mpBonus('a'), 60);
  assert.match(enhance.view(player).ring.now, /공격력 \+12/);
  assert.equal(equipment.equip('a', 'ring', 'mush-lord-ring').ok, true);   // 반지는 하나만
  assert.equal(equipment.critBonus('a'), 0);
  assert.equal(equipment.unequip('a', 'body').ok, true);
  assert.equal(equipment.defenseBonus('a'), 0);
  assert.equal(enhance.view(player).body, undefined);
});

test('이미 가진 장비가 또 나오면 마정석 조각으로 바뀐다', () => {
  const { loot, rewards, equipment } = setup();
  loot.roll('a', 'kkurtan');
  assert.equal(rewards.progress('a').shards, 0);
  assert.deepEqual(loot.roll('a', 'kkurtan').map(d => [d.duplicate, d.shards]), [[true, 10], [true, 25]]);
  assert.equal(rewards.progress('a').shards, 35);
  assert.equal(equipment.items('a').filter(i => i.rarity).length, 2);
});

test('버섯킹 공동 처치가 의뢰와 드롭에 반영되고 백업에서 복원된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-loot-'));
  const { db, rewards, quests, loot, equipment } = setup(new DatabaseSync(join(dir, 'a.sqlite')));
  const battle = createBattle({ rewards });
  const mush = createMush({ battle, rewards, mobs: [], onClear: id => { quests.kill(id, 'mush'); loot.roll(id, 'mush'); } });
  for (const id of ['a', 'b']) assert.equal(quests.accept(id, 'spore').ok, true);
  mush.mob.receive({ by: 'a', amount: 1, now: 0 });
  mush.mob.receive({ by: 'b', amount: MUSH.hp * 2, now: 1 });
  assert.deepEqual(['a', 'b'].map(id => quests.view(id).list.find(q => q.id === 'spore').state), ['ready', 'ready']);
  const before = rewards.progress('a');
  assert.equal(quests.claim('a', 'spore').ok, true);
  const after = rewards.progress('a');
  assert.deepEqual([after.gold - before.gold, after.xp - before.xp, after.shards - before.shards], [250, 240, 35]);
  equipment.equip('a', 'ring', 'mush-lord-ring');
  await backup(db, join(dir, 'b.sqlite'));
  db.close();
  const restored = setup(new DatabaseSync(join(dir, 'b.sqlite')));
  assert.equal(restored.equipment.worn('a', 'ring'), 'mush-lord-ring');
  assert.ok(restored.equipment.owns('b', 'spore-crown-necklace'));
  assert.deepEqual(['a', 'b'].map(id => restored.quests.view(id).list.find(q => q.id === 'spore').state), ['open', 'ready']);
  restored.db.close();
  rmSync(dir, { recursive: true, force: true });
});
