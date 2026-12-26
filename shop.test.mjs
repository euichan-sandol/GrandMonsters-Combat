import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { kit } from './combat.mjs';
import { ITEMS, SHOPS, MONSTER, PLAYER, POTION_COOLDOWN_MS } from './balance.mjs';
import { moveInVillage } from './village-collision.mjs';
import { SPAWN } from './maps.mjs';

function setup() {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db);
  const battle = createBattle({ rewards, hpBonus: id => equipment.hpBonus(id) });
  return { db, rewards, equipment, battle, shop: createShop(db, { rewards, equipment, battle }) };
}
const at = (shopId, over = {}) => ({ id: 'a', species: 0, zone: 'village', x: SHOPS[shopId].x, y: SHOPS[shopId].y, ...over });
const gold = s => s.rewards.progress('a').gold;
const kill = (s, mob, now = 1000) => s.battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: 999, dx: 1, dy: 0, now });

test('처치하면 몬스터별 골드를 한 번만 받는다', () => {
  const s = setup();
  for (const mob of s.battle.mobs.slice(0, 2)) { kill(s, mob); kill(s, mob); }
  kill(s, s.battle.mobs[3]);
  const [a, b, , d] = s.battle.mobs;
  const total = [a, b, d].reduce((n, m) => n + MONSTER.types[m.type].gold, 0);
  assert.equal(gold(s), total);
  assert.equal(s.rewards.recordKill({ killId: s.battle.mobs[3].spawnId, characterId: 'a', name: 'A', x: 1, y: 1, gold: 100 }).awarded, false);
  assert.equal(gold(s), total);
});

test('골드 열이 없던 기존 저장 파일도 그대로 열린다', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE reward_progress (character_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0, shards INTEGER NOT NULL DEFAULT 0)');
  db.exec("INSERT INTO reward_progress VALUES ('a', 150, 3)");
  const p = createRewards(db).progress('a');
  assert.deepEqual([p.xp, p.shards, p.gold], [150, 3, 0]);
});

test('장비 구매: 골드를 내고 장착하면 효과가 생긴다', () => {
  const s = setup();
  s.rewards.addGold('a', 200);
  assert.deepEqual(s.shop.buy({ player: at('blacksmith'), shop: 'blacksmith', item: 'iron-sword' }), { ok: true, gold: 140 });
  assert.equal(s.equipment.equip('a', 'mainhand', 'iron-sword').ok, true);
  assert.equal(s.equipment.attackBonus('a'), ITEMS['iron-sword'].attack);
  assert.equal(s.shop.buy({ player: at('blacksmith'), shop: 'blacksmith', item: 'leather-armor' }).ok, true);
  assert.equal(s.equipment.equip('a', 'body', 'leather-armor').ok, true);
  assert.equal(s.battle.view('a', 0).maxHp, PLAYER.hp + ITEMS['leather-armor'].hp);
  assert.equal(s.shop.buy({ player: at('blacksmith'), shop: 'blacksmith', item: 'iron-sword' }).reason, 'owned');
  assert.equal(gold(s), 70);
});

test('골드가 모자라면 아무것도 바뀌지 않는다', () => {
  const s = setup();
  s.rewards.addGold('a', ITEMS['hp-potion-small'].price * 3 - 1);
  const r = s.shop.buy({ player: at('potion'), shop: 'potion', item: 'hp-potion-small', qty: 3 });
  assert.deepEqual([r.ok, r.reason, r.gold], [false, 'gold', 44]);
  assert.equal(s.shop.quantity('a', 'hp-potion-small'), 0);
});

test('잘못된 상점·품목·거리·수량·종족은 거절한다', () => {
  const s = setup();
  s.rewards.addGold('a', 10000);
  const buy = (over, player = at(over.shop ?? 'potion')) => s.shop.buy({ player, shop: 'potion', item: 'hp-potion-small', ...over }).reason;
  assert.equal(buy({ shop: 'bakery' }, at('potion')), 'shop');
  assert.equal(buy({ shop: '__proto__' }, at('potion')), 'shop');
  assert.equal(buy({ item: 'iron-sword' }), 'not-sold');
  assert.equal(buy({ shop: 'blacksmith', item: 'hp-potion-small' }), 'not-sold');
  assert.equal(buy({ item: 'greatsword' }), 'not-sold');
  assert.equal(buy({}, at('blacksmith')), 'far');
  assert.equal(buy({}, at('potion', { zone: 'field' })), 'far');
  for (const qty of [0, -1, 1.5, '2', 100, NaN, null]) assert.equal(buy({ qty }), 'quantity', String(qty));
  assert.equal(buy({ shop: 'blacksmith', item: 'leather-cap', qty: 2 }), 'quantity');
  for (const species of [10, 4]) assert.equal(buy({ shop: 'blacksmith', item: 'iron-sword' }, at('blacksmith', { species })), 'species');
  assert.equal(gold(s), 10000);
  assert.equal(buy({ qty: 99 }), undefined);
  assert.equal(buy({ qty: 1 }), 'stack');
});

test('엘프·스켈레톤도 방어구는 사서 입고 활·지팡이는 고정이다', () => {
  const s = setup();
  s.rewards.addGold('a', 100);
  assert.equal(s.shop.buy({ player: at('blacksmith', { species: 10 }), shop: 'blacksmith', item: 'leather-cap' }).ok, true);
  s.equipment.equip('a', 'head', 'leather-cap');
  const elf = kit(10, s.equipment, 'a'), slots = Object.fromEntries(elf.state().slots.map(x => [x.slot, x]));
  assert.equal(slots.mainhand.item.id, 'elf-bow');
  assert.equal(slots.head.item.id, 'leather-cap');
  assert.ok(!slots.head.fixed);
  assert.equal(elf.attackBonus(), 2);
  assert.ok(elf.items().some(i => i.id === 'leather-cap') && !elf.items().some(i => i.id === 'greatsword'));
});

test('포션은 체력을 회복하고 하나 줄어든다', () => {
  const s = setup();
  s.rewards.addGold('a', 100);
  s.shop.buy({ player: at('potion'), shop: 'potion', item: 'hp-potion-small', qty: 3 });
  const player = at('potion'), use = now => s.shop.use({ player, item: 'hp-potion-small', now });
  assert.equal(use(1000).reason, 'full');
  assert.equal(s.shop.quantity('a', 'hp-potion-small'), 3);
  s.battle.damagePlayer(player, 70, 1000);
  assert.deepEqual(use(2000), { ok: true, healed: 40 });
  assert.equal(s.battle.view('a', 2000).hp, 70);
  assert.equal(use(2000 + POTION_COOLDOWN_MS - 1).reason, 'cooldown');
  assert.deepEqual(use(2000 + POTION_COOLDOWN_MS), { ok: true, healed: 30 });   // 최대치를 넘지 않는다
  assert.equal(s.shop.quantity('a', 'hp-potion-small'), 1);
  assert.deepEqual(s.shop.potions('a').map(p => [p.id, p.quantity, p.usable]), [['hp-potion-small', 1, true]]);
});

test('없는 물약·쓰러진 상태에서는 사용할 수 없다', () => {
  const s = setup();
  const player = at('potion');
  assert.equal(s.shop.use({ player, item: 'hp-potion-large', now: 0 }).reason, 'none');
  assert.equal(s.shop.use({ player, item: 'iron-sword', now: 0 }).reason, 'item');
  s.rewards.addGold('a', 35);
  s.shop.buy({ player, shop: 'potion', item: 'hp-potion-large' });
  s.battle.damagePlayer(player, 999, 1000);
  assert.equal(s.shop.use({ player, item: 'hp-potion-large', now: 1010 }).reason, 'down');
  assert.equal(s.shop.quantity('a', 'hp-potion-large'), 1);
});

test('마을 입장 지점에서 두 상인에게 걸어갈 수 있다', () => {
  for (const shop of Object.values(SHOPS)) {
    let x = SPAWN.x, y = SPAWN.y;
    for (let i = 0; i < 600; i++) {
      const dx = Math.max(-0.3, Math.min(0.3, shop.x - x)), dy = Math.max(-0.3, Math.min(0.3, shop.y - y));
      ({ x, y } = moveInVillage(x, y, dx, dy));
    }
    assert.ok(Math.hypot((x - shop.x) * 4.8, (y - shop.y) * 2.7) < 5, `${shop.name} ${x},${y}`);
  }
});

test('되팔기: 절반 값, 가진 만큼만, 장착 중이면 거절', () => {
  const s = setup(), smith = at('blacksmith'), seller = at('potion');
  s.rewards.addGold('a', 200);
  s.shop.buy({ player: seller, shop: 'potion', item: 'hp-potion-small', qty: 2 });
  assert.equal(s.shop.sell({ player: seller, shop: 'potion', item: 'hp-potion-small' }).gold, 200 - 30 + 7);
  assert.equal(s.shop.quantity('a', 'hp-potion-small'), 1);
  assert.equal(s.shop.sell({ player: seller, shop: 'potion', item: 'hp-potion-small', qty: 2 }).reason, 'none');
  s.shop.buy({ player: smith, shop: 'blacksmith', item: 'leather-cap' });
  s.equipment.equip('a', 'head', 'leather-cap');
  assert.equal(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'leather-cap' }).reason, 'equipped');
  s.equipment.unequip('a', 'head');
  const before = gold(s);
  assert.equal(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'leather-cap' }).gold, before + 15);
  assert.equal(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'leather-cap' }).reason, 'none');
  assert.equal(s.shop.sell({ player: at('potion', { zone: 'field' }), shop: 'potion', item: 'hp-potion-small' }).reason, 'far');
});

test('물약 10개 묶음: 골드 10배 차감·수량 +10, 골드 부족이면 아무것도 안 바뀐다', () => {
  const s = setup(), price = ITEMS['hp-potion-small'].price, order = { player: at('potion'), shop: 'potion', item: 'hp-potion-small', qty: 10 };
  s.rewards.addGold('a', price * 10 + price * 9);
  assert.equal(s.shop.buy(order).ok, true);
  assert.deepEqual([gold(s), s.shop.quantity('a', 'hp-potion-small')], [price * 9, 10]);
  assert.equal(s.shop.buy(order).reason, 'gold');
  assert.deepEqual([gold(s), s.shop.quantity('a', 'hp-potion-small')], [price * 9, 10]);
});

test('물약은 99개를 넘겨 살 수 없고, 거절되면 골드도 그대로다', () => {
  const s = setup(), order = qty => ({ player: at('potion'), shop: 'potion', item: 'mp-potion-small', qty });
  s.rewards.addGold('a', 100000);
  assert.equal(s.shop.buy(order(90)).ok, true);
  const before = gold(s);
  assert.equal(s.shop.buy(order(10)).reason, 'stack');
  assert.equal(s.shop.buy(order(100)).reason, 'quantity');
  for (const qty of [0, -10, 2.5, '10']) assert.equal(s.shop.buy(order(qty)).reason, 'quantity');
  assert.deepEqual([gold(s), s.shop.quantity('a', 'mp-potion-small')], [before, 90]);
  assert.equal(s.shop.buy(order(9)).ok, true);
  assert.equal(s.shop.quantity('a', 'mp-potion-small'), 99);
});
