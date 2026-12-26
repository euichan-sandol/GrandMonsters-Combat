// 여관주인 NPC, 음식 구매·스택·해제·버프, 귀환 마법진 진행률·취소
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createStorage } from './storage.mjs';
import { createShop } from './shop.mjs';
import { createBattle } from './battle.mjs';
import { createRecall, ARRIVE_MS } from './recall.mjs';
import { recallStage, particleCount } from './play/recall-fx.mjs';
import { FOODS, FOOD_SHOP, FOOD_BUFF_MS, RECALL, PROGRESSION } from './balance.mjs';
import { INN_PLACES, ZONES } from './maps.mjs';

const NOW = 1_000_000;
function setup() {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const battle = createBattle({ rewards, speciesOf: () => 0 });
  const sick = new Set();
  const shop = createShop(db, { rewards, equipment, battle, bagFull: (p, i) => storage.full(p, i), ailments: { has: id => sick.has(id), cure: id => sick.delete(id) } });
  const me = { id: 'h', species: 0, zone: 'inn', x: INN_PLACES.rest.x, y: INN_PLACES.rest.y };
  rewards.addGold(me.id, 2000);
  const buy = (item, qty = 1) => shop.buy({ player: me, shop: 'inn', item, qty });
  const eat = (item, now = NOW) => shop.use({ player: me, item, now });
  return { rewards, storage, battle, shop, sick, me, buy, eat };
}

test('여관주인 에셋: 48x48 네 컷과 서버 경로, 방석 고양이는 없다', () => {
  const dir = 'assets/shop-npcs-derpy-v2.3-gemini/';
  const info = JSON.parse(readFileSync(dir + 'innkeeper_v2.3.json', 'utf8'));
  assert.deepEqual([info.cell, info.pivot, info.frameMs], [48, [24, 46], 600]);
  for (const name of [...info.idle, info.ladle, info.smile]) {
    const png = readFileSync(dir + name);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [48, 48], name);
    assert.ok(readFileSync('server.mjs', 'utf8').includes("'" + name.replace('.png', '') + "'"), name);
  }
  assert.ok(!ZONES.inn.objects.some(o => o.sprite === 'inn_cat'));
});

test('음식: 여관주인 앞에서만 사고, 종류별 1칸으로 겹친다', () => {
  const { me, buy, shop, storage, rewards } = setup();
  assert.deepEqual(FOOD_SHOP.items.map(id => FOODS[id].price), [40, 120, 80, 80, 50]);   // 상점 음식만(생선 꼬치는 모닥불에서 굽는다)
  assert.equal(shop.buy({ player: { ...me, zone: 'village' }, shop: 'inn', item: 'food-tea' }).reason, 'far');
  assert.equal(shop.buy({ player: { ...me, x: 10 }, shop: 'inn', item: 'food-tea' }).reason, 'far');
  assert.equal(shop.buy({ player: me, shop: 'inn', item: 'hp-potion-small' }).reason, 'not-sold');
  const before = storage.bag(me).used;
  assert.equal(buy('food-tea').ok, true);
  assert.equal(buy('food-tea', 2).ok, true);
  assert.equal(shop.quantity(me.id, 'food-tea'), 3);
  assert.equal(storage.bag(me).used, before + 1);
  buy('food-meat');
  assert.equal(storage.bag(me).used, before + 2);
  assert.equal(rewards.progress(me.id).gold, 2000 - 40 * 3 - 80);
  assert.equal(shop.potions(me.id).find(p => p.id === 'food-tea').kind, 'food');
});

test('해독 차와 스튜: 풀 것이 있을 때만 쓰인다', () => {
  const { me, buy, eat, shop, sick, rewards, battle } = setup();
  buy('food-tea'); buy('food-stew');
  assert.equal(eat('food-tea').reason, 'healthy');
  assert.equal(shop.quantity(me.id, 'food-tea'), 1);
  sick.add(me.id);
  assert.equal(eat('food-tea').cured, 'status');
  assert.equal(sick.size, 0);
  assert.equal(eat('food-stew').reason, 'notweak');
  rewards.penalize(me.id, NOW);
  assert.ok(battle.weakLeft(me.id, NOW + 1000) > 0);
  assert.equal(eat('food-stew', NOW + 1000).cured, 'weak');
  assert.equal(battle.weakLeft(me.id, NOW + 1001), 0);
});

test('버프 음식: 1종만 유지하고, 10분 뒤와 사망 때 사라진다', () => {
  const { me, buy, eat, battle } = setup();
  buy('food-meat'); buy('food-milk');
  const base = battle.view(me.id, NOW).maxHp;
  assert.equal(eat('food-meat').buff, 'food-meat');
  assert.ok(Math.abs(battle.power(me.id, NOW) - 1.08) < 1e-9);
  assert.equal(battle.view(me.id, NOW).maxHp, base);
  assert.equal(eat('food-milk').replaced, 'food-meat');
  assert.equal(battle.power(me.id, NOW), 1);
  assert.equal(battle.view(me.id, NOW).maxHp, Math.round(base * 1.1));
  assert.equal(battle.food(me.id, NOW).left, FOOD_BUFF_MS);
  assert.equal(battle.food(me.id, NOW + FOOD_BUFF_MS), null);
  assert.equal(battle.view(me.id, NOW + FOOD_BUFF_MS).maxHp, base);
  battle.view(me.id, NOW);
  buy('food-meat'); eat('food-meat');
  battle.damagePlayer(me, 1e9, NOW + 10);
  assert.equal(battle.isDown(me.id), true);
  assert.equal(battle.food(me.id, NOW + 11), null);
});

test('귀환 마법진: 진행률 3단계와 저사양 입자 수', () => {
  assert.deepEqual([0.2, 0.6, 0.9].map(p => recallStage(p).stage), ['ring', 'gather', 'pillar']);
  assert.ok(recallStage(0.2).ring > 0 && recallStage(0.2).inner === 0);
  assert.ok(recallStage(0.75).inner < recallStage(0.45).inner);
  assert.ok(recallStage(0.75).rise > recallStage(0.45).rise);
  assert.equal(recallStage(0.79).pillar, 0);
  assert.ok(recallStage(0.9).pillar > 0 && recallStage(1).fade < 1);
  assert.equal(recallStage(1.5).ring, 1);
  assert.ok(particleCount(true) < particleCount(false));
});

test('귀환: 남에게 보이는 시전·도착 값, 이동·피격 취소 때는 사라진다', () => {
  const recall = createRecall(), hero = () => ({ id: 'a', zone: 'field', x: 20, y: 50 });
  const me = hero();
  recall.start(me, { now: 0, hp: 100 });
  assert.equal(recall.look('a', 1000).recall, 1000);
  recall.update(me, { now: 1100, hp: 100, input: true });
  assert.deepEqual(recall.look('a', 1100), {});
  recall.start(me, { now: 2000, hp: 100 });
  recall.update(me, { now: 2100, hp: 90, hurt: true });
  assert.deepEqual(recall.look('a', 2100), {});
  recall.start(me, { now: 3000, hp: 100 });
  assert.equal(recall.update(me, { now: 3000 + RECALL.castMs, hp: 100 }), 'done');
  assert.deepEqual(recall.look('a', 3000 + RECALL.castMs + 100), { arrive: 100 });
  assert.deepEqual(recall.look('a', 3000 + RECALL.castMs + ARRIVE_MS), {});
});

test('서버: 여관주인 그림, 같은 구역 사람에게 귀환 진행이 보인다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-food-')), port = 18000 + Math.floor(Math.random() * 1000);
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: join(dir, 'a.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(async () => { server.kill(); await once(server, 'exit').catch(() => {}); rmSync(dir, { recursive: true, force: true }); });
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
  for (const path of ['/shop-npcs/innkeeper_idle_0.png', '/shop-npcs/innkeeper_smile.png', '/recall-fx.mjs']) assert.equal((await fetch(url + path)).status, 200, path);
});
