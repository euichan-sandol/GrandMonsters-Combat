import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { backupNow } from './backup.mjs';
import { ENHANCE, SHOPS } from './balance.mjs';
import { kit } from './combat.mjs';

function setup({ roll = 0, gold = 2000, shards = 1000, species = 0 } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE characters (token TEXT)'); db.exec("INSERT INTO characters VALUES ('t')");
  const rewards = createRewards(db), equipment = createEquipment(db), dice = { roll };
  const enhance = createEnhance({ rewards, equipment, random: () => dice.roll });
  rewards.addGold('a', gold);
  db.prepare('UPDATE reward_progress SET shards=? WHERE character_id=?').run(shards, 'a');
  rewards.addMaterial('a', 'metal', 100); rewards.addMaterial('a', 'ice', 100);   // +3 부터 드는 대장간 재료
  const player = { id: 'a', species, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
  const go = (slot = 'mainhand') => enhance.attempt({ player, shop: 'blacksmith', slot, level: enhance.view(player)[slot]?.level });
  return { db, rewards, equipment, enhance, player, dice, go };
}

test('+1·+2 는 반드시 성공하고 비용이 나간다', () => {
  const s = setup({ roll: 0.999, species: 10 });
  assert.deepEqual([s.go().success, s.go().success], [true, true]);
  assert.equal(s.enhance.view(s.player).mainhand.level, 2);
  const [a, b] = ENHANCE.steps;
  assert.deepEqual([s.rewards.progress('a').gold, s.rewards.progress('a').shards], [2000 - a.gold - b.gold, 1000 - a.shards - b.shards]);
});

test('실패하면 단계는 그대로, 골드와 재료만 나간다', () => {
  const s = setup({ species: 4 });
  s.go(); s.go();
  s.dice.roll = 0.9;
  const before = s.rewards.progress('a'), r = s.go();
  assert.deepEqual([r.ok, r.success, r.level], [true, false, 2]);
  assert.equal(r.gold, before.gold - ENHANCE.steps[2].gold);
  assert.equal(r.shards, before.shards - ENHANCE.steps[2].shards);
});

test('+5 까지만, 공격력 보너스가 붙는다', () => {
  const s = setup({ species: 10 });
  const bare = kit(10, s.equipment, 'a').attackBonus();
  for (let i = 0; i < 5; i++) assert.equal(s.go().success, true);
  assert.equal(s.go().reason, 'max');
  assert.equal(kit(10, s.equipment, 'a').attackBonus(), Math.round(bare * ENHANCE.rate[5]));
  assert.equal(s.enhance.gear(s.player).mainPlus, 5);
});

test('방패는 방어가 오른다', () => {
  const s = setup();
  s.equipment.equip('a', 'offhand', 'knight-shield');
  const bare = s.equipment.defenseBonus('a');
  s.go('offhand');
  assert.ok(Math.abs(s.equipment.defenseBonus('a') - bare - ENHANCE.defense[1]) < 1e-9);
});

test('거절: 빈손, 골드·재료 부족, 먼 곳, 두 번 누름 — 아무것도 차감하지 않는다', () => {
  const s = setup();
  assert.equal(s.go().reason, 'empty');
  s.equipment.equip('a', 'mainhand', 'training-weapon');
  assert.equal(s.enhance.attempt({ player: { ...s.player, x: 0, y: 0 }, shop: 'blacksmith', slot: 'mainhand', level: 0 }).reason, 'far');
  assert.equal(s.go().ok, true);
  assert.equal(s.enhance.attempt({ player: s.player, shop: 'blacksmith', slot: 'mainhand', level: 0 }).reason, 'stale');
  assert.equal(setup({ species: 10, gold: 5 }).go().reason, 'gold');
  const poor = setup({ species: 10, shards: 1 });
  assert.equal(poor.go().reason, 'shards');
  assert.equal(poor.rewards.progress('a').gold, 2000);
});

test('강화 단계는 저장 파일 백업에 들어가고 그대로 복원된다', () => {
  const s = setup({ species: 4 }), dir = mkdtempSync(join(tmpdir(), 'enh-'));
  try {
    s.go(); s.go(); s.go();
    const copy = new DatabaseSync(join(dir, backupNow(s.db, dir)));
    assert.equal(createEquipment(copy).plus('a', 'bone-staff'), 3);
    copy.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
