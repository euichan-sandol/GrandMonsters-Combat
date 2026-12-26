import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards, needFor } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { createBattle } from './battle.mjs';
import { backupNow } from './backup.mjs';
import { MP, SHOPS, BOSS_LOOT, ITEMS } from './balance.mjs';

const world = (db = new DatabaseSync(':memory:'), species = 0) => {
  const rewards = createRewards(db), equipment = createEquipment(db);
  const battle = createBattle({ rewards, speciesOf: () => species, hpBonus: id => equipment.hpBonus(id), defenseBonus: id => equipment.defenseBonus(id) });
  const enhance = createEnhance({ rewards, equipment, random: () => 0 });
  return { db, rewards, equipment, battle, enhance };
};
const smith = { id: 'a', species: 0, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
const max = (w, slot) => { for (let level = 0; level < 5; level++) assert.equal(w.enhance.attempt({ player: smith, shop: 'blacksmith', slot, level }).success, true); };

test('갑옷 강화: 방어력과 최대 체력이 오르고 실제 피해가 줄어든다', () => {
  for (const item of ['leather-armor', 'kkur-hide-armor']) {
    const w = world();
    w.equipment.grant('a', item);
    assert.equal(w.equipment.equip('a', 'body', item).ok, true);
    w.rewards.grant({ characterId: 'a', xp: 0, gold: 9999, shards: 999 }); w.rewards.addMaterial('a', 'metal', 100); w.rewards.addMaterial('a', 'ice', 100);
    const before = [w.battle.defense('a'), w.equipment.hpBonus('a')];
    w.battle.damagePlayer({ id: 'a', zone: 'field' }, 100, 0);
    const soft = w.battle.view('a', 0).maxHp - w.battle.view('a', 0).hp;
    max(w, 'body');
    const spec = ITEMS[item] ?? BOSS_LOOT[item];
    assert.ok(Math.abs(w.battle.defense('a') - before[0] - spec.grow.defense[5]) < 1e-9);
    assert.equal(w.equipment.hpBonus('a') - before[1], spec.grow.hp[5]);
    const x = world(w.db);
    x.battle.damagePlayer({ id: 'a', zone: 'field' }, 100, 0);
    assert.ok(x.battle.view('a', 0).maxHp - x.battle.view('a', 0).hp < soft);
  }
});

test('마법사·힐러는 MP 를 더 쓴다', () => {
  for (const s of [4, 11]) {
    assert.deepEqual(MP[s].basic, [2, 3]);
    assert.ok(MP[s].skill >= 20 && MP[s].skill2 >= 29);
  }
});

test('사망하면 경험치 40%·골드 20% 를 잃고, 레벨은 내려가지 않는다', () => {
  const w = world(), me = { id: 'a', zone: 'field' };
  w.rewards.grant({ characterId: 'a', xp: needFor(1) + 90, gold: 200 });   // 2레벨, 이번 레벨 90
  w.battle.damagePlayer(me, 9999, 1000);
  assert.equal(me.penalty, undefined);                                    // 귀환이 확정될 때 매긴다
  w.battle.giveUp('a'); w.battle.step(1000, [me]);
  assert.deepEqual(me.penalty, { seq: 1000, xp: 60, gold: 40 });          // 150 의 40%, 200 의 20%
  assert.deepEqual([w.rewards.progress('a').level, w.rewards.progress('a').levelXp, w.rewards.progress('a').gold], [2, 30, 160]);
  w.battle.damagePlayer(me, 9999, 1100);                                  // 쓰러진 동안에는 다시 깎이지 않는다
  assert.equal(w.rewards.progress('a').gold, 160);
  assert.ok(w.battle.weakLeft('a', 1100) > 299000 && w.battle.weakLeft('a', 301001) === 0);
  const low = world();
  low.rewards.grant({ characterId: 'a', xp: needFor(1) + 5, gold: 0 });
  assert.deepEqual(low.rewards.penalize('a'), { xp: 5, gold: 0 });
  assert.deepEqual([low.rewards.progress('a').level, low.rewards.progress('a').levelXp], [2, 0]);
  assert.deepEqual(low.rewards.penalize('a'), { xp: 0, gold: 0 });
  assert.deepEqual(world().rewards.penalize('nobody'), { xp: 0, gold: 0 });
});

test('갑옷 강화 단계와 사망 패널티 결과는 자동 백업에서 그대로 복원된다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-fb-'));
  const w = world(new DatabaseSync(join(dir, 'a.sqlite')));
  w.db.exec('CREATE TABLE characters (token TEXT)'); w.db.exec("INSERT INTO characters VALUES ('t')");
  w.equipment.grant('a', 'leather-armor'); w.equipment.equip('a', 'body', 'leather-armor');
  w.rewards.grant({ characterId: 'a', xp: 300, gold: 9999, shards: 999 }); w.rewards.addMaterial('a', 'metal', 100); w.rewards.addMaterial('a', 'ice', 100);
  max(w, 'body'); w.rewards.penalize('a');
  const kept = w.rewards.progress('a');
  const name = backupNow(w.db, join(dir, 'backups'));
  assert.ok(name && readdirSync(join(dir, 'backups')).includes(name));
  w.db.close();
  const r = world(new DatabaseSync(join(dir, 'backups', name)));
  assert.equal(r.equipment.plus('a', 'leather-armor'), 5);
  assert.deepEqual(r.rewards.progress('a'), kept);
  r.db.close();
  rmSync(dir, { recursive: true, force: true });
});
