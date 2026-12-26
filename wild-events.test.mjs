import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBattle } from './battle.mjs';
import { createRewards } from './rewards.mjs';
import { createGoldenGoblin, payGolden, payMaterials, GROUNDS } from './goblin.mjs';
import { VARIANT_MOB, GOBLIN, MONSTER } from './balance.mjs';

function world(extra = {}) {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db);
  return { db, rewards, battle: createBattle({ rewards, ...extra }) };
}
const slay = (battle, mob, by, now) => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount: 1e7, dx: 1, dy: 0, now });

test('변이 개체: 다시 태어날 때만 굴리고, 체력 2.5배·공격 1.3배·경험치·골드 2.5배, 다음에는 다시 굴린다', () => {
  let roll = 0;
  const { battle, rewards } = world({ variant: VARIANT_MOB, variantRoll: () => roll });
  const mob = battle.mobs[0], base = MONSTER.types[mob.type];
  assert.ok(!mob.variant);   // 처음 배치는 일반 개체
  slay(battle, mob, 'a', 1000);
  battle.step(1000 + base.respawnMs, []);
  assert.equal(mob.variant, true);
  assert.deepEqual([mob.maxHp, mob.hp, mob.damage, mob.gold, mob.xp, mob.radius],
    [base.hp * 2.5, base.hp * 2.5, Math.round(base.damage * 1.3), Math.round(base.gold * 2.5), Math.round(base.xp * 2.5), VARIANT_MOB.radius]);
  const before = rewards.progress('a');
  roll = 0.99;
  slay(battle, mob, 'a', 30000);
  assert.equal(rewards.progress('a').gold - before.gold, Math.round(base.gold * 2.5));
  battle.step(30000 + base.respawnMs, []);
  assert.equal(mob.variant, false);
  assert.deepEqual([mob.maxHp, mob.damage, mob.gold, mob.xp, mob.radius], [base.hp, base.damage, base.gold, base.xp, undefined]);
});

test('변이 개체: 네 사냥터 모두 적용되고, 옵션을 주지 않으면 변이가 없다', () => {
  const { battle } = world({ variant: VARIANT_MOB, variantRoll: () => 0 });
  for (const list of [battle.mobs, battle.darkMobs, battle.volcanoMobs, battle.snowMobs]) {
    const mob = list[0], hp = mob.maxHp;
    slay(battle, mob, 'a', 1000);
    battle.step(100000, []);
    assert.equal(mob.maxHp, Math.round(hp * 2.5));
  }
  const plain = world().battle, mob = plain.mobs[0], hp = mob.maxHp;
  slay(plain, mob, 'a', 1000); plain.step(100000, []);
  assert.deepEqual([mob.maxHp, Boolean(mob.variant)], [hp, false]);
});

test('변이 재료: 설원은 얼음 결정, 나머지는 금속 파편', () => {
  const { rewards } = world();
  for (const zone of ['field', 'dark', 'volcano']) assert.ok(payMaterials(rewards, 'a', VARIANT_MOB.materials[zone])[0].startsWith('금속 파편'));
  payMaterials(rewards, 'a', VARIANT_MOB.materials.snow);
  assert.deepEqual(rewards.materials('a'), { metal: 3 + 4 + 5, ice: 3 });
});

function goblinWorld() {
  const log = { appear: [], escape: [], slain: [] };
  let golden;
  const w = world({ onGolden: (mob, now) => golden.slain(mob, now) });
  const lists = { field: w.battle.mobs, dark: w.battle.darkMobs, volcano: w.battle.volcanoMobs, snow: w.battle.snowMobs };
  golden = createGoldenGoblin({ lists, random: () => 0, onAppear: z => log.appear.push(z), onEscape: z => log.escape.push(z), onSlain: (zone, fighters) => log.slain.push({ zone, fighters }) });
  return { ...w, lists, golden, log };
}
const person = (mob, dx = -60) => ({ id: 'a', zone: mob.zone, x: mob.x + dx / 4.8, y: mob.y });
const gapTo = (mob, p) => Math.hypot((mob.x - p.x) * 4.8, (mob.y - p.y) * 2.7);

test('황금 고블린: 접속자가 있을 때만 시계가 돌고, 15~25분 뒤 사냥터에 나타난다', () => {
  const { golden, lists, log } = goblinWorld(), size = lists.field.length;
  let now = 0;
  const run = (ms, people, connected) => { for (const end = now + ms; now < end;) { now += 1000; golden.step(now, people, { connected }); } };
  run(GOBLIN.intervalMs[1] * 2, [], 0);
  assert.equal(golden.current(), null);
  assert.equal(golden.nextIn(), GOBLIN.intervalMs[0]);
  const there = [{ id: 'a', zone: 'village', x: 50, y: 50 }];
  run(GOBLIN.intervalMs[0] - 1000, there, 1);
  assert.equal(golden.current(), null);
  run(5000, there, 1);
  assert.equal(golden.current().zone, 'field');
  assert.equal(lists.field.length, size + 1);
  assert.deepEqual(log.appear, ['field']);
});

test('황금 고블린: 자동 출현은 사람이 있는 사냥터를 먼저 고르고, 모두 사냥터 밖이면 네 곳 중 무작위', () => {
  const pick = (zones, roll) => {
    const { battle } = world();
    const lists = { field: battle.mobs, dark: battle.darkMobs, volcano: battle.volcanoMobs, snow: battle.snowMobs };
    const golden = createGoldenGoblin({ lists, random: () => roll });
    const people = zones.map((zone, i) => ({ id: 'p' + i, zone, x: 50, y: 50 }));
    let now = 0;
    while (!golden.current()) golden.step(now += 1000, people);
    return golden.current().zone;
  };
  for (const roll of [0, 0.5, 0.999]) assert.equal(pick(['village', 'volcano', 'inn'], roll), 'volcano');
  assert.deepEqual([0, 0.999].map(roll => pick(['snow', 'dark', 'village'], roll)), ['dark', 'snow']);
  assert.deepEqual([0, 0.3, 0.6, 0.999].map(roll => pick(['village', 'inn'], roll)), GOBLIN.zones);
});

test('황금 고블린: 가까운 사람 반대로 달아나고 공격하지 않으며, 20초가 지나면 도주해 사라진다', () => {
  for (const zone of GOBLIN.zones) {
    const { golden, lists, log, battle } = goblinWorld(), size = lists[zone].length;
    golden.summon(0, zone);
    const mob = golden.current(), p = person(mob), start = gapTo(mob, p);
    let now = 0, far = start;
    golden.step(now, [p]);
    while (now < 2000) { now += 100; golden.step(now, [p]); far = Math.max(far, gapTo(mob, p)); assert.ok(!GROUNDS[zone].blocked(mob.x * 4.8, mob.y * 2.7), zone + ' 벽 안'); }
    assert.ok(far > start + 30, zone + ' ' + start + ' → ' + far);
    assert.equal(battle.hurts.length, 0);
    while (now < GOBLIN.lifeMs - 200) { now += 100; golden.step(now, [p]); }
    assert.ok(!mob.escaping);
    while (now < GOBLIN.lifeMs + 200) { now += 100; golden.step(now, [p]); }
    assert.equal(mob.escaping, true);
    assert.deepEqual(log.escape, [zone]);
    assert.equal(slay(battle, mob, 'a', now), false);   // 도주 중에는 맞지 않는다
    assert.equal(log.slain.length, 0);
    while (golden.current()) { now += 100; golden.step(now, [p]); }
    assert.equal(lists[zone].length, size);
  }
});

test('황금 고블린: 접속자 0명이면 제한 시간도 멈추고, 빈 구역에서는 움직이지 않는다', () => {
  const { golden } = goblinWorld();
  golden.summon(0, 'dark');
  const mob = golden.current(), at = [mob.x, mob.y];
  let now = 0;
  golden.step(now, []);
  while (now < 60000) { now += 1000; golden.step(now, [], { connected: 0 }); }
  assert.equal(mob.left, GOBLIN.lifeMs);
  golden.step(now += 1000, [{ id: 'a', zone: 'village', x: 50, y: 50 }]);
  assert.deepEqual([mob.x, mob.y], at);
  assert.ok(mob.left < GOBLIN.lifeMs);
});

test('황금 고블린 처치: 때린 사람 모두가 골드·마정석·재료를 받고, 두 번 지급되지 않는다', () => {
  const { golden, battle, log, rewards, lists } = goblinWorld(), size = lists.snow.length;
  golden.summon(0, 'snow');
  const mob = golden.current();
  battle.damageMob(mob, { by: 'a', name: '가', type: 'attack', seq: 1, amount: 10, dx: 1, dy: 0, now: 100 });
  assert.ok(!mob.targetId);   // 맞아도 쫓아오지 않는다
  battle.damageMob(mob, { by: 'b', name: '나', type: 'skill', seq: 2, amount: 1e7, dx: 1, dy: 0, now: 200 });
  assert.equal(slay(battle, mob, 'a', 300), false);
  assert.deepEqual(log.slain, [{ zone: 'snow', fighters: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }] }]);
  for (const { id } of log.slain[0].fighters) {
    payGolden(rewards, id, 'snow');
    const r = GOBLIN.zone.snow;
    assert.equal(rewards.progress(id).gold, r.gold);
    assert.equal(rewards.progress(id).shards, r.shards);
    assert.equal(rewards.material(id, 'ice'), r.ice);
  }
  golden.step(200 + GOBLIN.leaveMs, []);
  assert.equal(golden.current(), null);
  assert.equal(lists.snow.length, size);
});

test('서버: /gm goblin 은 운영자만 소환하고, 화면에 golden 몬스터·배너·전체 채팅이 온다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'wild-')), dbPath = join(dir, 'g.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await new Promise(ok => setTimeout(ok, 100)); } }
  const post = async (path, body) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.headers.get('content-type')?.includes('json') ? res.json() : null;
  };
  const boss = await post('/join', { nickname: '운영자', species: 0 });
  const guest = await post('/join', { nickname: '손님', species: 0 });
  const move = who => post('/move', { id: who.token, dx: 0, dy: 0 });
  await post('/gm', { id: guest.token, cmd: 'goblin', arg: 'snow' });
  assert.equal((await move(guest)).event, null);
  execFileSync(process.execPath, ['gm-grant.mjs', '운영자'], { env: { ...process.env, GM_DB: dbPath } });
  assert.match((await post('/gm', { id: boss.token, cmd: 'goblin', arg: 'snow' })).text, /서리바람 고개/);
  assert.match((await post('/gm', { id: boss.token, cmd: 'goblin' })).text, /이미/);
  const seen = await move(guest);
  assert.match(seen.event.text, /서리바람 고개에 황금 보물 고블린/);
  assert.ok(seen.messages.some(m => m.content === seen.event.text));
  await post('/gm', { id: boss.token, cmd: 'warp', arg: 'snow' });
  const mob = (await move(boss)).monsters.find(m => m.golden);
  assert.ok(mob && mob.hp === GOBLIN.zone.snow.hp && mob.left > 0 && mob.left <= GOBLIN.lifeMs / 1000);
});
