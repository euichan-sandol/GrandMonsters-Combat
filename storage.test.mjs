import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment, CATALOG, STARTER_ITEMS } from './equipment.mjs';
import { createStorage, SHARD } from './storage.mjs';
import { createShop } from './shop.mjs';
import { createVariants } from './variants.mjs';
import { createSalvage } from './salvage.mjs';
import { backupNow } from './backup.mjs';
import { ITEMS, BOSS_LOOT, BAG_SIZE, STORAGE_SIZE, SHOPS } from './balance.mjs';
import { passGate, near, canStand, PLACES, INN, INN_PLACES, ZONES } from './maps.mjs';

const GEAR = Object.keys(CATALOG).filter(id => !STARTER_ITEMS.includes(id));
function setup(path = ':memory:') {
  const db = new DatabaseSync(path);
  const rewards = createRewards(db), equipment = createEquipment(db), variants = createVariants(db), storage = createStorage(db, { rewards, equipment });
  const shop = createShop(db, { rewards, equipment, bagFull: (p, item) => storage.full(p, item) });
  const salvage = createSalvage({ rewards, equipment });
  return { db, rewards, equipment, variants, storage, shop, salvage };
}
const hero = { id: 'h1', species: 0, zone: 'village' };
const shards = (rewards, n, id = hero.id) => rewards.grant({ characterId: id, xp: 0, gold: 0, shards: n });
const addPotion = (db, id, item, qty) => db.prepare('INSERT INTO potions VALUES (?,?,?)').run(id, item, qty);
const potionId = Object.keys(ITEMS).find(id => ITEMS[id].heal);
const fill = (equipment, storage, count, id = hero.id) => { for (const item of GEAR) { if (storage.bag({ ...hero, id }).used >= count) break; equipment.grant(id, item); } };

test('가방 24칸: 장착 장비는 빼고, 재료·물약은 종류마다 1칸, 장비는 하나마다 1칸', () => {
  const { db, rewards, equipment, storage } = setup();
  assert.equal(BAG_SIZE, 24);
  equipment.defaultLoadout(hero.id);   // 연습 검+방패 장착, 대검 하나가 남는다
  assert.equal(storage.bag(hero).used, 1);
  shards(rewards, 500); addPotion(db, hero.id, potionId, 7);
  assert.equal(storage.bag(hero).used, 3);
  equipment.grant(hero.id, 'sword-t2'); equipment.setPlus(hero.id, 'sword-t2', 3);
  assert.equal(storage.bag(hero).used, 4);
  equipment.equip(hero.id, 'mainhand', 'sword-t2');   // 장착하면 칸이 비고 벗은 검이 들어온다
  assert.equal(storage.bag(hero).used, 4);
});

test('장비·마정석·물약 입출고: +N 과 변형 무기를 보존하고 장착 중은 거절', () => {
  const { db, rewards, equipment, variants, storage, salvage, shop } = setup();
  equipment.defaultLoadout(hero.id);
  equipment.grant(hero.id, 'sword-t2'); equipment.setPlus(hero.id, 'sword-t2', 4);
  variants.grant(hero.id, 'abyss');
  shards(rewards, 120); addPotion(db, hero.id, potionId, 5);
  assert.deepEqual(storage.deposit(hero, 'gear', 'training-weapon'), { ok: false, reason: 'equipped' });
  assert.equal(storage.deposit(hero, 'variant', 'abyss').reason, 'equipped');
  variants.setOn(hero.id, 0, false);
  for (const [kind, id] of [['gear', 'sword-t2'], ['variant', 'abyss'], ['shard', SHARD], ['potion', potionId]])
    assert.equal(storage.deposit(hero, kind, id).ok, true, kind);
  assert.equal(rewards.progress(hero.id).shards, 0);
  assert.equal(storage.stored(hero.id).used, 4);
  assert.match(storage.stored(hero.id).entries[0].name, /\+4$/);
  // 같은 것을 두 번 옮겨도 늘지 않는다
  assert.equal(storage.deposit(hero, 'gear', 'sword-t2').reason, 'none');
  assert.equal(storage.deposit(hero, 'shard', SHARD).reason, 'none');
  // 맡긴 것은 여전히 '가진 것'이다: 다시 지급·판매·분해되지 않고 +4 도 그대로
  assert.equal(equipment.owns(hero.id, 'sword-t2'), true);
  assert.equal(variants.grant(hero.id, 'abyss'), false);
  const smith = { ...hero, x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
  assert.equal(salvage.run({ player: smith, mode: 'sell', ids: ['sword-t2'], confirm: true }).ok, false);
  const seller = Object.entries(SHOPS).find(([, s]) => s.items.includes('sword-t2'));
  assert.equal(shop.sell({ player: { ...hero, x: seller[1].x, y: seller[1].y }, shop: seller[0], item: 'sword-t2', confirm: true }).ok, false);
  assert.equal(equipment.plus(hero.id, 'sword-t2'), 4);
  for (const [kind, id] of [['gear', 'sword-t2'], ['variant', 'abyss'], ['shard', SHARD], ['potion', potionId]]) {
    assert.equal(storage.withdraw(hero, kind, id).ok, true, kind);
    assert.equal(storage.withdraw(hero, kind, id).reason, 'none');
  }
  assert.equal(equipment.plus(hero.id, 'sword-t2'), 4);
  assert.equal(variants.owns(hero.id, 'abyss'), true);
  assert.equal(rewards.progress(hero.id).shards, 120);
  assert.equal(db.prepare('SELECT qty FROM potions').get().qty, 5);
  assert.equal(storage.stored(hero.id).used, 0);
});

test('맡긴 시범 장비는 서버를 다시 켜도 새로 지급되지 않는다', () => {
  const { db, equipment, storage } = setup();
  equipment.defaultLoadout(hero.id);
  assert.equal(storage.deposit(hero, 'gear', 'greatsword').ok, true);
  const again = createEquipment(db);
  again.ensure(hero.id);
  assert.equal(again.items(hero.id).some(i => i.id === 'greatsword'), false);
});

test('가방이 가득 차면 새 장비는 창고로, 창고도 가득하면 버리지 않고 가방에 둔다', () => {
  const { rewards, equipment, storage } = setup();
  equipment.defaultLoadout(hero.id);
  fill(equipment, storage, BAG_SIZE);
  assert.equal(storage.bag(hero).used, BAG_SIZE);
  const boss = Object.keys(BOSS_LOOT).find(id => !equipment.owns(hero.id, id));
  assert.ok(boss);
  equipment.grant(hero.id, boss);
  assert.equal(storage.overflow(hero, 'gear', boss), true);
  assert.equal(storage.bag(hero).used, BAG_SIZE);
  assert.equal(storage.stored(hero.id).entries[0].id, boss);
  assert.equal(storage.full(hero, 'sword-t2'), true);
  assert.equal(storage.withdraw(hero, 'gear', boss).reason, 'bag');
  assert.equal(storage.overflow(hero, 'variant', 'abyss'), false);   // 없는 것은 옮기지 않는다
  // 창고를 가득 채운 뒤
  const db2 = setup();
  db2.equipment.defaultLoadout(hero.id);
  for (let i = 0; i < STORAGE_SIZE; i++) db2.db.prepare("INSERT INTO inn_storage VALUES ('h1','potion',?,1)").run('x' + i);
  fill(db2.equipment, db2.storage, BAG_SIZE + 1);
  const extra = db2.equipment.items(hero.id).at(-1).id;
  assert.equal(db2.storage.overflow(hero, 'gear', extra), false);
  assert.equal(db2.equipment.items(hero.id).some(i => i.id === extra), true);
  void rewards;
});

test('예전 캐릭터: 24칸 초과분은 낮은 장비부터 창고로, 한 번만', () => {
  const { equipment, storage } = setup();
  equipment.defaultLoadout(hero.id);
  for (const id of GEAR.slice(0, 30)) equipment.grant(hero.id, id);
  const before = equipment.items(hero.id).length, moved = storage.migrate(hero);
  assert.ok(moved > 0);
  assert.equal(storage.bag(hero).used, BAG_SIZE);
  assert.equal(equipment.items(hero.id).length + storage.stored(hero.id).used, before);
  assert.equal(storage.migrate(hero), 0);
});

test('가방이 가득 차면 상점에서 새 칸이 필요한 것은 살 수 없다(골드도 그대로)', () => {
  const { rewards, equipment, storage, shop } = setup();
  equipment.defaultLoadout(hero.id);
  fill(equipment, storage, BAG_SIZE);
  rewards.addGold(hero.id, 99999);
  const [id, s] = Object.entries(SHOPS).find(([, v]) => v.items.includes(potionId));
  const result = shop.buy({ player: { ...hero, x: s.x, y: s.y }, shop: id, item: potionId });
  assert.deepEqual([result.ok, result.reason, result.gold], [false, 'bag', 99999]);
});

test('마을 ↔ 여관 문은 양방향이고, 안쪽 시설에 걸어갈 수 있다', () => {
  const p = { zone: 'village', x: 390 / 4.8, y: 252 / 2.7 };
  assert.deepEqual(passGate(p, 0, -1), { zone: 'inn' });
  assert.equal(p.zone, 'inn');
  assert.equal(passGate(p, 0, -1), null);   // 들어오자마자 다시 나가지 않는다
  p.y = 258 / 2.7;
  assert.deepEqual(passGate(p, 0, 1), { zone: 'village' });
  assert.equal(passGate(p, 0, 1), null);
  assert.equal(near(p, PLACES.inn), true);
  assert.ok(ZONES.inn);
  for (const at of [INN.entry, ...Object.values(INN_PLACES)]) assert.equal(canStand('inn', at.x, at.y), true);
});

test('백업 사본에서 복원해도 창고가 그대로다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-inn-'));
  try {
    const first = setup(join(dir, 'save.sqlite'));
    first.db.exec('CREATE TABLE characters (id TEXT)'); first.db.exec("INSERT INTO characters VALUES ('h1')");
    first.equipment.defaultLoadout(hero.id);
    first.equipment.grant(hero.id, 'sword-t3'); first.equipment.setPlus(hero.id, 'sword-t3', 5);
    assert.equal(first.storage.deposit(hero, 'gear', 'sword-t3').ok, true);
    const name = backupNow(first.db, join(dir, 'backups'));
    first.db.close();
    const restored = setup(join(dir, 'backups', name));
    assert.equal(restored.storage.stored(hero.id).entries[0].name, CATALOG['sword-t3'].name + ' +5');
    assert.equal(restored.storage.withdraw(hero, 'gear', 'sword-t3').ok, true);
    assert.equal(restored.equipment.plus(hero.id, 'sword-t3'), 5);
    restored.db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('서버: 여관에 들어가 쉬고, 상자 앞에서만 입출고하며, 안에서는 공격하지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-inns-')), port = 18797, base = 'http://127.0.0.1:' + port, path = join(dir, 'save.sqlite');
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: path, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(base); break; } catch { await sleep(50); } }
    let state = await (await post('/join', { nickname: 'Sleeper', species: 0 })).json();
    const id = state.token, self = () => state.players.find(p => p.id === state.self);
    const move = async (dx, dy) => { await sleep(100); state = await (await post('/move', { id, dx, dy })).json(); };
    assert.equal((await post('/storage', { id, action: 'list' })).status, 400);
    assert.equal((await post('/door', { id })).status, 400);   // 문에서 멀다
    // 저장된 위치를 문 앞으로 옮겨 다시 접속
    await post('/leave', { id });
    const db = new DatabaseSync(path);
    db.prepare("UPDATE characters SET x=?,y=?,zone='village' WHERE token=?").run(PLACES.inn.x, PLACES.inn.y, id);
    db.close();
    state = await (await post('/join', { id })).json();
    assert.equal((await post('/door', { id })).status, 200);
    await move(0, 0);
    assert.equal(state.zone, 'inn');
    assert.equal((await post('/attack', { id })).status, 409);
    for (const url of ['/door', '/rest']) assert.equal((await post(url, { id })).status, 400);
    for (let i = 0; i < 40 && self().x * 4.8 > 130; i++) await move(-1, 0);
    for (let i = 0; i < 40 && self().y * 2.7 > 190; i++) await move(0, -1);
    const list = await (await post('/storage', { id, action: 'list' })).json();
    assert.equal(list.ok, true);
    assert.deepEqual([list.bag.max, list.storage.max], [24, 32]);
    // 같은 물건을 동시에 두 번 맡겨도 하나만 옮겨진다
    const both = await Promise.all([1, 2].map(() => post('/storage', { id, action: 'deposit', kind: 'gear', item: 'greatsword' })));
    assert.deepEqual(both.map(r => r.status).sort(), [200, 400]);
    const after = await (await post('/storage', { id, action: 'list' })).json();
    assert.deepEqual(after.storage.entries.map(e => [e.id, e.qty]), [['greatsword', 1]]);
    assert.equal((await post('/storage', { id, action: 'withdraw', kind: 'gear', item: 'greatsword' })).status, 200);
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});
