// ZONE 5 4단계 보스 '빙결 거인': 스폰·피격·돌진 벽 그로기, 내려찍기 빙결·한기, 얼음 감옥, 눈보라와 모닥불, 보상
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createStorage } from './storage.mjs';
import { createShop } from './shop.mjs';
import { createBattle } from './battle.mjs';
import { createCold } from './cold.mjs';
import { createLoot } from './loot.mjs';
import { createGiant, GIANT_ID, inLair } from './giant.mjs';
import { giantPose } from './play/giant-view.pose.mjs';
import { FROST_GIANT as G, BOSS_LOOT } from './balance.mjs';
import { INN_PLACES } from './maps.mjs';
import * as THRONE from './throne-terrain.mjs';

const hero = (id, x, y) => ({ id, species: 10, zone: 'throne', x: x / 4.8, y: y / 2.7 });
const move = (p, x, y) => Object.assign(p, { x: x / 4.8, y: y / 2.7 });

function setup(order, players = [hero('a', 550, 204)], config = {}) {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const battle = createBattle({ rewards, speciesOf: () => 0, hpBonus: () => 100000 }), cold = createCold(db);
  battle.useCold(cold);
  const cleared = [], throneMobs = [];
  const giant = createGiant({ battle, rewards, cold, mobs: throneMobs, config: { ...G, order, ...config }, onClear: id => cleared.push(id), random: () => 0 });
  let now = 10000;
  const run = ms => { for (let t = 0; t < ms; t += 20) { now += 20; giant.step(now, players); } };
  const until = (done, limit = 12000) => { for (let t = 0; t < limit; t += 20) { if (done()) return true; now += 20; giant.step(now, players); } return false; };
  const hit = (mob, by, amount = 100) => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount, now, dx: 1, dy: 0 });
  const hp = id => battle.view(id, now).hp;
  return { mobs: throneMobs, db, rewards, equipment, storage, battle, cold, giant, players, cleared, run, until, hit, hp, state: () => giant.view(now).state, view: () => giant.view(now), now: () => now };
}

test('스폰·피격·보상: 얼음 왕좌 공격 대상에 들어가고, 쓰러뜨리면 참여자 모두 보상, 20분 뒤 다시', () => {
  const s = setup(['slam'], [hero('a', 530, 204), hero('b', 440, 204)]);
  const boss = s.giant.mob;
  assert.ok(s.mobs.includes(boss)); assert.equal(boss.id, GIANT_ID); assert.equal(boss.maxHp, G.hp);
  assert.ok(inLair(boss.x * 4.8, boss.y * 2.7) && !THRONE.isBlocked(boss.x * 4.8, boss.y * 2.7));
  s.run(100);
  s.hit(boss, 'a', 500); s.hit(boss, 'b', 500);
  s.run(100);
  assert.equal(boss.maxHp, G.hp + G.hpPerExtraPlayer, '두 명이면 체력이 늘어난다');
  s.hit(boss, 'a', 10 ** 6);
  assert.equal(s.state(), 'dead');
  assert.deepEqual(s.cleared.sort(), ['a', 'b']);
  assert.equal(s.rewards.progress('b').gold, G.reward.gold);
  assert.ok(s.giant.clearFor('a', s.now()).count === 2);
  assert.equal(s.giant.respawnAt() - s.now(), G.respawnMs);
});

test('돌진: 맞으면 피해·넉백·한기 1, 얼음 바위·벽에 박으면 2.5초 그로기(받는 피해 1.5배)', () => {
  const s = setup(['charge'], [hero('a', 570, 204)]);
  const full = s.hp('a');
  assert.ok(s.until(() => s.state() === 'charge_windup'));
  assert.ok(s.until(() => s.state() === 'charge_impact' || s.state() === 'groggy'));
  assert.ok(s.hp('a') < full); assert.ok(s.players[0].x * 4.8 > 540, '밀려난다'); assert.equal(s.cold.stage('a'), 1);
  // 오른쪽 얼음 바위(632,130) 뒤에 선 사람에게 돌진 → 바위에 막힌다
  const w = setup(['charge'], [hero('a', 590, 192)]);
  assert.ok(w.until(() => w.state() === 'charge_windup'));
  move(w.players[0], 480, 294);   // 예고를 보고 비킨다
  assert.ok(w.until(() => w.state() === 'groggy'), w.state());
  assert.ok(!THRONE.isBlocked(w.giant.mob.x * 4.8, w.giant.mob.y * 2.7), '바위에 겹치지 않는다');
  const before = w.giant.mob.hp;
  w.hit(w.giant.mob, 'a', 100);
  assert.equal(before - w.giant.mob.hp, 150);
  const at = w.now();
  assert.ok(w.until(() => w.state() !== 'groggy'));
  assert.ok(Math.abs(w.now() - at - G.charge.groggyMs) <= 40);
});

test('서리 내려찍기: 원 안은 피해, 남은 얼음 장판을 밟으면 1.2초 빙결 + 한기 1(장판마다 한 번)', () => {
  const s = setup(['slam'], [hero('a', 550, 204), hero('b', 370, 304)]);
  const full = s.hp('a');
  assert.ok(s.until(() => s.state() === 'slam_impact'));
  assert.ok(s.hp('a') < full);
  assert.equal(s.players[0].frozenUntil - s.now(), G.slam.freezeMs); assert.equal(s.cold.stage('a'), 1);
  assert.equal(s.players[1].frozenUntil, undefined);
  s.run(G.slam.freezeMs + 100);
  assert.ok(s.players[0].frozenUntil <= s.now(), '같은 장판에 두 번 얼지 않는다');
  const [f] = s.giant.ice;
  move(s.players[1], f.x, f.y);
  s.run(20);
  assert.ok(s.players[1].frozenUntil > s.now()); assert.equal(s.cold.stage('b'), 1);
  assert.ok(s.until(() => !s.giant.ice.some(i => i.id === f.id)), '장판은 사라진다');
});

test('얼음 감옥: 갇힌 본인은 못 깨고, 동료가 5번 때리면 즉시 해제, 혼자면 4초 뒤 자동 해제', () => {
  const s = setup(['prison'], [hero('a', 550, 204), hero('b', 450, 244)]);
  assert.ok(s.until(() => s.giant.prisons.length === 1));
  const [cell] = s.giant.prisons, jailed = cell.player, mate = s.players.find(p => p !== jailed).id;
  assert.equal(jailed.frozenUntil, cell.until); assert.ok(s.mobs.includes(cell));
  s.hit(cell, jailed.id); assert.equal(cell.hp, G.prison.hits);
  const before = s.hp(jailed.id);
  s.run(1100); assert.ok(s.hp(jailed.id) < before, '빙결 도트');
  for (let i = 0; i < G.prison.hits; i++) s.hit(cell, mate, 1);
  assert.equal(s.giant.prisons.length, 0); assert.equal(jailed.frozenUntil, 0); assert.ok(!s.mobs.includes(cell));
  const solo = setup(['prison']);
  assert.ok(solo.until(() => solo.giant.prisons.length === 1));
  const at = solo.now();
  assert.ok(solo.until(() => solo.giant.prisons.length === 0));
  assert.ok(Math.abs(solo.now() - at - G.prison.holdMs) <= 40);
  // 표식이 멈춘 뒤 벗어나면 갇히지 않는다
  const run = setup(['prison']);
  assert.ok(run.until(() => run.state() === 'prison_windup'));
  run.run(G.prison.followMs + 40); move(run.players[0], 430, 284);
  assert.ok(run.until(() => run.state() === 'prison_impact'));
  assert.equal(run.giant.prisons.length, 0);
});

test('얼음 감옥: 해독 차를 마시면 바로 탈출', () => {
  const s = setup(['prison']);
  const [me] = s.players;
  const shop = createShop(s.db, { rewards: s.rewards, equipment: s.equipment, battle: s.battle, warmth: s.cold, bagFull: (p, i) => s.storage.full(p, i),
    ailments: { has: () => (me.frozenUntil ?? 0) > s.now(), cure: () => { s.cold.clear(me.id); me.frozenUntil = 0; } } });
  s.rewards.addGold('a', 500);
  const clerk = { ...me, zone: 'inn', x: INN_PLACES.rest.x, y: INN_PLACES.rest.y };
  assert.equal(shop.buy({ player: clerk, shop: 'inn', item: 'food-tea', qty: 1 }).ok, true);
  assert.ok(s.until(() => s.giant.prisons.length === 1));
  assert.equal(shop.use({ player: me, item: 'food-tea', now: s.now() }).cured, 'status');
  s.run(20);
  assert.equal(s.giant.prisons.length, 0); assert.equal(me.frozenUntil, 0);
});

test('눈보라: 모닥불 밖은 한기가 빨리 쌓이고, 보스 구역 모닥불 곁은 막힌다', () => {
  const [fx, fy] = THRONE.BOSS_FIRE;
  const s = setup(['blizzard'], [hero('a', 490, 264), hero('b', fx - 20, fy)]);
  assert.ok(THRONE.FIRES.includes(THRONE.BOSS_FIRE) && inLair(fx, fy));
  assert.ok(s.until(() => s.state() === 'blizzard'));
  assert.ok(s.until(() => s.state() !== 'blizzard'));
  assert.ok(s.cold.stage('a') >= 2, String(s.cold.chill('a'))); assert.equal(s.cold.chill('b'), 0);
});

test('대각선 이동은 걷기 2행만, 좌우는 vx 로 뒤집는다 · 전용 드롭 2종', () => {
  for (const t of [0, 200, 400, 600]) assert.match(giantPose('walk', t), /^walk_/);
  const s = setup(['slam'], [hero('a', 390, 264)]);
  assert.ok(s.until(() => s.state() === 'walk'));
  assert.equal(s.view().flip, true, '왼쪽 아래로 걸으면 뒤집는다');
  const loot = createLoot({ rewards: s.rewards, equipment: s.equipment, random: () => 0 });
  assert.deepEqual(loot.roll('a', 'giant').map(d => d.item).sort(), ['frost-giant-armor', 'frost-heart-ring']);
  assert.equal(s.equipment.equip('a', BOSS_LOOT['frost-heart-ring'].slot, 'frost-heart-ring').ok, true);
});
