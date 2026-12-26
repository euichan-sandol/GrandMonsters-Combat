import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { MP, SPECIES, SHOPS, ITEMS } from './balance.mjs';

const setup = (species = 0) => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), equipment = createEquipment(db);
  const battle = createBattle({ rewards, speciesOf: () => species, mpBonus: id => equipment.mpBonus(id) });
  return { rewards, equipment, battle, shop: createShop(db, { rewards, equipment, battle }) };
};

test('직업마다 MP 최대치와 Q·E 소모량이 있고, 처음에는 가득 차 있다', () => {
  for (const s of Object.values(SPECIES)) {
    const m = MP[s.species], { battle } = setup(s.species);
    assert.ok(m.skill > 0 && m.skill2 > 0 && m.max >= m.skill + m.skill2);
    assert.deepEqual([battle.view('a', 0).mp, battle.view('a', 0).maxMp], [m.max, m.max]);
  }
});

test('물리 직업은 Q 4번·E 3번, 마법사는 Q 6번, 힐러는 Q 4번, 둘 다 E 4번 쓰면 바닥난다(레벨 1)', () => {
  for (const s of Object.values(SPECIES)) {
    const m = MP[s.species];
    assert.equal(Math.floor(m.max / m.skill), s.species === 4 ? 6 : 4);
    assert.equal(Math.floor(m.max / m.skill2), m.basic ? 4 : 3);
  }
});

const run = (battle, zone, from, to) => { for (let t = from; t <= to; t += 100) battle.regen('a', zone, t); };

test('마을 밖: 전투 중에는 안 차고, 3.5초 쉬면 초당 2% 만 찬다', () => {
  const { battle } = setup(4);
  battle.spendMp('a', 135, 0);
  battle.engage('a', 0);
  run(battle, 'field', 0, 3400);
  assert.equal(battle.view('a', 3400).mp, 0);
  run(battle, 'field', 3500, 13500);
  assert.ok(battle.view('a', 13500).mp >= 26 && battle.view('a', 13500).mp <= 28);
  battle.engage('a', 13500);
  const before = battle.view('a', 13500).mp;
  run(battle, 'boss', 13600, 16000);
  assert.equal(battle.view('a', 16000).mp, before);
});

test('마을: 전투 직후에도 HP·MP 가 초당 10% 찬다', () => {
  const { battle } = setup(4);
  battle.damagePlayer({ id: 'a', zone: 'village' }, 50, 0);
  battle.spendMp('a', 135, 0);
  const hp = battle.view('a', 0).hp, max = battle.view('a', 0).maxHp;
  run(battle, 'village', 0, 5000);
  assert.ok(Math.abs(battle.view('a', 5000).mp - 67) <= 1);
  assert.ok(Math.abs(battle.view('a', 5000).hp - Math.min(max, hp + max * 0.5)) <= 1);
});

test('소모량은 레벨에 따른 최대치와 같은 비율로 는다', () => {
  const { battle, rewards } = setup(4);
  assert.deepEqual([battle.skillCost('a', 'skill'), battle.skillCost('a', 'skill2')], [20, 29]);
  rewards.progress = () => ({ level: 5 });
  assert.deepEqual([battle.skillCost('a', 'skill'), battle.skillCost('a', 'skill2'), battle.maxMp('a')], [25, 37, 171]);
});

test('MP 물약은 상점에서 사서 MP 를 채우고, HP 물약과 재사용 대기가 따로다', () => {
  const { battle, rewards, shop } = setup();
  const player = { id: 'a', species: 0, zone: 'village', x: SHOPS.potion.x, y: SHOPS.potion.y };
  rewards.addGold('a', 1000);
  assert.equal(shop.buy({ player, shop: 'potion', item: 'mp-potion-small', qty: 2 }).ok, true);
  assert.equal(shop.buy({ player, shop: 'potion', item: 'hp-potion-small' }).ok, true);
  assert.equal(rewards.progress('a').gold, 1000 - ITEMS['mp-potion-small'].price * 2 - ITEMS['hp-potion-small'].price);
  assert.deepEqual(shop.potions('a').map(p => p.kind).sort(), ['hp', 'mp']);
  assert.equal(shop.use({ player, item: 'mp-potion-small', now: 0 }).reason, 'mpfull');
  battle.spendMp('a', 60, 0);
  assert.deepEqual(shop.use({ player, item: 'mp-potion-small', now: 0 }), { ok: true, mana: 33 });    // 70 의 47%
  assert.equal(shop.use({ player, item: 'mp-potion-small', now: 2400 }).reason, 'cooldown');
  assert.equal(shop.use({ player, item: 'hp-potion-small', now: 500 }).reason, 'full');
  assert.equal(shop.quantity('a', 'mp-potion-small'), 1);
});

test('마법사·수녀 평타는 1·2타 2, 3타 3 을 쓰고, 물리 직업은 0 이다', () => {
  for (const s of Object.values(SPECIES)) {
    const { battle } = setup(s.species), max = MP[s.species].max, caster = s.species === 4 || s.species === 11;
    assert.equal(battle.spendBasic('a', false, 0), true);
    assert.equal(battle.view('a', 0).mp, max - (caster ? 2 : 0));
    assert.equal(battle.spendBasic('a', true, 0), true);
    assert.equal(battle.view('a', 0).mp, max - (caster ? 5 : 0));
  }
});

test('MP 가 0 이면 마법 평타는 MP 를 안 쓰고 약한 탄이 된다(물리 직업은 그대로)', () => {
  const caster = setup(4).battle, melee = setup(0).battle;
  caster.spendMp('a', 135, 0); melee.spendMp('a', 70, 0);
  assert.equal(caster.spendBasic('a', false, 0), false);
  assert.equal(caster.view('a', 0).mp, 0);
  assert.equal(melee.spendBasic('a', true, 0), true);
  assert.ok(MP.weak >= 0.6 && MP.weak <= 0.7);
});

test('마법사·수녀 완화: 최대 MP 상향·Q·E 소모 25~30% 인하, 평타가 맞으면 순 +2 / +3', () => {
  const before = { 4: { max: 100, perLevel: 7, skill: 27, skill2: 40 }, 11: { max: 100, perLevel: 6, skill: 38, skill2: 40 } };
  for (const [species, old] of Object.entries(before)) {
    const { battle, rewards } = setup(Number(species));
    for (const level of [1, 11]) {
      rewards.progress = () => ({ level });
      const scale = (old.max + (level - 1) * old.perLevel) / old.max;
      assert.ok(battle.maxMp('a') >= (old.max + (level - 1) * old.perLevel) * 1.3, '최대 MP 30% 이상 상향');
      for (const slot of ['skill', 'skill2']) {
        const cut = 1 - battle.skillCost('a', slot) / Math.round(old[slot] * scale);
        assert.ok(cut >= 0.245 && cut <= 0.305, species + ' ' + slot + ' Lv' + level + ' ' + cut);
      }
    }
    const mob = { id: 1, zone: 'field', hp: 1000, maxHp: 1000, x: 0, y: 0 }, other = { ...mob, id: 2 };
    const hit = (target, seq, finisher) => battle.damageMob(target, { by: 'a', name: 'a', type: 'attack', seq, amount: 1, finisher, dx: 1, dy: 0, now: 0 });
    battle.spendMp('a', 50, 0);
    const mp = () => battle.view('a', 0).mp, start = mp();
    for (const [seq, finisher, net] of [[1, false, 2], [2, true, 3]]) {
      const from = mp();
      battle.spendBasic('a', finisher, 0);
      hit(mob, seq, finisher); hit(other, seq, finisher);   // 한 번에 여럿 맞혀도 한 번만
      assert.equal(mp() - from, net);
    }
    assert.equal(mp() - start, 5);
    const from = mp(); battle.spendBasic('a', false, 0);
    assert.equal(from - mp(), 2, '빗나가면 소모만 된다');
  }
  const melee = setup(0).battle;
  melee.spendMp('a', 30, 0);
  melee.damageMob({ id: 3, zone: 'field', hp: 100, maxHp: 100, x: 0, y: 0 }, { by: 'a', name: 'a', type: 'attack', seq: 9, amount: 1, dx: 1, dy: 0, now: 0 });
  assert.equal(melee.view('a', 0).mp, 42, '물리 직업은 평타가 맞으면 +2');
});

test('전사·고블린은 평타가 맞으면 MP 가 차고, 쉬면 초당 4% 찬다', () => {
  for (const species of [0, 2]) {
    assert.deepEqual(MP[species].onHit, [2, 4]);
    const { battle } = setup(species);
    battle.spendMp('a', 70, 0);
    battle.engage('a', 0);
    run(battle, 'field', 0, 3400);
    assert.equal(battle.view('a', 3400).mp, 0);
    run(battle, 'field', 3500, 13500);
    assert.ok(Math.abs(battle.view('a', 13500).mp - 28) <= 1);
  }
});
