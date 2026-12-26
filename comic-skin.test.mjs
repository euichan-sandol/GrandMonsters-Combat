// 외형상점 코믹 스킨: 구매(골드·교환권), 중복 방지, 무기 그림만 덮어쓰기, 방패 미착용 시 숨김
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { COSMETIC_SKINS, SKIN_TICKET } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createComicSkins, COMIC_GRIPS } from './weapon-skins.mjs';
import { createGmCommands } from './gm-commands.mjs';
import { drawRig } from './skin-rig.mjs';

const read = name => readFileSync(new URL(name, import.meta.url));
function setup() {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db);
  db.prepare('INSERT INTO reward_progress (character_id,gold) VALUES (?,?)').run('a', COSMETIC_SKINS.price + 5);
  return { db, rewards, comics: createComicSkins(db, { rewards }) };
}

test('8종(무기 4·방패 4), 개당 400,000G, 그림과 손잡이 점이 있다', () => {
  assert.equal(COSMETIC_SKINS.price, 400000);
  const all = Object.entries(COSMETIC_SKINS.items).filter(([, c]) => !c.drop);   // 천공 무기는 sky.test.mjs
  assert.deepEqual([all.filter(([, c]) => c.slot === 'weapon').length, all.filter(([, c]) => c.slot === 'shield').length], [4, 4]);
  for (const [id] of all) {
    const rig = read('./assets/skins-v1/' + id + '_rig.png'), [gx, gy] = COMIC_GRIPS[id];
    assert.ok(gx < rig.readUInt32BE(16) && gy < rig.readUInt32BE(20), id);
    assert.equal(read('./assets/skins-v1/' + id + '.png').readUInt32BE(16), 64);
  }
});

test('골드 구매·교환권 구매·중복 방지, 실패하면 아무것도 빠지지 않는다', () => {
  const { rewards, comics } = setup();
  const gold = () => rewards.progress('a').gold;
  assert.equal(comics.buy('a', 'skin_wpn_leek', 'ticket').reason, 'ticket');
  assert.equal(comics.buy('a', 'skin_wpn_leek', 'free').reason, 'invalid');
  assert.equal(comics.buy('a', 'nope', 'gold').reason, 'invalid');
  assert.equal(comics.set('a', 'skin_wpn_leek').reason, 'owner');
  assert.equal(gold(), COSMETIC_SKINS.price + 5);
  assert.equal(comics.buy('a', 'skin_wpn_leek', 'gold').ok, true);
  assert.equal(gold(), 5);
  assert.equal(comics.buy('a', 'skin_shd_toast', 'gold').reason, 'gold');
  rewards.addMaterial('a', SKIN_TICKET.id, 2);
  assert.equal(comics.buy('a', 'skin_wpn_leek', 'ticket').reason, 'owned');
  assert.equal(comics.tickets('a'), 2);
  assert.equal(comics.buy('a', 'skin_shd_toast', 'ticket').ok, true);
  assert.equal(comics.tickets('a'), 1);
});

test('장착·교체·해제가 저장되고, 무기와 방패는 따로다', () => {
  const { db, rewards, comics } = setup();
  rewards.addMaterial('a', SKIN_TICKET.id, 3);
  for (const id of ['skin_wpn_leek', 'skin_wpn_pan', 'skin_shd_toast']) comics.buy('a', id, 'ticket');
  for (const id of ['skin_wpn_leek', 'skin_shd_toast', 'skin_wpn_pan']) comics.set('a', id);
  const again = createComicSkins(db, { rewards });
  assert.deepEqual(again.active('a'), { weaponSkin: 'skin_wpn_pan', shieldSkin: 'skin_shd_toast' });
  again.set('a', 'skin_wpn_leek', false);   // 끼지 않은 것을 벗어도 그대로
  assert.equal(again.active('a').weaponSkin, 'skin_wpn_pan');
  again.set('a', 'skin_wpn_pan', false);
  assert.deepEqual(again.active('a'), { shieldSkin: 'skin_shd_toast' });
});

test('GM give skin_ticket 은 GM 만 쓸 수 있고 수량을 확인한다', () => {
  const given = [], players = [{ id: 'g', name: '운영', zone: 'village' }, { id: 'a', name: '하늘', zone: 'village' }];
  const gm = createGmCommands({ gm: { isAdmin: id => id === 'g' }, players: () => players, ticket: (p, q) => { given.push([p.id, q]); return q; }, notify: () => {}, record: () => {} });
  assert.equal(gm.run(players[1], 'give', 'skin_ticket 1', 0).ok, false);
  gm.run(players[0], 'give', 'skin_ticket 3 하늘', 0);
  gm.run(players[0], 'give', 'skin_ticket', 0);
  gm.run(players[0], 'give', 'skin_ticket 1000', 0);
  gm.run(players[0], 'give', 'gold 5', 0);
  assert.deepEqual(given, [['a', 3], ['g', 1]]);
});

const rig = JSON.parse(read('./assets/human-v2.3-gemini/human_rig_v2.3.json'));
function draw(options, loadout = { mainHand: 'weapon_shortsword', offHand: 'offhand_knight_shield' }) {
  const items = Object.fromEntries(['offhand_knight_shield', 'weapon_shortsword', 'weapon_greatsword', 'slash_1', 'slash_2'].map(n => [n, { id: n, width: 20, height: 8 }]));
  const calls = [], turns = [];
  const ctx = new Proxy({}, { get: (_, k) => k === 'drawImage' ? (...a) => calls.push(a[0].id ?? 'body') : k === 'rotate' ? a => turns.push(a) : () => {}, set: () => true });
  drawRig(ctx, { rig: structuredClone({ ...rig, equipment: { ...rig.equipment, shield_wood: { grip: [7, 8] } } }), body: {}, items: { ...items, shield_wood: { id: 'shield_wood', width: 20, height: 20 } } },
    { dir: 'down', flip: false, state: 'idle', elapsed: 0, externalShot: true, loadout, ...options });
  return { calls, turns };
}
const comic = { weapon: { img: { id: 'leek', width: 40, height: 17 }, grip: [6, 12] }, shield: { img: { id: 'toast', width: 25, height: 26 }, grip: [12, 13] } };
const shielded = { mainHand: 'weapon_shortsword', offHand: 'shield_wood' };

test('무기·방패 그림만 바뀌고 그리는 순서와 각도는 그대로다', () => {
  for (const dir of ['down', 'right', 'up']) for (const state of ['idle', 'attack']) {
    const plain = draw({ dir, state, elapsed: 90 }, shielded), worn = draw({ dir, state, elapsed: 90, comic }, shielded);
    assert.deepEqual(worn.calls, plain.calls.map(id => ({ weapon_shortsword: 'leek', shield_wood: 'toast' })[id] ?? id), dir + state);
    assert.deepEqual(worn.turns, plain.turns);
  }
});

test('방패를 끼지 않았거나 대검이면 방패 스킨은 나오지 않는다', () => {
  for (const loadout of [{ mainHand: 'weapon_shortsword' }, { mainHand: 'weapon_greatsword', offHand: 'shield_wood' }])
    assert.ok(!draw({ comic }, loadout).calls.includes('toast'));
});
