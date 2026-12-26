// 스킨 교환권: 외형상점의 모든 갈래(스킨·탈것·장식·발자국·무기/방패)를 교환권으로 바꾼다
import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createMounts } from './mounts.mjs';
import { createWear } from './wear.mjs';
import { createCosmetics } from './skins.mjs';
import { createComicSkins } from './weapon-skins.mjs';
import { SKIN_TICKET, ticketCostOf, COSMETICS, MOUNTS, COSMETIC_SKINS } from './balance.mjs';

function setup() {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db);
  const shops = { mounts: createMounts(db, { rewards }), wears: createWear(db, { rewards }), cosmetics: createCosmetics(db, { rewards, price: 100000 }), comics: createComicSkins(db, { rewards }) };
  return { rewards, ...shops, tickets: () => rewards.material('a', SKIN_TICKET.id), give: n => rewards.addMaterial('a', SKIN_TICKET.id, n) };
}
const cases = [
  ['입는 스킨', s => pay => s.cosmetics.buy('a', 0, 'warrior_cat_pajama', pay), s => s.cosmetics.owns('a', 'warrior_cat_pajama')],
  ['탈것', s => pay => s.mounts.buy('a', 'mount_cat', pay), s => s.mounts.owns('a', 'mount_cat')],
  ['등 뒤(날개)', s => pay => s.wears.buy('a', 'wing_ice_flame', pay), s => s.wears.owns('a', 'wing_ice_flame')],
  ['머리 장식', s => pay => s.wears.buy('a', 'crown_coral', pay), s => s.wears.owns('a', 'crown_coral')],
  ['발자국', s => pay => s.wears.buy('a', 'trail_paw', pay), s => s.wears.owns('a', 'trail_paw')],
  ['무기 스킨', s => pay => s.comics.buy('a', 'skin_wpn_leek', pay), s => s.comics.owns('a', 'skin_wpn_leek')],
];
for (const [name, buyer, owned] of cases) test('교환권 교환: ' + name, () => {
  const s = setup(), buy = buyer(s);
  assert.equal(buy('ticket').reason, 'ticket');
  assert.equal(owned(s), false);
  s.give(3); s.rewards.addGold('a', 1000000);
  assert.equal(buy('cash').reason, 'invalid');
  assert.ok(buy('ticket').ok);
  assert.equal(owned(s), true);
  assert.equal(s.tickets(), 2);
  assert.equal(s.rewards.progress('a').gold, 1000000, '골드는 그대로');
  assert.equal(buy('ticket').reason, 'owned');
  assert.equal(buy('gold').reason, 'owned');
  assert.equal(s.tickets(), 2, '중복 교환은 아무것도 빠지지 않는다');
});

test('골드 구매는 교환권을 쓰지 않고, 다른 직업 스킨은 교환권으로도 못 산다', () => {
  const s = setup();
  s.give(2); s.rewards.addGold('a', MOUNTS.mount_slime.price);
  assert.ok(s.mounts.buy('a', 'mount_slime').ok);
  assert.equal(s.tickets(), 2);
  assert.equal(s.cosmetics.buy('a', 0, 'archer_cat_pajama', 'ticket').reason, 'species');
  assert.equal(s.tickets(), 2);
});

test('모든 품목의 교환권 값이 정해져 있다', () => {
  for (const item of [...Object.values(MOUNTS), ...Object.values(COSMETICS.items), ...Object.values(COSMETIC_SKINS.items)]) assert.equal(ticketCostOf(item), 1);
});
