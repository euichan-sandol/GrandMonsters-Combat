// ZONE 5 서리바람 고개: 해금 관문, 한기, 음식, 서리 슬라임 빙결·눈사람 돌진, 대각선 이동 모션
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
import { createCold } from './cold.mjs';
import { moveMob, resetMob } from './monster-ai.mjs';
import { mobFrame, DERPY, WALKERS } from './play/derpy.mjs';
import { passGate, INN_PLACES, DOORS, PLACES, canStand, moveInZone } from './maps.mjs';
import * as SNOW from './snow-terrain.mjs';
import { ROOM_ZONES } from './rooms.mjs';
import { findPath } from './path.mjs';
import { FROST_GIANT } from './balance.mjs';
import { createFollow } from './follow.mjs';
import { createParty } from './party.mjs';
import { createRaid } from './raid.mjs';
import { COLD, AGGRO, MONSTER, SNOW_ATTACKS, FOODS } from './balance.mjs';

const hero = (x, y, more = {}) => ({ id: 'h', species: 10, zone: 'snow', x: x / 4.8, y: y / 2.7, ...more });

test('서쪽 관문: 해금 전에는 막고, 해금 후에는 바로 설원으로 가며, 돌아오면 마을', () => {
  const p = { zone: 'village', x: 13 / 4.8, y: 141 / 2.7 };
  assert.match(passGate(p, -1, 0).blocked, /3단계 보스/);
  assert.equal(p.zone, 'village');
  assert.ok(p.x * 4.8 > 28);
  Object.assign(p, { x: 13 / 4.8, snowUnlocked: true });
  assert.deepEqual(passGate(p, -1, 0), { zone: 'snow' });
  Object.assign(p, { x: (SNOW.W - 10) / 4.8, y: SNOW.ENTRY.y / 2.7 });
  assert.deepEqual(passGate(p, 1, 0), { zone: 'village' });
});

test('한기: 9초마다 1단계, 단계별 둔화·쿨타임·도트, 모닥불에서 녹는다', () => {
  const cold = createCold(new DatabaseSync(':memory:'));
  const p = hero(800, 220), hurt = [];
  let now = 0;
  const run = ms => { for (let t = 0; t < ms; t += 500) { now += 500; cold.step(now, [p], { hurt: (_, r) => hurt.push(r) }); } };
  cold.step(now, [p]);
  run(COLD.gainMs); assert.equal(cold.stage('h'), 1); assert.equal(cold.speed('h'), 0.9); assert.equal(cold.cooldownMult('h'), 1);
  run(COLD.gainMs); assert.equal(cold.stage('h'), 2); assert.equal(cold.speed('h'), 0.8); assert.ok(cold.cooldownMult('h') > 1); assert.equal(cold.dashMult('h'), 1);
  run(COLD.gainMs); assert.equal(cold.stage('h'), 3); assert.equal(cold.dashMult('h'), 1.5);
  run(7000); assert.equal(hurt.length, 2); assert.equal(hurt[0], COLD.dot.hpRatio);
  Object.assign(p, hero(...SNOW.FIRES[0]));
  run(5000); assert.equal(cold.stage('h'), 0); assert.equal(cold.view(p, now).warm, true);
});

test('음식: 해독 차는 즉시 해제, 스튜는 10분 축적 절반, 생강탕은 15분 면역', () => {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const battle = createBattle({ rewards, speciesOf: () => 0 }), cold = createCold(db);
  const shop = createShop(db, { rewards, equipment, battle, warmth: cold, bagFull: (p, i) => storage.full(p, i), ailments: { has: id => cold.chill(id) > 0.05, cure: id => cold.clear(id) } });
  const me = { id: 'h', species: 0, zone: 'inn', x: INN_PLACES.rest.x, y: INN_PLACES.rest.y };
  rewards.addGold(me.id, 2000);
  assert.equal(FOODS['food-ginger'].price, 50);
  for (const item of ['food-tea', 'food-stew', 'food-ginger']) assert.equal(shop.buy({ player: me, shop: 'inn', item, qty: 2 }).ok, true);
  const NOW = 1_000_000, eat = item => shop.use({ player: me, item, now: NOW });
  cold.add('h', 2, NOW);
  assert.equal(eat('food-tea').cured, 'status'); assert.equal(cold.stage('h'), 0);
  assert.equal(eat('food-stew').ok, true);
  const p = hero(800, 220);
  cold.step(NOW, [p]); for (let t = 500; t <= COLD.gainMs; t += 500) cold.step(NOW + t, [p]);
  assert.ok(Math.abs(cold.chill('h') - 0.5) < 0.01);
  battle.damagePlayer(p, 30, NOW);
  const hurt = battle.view('h', NOW).hp;
  assert.equal(eat('food-ginger').warm, true);
  assert.ok(battle.view('h', NOW).hp > hurt);
  assert.equal(cold.chill('h'), 0);
  assert.equal(cold.add('h', 1, NOW + COLD.gingerMs - 1), false);
  assert.equal(cold.add('h', 1, NOW + COLD.gingerMs), true);
  assert.equal(createCold(db).view(p, NOW).immune, COLD.gingerMs, '서버를 다시 켜도 남는다');
});

// 몬스터 하나만 남겨 두고 시간을 흘린다
function arena(type, mx, my, px, py) {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const battle = createBattle({ rewards, speciesOf: () => 0 }), stacks = [];
  battle.useCold({ add: (id, n) => stacks.push(n) });
  const mob = battle.snowMobs.find(m => m.type === type);
  for (const m of battle.snowMobs) if (m !== mob) Object.assign(m, { hp: 0, downAt: 1e12 });
  Object.assign(mob, { x: mx / 4.8, y: my / 2.7, homeX: mx / 4.8, homeY: my / 2.7 });
  const p = hero(px, py);
  let now = 1000;
  battle.step(now, [p]);
  const until = (done, limit = 6000) => { for (let t = 0; t < limit; t += 20) { if (done()) return true; now += 20; battle.step(now, [p]); } return false; };
  return { battle, mob, p, stacks, until, now: () => now };
}

test('서리 슬라임: 예고 뒤 얼음 침 → 1.2초 빙결 + 한기 1, 구르기 무적이면 회피', () => {
  const a = arena('frost_slime', 800, 200, 900, 200);
  assert.ok(a.until(() => a.mob.windup)); assert.equal(a.mob.windup.shape, 'line');
  assert.ok(a.until(() => a.p.frozenUntil));
  assert.equal(a.p.frozenUntil - a.now(), SNOW_ATTACKS.frost_slime.freezeMs);
  assert.deepEqual(a.stacks, [1]);
  const b = arena('frost_slime', 800, 200, 900, 200);
  b.p.invulnUntil = 1e12;
  assert.ok(b.until(() => b.battle.snowShots().length > 0));
  assert.ok(b.until(() => b.battle.snowShots().length === 0));
  assert.equal(b.p.frozenUntil, undefined); assert.ok(b.p.sureCritUntil > 0);
});

test('돌진 눈사람: 직선 돌진에 피해·넉백, 바위에 박으면 그로기(받는 피해 1.5배)', () => {
  const a = arena('snow_charger', 780, 210, 850, 210);
  const full = a.battle.view('h', 1000).hp, x = a.p.x;
  assert.ok(a.until(() => a.mob.charge));
  assert.ok(a.until(() => !a.mob.charge));
  assert.ok(a.battle.view('h', a.now()).hp < full); assert.ok(a.p.x > x, '밀려난다');
  // 바위(890,110) 를 향해 왼쪽에서 돌진시키고 플레이어는 비킨다
  const b = arena('snow_charger', 790, 100, 840, 100);
  assert.ok(b.until(() => b.mob.windup));
  b.p.y = 300 / 2.7;
  assert.ok(b.until(() => b.mob.groggyUntil > 0));
  assert.equal(b.mob.charge, null);
  const hp = b.mob.hp;
  b.battle.damageMob(b.mob, { by: 'h', type: 'attack', seq: 1, amount: 100, now: b.now(), dx: 1, dy: 0 });
  assert.equal(hp - b.mob.hp, 150);
});

test('대각선 이동: 모든 몬스터가 맞는 그림 대신 이동 그림 + 좌우 반전', () => {
  const open = { move: (x, y, dx, dy) => ({ x: x + dx, y: y + dy }), solid: () => false, blocked: () => false };
  const kinds = [...new Set([...DERPY, ...WALKERS])];
  for (const type of kinds) for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    const mob = { type, homeX: 50, homeY: 50, speed: 0.03 };
    resetMob(mob);
    const target = { id: 't', x: 50 + dx * 60 / 4.8, y: 50 + dy * 90 / 2.7 };   // 세로가 더 큰 대각선
    for (let t = 0; t < 600; t += 50) {
      moveMob(mob, [target], { ...MONSTER, aggroRange: 400, deaggroRange: 800, leashRange: 800, stopRange: 10, ...(AGGRO[type] && { chaseSpeed: AGGRO[type].chaseSpeed }) }, 50, 1000 + t, open);
      const frame = mobFrame({ now: 1000 + t, walking: WALKERS.has(type), moving: true });
      assert.match(frame, WALKERS.has(type) ? /^walk_/ : /^idle_/, type);
    }
    assert.equal(mob.facing, dx, type + ' ' + dx + ',' + dy);
    // 곧장 위아래로 움직이면 직전 좌우 방향을 지킨다
    moveMob(mob, [{ id: 't', x: mob.x, y: mob.y - 40 }], { ...MONSTER, aggroRange: 400, deaggroRange: 800, leashRange: 800, stopRange: 10 }, 50, 3000, open);
    assert.equal(mob.facing, dx);
  }
  assert.equal(mobFrame({ now: 1000, hitAt: 900, walking: true, moving: true }), 'hit', '실제로 맞았을 때만');
  assert.match(mobFrame({ now: 1300, hitAt: 900, walking: true, moving: true }), /^walk_/);
});

test('서버: 왼쪽 관문의 설원은 선행 보스 3종 처치 기록이 있어야 열린다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-snow-')), port = 19000 + Math.floor(Math.random() * 900), file = join(dir, 'a.sqlite');
  let server;
  const url = 'http://127.0.0.1:' + port;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 50)); } }
  };
  const stop = async () => { server.kill(); await once(server, 'exit').catch(() => {}); };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const r = await fetch(url + path, { method: 'POST', body: JSON.stringify(body) }); const s = await r.text(); return { status: r.status, body: s ? JSON.parse(s) : null }; };
  const sql = fn => { const db = new DatabaseSync(file); try { return fn(db); } finally { db.close(); } };
  const atGate = () => sql(db => db.prepare("UPDATE characters SET zone='village', x=?, y=?").run(16 / 4.8, 141 / 2.7));
  const walkWest = async token => {
    await post('/join', { id: token });
    let state;
    for (let i = 0; i < 8; i++) { await new Promise(r => setTimeout(r, 60)); state = (await post('/move', { id: token, dx: -1, dy: 0 })).body; if (state.notice || state.zone === 'snow') break; }
    return state;
  };
  await start();
  const joined = await post('/join', { nickname: '설원검사', species: 0 });
  const token = joined.body.token;
  await post('/opening', { id: token }); await post('/tutorial', { id: token });
  await stop(); atGate(); await start();
  let state = await walkWest(token);
  assert.equal(state.zone, 'village'); assert.equal(state.snowUnlocked, false); assert.match(state.notice.text, /3단계 보스/);
  await stop(); atGate();
  sql(db => { for (const kind of ['kkurtan', 'mush', 'golem_lord']) db.prepare('INSERT INTO dex_kills (character_id,kind,n) SELECT id,?,1 FROM characters').run(kind); });
  await start();
  await new Promise(r => setTimeout(r, 2500));   // 소환 연출이 있어도 지나가게
  state = await walkWest(token);
  assert.equal(state.zone, 'snow'); assert.equal(state.snowUnlocked, true);
  assert.equal(state.monsters.length, SNOW.SPAWNS.length); assert.equal(state.cold.stage, 0);
  for (const path of ['/snow/s_fire.png', '/snow/frost_bolt.png', '/mobs/frost_slime/walk_0.png', '/mobs/snow_charger/groggy.png', '/snow-terrain.mjs']) assert.equal((await fetch(url + path)).status, 200, path);
});

test("몬스터 그림은 '!'·표식이 뒤에 붙어도 같은 img 를 바꾼다(맞는 컷에 멈추지 않는다)", () => {
  const html = readFileSync('play/index.html', 'utf8');
  assert.match(html, /marker\.sprite=sprite/);
  assert.match(html, /const img=marker\.sprite;/);
  assert.doesNotMatch(html, /const img=marker\.lastElementChild;/);
});

test('얼음 바닥: 0.15~0.25초만 미끄러지고, 방향 전환도 짧게 늦고, 눈밭·벽에서는 바로 선다', () => {
  const speed = 0.0162, [ix, iy] = SNOW.ICE[0], from = () => ({ x: ix / 4.8, y: iy / 2.7 });
  // 눈밭: 입력대로, 떼면 즉시 정지
  const r = SNOW.slide(1100 / 4.8, 220 / 2.7, null, -speed, 0, 100);
  assert.ok(Math.abs(r.x - (1100 / 4.8 - speed * 100)) < 1e-6);
  const stop = SNOW.slide(r.x, r.y, r.v, 0, 0, 100);
  assert.equal(stop.x, r.x); assert.equal(stop.v, null);
  // 얼음: 출발은 조금 늦고, 뒤집은 직후에는 아직 앞으로, 0.25초 안에 돌아선다
  const go = SNOW.slide(from().x, from().y, null, speed, 0, 40);
  assert.ok(go.v.vx > 0 && go.v.vx < speed * 0.5);
  let turn = SNOW.slide(from().x, from().y, { vx: speed, vy: 0 }, -speed, 0, 60);
  assert.ok(turn.v.vx > 0);
  turn = SNOW.slide(turn.x, turn.y, turn.v, -speed, 0, 190);
  assert.ok(Math.abs(turn.v.vx + speed) < 1e-9);
  // 손을 떼면: 0.15~0.25초에 멈추고, 요청 간격이 달라도 거리가 같다
  const glide = step => {
    let s = { ...from(), v: { vx: speed, vy: 0 } }, t = 0;
    while (s.v && t < 2000) { s = SNOW.slide(s.x, s.y, s.v, 0, 0, step); t += step; }
    return [t, s.x * 4.8 - ix];
  };
  const [ms, px] = glide(20), [, coarse] = glide(100);
  assert.ok(ms >= 150 && ms <= 250 && px > 5 && px < 15, `${ms}ms ${px}px`);
  assert.ok(Math.abs(px - coarse) < 1.5, `${px} vs ${coarse}`);
  // 얼음 위 소나무(300, 334)를 향해 미끄러져도 겹치지 않고, 반대로 바로 빠져나온다
  assert.ok(SNOW.onIce(300, 318));
  let s = { x: 300 / 4.8, y: 318 / 2.7, v: { vx: 0, vy: speed } };
  for (let i = 0; i < 10; i++) s = SNOW.slide(s.x, s.y, s.v, 0, speed, 100);
  assert.ok(!SNOW.isBlocked(s.x * 4.8, s.y * 2.7) && s.y * 2.7 < 334);
  const back = SNOW.slide(s.x, s.y, s.v, 0, -speed, 200);
  assert.ok(back.y < s.y);
});

test('얼음 왕좌: 설원의 문으로 들어가고 서쪽 포탈로 돌아온다. 설원에는 보스가 없다', () => {
  const p = { id: 'a', zone: 'snow', x: DOORS.throne.back[0] / 4.8, y: DOORS.throne.back[1] / 2.7 };
  assert.ok(canStand('snow', p.x, p.y));
  const walk = (dx, dy) => { const from = p.zone; for (let i = 0; i < 600 && p.zone === from; i++) { Object.assign(p, moveInZone(p.zone, p.x, p.y, dx, dy)); passGate(p, dx, dy); } return p.zone; };
  const gx = DOORS.throne.x - DOORS.throne.back[0], gy = DOORS.throne.y - DOORS.throne.back[1], len = Math.hypot(gx, gy);
  assert.equal(walk(gx / len * .5 / 1.6, gy / len * .5 / .9), 'throne');
  assert.ok(canStand('throne', p.x, p.y));
  assert.equal(walk(-.5, 0), 'snow');
  assert.ok(canStand('snow', p.x, p.y));
  assert.equal(passGate(p, 0, -1), null, '도착한 자리에서 바로 다시 들어가지 않는다');
  const t = ROOM_ZONES.throne;
  assert.ok(findPath([t.ENTRY.x, t.ENTRY.y], [t.LAIR.x + 80, t.LAIR.y], t.isBlocked));
  assert.ok(Math.hypot(t.LAIR.x + 80 - t.ENTRY.x, t.LAIR.y - t.ENTRY.y) > FROST_GIANT.aggroRange, '입장하자마자 싸움이 걸리지 않는다');
  assert.ok(t.FIRES.includes(t.BOSS_FIRE) && t.inLair(...t.BOSS_FIRE) && t.ICE.every(([x, y]) => !t.isBlocked(x, y)));
  assert.equal(createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), speciesOf: () => 0 }).snowMobs.some(m => m.boss), false);
});

test('얼음 왕좌: 한기가 쌓이고 모닥불에서 녹으며, 얼음판에서 미끄러진다', () => {
  const cold = createCold(new DatabaseSync(':memory:')), t = ROOM_ZONES.throne;
  const at = (x, y) => ({ id: 'a', zone: 'throne', x: x / 4.8, y: y / 2.7 });
  let now = 0;
  const run = (p, ms) => { for (let i = 0; i < ms; i += 100) cold.step(now += 100, [p]); };
  run(at(200, 208), 20000); assert.ok(cold.stage('a') >= 1);
  run(at(...t.BOSS_FIRE), 20000); assert.equal(cold.chill('a'), 0);
  const [ix, iy] = t.ICE[0], glide = t.slide(ix / 4.8, iy / 2.7, { vx: .0162, vy: 0 }, 0, 0, 100);
  assert.ok(glide.x > ix / 4.8, '손을 떼도 미끄러진다'); assert.ok(glide.v);
});

test('서버: 얼음 왕좌 거인 · [따라가기] · [다시 도전] · GM 이동과 소환', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-throne-')), port = 18500 + Math.floor(Math.random() * 400), file = join(dir, 'w.sqlite'), url = 'http://127.0.0.1:' + port;
  let server;
  const env = { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'bk') };
  const start = async () => { server = spawn(process.execPath, ['server.mjs'], { env, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } } };
  const stop = async () => { if (server.exitCode === null && !server.signalCode) { server.kill(); await once(server, 'exit'); } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const r = await fetch(url + path, { method: 'POST', body: JSON.stringify(body) }); const s = await r.text(); return { status: r.status, body: s ? JSON.parse(s) : null }; };
  const move = async id => (await post('/move', { id, dx: 0, dy: 0 })).body;
  const sql = fn => { const db = new DatabaseSync(file); try { return fn(db); } finally { db.close(); } };
  await start();
  const a = (await post('/join', { nickname: '왕좌선봉', species: 0 })).body, b = (await post('/join', { nickname: '왕좌지원', species: 0 })).body;
  for (const id of [a.token, b.token]) await post('/opening', { id });
  await stop();
  sql(db => {
    db.prepare("UPDATE characters SET zone='village',x=?,y=?").run(PLACES.travel.x, PLACES.travel.y);
    for (const kind of ['kkurtan', 'mush', 'golem_lord']) db.prepare('INSERT INTO dex_kills (character_id,kind,n) SELECT id,?,1 FROM characters').run(kind);
    db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(a.self);
  });
  await start();
  const join2 = async () => { for (const id of [a.token, b.token]) await post('/join', { id }); await new Promise(r => setTimeout(r, 2600)); };
  await join2();
  const gm = async cmd => { const [c, arg] = cmd.split(' '); return (await post('/gm', { id: a.token, cmd: c, arg })).body; };
  await move(a.token); await move(b.token);
  assert.equal((await post('/party', { id: a.token, action: 'invite', target: b.self })).status, 200);
  assert.equal((await post('/party', { id: b.token, action: 'accept' })).status, 200);
  assert.equal((await gm('warp boss4')).ok, true);
  let view = await move(a.token);
  assert.equal(view.zone, 'throne'); assert.equal(view.boss.kind, 'giant'); assert.ok(view.boss.hp > 0); assert.deepEqual(view.monsters, []);
  view = await move(b.token);
  assert.deepEqual([view.follow?.kind, view.follow?.zone, view.follow?.boss], ['follow', 'throne', '빙결 거인']);
  assert.equal(view.boss, null);
  assert.equal((await post('/follow', { id: b.token, action: 'go' })).status, 200);
  view = await move(b.token);
  assert.equal(view.zone, 'throne'); assert.equal(view.boss.kind, 'giant');
  assert.match((await gm('healall')).text, /전원 회복 2명/);
  assert.equal(view.zone, 'throne', '화면에는 방 번호 없이 보낸다');
  assert.match((await gm('boss')).text, /이미 있어요/);
  // 다시 켜면 방은 새로 열리고, 내 재도전 대기가 남아 있으면 들어가지 못한다
  await stop();
  sql(db => {
    db.prepare("INSERT OR REPLACE INTO boss_cooldown (character_id,boss,until) VALUES (?, 'throne', ?)").run(a.self, Date.now() + 600000);
    db.prepare("UPDATE characters SET zone='village' WHERE id=?").run(a.self);
  });
  await start(); await join2();
  assert.equal((await gm('warp boss4')).ok, true);   // GM 은 대기를 받지 않는다
  view = await move(a.token);
  assert.equal(view.boss.state, 'idle');
  assert.ok(view.raid.throne === 0);
  assert.match((await gm('boss')).text, /이미 있어요/);
});

test('얼음 왕좌에서 쓰러진 뒤 10분 동안 마을·여관에서 [다시 도전] 할 수 있다', () => {
  const me = { id: 'me', zone: 'throne', x: 60, y: 77 }, down = new Set(['me']);
  const follow = createFollow({ party: { members: () => ['me'] }, find: () => me, isDown: id => down.has(id), alive: () => true, fighting: () => true, allowed: () => true, unlocked: () => true });
  follow.step([me], 1000);
  down.clear(); Object.assign(me, { zone: 'inn' });
  assert.deepEqual([follow.option(me, 9000).kind, follow.option(me, 9000).zone], ['retry', 'throne']);
  assert.equal(follow.go(me, 9000).ok, true);
  assert.equal(me.zone, 'throne'); assert.ok(canStand('throne', me.x, me.y));
});

test('빙결 거인: 리젠 20분, 얼음 왕좌도 파티마다 따로 열린다', () => {
  assert.equal(FROST_GIANT.respawnMs, 20 * 60 * 1000);
  const party = createParty(), raid = createRaid({ db: new DatabaseSync(':memory:'), party, create: () => ({ boss: { respawnAt: () => 0 } }) });
  const t = ROOM_ZONES.throne, at = id => ({ id, zone: 'throne', x: t.ENTRY.x / 4.8, y: t.ENTRY.y / 2.7 });
  const a = at('a'), o = at('o');
  raid.update(1000, [a, o]);
  assert.deepEqual([a.zone, o.zone], ['throne#1', 'throne#2']);
});
