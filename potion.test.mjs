// 상급 물약: 최대 체력의 50%(버프 반영), 초과 금지, 1칸 겹침, HP 물약 쿨타임 공유
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createStorage } from './storage.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { ITEMS, SHOPS, FOODS, POTION_COOLDOWN_MS, POTION_MAX } from './balance.mjs';
import { INN_PLACES } from './maps.mjs';

test('상급 물약: 100G, 겹쳐 1칸, 최대 체력(꿀 우유 반영)의 50% 회복, 초과 없음, 쿨타임 공유', () => {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const battle = createBattle({ rewards, speciesOf: () => 0, hpBonus: () => 900 });
  const shop = createShop(db, { rewards, equipment, battle, bagFull: (p, i) => storage.full(p, i) });
  const me = { id: 'a', species: 0, zone: 'village', x: SHOPS.potion.x, y: SHOPS.potion.y };
  const inn = { ...me, zone: 'inn', x: INN_PLACES.rest.x, y: INN_PLACES.rest.y };
  const item = ITEMS['hp-potion-percent'];
  assert.deepEqual([item.name, item.price, item.healPct, item.description], ['상급 물약', 100, 0.5, '최대 체력의 50%를 회복한다.']);
  assert.ok(SHOPS.potion.items.includes('hp-potion-percent'));
  rewards.addGold('a', 1000);
  const slots = () => storage.bag(me).entries.filter(e => e.id === 'hp-potion-percent').length;
  assert.equal(shop.buy({ player: me, shop: 'potion', item: 'hp-potion-percent', qty: 3 }).ok, true);
  assert.equal(shop.buy({ player: me, shop: 'potion', item: 'hp-potion-percent', qty: 1 }).ok, true);
  assert.equal(shop.buy({ player: me, shop: 'potion', item: 'hp-potion-small', qty: 1 }).ok, true);
  assert.equal(slots(), 1); assert.equal(rewards.progress('a').gold, 1000 - 100 * 4 - 15);
  assert.equal(POTION_MAX, 99);

  let now = 100000;
  const max = () => battle.view('a', now).maxHp, hp = () => battle.view('a', now).hp;
  const base = max();
  assert.equal(shop.buy({ player: inn, shop: 'inn', item: 'food-milk', qty: 1 }).ok, true);
  assert.equal(shop.use({ player: me, item: 'food-milk', now }).ok, true);
  assert.ok(max() > base, '꿀 우유로 최대 체력이 늘었다');
  const fresh = createBattle({ rewards, speciesOf: () => 0, hpBonus: () => 900 });
  const shop2 = createShop(db, { rewards, equipment, battle: fresh });
  fresh.damagePlayer(me, fresh.view('a', now).maxHp - 10, now);
  const before = fresh.view('a', now);
  assert.equal(before.maxHp, max(), '우유 버프가 저장돼 있다');
  const used = shop2.use({ player: me, item: 'hp-potion-percent', now });
  assert.equal(used.healed, Math.min(before.maxHp - before.hp, Math.floor(before.maxHp * 0.5)));
  assert.equal(used.healed, Math.floor(before.maxHp * 0.5));
  // 같은 HP 물약 쿨타임
  assert.equal(shop2.use({ player: me, item: 'hp-potion-small', now: now + POTION_COOLDOWN_MS - 1 }).reason, 'cooldown');
  assert.equal(shop2.use({ player: me, item: 'hp-potion-percent', now: now + POTION_COOLDOWN_MS }).ok, true);
  const full = fresh.view('a', now);
  assert.ok(full.hp <= full.maxHp);
  assert.equal(shop2.use({ player: me, item: 'hp-potion-percent', now: now + POTION_COOLDOWN_MS * 3 }).reason, 'full');
});
