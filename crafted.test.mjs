// 제작 전용 시그니처 장비 9종: 재료 부족 거절, 제작과 고유 효과, 품질·각인의 DB 유지와 거래.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CRAFT_ITEMS, SHOPS, ITEMS, BOSS_LOOT, GEAR_SKILLS, FURY, RAGE, WINDSTEP, ENHANCE } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment, CATALOG, statsOfItem } from './equipment.mjs';
import { createForge, tokenKey, rollQuality } from './forge.mjs';
import { createStorage } from './storage.mjs';
import { createTrade } from './trade.mjs';
import { createSalvage } from './salvage.mjs';
import { createEnhance } from './enhance.mjs';
import { createBattle } from './battle.mjs';
import { createMobility } from './mobility.mjs';
import { createCold } from './cold.mjs';
import { kit } from './combat.mjs';
import { kindOf } from './weapon-skills.mjs';

const IDS = Object.keys(CRAFT_ITEMS);
const GEAR = IDS.filter(i => CRAFT_ITEMS[i].crafted === 'gear'), WEAPONS = IDS.filter(i => CRAFT_ITEMS[i].crafted === 'weapon');
const smith = (id, species = 0, name = id) => ({ id, name, species, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y });

function world(db = new DatabaseSync(':memory:'), roll = 0.99) {
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const state = { roll };
  const forge = createForge({ rewards, equipment, bagFull: (p, item) => storage.full(p, item), random: () => state.roll });
  const trade = createTrade(db, { rewards, equipment, storage }), salvage = createSalvage({ rewards, equipment });
  const enhance = createEnhance({ rewards, equipment, random: () => 0 });
  const fund = id => rewards.transact(() => {
    rewards.addGold(id, 20000);
    rewards.grant({ characterId: id, xp: 0, gold: 0, shards: 2000 });
    for (const boss of ['kkurtan', 'mush', 'golem', 'giant']) rewards.addMaterial(id, tokenKey(boss), 6);
    rewards.addMaterial(id, 'metal', 200); rewards.addMaterial(id, 'ice', 100);
  });
  return { db, rewards, equipment, storage, forge, trade, salvage, enhance, fund, state };
}

test('레시피 값은 지시서와 같고 상점·드랍에는 없다', () => {
  assert.equal(GEAR.length, 4); assert.equal(WEAPONS.length, 7);   // 직업 무기 5종 + 바드 악기 2종
  const cost = Object.fromEntries(IDS.map(i => [i, CRAFT_ITEMS[i].cost]));
  assert.deepEqual(cost['kkur-boots'], { tokens: { kkurtan: 3 }, metal: 15, gold: 300 });
  assert.deepEqual(cost['spore-ring'], { tokens: { mush: 3 }, metal: 25, gold: 500 });
  assert.deepEqual(cost['golem-pauldron'], { tokens: { golem: 3 }, metal: 35, gold: 800 });
  assert.deepEqual(cost['giant-heart'], { tokens: { giant: 3 }, ice: 20, gold: 1200 });
  const second = { 'greatsword-frost': 'golem', 'longbow-frost': 'mush', 'ice-frost': 'mush', 'mace-frost': 'golem', 'tome-frost': 'kkurtan' };
  Object.assign(second, { 'lute-frost': 'mush', 'harp-frost': 'kkurtan' });
  for (const [id, boss] of Object.entries(second)) assert.deepEqual(cost[id], { tokens: { giant: 2, [boss]: 2 }, metal: 30, ice: 15, gold: 1000 });
  for (const id of IDS) {
    assert.ok(!ITEMS[id] && !BOSS_LOOT[id] && !Object.values(SHOPS).some(s => s.items.includes(id)), id);
    assert.ok(GEAR_SKILLS[id], id);
  }
  // 직업 무기는 상점 최고 무기보다 소폭 높다
  for (const id of WEAPONS) {
    const item = CRAFT_ITEMS[id], best = Math.max(...Object.values(ITEMS).filter(i => i.slot === 'mainhand' && i.style === item.style).map(i => i.attack));
    assert.ok(item.attack > best && item.attack <= best * 1.2, id + ' ' + item.attack + '/' + best);
    assert.equal(kindOf(id), item.kind);
  }
});

test('재료가 하나라도 모자라면 거절하고 아무것도 빠지지 않는다', () => {
  for (const [short, reason] of [[tokenKey('golem'), 'token'], ['metal', 'metal'], ['ice', 'ice'], ['gold', 'gold']]) {
    const w = world(), p = smith('a'); w.fund('a');
    w.rewards.transact(() => short === 'gold' ? w.rewards.spendGold('a', 19001) : w.rewards.spendMaterial('a', short, w.rewards.material('a', short) - 1));
    const before = [w.rewards.progress('a').gold, w.rewards.materials('a')];
    const result = w.forge.craft({ player: p, id: 'greatsword-frost' });
    assert.equal(result.reason, reason);
    assert.deepEqual([w.rewards.progress('a').gold, w.rewards.materials('a')], before);
    assert.equal(w.equipment.owns('a', 'greatsword-frost'), false);
    assert.equal(w.equipment.mark('a', 'greatsword-frost'), null);
  }
  const w = world(); w.fund('a');
  assert.equal(w.forge.craft({ player: { ...smith('a'), zone: 'field' }, id: 'kkur-boots' }).reason, 'far');
});

test('공용 4종과 직업 무기 5종을 만들고 착용한다', () => {
  const species = { 'greatsword-frost': 0, 'longbow-frost': 10, 'ice-frost': 4, 'mace-frost': 2, 'tome-frost': 11, 'lute-frost': 12, 'harp-frost': 12 };
  for (const id of IDS) {
    const w = world(), p = smith('a', species[id] ?? 0); w.fund('a');
    const gold = w.rewards.progress('a').gold, result = w.forge.craft({ player: p, id });
    assert.equal(result.ok, true, id);
    assert.equal(result.quality, 'normal');
    assert.equal(w.rewards.progress('a').gold, gold - CRAFT_ITEMS[id].cost.gold);
    for (const [boss, n] of Object.entries(CRAFT_ITEMS[id].cost.tokens)) assert.equal(w.rewards.material('a', tokenKey(boss)), 6 - n);
    assert.equal(w.forge.craft({ player: p, id }).reason, 'owned');
    const gear = kit(p.species, w.equipment, 'a'), slot = CRAFT_ITEMS[id].slot;
    assert.equal(gear.allows(slot, id, false), true);
    assert.equal(w.equipment.equip('a', slot, id).ok, true);
    assert.equal(w.equipment.equipped('a', id), true);
    // +1 ~ +5 강화
    const target = slot === 'mainhand' ? 'mainhand' : slot;
    for (let level = 0; level < ENHANCE.max; level++) assert.equal(w.enhance.attempt({ player: p, shop: 'blacksmith', slot: target, level }).success, true, id + ' +' + (level + 1));
    assert.equal(w.equipment.plus('a', id), 5);
  }
  for (const id of WEAPONS) for (const other of [0, 10, 4, 2, 11, 12].filter(s => s !== species[id])) {
    const w = world();
    assert.equal(kit(other, w.equipment, 'a').allows('mainhand', id, false), false, id + ' / ' + other);
  }
});

test('다른 직업도 직업 무기를 만들 수 있지만 장착은 못 하고, 해당 직업에게 선물·거래하면 장착한다', () => {
  const species = { 'greatsword-frost': 0, 'longbow-frost': 10, 'ice-frost': 4, 'mace-frost': 2, 'tome-frost': 11, 'lute-frost': 12, 'harp-frost': 12 };
  for (const id of WEAPONS) for (const other of [0, 10, 4, 2, 11, 12].filter(s => s !== species[id])) {
    const w = world(), maker = smith('a', other, '만든이'), owner = smith('b', species[id], '주인');
    w.fund('a'); w.equipment.ensure('b');
    const label = id + ' / ' + other;
    assert.equal(w.forge.craft({ player: maker, id }).ok, true, label);
    // 가방에는 보이고, 장착 목록·장착 판정에서는 빠진다
    assert.ok(w.storage.bag(maker).entries.some(e => e.id === id), label);
    const gear = kit(other, w.equipment, 'a');
    assert.ok(gear.items().some(i => i.id === id), label);
    assert.equal(gear.allows('mainhand', id, false), false, label);
    assert.equal(gear.state().slots.some(s => s.options?.some(o => o.id === id) || s.available?.id === id), false, label);
    // 해당 직업이 아닌 사람에게는 건넬 수 없다
    const third = smith('c', [0, 10, 4, 2, 11, 12].find(s => s !== species[id] && s !== other), '셋째');
    w.equipment.ensure('c');
    assert.equal(w.trade.gift(maker, third, { kind: 'gear', id }, 1).reason, 'species', label);
    const gift = smith('a', other).species % 2 === 0;
    const moved = gift ? w.trade.gift(maker, owner, { kind: 'gear', id }, 1) : w.trade.exchange(maker, { gold: 0, items: [{ kind: 'gear', id, qty: 1 }] }, owner, { gold: 0, items: [] });
    assert.equal(moved.ok, true, label);
    assert.equal(w.equipment.owns('a', id), false);
    assert.equal(kit(owner.species, w.equipment, 'b').allows('mainhand', id, false), true, label);
    assert.equal(w.equipment.equip('b', 'mainhand', id).ok, true);
    assert.equal(w.equipment.equipped('b', id), true);
    assert.equal(w.equipment.mark('b', id).craftedBy, '만든이');
  }
});

// 효과를 착용 장비에서 읽는 서버와 같은 방식
const perkOf = equipment => (id, key) => Object.entries(GEAR_SKILLS).find(([item, s]) => s[key] !== undefined && equipment.equipped(id, item))?.[1][key];
function fight(item, species, random = () => 0) {
  const w = world(); w.equipment.ensure('a');
  if (item) { w.equipment.grant('a', item); w.equipment.equip('a', CRAFT_ITEMS[item].slot, item); }
  const perk = perkOf(w.equipment);
  const battle = createBattle({ rewards: w.rewards, perk, random, speciesOf: () => species, hpBonus: id => w.equipment.hpBonus(id), defenseBonus: id => w.equipment.defenseBonus(id) });
  return { ...w, perk, battle };
}
const dummy = () => ({ id: 1, type: 'slime', hp: 100000, maxHp: 100000, x: 50, y: 50, state: 'idle', spawnId: 's', slowUntil: 0 });
const hit = (battle, mob, amount = 100, now = 1000) => battle.damageMob(mob, { by: 'a', name: 'a', type: 'attack', seq: 1, amount, ranged: false, dx: 0, dy: 0, now });

test('공용 장비 고유 효과', () => {
  // 장화: 이동속도·회피 재사용
  const boots = fight('kkur-boots', 0);
  assert.equal(boots.perk('a', 'move'), 1.06);
  const dash = cut => { const m = createMobility({ battle: boots.battle }); return m.use({ id: 'a', species: 0, zone: 'village', x: 50, y: 50, dir: 'down' }, { now: 0, cooldownCut: cut }).cooldown; };
  assert.equal(dash(0) - dash(boots.perk('a', 'dashCut')), 400);
  // 반지: 15% 확률 독 피해(3번), 중독 면역 표시
  const ring = fight('spore-ring', 0), mob = dummy();
  hit(ring.battle, mob);
  const first = mob.hp;
  for (const now of [2000, 3000, 4000, 5000]) ring.battle.step(now);
  assert.equal(first - mob.hp, 60, '100 의 20% 를 3번');
  assert.equal(ring.perk('a', 'poisonImmune'), true);
  const unlucky = fight('spore-ring', 0, () => 0.2), other = dummy();
  hit(unlucky.battle, other); const hp = other.hp; unlucky.battle.step(3000);
  assert.equal(other.hp, hp, '15% 밖이면 독 없음');
  // 견갑: 최대 HP +12%, 피격 때 보호막
  const plain = fight(null, 0), armor = fight('golem-pauldron', 0);
  assert.equal(armor.battle.view('a', 0).maxHp, Math.round((plain.battle.view('a', 0).maxHp + 120) * 1.12));
  const me = { id: 'a', zone: 'field' };
  armor.battle.damagePlayer(me, 200, 1000);
  const after = armor.battle.view('a', 1100);
  assert.equal(after.shield, 1900);
  armor.battle.damagePlayer(me, 40, 1200);
  assert.equal(armor.battle.view('a', 1200).hp, after.hp, '보호막이 먼저 막는다');
  // 심장: 둔화 적 +12%, 한기 30% 감소, 치명타 +8%
  const heart = fight('giant-heart', 0), slow = dummy(), fast = dummy();
  slow.slowUntil = 9999; hit(heart.battle, slow); hit(heart.battle, fast);
  assert.equal(100000 - slow.hp, 112); assert.equal(100000 - fast.hp, 100);
  assert.equal(heart.equipment.critBonus('a'), 0.08);
  const cold = createCold(null, { resist: id => 1 - (heart.perk(id, 'chillCut') ?? 0) });
  cold.add('a', 1, 0);
  assert.ok(Math.abs(cold.chill('a') - 0.7) < 1e-9);
});

test('직업 무기 고유 효과', () => {
  const sword = fight('greatsword-frost', 0), bare = fight(null, 0);
  for (const w of [sword, bare]) w.battle.damagePlayer({ id: 'a', zone: 'field' }, 60, 1000);
  assert.ok(sword.battle.fury('a') >= Math.floor(bare.battle.fury('a') * 1.15), '투지 +20%');
  assert.equal(sword.perk('a', 'tauntMs'), 1000);
  const bow = fight('longbow-frost', 10);
  assert.equal(WINDSTEP.shots + bow.perk('a', 'arrows'), 4);
  assert.equal(bow.perk('a', 'critDmg'), 0.12);
  const staff = fight('ice-frost', 4);
  assert.equal(staff.perk('a', 'chargeRate'), 1.2); assert.equal(staff.perk('a', 'tierMpCut'), 0.5);
  const hammer = fight('mace-frost', 2), goblin = fight(null, 2);
  for (const w of [hammer, goblin]) for (let seq = 1; seq <= 40; seq++) w.battle.damageMob(dummy(), { by: 'a', name: 'a', type: 'attack', seq, amount: 1, dx: 0, dy: 0, now: 1000 });
  assert.equal(goblin.battle.frenzy('a', 1000), RAGE.frenzyMs);
  assert.equal(hammer.battle.frenzy('a', 1000), RAGE.frenzyMs + 1500);
  assert.ok(Math.abs(hammer.battle.power('a', 1000) - 1.1) < 1e-9);
  assert.equal(hammer.battle.power('a', 20000), 1, '광분이 끝나면 원래대로');
  const tome = fight('tome-frost', 11);
  assert.equal(tome.perk('a', 'reviveMs'), 1500); assert.equal(tome.perk('a', 'healBoost'), 1.15);
});

test('품질 확률과 주 스탯 보정', () => {
  assert.equal(rollQuality(0), 'master'); assert.equal(rollQuality(0.0499), 'master');
  assert.equal(rollQuality(0.05), 'fine'); assert.equal(rollQuality(0.2999), 'fine');
  assert.equal(rollQuality(0.3), 'normal'); assert.equal(rollQuality(0.999), 'normal');
  for (const id of IDS) {
    const item = CATALOG[id], key = item.main, base = statsOfItem(item)[key];
    assert.equal(statsOfItem(item, 0, 'fine')[key], base + Math.round(base * 0.1), id);
    assert.equal(statsOfItem(item, 0, 'master')[key], base + Math.round(base * 0.2), id);
    assert.ok(statsOfItem(item, 0, 'master')[key] > statsOfItem(item, 0, 'fine')[key], id);
  }
});

test('품질·각인은 DB 를 다시 열고 창고·거래·선물을 거쳐도 남는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'craft-')), file = join(dir, 'a.sqlite');
  try {
    let db = new DatabaseSync(file), w = world(db, 0.01);
    const maker = smith('a', 0, '대장장이왕'); w.fund('a');
    assert.equal(w.forge.craft({ player: maker, id: 'greatsword-frost' }).quality, 'master');
    w.state.roll = 0.1;
    assert.equal(w.forge.craft({ player: maker, id: 'kkur-boots' }).quality, 'fine');
    assert.equal(w.enhance.attempt({ player: maker, shop: 'blacksmith', slot: 'mainhand', level: 0 }).reason, 'empty');
    w.equipment.setPlus('a', 'greatsword-frost', 2);
    assert.equal(w.storage.deposit(maker, 'gear', 'greatsword-frost').ok, true);
    db.close(); db = new DatabaseSync(file); w = world(db);
    assert.equal(w.storage.stored('a').entries[0].engraving, '[대장장이왕님이 제작]');
    assert.equal(w.storage.withdraw(maker, 'gear', 'greatsword-frost').ok, true);
    // 선물 → 거래
    const friend = smith('b', 0, '받는이'), third = smith('c', 0, '셋째');
    for (const p of [maker, friend, third]) w.equipment.ensure(p.id);
    assert.equal(w.trade.gift(maker, friend, { kind: 'gear', id: 'greatsword-frost' }, 1).ok, true);
    assert.equal(w.trade.exchange(friend, { gold: 0, items: [{ kind: 'gear', id: 'greatsword-frost', qty: 1 }] }, third, { gold: 0, items: [] }).ok, true);
    assert.equal(w.equipment.mark('a', 'greatsword-frost'), null);
    assert.equal(w.equipment.mark('b', 'greatsword-frost'), null);
    db.close(); db = new DatabaseSync(file); w = world(db);
    assert.deepEqual({ ...w.equipment.mark('c', 'greatsword-frost') }, { quality: 'master', craftedBy: '대장장이왕' });
    assert.equal(w.equipment.plus('c', 'greatsword-frost'), 2);
    w.equipment.equip('c', 'mainhand', 'greatsword-frost');
    assert.equal(w.equipment.stats('c', 'greatsword-frost').attack, 43 + 9);
    assert.equal(w.equipment.attackBonus('c'), Math.round(52 * ENHANCE.rate[2]));
    assert.equal(w.equipment.mark('a', 'kkur-boots').quality, 'fine');
    assert.equal(w.equipment.stats('a', 'kkur-boots', 0).defense, 22);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('분해하면 재료 일부를 돌려받고 품질 기록은 지워진다', () => {
  const w = world(), p = smith('a'); w.fund('a');
  w.forge.craft({ player: p, id: 'golem-pauldron' });
  assert.equal(w.salvage.run({ player: p, mode: 'dismantle', ids: ['golem-pauldron'] }).reason, 'confirm');
  const metal = w.rewards.material('a', 'metal');
  const result = w.salvage.run({ player: p, mode: 'dismantle', ids: ['golem-pauldron'], confirm: true });
  assert.equal(result.ok, true);
  assert.equal(w.rewards.material('a', 'metal') - metal, Math.floor(35 * 0.4));
  assert.equal(w.equipment.mark('a', 'golem-pauldron'), null);
});

test('그림: 96px 아이콘 9종과 손 무기 5종', () => {
  const size = path => { const b = readFileSync(new URL(path, import.meta.url)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const id of IDS) assert.deepEqual(size((CRAFT_ITEMS[id].style === 'bard' ? './assets/elf-bard-v2.3/icons/' : './assets/crafted-v1/') + id + '.png'), [96, 96]);
  for (const id of WEAPONS) assert.ok(Math.max(...size((CRAFT_ITEMS[id].style === 'bard' ? './assets/elf-bard-v2.3/rig/' : './assets/crafted-v1/rig/') + id + '.png')) <= 45, id);
});
