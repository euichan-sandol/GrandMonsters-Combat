import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createDragon } from './dragon.mjs';
import { createBattle, dragonStat } from './battle.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createForge, tokenKey } from './forge.mjs';
import { createStorage } from './storage.mjs';
import { createEnhance } from './enhance.mjs';
import { createTraits } from './traits.mjs';
import { kit, handsOf, styleOf } from './combat.mjs';
import { kindOf, weaponSkill } from './weapon-skills.mjs';
import { rskillFor } from './skills.mjs';
import { DRAGON, CLAW_ITEMS, SHOPS, GEM, GEMS, TRAITS, ENHANCE, attackInterval } from './balance.mjs';

test('변신 15초, 재사용 25초는 변신이 풀린 뒤부터 센다', () => {
  const d = createDragon();
  assert.equal(DRAGON.durationMs, 15000); assert.equal(DRAGON.cooldownMs, 25000);
  assert.equal(d.transform('a', 1000), true);
  assert.equal(d.active('a', 15999), true); assert.equal(d.active('a', 16000), false);
  assert.equal(d.transform('a', 16000), false);        // 풀린 직후: 아직 재사용 대기
  assert.equal(d.transform('a', 40999), false);
  assert.equal(d.cooldownLeft('a', 16000), 25000);
  assert.equal(d.transform('a', 41000), true);
  assert.equal(rskillFor(DRAGON.species).name, '용의 각성');
});

test('쓰러지면 변신이 풀리고 그때부터 재사용 시간이 돈다', () => {
  const d = createDragon();
  d.transform('a', 0); d.end('a', 5000);
  assert.equal(d.active('a', 5000), false);
  assert.equal(d.cooldownLeft('a', 5000), 25000);
});

function world(species = 3) {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  equipment.useHands(() => handsOf(species));
  const stats = { a: { str: 0, dex: 0, int: 0, vit: 0, luk: 0 } };
  const battle = createBattle({ rewards, speciesOf: () => species, statsOf: id => stats[id] ?? stats.a, random: () => 0.99 });
  const forge = createForge({ rewards, equipment, bagFull: (p, item) => storage.full(p, item), random: () => 0.99 });
  const enhance = createEnhance({ rewards, equipment, random: () => 0 });
  const fund = id => rewards.transact(() => {
    rewards.addGold(id, 50000);
    rewards.grant({ characterId: id, xp: 0, gold: 0, shards: 2000 });
    for (const boss of ['kkurtan', 'mush', 'golem', 'giant']) rewards.addMaterial(id, tokenKey(boss), 6);
    rewards.addMaterial(id, 'metal', 200); rewards.addMaterial(id, 'ice', 100);
  });
  const player = { id: 'a', name: 'a', species, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
  return { db, rewards, equipment, storage, battle, forge, enhance, fund, stats, player };
}

test('혈염 공명: HP 30% 이하 아군은 흡수하지 않고, 흡수한 인원수만큼 브레스가 커진다', () => {
  const w = world(), d = createDragon();
  const hp = id => w.battle.view(id, 0).hp, max = w.battle.view('b', 0).maxHp, floor = max * DRAGON.resonance.skipBelow;
  const drain = (id, ratio, min) => w.battle.drain(id, ratio, min);
  d.transform('a', 0);
  const plain = d.breath('a', 0);
  const first = d.resonate('a', ['b', 'c', 'a'], 0, drain);
  assert.deepEqual(first.map(t => t.id), ['b', 'c']);    // 본인은 빼고
  assert.equal(hp('b'), max - Math.round(max * DRAGON.resonance.ratio));
  assert.ok(d.breath('a', 1).damage > plain.damage && d.breath('a', 1).range > plain.range);
  assert.deepEqual(d.resonate('a', ['b'], 100, drain), []);   // 2초에 한 번
  for (let i = 1; i <= 60; i++) d.resonate('a', ['b', 'c'], i * 2000, (id, r, f) => { d.active('a', i * 2000) || d.transform('a', i * 2000); return drain(id, r, f); });
  for (let i = 0; i < 60; i++) drain('b', DRAGON.resonance.ratio, DRAGON.resonance.skipBelow);
  assert.ok(hp('b') <= floor && hp('b') > floor - max * DRAGON.resonance.ratio - 1, String(hp('b')));
  assert.equal(drain('b', DRAGON.resonance.ratio, DRAGON.resonance.skipBelow), 0);
});

test('변신하지 않았으면 흡수하지 않는다', () => {
  const d = createDragon();
  assert.deepEqual(d.resonate('a', ['b'], 0, () => { throw new Error('drained'); }), []);
});

test('공격력은 STR+VIT 를 반반 올릴 때 가장 크고, VIT 는 체력도 올린다', () => {
  const only = (str, vit) => dragonStat({ str, vit });
  assert.ok(only(15, 15) > only(30, 0) && only(30, 0) > only(0, 30) && only(0, 30) > 0);
  const w = world(), c = w.player, at = (str, vit) => { w.stats.a = { str, dex: 0, int: 0, vit, luk: 0 }; return { attack: w.battle.progress(c, {}).attack }; };
  assert.ok(at(15, 15).attack > at(30, 0).attack);
  assert.ok(at(30, 0).attack > at(0, 0).attack);
});

test('건틀렛 5종(설원 서리 발톱 포함): 용족만 착용하고 품질·강화·각성석이 그대로 붙는다', () => {
  const ids = Object.keys(CLAW_ITEMS);
  assert.equal(ids.length, 5);
  const frost = CLAW_ITEMS['claw-frost'];
  assert.deepEqual(frost.cost, { tokens: { giant: 2, mush: 2 }, metal: 30, ice: 15, gold: 1000 });
  assert.ok(CLAW_ITEMS['claw-molten'].attack < frost.attack && frost.attack < CLAW_ITEMS['claw-inferno'].attack);
  assert.equal(styleOf(3), 'dragon_fighter');
  for (const id of ids) {
    const w = world(); w.fund('a');
    assert.equal(kindOf(id), 'claw'); assert.equal(weaponSkill(id).id, 'triple');
    assert.equal(w.forge.craft({ player: w.player, id }).quality, 'normal', id);
    const gear = kit(3, w.equipment, 'a');
    assert.equal(gear.allows('mainhand', id, false), true);
    assert.equal(w.equipment.equip('a', 'mainhand', id).ok, true);
    assert.equal(gear.gear().main, id);
    for (let level = 0; level < ENHANCE.max; level++) assert.equal(w.enhance.attempt({ player: w.player, shop: 'blacksmith', slot: 'mainhand', level }).success, true);
    assert.equal(kit(0, w.equipment, 'a').allows('mainhand', id, false), false);
    assert.ok(attackInterval(id) < attackInterval('training-weapon'));
  }
});

test('기본 건틀렛에도 각성석을 끼우고 100G 로 뺄 수 있다. 용족은 검을 못 든다', () => {
  const w = world(); w.fund('a'); w.equipment.ensure('a');
  const gem = Object.keys(GEMS)[0]; w.equipment.giveGem('a', gem);
  const gear = kit(3, w.equipment, 'a');
  assert.equal(gear.gear().main, 'claw-dragonkin');
  assert.equal(gear.allows('mainhand', 'training-weapon', false), false);
  const gold = w.rewards.progress('a').gold;
  assert.equal(w.forge.gem({ player: w.player, mode: 'insert', item: 'claw-dragonkin', gemId: gem }).ok, true);
  assert.equal(w.equipment.gem('a', 'claw-dragonkin'), gem);
  assert.ok(w.equipment.socketed('a').includes('claw-dragonkin'));
  assert.equal(w.forge.gem({ player: w.player, mode: 'extract', item: 'claw-dragonkin' }).ok, true);
  assert.equal(w.equipment.gemCount('a', gem), 1);
  assert.equal(w.rewards.progress('a').gold, gold - GEM.socketCost - GEM.extractCost);
});

test('핵심 특성은 2택 1', () => {
  assert.equal(TRAITS[3].length, 2);
  const db = new DatabaseSync(':memory:'), traits = createTraits(db), p = { id: 'd', species: 3, zone: 'village' };
  for (const t of TRAITS[3]) { assert.equal(traits.choose(p, t.id).ok, true); assert.equal(traits.active('d'), t.id); }
  const d = createDragon({ mod: (id, key) => traits.value(id, key) });
  d.transform('d', 0);
  assert.equal(d.left('d', 0), DRAGON.durationMs + 5000);
});
