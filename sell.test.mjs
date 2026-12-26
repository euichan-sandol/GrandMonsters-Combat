import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createSalvage, worth } from './salvage.mjs';
import { createAffix } from './affix.mjs';
import { CATALOG } from './equipment.mjs';
import { ITEMS, SHOPS, MATERIAL_SELL, sellPrice } from './balance.mjs';
import { INN_PLACES } from './maps.mjs';

const at = (shopId, over = {}) => ({ id: 'a', species: 0, zone: 'village', x: SHOPS[shopId].x, y: SHOPS[shopId].y, ...over });
function setup(path = join(mkdtempSync(join(tmpdir(), 'sell-')), 'g.sqlite')) {
  const db = new DatabaseSync(path);
  const rewards = createRewards(db), equipment = createEquipment(db);
  const battle = createBattle({ rewards });
  const affix = createAffix(db, { equipment, random: () => 0 });
  equipment.ensure('a');
  return { path, db, rewards, equipment, affix, shop: createShop(db, { rewards, equipment, battle }), salvage: createSalvage({ rewards, equipment }) };
}
const gold = s => s.rewards.progress('a').gold;
// 서버를 껐다 켠 것처럼 저장 파일을 다시 열어 확인한다
const reopen = s => { s.db.close(); return setup(s.path); };

test('판매: 일반·강화 장비와 물약은 골드가 늘고 가방에서 빠지며 다시 열어도 같다', () => {
  let s = setup();
  s.equipment.grant('a', 'leather-cap'); s.equipment.grant('a', 'sword-t2'); s.equipment.setPlus('a', 'sword-t2', 4);
  s.rewards.addGold('a', 100);
  assert.equal(s.shop.buy({ player: at('potion'), shop: 'potion', item: 'hp-potion-small', qty: 2 }).ok, true);
  let before = gold(s);
  assert.equal(s.shop.sell({ player: at('blacksmith'), shop: 'blacksmith', item: 'leather-cap' }).gold, before + sellPrice(ITEMS['leather-cap']));
  before = gold(s);
  assert.equal(s.shop.sell({ player: at('blacksmith'), shop: 'blacksmith', item: 'sword-t2' }).reason, 'confirm');
  assert.equal(s.shop.sell({ player: at('blacksmith'), shop: 'blacksmith', item: 'sword-t2', confirm: true }).gold, before + sellPrice(ITEMS['sword-t2']));
  before = gold(s);
  assert.equal(s.shop.sell({ player: at('potion'), shop: 'potion', item: 'hp-potion-small' }).gold, before + sellPrice(ITEMS['hp-potion-small']));
  const total = gold(s);
  s = reopen(s);
  assert.equal(gold(s), total);
  assert.equal(s.equipment.owns('a', 'leather-cap') || s.equipment.owns('a', 'sword-t2'), false);
  assert.equal(s.equipment.plus('a', 'sword-t2'), 0);
  assert.equal(s.shop.quantity('a', 'hp-potion-small'), 1);
});

test('판매: 랜덤 옵션 장비와 보스 장비는 팔기·분해 탭에서 팔린다', () => {
  let s = setup();
  const random = s.affix.roll('a', { species: 0, tier: 2, zone: 'snow', chance: 1 });
  assert.ok(random);
  s.equipment.grant('a', 'frost-heart-ring');
  // 상점 진열품이 아니라 구매 탭에서는 팔 수 없다
  for (const item of [random.item, 'frost-heart-ring']) assert.equal(s.shop.sell({ player: at('blacksmith'), shop: 'blacksmith', item }).reason, 'not-sold');
  const ids = [random.item, 'frost-heart-ring'], price = ids.reduce((sum, id) => sum + worth(CATALOG[id]).gold, 0);
  assert.equal(s.salvage.run({ player: at('blacksmith'), mode: 'sell', ids }).reason, 'confirm');
  const sold = s.salvage.run({ player: at('blacksmith'), mode: 'sell', ids, confirm: true });
  assert.deepEqual([sold.ok, sold.gold], [true, price]);
  assert.ok(price > 0);
  s = reopen(s);
  assert.equal(gold(s), price);
  for (const id of ids) assert.equal(s.equipment.owns('a', id), false);
});

test('판매 거절: 까닭을 돌려주고 화면에는 까닭마다 안내 문구가 있다', () => {
  const s = setup(), player = at('blacksmith');
  s.equipment.grant('a', 'leather-cap'); s.equipment.equip('a', 'head', 'leather-cap');
  const reasons = [
    s.shop.sell({ player, shop: 'blacksmith', item: 'leather-cap' }),
    s.shop.sell({ player, shop: 'blacksmith', item: 'leather-boots' }),
    s.shop.sell({ player, shop: 'blacksmith', item: 'leather-boots', qty: 0 }),
    s.shop.sell({ player, shop: 'blacksmith', item: 'no-such-item' }),
    s.shop.sell({ player, shop: 'church', item: 'hp-potion-small' }),
    s.shop.sell({ player: at('blacksmith', { zone: 'field' }), shop: 'blacksmith', item: 'leather-cap' }),
  ].map(r => r.reason);
  assert.deepEqual(reasons, ['equipped', 'none', 'quantity', 'not-sold', 'shop', 'far']);
  const html = readFileSync('play/index.html', 'utf8'), table = html.match(/const SHOP_FAIL=\{.*\}/)[0];
  for (const reason of [...reasons, 'confirm', 'error', 'down', 'invalid']) assert.match(table, new RegExp("['{,]" + reason + "'?:"), reason);
  assert.equal(gold(s), 0);
});

test('판매 도중 저장에 실패하면 장비도 골드도 그대로고 error 를 돌려준다', t => {
  const s = setup(), player = at('blacksmith');
  s.equipment.grant('a', 'leather-cap'); s.equipment.grant('a', 'leather-boots');
  t.mock.method(console, 'error', () => {});
  t.mock.method(s.rewards, 'addGold', () => { throw new Error('disk'); });
  t.mock.method(s.rewards, 'grant', () => { throw new Error('disk'); });
  assert.equal(s.shop.sell({ player, shop: 'blacksmith', item: 'leather-cap' }).reason, 'error');
  assert.equal(s.salvage.run({ player, mode: 'sell', ids: ['leather-boots'] }).reason, 'error');
  assert.deepEqual([s.equipment.owns('a', 'leather-cap'), s.equipment.owns('a', 'leather-boots'), gold(s)], [true, true, 0]);
});

test('판매: 음식은 여관주인에게, 재료는 대장장이에게 팔고 다시 열어도 같다', () => {
  let s = setup();
  const inn = { id: 'a', species: 0, zone: INN_PLACES.rest.zone, x: INN_PLACES.rest.x, y: INN_PLACES.rest.y };
  s.rewards.addGold('a', 80); s.rewards.addMaterial('a', 'metal', 3); s.rewards.addMaterial('a', 'ice', 2);
  assert.equal(s.shop.buy({ player: inn, shop: 'inn', item: 'food-meat' }).ok, true);
  assert.equal(s.shop.sell({ player: at('potion'), shop: 'inn', item: 'food-meat' }).reason, 'far');
  assert.equal(s.shop.sell({ player: inn, shop: 'inn', item: 'food-meat' }).gold, sellPrice(ITEMS['food-meat']));
  assert.equal(s.shop.sell({ player: inn, shop: 'inn', item: 'food-meat' }).reason, 'none');
  const smith = at('blacksmith');
  let before = gold(s);
  assert.equal(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'metal' }).gold, before + MATERIAL_SELL.metal);
  before = gold(s);
  assert.deepEqual(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'ice', qty: 2 }).materials, { metal: 2, ice: 0, sunshard: 0, seal: 0, abyssshard: 0, abysstablet: 0, sky_feather: 0 });
  assert.equal(gold(s), before + MATERIAL_SELL.ice * 2);
  for (const [qty, reason] of [[3, 'none'], [0, 'quantity'], [-1, 'quantity'], [1.5, 'quantity']]) assert.equal(s.shop.sell({ player: smith, shop: 'blacksmith', item: 'metal', qty }).reason, reason);
  assert.equal(s.shop.sell({ player: at('potion'), shop: 'potion', item: 'metal' }).reason, 'not-sold');
  const total = gold(s);
  s = reopen(s);
  assert.deepEqual([gold(s), s.rewards.material('a', 'metal'), s.rewards.material('a', 'ice'), s.shop.quantity('a', 'food-meat')], [total, 2, 0, 0]);
});
