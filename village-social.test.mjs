// GM 보고서 07: 서클 상자·주간 목표·파티 유예·우편·제작 의뢰·외형 상점·소환석·분수대
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createStorage } from './storage.mjs';
import { createTrade } from './trade.mjs';
import { createParcels } from './parcel.mjs';
import { createCircle, weekKey } from './circle.mjs';
import { createMail } from './mail.mjs';
import { createCraftOrders, orderCost } from './craft-order.mjs';
import { createVillage } from './village.mjs';
import { createParty } from './party.mjs';
import { createCosmetics, createSkinLoader, atlasWidth, COSMETIC_SKINS } from './skins.mjs';
import { PLACES } from './maps.mjs';
import { CAT_PAJAMA_PRICE, MAIL_FEE, WISH, SUMMON_STONE } from './balance.mjs';

const DAY = 86400000, T = Date.parse('2026-12-25T05:00:00Z');   // 금요일 14:00 KST

function setup(random = () => 0) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE characters (id TEXT PRIMARY KEY, name TEXT, species INTEGER)');
  db.exec('CREATE TABLE potions (character_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const trade = createTrade(db, { rewards, equipment, storage }), parcels = createParcels(db, { rewards, equipment, storage, trade });
  const circle = createCircle(db, { parcels }), mail = createMail(db, { rewards, parcels });
  const orders = createCraftOrders(db, { rewards, equipment, parcels, mail, random });
  const flags = [], village = createVillage(db, { rewards, parcels, random, dex: { flag: (id, name) => flags.push(id + ':' + name) } });
  const who = (id, name, species = 0) => { db.prepare('INSERT INTO characters VALUES (?,?,?)').run(id, name, species); equipment.ensure(id); return { id, name, species }; };
  const stock = (id, item, qty) => db.prepare('INSERT INTO potions VALUES (?,?,?)').run(id, item, qty);
  const potions = (id, item) => db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?').get(id, item)?.qty ?? 0;
  return { db, rewards, equipment, circle, mail, orders, village, flags, who, stock, potions, a: who('a', '치즈'), b: who('b', '민트', 10) };
}

test('공용 상자는 24칸이고 넣고 꺼낸 기록은 최근 20건만 남는다', () => {
  const s = setup();
  s.stock('a', 'hp-potion-small', 40);
  for (let i = 0; i < 24; i++) assert.equal(s.circle.deposit(s.a, { kind: 'potion', id: 'hp-potion-small', qty: 1 }, T + i).ok, true);
  assert.equal(s.circle.deposit(s.a, { kind: 'potion', id: 'hp-potion-small', qty: 1 }, T).reason, 'full');
  assert.equal(s.potions('a', 'hp-potion-small'), 16, '거절되면 빠지지 않는다');
  const slot = s.circle.view(s.b, T).items[0].slot;
  assert.equal(s.circle.withdraw(s.b, slot, T).ok, true);
  assert.equal(s.circle.withdraw(s.a, slot, T).reason, 'gone', '두 번 꺼낼 수 없다');
  assert.equal(s.potions('b', 'hp-potion-small'), 1);
  assert.equal(s.circle.view(s.b, T).logs.length, 20);
});

test('서클 주간 보스 20회면 공격력 +5%, 한국 시간 월요일 0시에 초기화된다', () => {
  const s = setup();
  for (let i = 0; i < 19; i++) s.circle.bossKill(T);
  assert.equal(s.circle.attack(T), 0);
  s.circle.bossKill(T);
  assert.equal(s.circle.attack(T), 0.05);
  const sunday = Date.parse('2026-12-27T14:59:59Z'), monday = Date.parse('2026-12-27T15:00:00Z');
  assert.equal(s.circle.attack(sunday), 0.05);
  assert.equal(s.circle.attack(monday), 0);
  assert.deepEqual([weekKey(sunday), weekKey(monday)], ['2026-12-21', '2026-12-28']);
});

test('파티는 저장되고, 끊기면 3분 자리비움 뒤에 빠진다', () => {
  const db = new DatabaseSync(':memory:'), party = createParty({ db, now: T });
  party.invite('a', 'b', T); assert.equal(party.accept('b', T).ok, true);
  party.disconnect('b', T);
  assert.equal(party.isAway('b'), true);
  party.sweep(T + 179999);
  assert.deepEqual(party.members('a'), ['a', 'b']);
  party.back('b'); party.sweep(T + 600000);
  assert.deepEqual(party.members('a'), ['a', 'b'], '돌아오면 남는다');
  const again = createParty({ db, now: T });
  assert.deepEqual(again.members('b'), ['a', 'b'], '서버를 다시 켜도 남는다');
  again.back('a'); again.sweep(T + 180000);
  assert.deepEqual(again.members('a'), []);
  assert.deepEqual(createParty({ db }).members('a'), []);
});

test('우편은 500G, 없는 닉네임·골드 부족은 거절, 받으면 한 번만 들어온다', () => {
  const s = setup(), item = { kind: 'potion', id: 'hp-potion-small', qty: 3 };
  s.stock('a', 'hp-potion-small', 5);
  assert.equal(s.mail.send(s.a, { to: '없는사람', item }, T).reason, 'noname');
  assert.equal(s.mail.send(s.a, { to: '치즈', item }, T).reason, 'self');
  assert.equal(s.mail.send(s.a, { to: '민트', item }, T).reason, 'gold');
  s.rewards.addGold('a', MAIL_FEE * 2);
  assert.equal(s.mail.send(s.a, { to: '민트', item: { ...item, qty: 9 } }, T).reason, 'quantity');
  assert.equal(s.rewards.progress('a').gold, 1000, '거절되면 수수료도 돌려놓는다');
  assert.equal(s.mail.send(s.a, { to: '민트', item }, T).ok, true);
  assert.deepEqual([s.rewards.progress('a').gold, s.potions('a', 'hp-potion-small')], [500, 2]);
  const got = s.mail.view(s.b, T).items[0];
  assert.equal(s.mail.claim(s.a, got.id, T).reason, 'gone');
  assert.equal(s.mail.claim(s.b, got.id, T).ok, true);
  assert.equal(s.mail.claim(s.b, got.id, T).reason, 'gone');
  assert.equal(s.potions('b', 'hp-potion-small'), 3);
});

test('7일 안에 안 받은 우편은 보낸 사람에게 반송된다', () => {
  const s = setup();
  s.stock('a', 'hp-potion-small', 1); s.rewards.addGold('a', MAIL_FEE);
  s.mail.send(s.a, { to: '민트', item: { kind: 'potion', id: 'hp-potion-small', qty: 1 } }, T);
  assert.equal(s.mail.view(s.b, T + 7 * DAY - 1).items.length, 1);
  assert.equal(s.mail.view(s.b, T + 7 * DAY).items.length, 0);
  const back = s.mail.view(s.a, T + 30 * DAY).items;
  assert.equal(back.length, 1);
  assert.match(back[0].note, /반송/);
});

const ITEM = 'greatsword-frost';
function escrowed(s, fee = 700) {
  for (const part of orderCost(ITEM, fee)) part.kind === 'gold' ? s.rewards.addGold('a', part.qty) : s.rewards.addMaterial('a', part.kind, part.qty);
  assert.equal(s.orders.post(s.a, { item: ITEM, fee }).ok, true);
  return s.orders.view(s.a, T).orders[0].id;
}

test('제작 의뢰: 완성하면 제작자 각인이 찍혀 우편으로 가고 수고비가 지급된다', () => {
  const s = setup();
  assert.equal(s.orders.post(s.a, { item: ITEM, fee: 0 }).ok, false, '재료가 없으면 거절');
  const id = escrowed(s);
  assert.equal(s.rewards.progress('a').gold, 0);
  assert.equal(s.orders.accept(s.a, id, T).reason, 'self');
  assert.equal(s.orders.accept(s.b, id, T).ok, true);
  assert.equal(s.orders.cancel(s.a, id, T).reason, 'taken');
  assert.equal(s.orders.complete(s.b, id, T + 1000).ok, true);
  assert.equal(s.orders.complete(s.b, id, T + 1000).reason, 'gone');
  assert.equal(s.rewards.progress('b').gold, 700);
  const mail = s.mail.view(s.a, T).items[0];
  assert.equal(mail.parts[0].mark.craftedBy, '민트');
  assert.equal(s.mail.claim(s.a, mail.id, T).ok, true);
  assert.equal(s.equipment.mark('a', ITEM).craftedBy, '민트');
});

test('수락 후 24시간 미완료면 만료되고 재료·수고비가 우편으로 돌아온다', () => {
  const s = setup(), id = escrowed(s);
  s.orders.accept(s.b, id, T);
  assert.equal(s.orders.sweep(T + DAY - 1), 0);
  assert.equal(s.orders.sweep(T + DAY), 1);
  assert.equal(s.orders.complete(s.b, id, T + DAY).reason, 'gone');
  const mail = s.mail.view(s.a, T + DAY).items[0];
  assert.equal(s.mail.claim(s.a, mail.id, T + DAY).ok, true);
  for (const part of orderCost(ITEM, 700)) assert.equal(part.kind === 'gold' ? s.rewards.progress('a').gold : s.rewards.material('a', part.kind), part.qty, part.name);
});

test('외형 상점: 100,000G, 부족·중복·타 직업 거부, 산 것만 입고 저장된다', () => {
  const s = setup(), cosmetics = createCosmetics(s.db, { rewards: s.rewards, price: CAT_PAJAMA_PRICE }), id = 'warrior_cat_pajama';
  assert.equal(CAT_PAJAMA_PRICE, 100000);
  assert.equal(Object.keys(COSMETIC_SKINS).length, 14);   // 고양이 잠옷 7 + CQB 7
  s.rewards.addGold('a', CAT_PAJAMA_PRICE - 1);
  assert.equal(cosmetics.buy('a', 0, id).reason, 'gold');
  s.rewards.addGold('a', 1);
  assert.equal(cosmetics.buy('a', 0, 'archer_cat_pajama').reason, 'species');
  assert.equal(cosmetics.set('a', 0, id).reason, 'owner');
  assert.equal(cosmetics.buy('a', 0, id).ok, true);
  assert.equal(s.rewards.progress('a').gold, 0);
  assert.equal(cosmetics.buy('a', 0, id).reason, 'owned');
  assert.equal(cosmetics.set('a', 0, id).ok, true);
  const again = createCosmetics(s.db, { rewards: s.rewards, price: CAT_PAJAMA_PRICE });
  assert.equal(again.active('a', 0), id);
  assert.equal(again.shop('a', 0).find(e => e.id === id).owned, true);
});

test('스킨 파일: 7종 + 용 변신 시트, idle 은 0·1열이고 변신하면 용 잠옷, 못 받으면 기본 몸통', async () => {
  const size = path => { const png = readFileSync(new URL('./assets' + path, import.meta.url)); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
  for (const skin of Object.values(COSMETIC_SKINS)) for (const path of [skin.body, ...Object.values(skin.forms ?? {})]) assert.deepEqual(size(path), [atlasWidth(skin), 240], path);
  const rig = JSON.parse(readFileSync(new URL('assets/human-v2.3-gemini/human_rig_v2.3.json', import.meta.url), 'utf8'));
  assert.equal(rig.pivot.y, 46);
  const asked = [], get = createSkinLoader(src => { asked.push(src); return Promise.resolve({ width: 672, height: 240, src }); });
  assert.equal(get('dragon_cat_pajama', 'dragon_kin'), null);
  assert.equal(get('dragon_cat_pajama', 'dragon_kin_dragon'), null);
  await new Promise(ok => setImmediate(ok));
  assert.match(get('dragon_cat_pajama', 'dragon_kin').src, /body_48x48/);
  assert.match(get('dragon_cat_pajama', 'dragon_kin_dragon').src, /dragon_48x48/);
  assert.equal(get('warrior_cat_pajama', 'dragon_kin_dragon'), null);
  assert.equal(asked.length, 2);
});

test('보스 소환석: 마정석 150 + 3,000G, 쓰러진 보스만 즉시 다시 부른다', () => {
  const s = setup();
  assert.equal(s.village.craftStone(s.a).reason, 'shards');
  s.rewards.grant({ characterId: 'a', xp: 0, gold: 0, shards: SUMMON_STONE.shards });
  assert.equal(s.village.craftStone(s.a).reason, 'gold');
  assert.equal(s.rewards.progress('a').shards, SUMMON_STONE.shards, '거절되면 마정석도 남는다');
  s.rewards.addGold('a', SUMMON_STONE.gold);
  assert.equal(s.village.craftStone(s.a).ok, true);
  let until = T + 60000, resets = 0;
  const boss = { respawnAt: () => until, reset: () => { resets++; until = 0; } };
  assert.equal(s.village.summon(s.a, null, T).reason, 'room');
  assert.equal(s.village.summon(s.a, boss, T).ok, true);
  assert.deepEqual([resets, s.village.stones('a')], [1, 0]);
  assert.equal(s.village.summon(s.a, boss, T).reason, 'alive');
  until = T + 60000;
  assert.equal(s.village.summon(s.a, boss, T).reason, 'none');
});

test('분수대: 500G, 1시간 버프 4종 중 하나, 누적 랭킹과 칭호', () => {
  let roll = 0;
  const s = setup(() => roll);
  assert.equal(s.village.wish(s.a, T).reason, 'gold');
  s.rewards.addGold('a', WISH.titleAt); s.rewards.addGold('b', WISH.gold);
  Object.keys(WISH.buffs).forEach((kind, i) => {
    roll = i / 4;
    assert.equal(s.village.wish(s.a, T).kind, kind);
    assert.ok(s.village.bonus('a', kind, T) > 0);
    assert.equal(s.village.bonus('a', kind, T + WISH.ms), 0);
  });
  assert.equal(s.flags.length, 0);
  for (let i = 4; i < 10; i++) s.village.wish(s.a, T);
  assert.deepEqual(s.flags.slice(0, 1), ['a:patron']);
  s.village.wish(s.b, T);
  assert.deepEqual(s.village.view(s.a, T).ranking.map(r => [r.name, r.total]), [['치즈', 5000], ['민트', 500]]);
});

test('서버: 상점 거리·구매·장착, 우편·소원·파티 자리비움이 화면 상태로 전달된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'soc-')), port = 19437;
  const server = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'g.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const url = 'http://127.0.0.1:' + port;
  const call = async (path, body) => (await fetch(url + path, { method: 'POST', body: JSON.stringify(body) })).json().catch(() => null);
  const sql = fn => { const db = new DatabaseSync(join(dir, 'g.db')); db.exec('PRAGMA busy_timeout=3000'); try { return fn(db); } finally { db.close(); } };
  try {
    await new Promise(ok => setTimeout(ok, 900));
    const a = await call('/join', { nickname: '치즈', species: 0 }), b = await call('/join', { nickname: '민트', species: 10 });
    const act = (token, op, data) => call('/village', { id: token, op, data });
    assert.equal((await act(a.token, 'chest')).reason, 'far');
    assert.equal((await act(a.token, 'skin-buy', { skin: 'warrior_cat_pajama' })).reason, 'gold');
    assert.equal((await act(a.token, 'nope')).reason, 'invalid');
    assert.equal((await act(a.token, 'skin-__proto__')).reason, 'invalid');
    sql(db => db.prepare('INSERT INTO reward_progress (character_id,gold) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET gold=excluded.gold').run(a.self, 200000));
    const bought = await act(a.token, 'skin-buy', { skin: 'warrior_cat_pajama' });
    assert.deepEqual([bought.ok, bought.view.gold], [true, 100000]);
    assert.equal((await act(a.token, 'skin-equip', { skin: 'warrior_cat_pajama' })).ok, true);
    const look = async token => call('/move', { id: token, dx: 0, dy: 0 });
    let state = await look(b.token);
    assert.equal(state.players.find(p => p.name === '치즈').gear.cosmetic, 'warrior_cat_pajama');
    assert.deepEqual([state.social.mail, state.social.circle.need, state.social.stones], [0, 20, 0]);
    // 분수대 앞으로 옮겨 다시 접속
    await call('/leave', { id: a.token });
    sql(db => db.prepare('UPDATE characters SET x=?,y=? WHERE token=?').run(PLACES.wish.x, PLACES.wish.y, a.token));
    await call('/join', { id: a.token });
    const wished = await act(a.token, 'wish-pray');
    assert.equal(wished.ok, true);
    assert.ok((await look(a.token)).social.buff.min >= 59);
    // 파티: 나가면 자리비움으로 남는다
    assert.equal((await call('/party', { id: a.token, action: 'invite', target: b.self })).ok, true);
    assert.equal((await call('/party', { id: b.token, action: 'accept' })).ok, true);
    await call('/leave', { id: b.token });
    state = await look(a.token);
    assert.deepEqual(state.party.members.map(m => [m.name, Boolean(m.away)]), [['치즈', false], ['민트', true]]);
    await call('/join', { id: b.token });
    assert.equal((await look(a.token)).party.members.some(m => m.away), false);
    for (const path of ['/social-ui.mjs', '/map/circle_chest_0.png', '/map/wish_fountain_1.png', '/map/vanity_sign.png', COSMETIC_SKINS.dragon_cat_pajama.forms.dragon_kin_dragon])
      assert.equal((await fetch(url + path)).status, 200, path);
  } finally {
    server.kill();
    await new Promise(ok => server.once('exit', ok));
    rmSync(dir, { recursive: true, force: true });
  }
});
