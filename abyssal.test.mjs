import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ABYSSAL, SUMMON_STONE, ABYSS_ITEMS, ABYSS_TIER, SMITH_ITEMS, SUN_ITEMS, SUN_SET, GEAR_SKILLS, GEMS, SHOPS, abyssId } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createForge } from './forge.mjs';
import { createDex } from './dex.mjs';
import { createStorage } from './storage.mjs';
import { createAbyssLoot } from './abyss-loot.mjs';
import { createAbyssal } from './abyssal.mjs';
import * as AREA from './abyssal-terrain.mjs';
import { abyss_lair } from './rooms.mjs';
import { buildWorld } from './world-map.mjs';
import { SHORE_PLACES, PLACES, PORTAL_LINKS, ABYSS_DOOR, passGate, near, isBlocked, exitFor, pct } from './maps.mjs';

const Z = 'abyssal_sanctum#1';
const at = (x, y) => ({ x: x / 4.8, y: y / 2.7 });
// 전투 판정 대역: 받은 피해만 적는다
const LZ = 'abyssal_lair#1';
const IN_LAIR = [150, 208];
function setup(challenge = false, random = () => 0.9, part = 'field') {
  const zone = part === 'lair' ? LZ : Z;
  const hurts = [], down = new Set(), paid = [];
  const battle = { isDown: id => down.has(id), damagePlayer: (p, amount) => hurts.push({ id: p.id, amount }), dodged() {}, view: () => ({ maxHp: 1000 }), threatOf: () => 1 };
  const rewards = { transact: fn => fn(), grant: row => paid.push(row) };
  const cleared = [];
  const raid = createAbyssal({ battle, rewards, part, zone, random, onClear: id => cleared.push(id) });
  raid.setMode(challenge);
  const player = (id, x, y) => ({ id, zone, ...at(x, y) });
  const move = (p, x, y) => Object.assign(p, at(x, y));
  return { raid, hurts, paid, cleared, player, move };
}
const SAFE = [130, 440];

test('심해 신전: 사막에서 문으로 이어지고, 문에 닿으면 옮기지 않고 선택 창 신호만 한 번 준다', () => {
  assert.ok(PORTAL_LINKS.some(([a, b]) => a === 'desert' && b === 'abyssal_sanctum'));
  const p = { zone: 'desert', ...at(ABYSS_DOOR.x, ABYSS_DOOR.y) };
  assert.equal(isBlocked('desert', ABYSS_DOOR.x, ABYSS_DOOR.y), false);
  assert.deepEqual(passGate(p, 0, 1), { abyss: true });
  assert.equal(p.zone, 'desert');
  assert.equal(passGate(p, 0, 1), null);
  assert.equal(isBlocked('abyssal_sanctum', AREA.ENTRY.x, AREA.ENTRY.y), false);
  assert.equal(exitFor('abyssal_sanctum', AREA.EXIT.x / 4.8, AREA.EXIT.y / 2.7, -1, 0).zone, 'desert');
  for (const [x, y] of [...AREA.LAMPS, ...AREA.FRAGMENTS, ...AREA.BUBBLES, ...AREA.PLATES.map(p => p.slice(1)), ...AREA.SPAWNS.map(s => s.slice(1))]) assert.equal(AREA.isBlocked(x, y), false, x + ',' + y);
});

test('심연의 방: 봉인 전에는 북쪽 문이 막히고, 열리면 들어가며 서쪽 포탈로 돌아온다. 월드맵에도 이어진다', () => {
  const door = () => ({ zone: 'abyssal_sanctum#1', ...at(520, 84) });
  const shut = door();
  assert.ok(passGate(shut, 0, -1).blocked);
  assert.equal(shut.zone, 'abyssal_sanctum#1');
  const open = Object.assign(door(), { lairOpen: true });
  assert.deepEqual(passGate(open, 0, -1), { zone: 'abyssal_lair' });
  assert.equal(isBlocked('abyssal_lair', abyss_lair.ENTRY.x, abyss_lair.ENTRY.y), false);
  assert.equal(passGate(open, 0, 0), null, '들어선 자리에서는 되돌아가지 않는다');
  Object.assign(open, at(abyss_lair.EXIT.x, abyss_lair.EXIT.y));
  assert.deepEqual(passGate(open, -1, 0), { zone: 'abyssal_sanctum' });
  assert.equal(isBlocked('abyssal_sanctum', open.x * 4.8, open.y * 2.7), false);
  assert.equal(passGate(open, 0, 0), null);
  for (const [x, y] of abyss_lair.BUBBLES) assert.equal(abyss_lair.isBlocked(x, y), false);
  const world = buildWorld(), node = id => world.nodes.find(n => n.id === id);
  assert.ok(node('abyssal_sanctum').links.includes('abyssal_lair'));
  assert.equal(node('abyssal_lair').boss, '심해 감시자');
  assert.equal(node('abyssal_sanctum').boss, null);
});

test('조류의 눈동자: 일반·도전 모두 첫 점화부터 10초 안에 등불 둘을 켜야 한다', () => {
  for (const challenge of [false, true]) for (const [gap, ok] of [[2500, true], [9900, true], [10000, false], [12000, false]]) {
    const { raid, player, move } = setup(challenge), p = player('a', ...AREA.LAMPS[0]);
    raid.step(1000, [p]);
    move(p, ...SAFE); raid.step(1100, [p]);
    move(p, ...AREA.LAMPS[1]); raid.step(1000 + gap, [p]);
    assert.equal(raid.scene(1000 + gap, 'a').seals.eye, ok, challenge + ' ' + gap);
  }
});

test('동시 점화: 첫 점화에 10초 창과 안내, 만료되면 꺼지고 다시 밟아야 켜지며, 창 안의 둘째 점화는 성공', () => {
  assert.deepEqual([ABYSSAL.modes.normal.igniteWindowMs, ABYSSAL.modes.challenge.igniteWindowMs], [10000, 10000]);
  const { raid, player, move } = setup(), p = player('a', ...AREA.LAMPS[0]), q = player('b', ...SAFE);
  raid.step(1000, [p, q]);
  let s = raid.scene(1000, 'b');   // 같은 방의 다른 사람에게도 내려간다
  assert.deepEqual([s.igniteUntil, s.igniteLeftSec, s.notice.text], [11000, 10, '동시 점화까지 10초 남았습니다!']);
  raid.step(8500, [p, q]);
  s = raid.scene(8500, 'a');
  assert.deepEqual([s.igniteUntil, s.igniteLeftSec], [11000, 3]);
  raid.step(11000, [p, q]);        // 등불 위에 서 있어도 만료된다
  s = raid.scene(11000, 'a');
  assert.deepEqual([s.igniteUntil, s.igniteLeftSec, s.lamps.filter(Boolean).length, s.notice.text], [0, 0, 0, '동시 점화 시간이 지났습니다. 다시 켜주세요.']);
  raid.step(11100, [p, q]);
  assert.equal(raid.scene(11100, 'a').igniteUntil, 0, '내려서기 전에는 다시 켜지지 않는다');
  move(p, ...SAFE); raid.step(11200, [p, q]);
  move(p, ...AREA.LAMPS[0]); raid.step(11300, [p, q]);
  assert.equal(raid.scene(11300, 'a').igniteUntil, 21300);
  move(q, ...AREA.LAMPS[1]); raid.step(20000, [p, q]);
  s = raid.scene(20000, 'a');
  assert.deepEqual([s.seals.eye, s.igniteUntil], [true, 0]);
  assert.match(s.notice.text, /동시 점화 성공!/);
});

test('심연의 성배: 목표 3개/5개, 소용돌이에 맞으면 도전은 반드시 1개를 잃는다', () => {
  assert.equal(setup(false).raid.scene(0, 'a').chalice.goal, 3);
  for (const [challenge, random, lost] of [[false, () => 0, 0], [false, () => 0.9, 1], [true, () => 0, 1]]) {
    const { raid, player, move } = setup(challenge, random), p = player('a', ...SAFE);
    let now = 1000;
    raid.step(now, [p]);
    const [x, y] = raid.scene(now, 'a').chalice.shards[0];
    move(p, x, y); raid.step(now += 100, [p]);
    const got = raid.scene(now, 'a').chalice.got;
    assert.ok(got >= 1);
    const [vx, vy] = raid.scene(now, 'a').vortexes[0];
    move(p, vx, vy); raid.step(now, [p]);
    assert.equal(raid.scene(now, 'a').chalice.got, got - lost, challenge + ' 유실');
    // 무적(회피) 중에는 잃지 않는다
    const before = raid.scene(now, 'a').chalice.got;
    now += ABYSSAL.chalice.vortexHitMs + 100;
    const [wx, wy] = raid.scene(now, 'a').vortexes[0];
    move(p, wx, wy); p.invulnUntil = now + 500; raid.step(now, [p]);
    assert.equal(raid.scene(now, 'a').chalice.got, before);
  }
});

test('해저 석판: 두 명이면 서로 다른 발판 둘에 서야 파도를 막아 낸다', () => {
  const { raid, player, move, hurts } = setup(), [, x0, y0] = AREA.PLATES[0], [, x1, y1] = AREA.PLATES[1];
  const a = player('a', x0, y0), b = player('b', ...SAFE);
  raid.step(1000, [a, b]);
  raid.step(1000 + ABYSSAL.tablet.cycleMs, [a, b]);
  assert.equal(raid.scene(9000, 'a').seals.tablet, false);
  assert.ok(hurts.some(h => h.id === 'a' && h.amount === 300));
  move(b, x1, y1);
  raid.step(1000 + ABYSSAL.tablet.cycleMs * 2, [a, b]);
  assert.equal(raid.scene(17000, 'a').seals.tablet, true);
});

test('수압·해류는 도전이 더 세고, 버블 존에서는 수압이 풀린다', () => {
  const run = challenge => {
    const { raid, player, move } = setup(challenge), p = player('a', 300, 430);
    let now = 1000;
    for (; now <= 9000; now += 100) { raid.step(now, [p]); move(p, 300, 430); }
    const pressure = raid.scene(now, 'a').pressure;
    move(p, ...AREA.BUBBLES[0]); raid.step(now, [p]);
    assert.equal(raid.scene(now, 'a').pressure, 0);
    move(p, 300, 430);
    const x = p.x;
    for (now += 100; now < 40000 && !raid.scene(now, 'a').current.pushing; now += 100) raid.step(now, [p]);
    move(p, 300, 430);
    for (let i = 0; i < 14; i++) raid.step(now += 100, [p]);
    return { pressure, push: Math.abs(p.x - x) * 4.8 };
  };
  const normal = run(false), hard = run(true);
  assert.ok(hard.pressure > normal.pressure, JSON.stringify([normal, hard]));
  assert.ok(hard.push > normal.push + 20, JSON.stringify([normal, hard]));
});

test('몬스터 회피: 피해 0 + 잔상 + 카운터, 쿨타임은 도전이 더 짧고 카운터는 더 아프다', () => {
  const counter = challenge => {
    const { raid, player, move, hurts } = setup(challenge);
    const m = raid.mobs.find(m => m.type === 'coral_golem'), p = player('a', m.x * 4.8 - 40, m.y * 2.7);
    raid.step(1000, [p]);
    const from = { x: m.x, y: m.y };
    assert.equal(m.receive({ by: 'a', amount: 100, now: 1000 }).damage, 0);
    assert.ok(m.x !== from.x || m.y !== from.y);
    assert.equal(raid.scene(1100, 'a').ghosts[0].id, m.id);
    assert.ok(m.receive({ by: 'a', amount: 100, now: 1100 }).damage > 0, '쿨타임 중에는 맞는다');
    move(p, m.x * 4.8 - 30, m.y * 2.7); hurts.length = 0;
    raid.step(1000 + ABYSSAL.dodge.counterMs, [p]);
    const cd = ABYSSAL.modes[challenge ? 'challenge' : 'normal'].dodgeCooldownMs;
    assert.equal(m.receive({ by: 'a', amount: 100, now: 1000 + cd - 50 }).damage > 0, true);
    assert.equal(m.receive({ by: 'a', amount: 100, now: 1000 + cd }).damage, 0, '쿨타임이 지나면 다시 피한다');
    return { hit: hurts[0]?.amount ?? 0, cd };
  };
  const normal = counter(false), hard = counter(true);
  assert.ok(normal.hit > 0 && hard.hit > normal.hit);
  assert.ok(hard.cd < normal.cd);
});

test('신전: 감시자는 나타나지 않고, 봉인이 모두 풀리면 북쪽 문만 열린다', () => {
  for (const challenge of [false, true]) {
    const { raid, player } = setup(challenge), p = player('a', ...SAFE);
    raid.step(1000, [p]);
    assert.deepEqual([raid.opened(), raid.scene(1000, 'a').open], [false, false]);
    assert.equal(raid.forceSpawn(1000), true, '소환석은 봉인을 건너뛰어 문을 연다');
    assert.equal(raid.forceSpawn(1000), false);
    for (let now = 1100; now < 9000; now += 100) raid.step(now, [p]);
    const s = raid.scene(1200, 'a');
    assert.deepEqual([raid.opened(), s.open, s.part], [true, true, 'field']);
    assert.match(s.notice.text, /북쪽 심연의 문이 열렸습니다!/);
    assert.equal(raid.mobs.some(m => m.boss), false);
    assert.equal(raid.mob.receive({ by: 'a', amount: 1e9, now: 9000 }).damage, 0);
    assert.equal(raid.mobs.length, AREA.SPAWNS.length);
  }
});

test('심연의 방: 들어서면 감시자가 깨어나고, 잡몹 없이 2페이즈 보호막은 촉수 코어를 다 부숴야 그로기가 된다', () => {
  for (const challenge of [false, true]) {
    const { raid, player, paid, cleared } = setup(challenge, undefined, 'lair'), p = player('a', ...IN_LAIR), mode = ABYSSAL.modes[challenge ? 'challenge' : 'normal'];
    let now = 1000;
    assert.equal(raid.mobs.length, 0);
    raid.step(now, [p]);
    assert.deepEqual(raid.mobs.map(m => Boolean(m.boss)), [true]);
    assert.equal(raid.forceSpawn(now), false);
    assert.equal(raid.mob.maxHp, mode.wardenHp);
    raid.step(now += 100, [p]);
    raid.mob.receive({ by: 'a', amount: 1e9, now });
    assert.equal(raid.mob.hp, Math.ceil(mode.wardenHp * ABYSSAL.warden.phase2At));
    assert.deepEqual([raid.view(now).invincible, raid.view(now).cores], [true, mode.cores]);
    assert.equal(raid.mob.receive({ by: 'a', amount: 1e9, now }).damage, 0);
    for (const core of raid.field.cores()) core.receive({ by: 'a', amount: 1e9, now });
    raid.step(now += 100, [p]);
    assert.deepEqual([raid.view(now).state, raid.view(now).invincible], ['stun', false]);
    assert.equal(raid.mob.receive({ by: 'a', amount: 1e9, now }).killed, true);
    assert.deepEqual(cleared, ['a']);
    assert.equal(paid.at(-1).gold, mode.reward.gold);
    assert.ok(raid.respawnAt() > now);
    assert.ok(raid.clearFor('a', now));
    assert.equal(raid.summonable(), true);
  }
  assert.ok(ABYSSAL.modes.challenge.reward.gold > ABYSSAL.modes.normal.reward.gold);
});

test('감시자가 깨어난 방에서 가까이 다가가 여러 패턴을 돌려도 진행이 멈추지 않는다', () => {
  for (const challenge of [false, true]) {
    const { raid, player, hurts } = setup(challenge, undefined, 'lair'), p = player('a', abyss_lair.LAIR.x - 60, abyss_lair.LAIR.y);
    raid.step(1000, [p]);
    assert.equal(raid.scene(1000, 'a').awake, true);
    let now = 1000;
    for (; now < 40000; now += 100) { raid.step(now, [p]); raid.view(now); raid.scene(now, 'a'); }
    assert.ok(hurts.length > 0);
    // 2페이즈로 넘긴 뒤에도 동일
    raid.mob.receive({ by: 'a', amount: 1e9, now });
    for (const end = now + 20000; now < end; now += 100) { raid.step(now, [p]); raid.view(now); }
    assert.equal(raid.view(now).invincible, true);
  }
});

test('일반·도전 보상 차등: 재료·증표, 도전 칭호와 상위 각성석은 DB 를 다시 열어도 남는다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'gm-abyss-loot-')), 't.sqlite');
  const open = random => {
    const db = new DatabaseSync(file);
    const rewards = createRewards(db), equipment = createEquipment(db), dex = createDex(db, rewards, { maxed: id => equipment.anyMaxed(id) });
    const storage = createStorage(db, { rewards, equipment }), forge = createForge({ rewards, equipment, bagFull: (p, item) => storage.full(p, item) });
    const loot = createAbyssLoot({ rewards, equipment, forge, storage, dex, random });
    const qty = (id, item) => db.prepare('SELECT qty FROM materials WHERE character_id=? AND item=?').get(id, item)?.qty ?? 0;
    const gems = id => db.prepare("SELECT qty FROM potions WHERE character_id=? AND item_id='gem-abyss'").get(id)?.qty ?? 0;
    const flag = id => dex.flagged(id, ABYSSAL.challengeTitle);
    return { db, rewards, equipment, dex, loot, qty, gems, flag };
  };
  let env = open(() => 0.99);   // 확률 보상은 모두 빗나가는 운
  env.db.exec('CREATE TABLE IF NOT EXISTS characters (id TEXT PRIMARY KEY, species INTEGER)');
  const { normal, challenge } = ABYSSAL.modes;
  // 감시자 처치 → 보상까지 서버와 같은 연결
  for (const [id, hard] of [['n', false], ['c', true]]) {
    const raid = createAbyssal({ battle: { isDown: () => false, damagePlayer() {}, dodged() {}, view: () => ({ maxHp: 1000 }), threatOf: () => 1 }, rewards: env.rewards, part: 'lair', zone: LZ,
      onClear: by => env.loot.clear({ id: by, species: 0 }, raid.mode()) });
    raid.setMode(hard);
    const p = { id, zone: LZ, ...at(...IN_LAIR) };
    let now = 1000;
    raid.step(now, [p]); raid.step(now += 100, [p]);
    raid.mob.receive({ by: id, amount: 1e9, now });
    for (const core of raid.field.cores()) core.receive({ by: id, amount: 1e9, now });
    raid.step(now += 100, [p]);
    assert.equal(raid.mob.receive({ by: id, amount: 1e9, now }).killed, true);
  }
  assert.deepEqual([env.qty('n', 'abyssshard'), env.qty('n', 'abysstablet')], [normal.materials.abyssshard, normal.materials.abysstablet]);
  assert.deepEqual([env.qty('c', 'abyssshard'), env.qty('c', 'abysstablet')], [challenge.materials.abyssshard, challenge.materials.abysstablet]);
  assert.deepEqual([env.gems('n'), env.gems('c'), env.flag('n'), env.flag('c')], [0, 1, false, true], '첫 도전 처치는 각성석 확정');
  env.loot.clear({ id: 'c', species: 0 }, 'challenge');
  assert.equal(env.gems('c'), 1, '두 번째부터는 확률');
  env.db.close();
  env = open(() => 0);
  assert.deepEqual([env.gems('c'), env.flag('c'), env.qty('c', 'abyssshard')], [1, true, challenge.materials.abyssshard * 2]);
  env.loot.clear({ id: 'n', species: 0 }, 'normal');
  assert.equal(env.gems('n'), 0, '일반에서는 상위 각성석이 나오지 않는다');
  assert.equal(Object.keys(ABYSS_ITEMS).filter(item => env.equipment.owns('n', item)).length, 1, '6단계 장비 드랍');
  env.db.close();
  for (const key of ['xp', 'gold', 'shards']) {
    const ratio = challenge.reward[key] / normal.reward[key];
    assert.ok(ratio >= 1.5 && ratio <= 2, key + ' 배율 ' + ratio);
  }
});

test('6단계 장비: 태양 장비 수치에 배율만 얹고, 고유 효과·세트가 이어지며 상위 각성석은 일반 추첨에 없다', () => {
  for (const [id, sun] of Object.entries(SUN_ITEMS)) {
    const deep = SMITH_ITEMS[abyssId(id)];
    assert.equal(deep.attack, Math.round(sun.attack * ABYSS_TIER.statMult), id);
    assert.deepEqual([deep.tier, deep.slot, deep.species, deep.crit], [5, sun.slot, sun.species, sun.crit], id);
    assert.equal(GEAR_SKILLS[abyssId(id)], GEAR_SKILLS[id], id);
    assert.ok(deep.cost.tokens.warden > 0 && deep.cost.abysstablet > 0, id);
  }
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), equipment = createEquipment(db);
  for (const id of ['abyss-armor', 'sun-crown']) { equipment.grant('a', id); assert.equal(equipment.equip('a', SMITH_ITEMS[id].slot, id).ok, true, id); }
  assert.equal(equipment.total('a', 'hp'), SMITH_ITEMS['abyss-armor'].hp + SMITH_ITEMS['sun-crown'].hp + SUN_SET[2].hp);
  assert.equal(GEMS[ABYSSAL.challengeGem].boss, 'abyssal-hard');
  // 대장간 확정 제작: 증표·심해 재료·골드를 쓰고 6단계 무기를 받는다
  const forge = createForge({ rewards, equipment }), cost = SMITH_ITEMS['greatsword-abyss'].cost;
  forge.bossClear('b', ABYSSAL.token, cost.tokens.warden, { abyssshard: cost.abyssshard, abysstablet: cost.abysstablet });
  rewards.addGold('b', cost.gold);
  assert.equal(forge.craft({ player: { id: 'b', species: 0, name: 'b', zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y }, id: 'greatsword-abyss' }).ok, true);
  assert.equal(equipment.owns('b', 'greatsword-abyss'), true);
  assert.equal(rewards.material('b', 'abyssshard'), 0);
});

test('서버: 이벤트 맵 외형 상점 구매 영속 · 신전 입장 조건 · 도전 분리 · 소환석', async () => {
  assert.equal(PLACES.vanity, undefined);
  assert.equal(SHORE_PLACES.vanity.zone, 'shore');
  assert.equal(isBlocked('shore', SHORE_PLACES.vanity.x * 4.8, SHORE_PLACES.vanity.y * 2.7), false);
  assert.equal(near({ zone: 'shore', ...pct(796, 346) }, SHORE_PLACES.vanity), true);

  const dir = mkdtempSync(join(tmpdir(), 'gm-abyss-')), file = join(dir, 't.sqlite'), port = 23000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const json = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  const offline = async fn => { await stop(); const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000'); fn(db); db.close(); await start(); };
  await start();
  try {
    const a = await json('/join', { nickname: '심해', species: 0 });
    const door = db => db.prepare("UPDATE characters SET zone='desert',x=?,y=? WHERE id=?").run(ABYSS_DOOR.x / 4.8, (ABYSS_DOOR.y - 26) / 2.7, a.self);
    await offline(db => { door(db); db.prepare('INSERT INTO reward_progress (character_id,xp,gold) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET xp=excluded.xp,gold=excluded.gold').run(a.self, 50000000, 150000); });
    await json('/join', { id: a.token });
    assert.equal((await json('/village', { id: a.token, op: 'skin-buy', data: { skin: 'warrior_cat_pajama' } })).ok, true);
    assert.equal((await json('/village', { id: a.token, op: 'skin-equip', data: { skin: 'warrior_cat_pajama' } })).ok, true);
    const locked = await json('/abyssal', { id: a.token, action: 'list' });
    assert.deepEqual(locked.modes.map(m => m.unlocked), [false, false]);
    assert.equal((await json('/abyssal', { id: a.token, action: 'enter', difficulty: 'normal' })).ok, false);

    await offline(db => { door(db); db.prepare("INSERT INTO dex_kills VALUES (?,'anubis',1)").run(a.self); });
    await json('/join', { id: a.token });
    let out = await json('/abyssal', { id: a.token, action: 'list' });
    assert.deepEqual(out.modes.map(m => [m.unlocked, m.windowSec, m.chalice]), [[true, 10, 3], [false, 10, 5]]);
    assert.equal((await json('/abyssal', { id: a.token, action: 'enter', difficulty: '__proto__' })).ok, false);
    assert.equal((await json('/abyssal', { id: a.token, action: 'enter', difficulty: 'challenge' })).ok, false);

    await offline(db => {
      door(db); db.prepare("INSERT INTO dex_kills VALUES (?,'abyssal_warden',1)").run(a.self);
      db.prepare('INSERT OR REPLACE INTO potions (character_id,item_id,qty) VALUES (?,?,1)').run(a.self, SUMMON_STONE.id);
    });
    await json('/join', { id: a.token });
    out = await json('/abyssal', { id: a.token, action: 'enter', difficulty: 'challenge' });
    assert.equal(out.ok, true, JSON.stringify(out));
    let state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.deepEqual([state.zone, state.abyssal.mode, state.abyssal.lampWindow, state.abyssal.chalice.goal, state.boss], ['abyssal_sanctum', 'challenge', 10000, 5, null]);
    assert.ok(state.monsters.length >= 7);
    assert.equal(state.players.find(p => p.id === state.self).gear.cosmetic, 'warrior_cat_pajama', '구매한 스킨은 재접속 뒤에도 남는다');
    const summoned = await json('/village', { id: a.token, op: 'stone-use', data: {} });
    assert.equal(summoned.ok, true, JSON.stringify(summoned));
    state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.deepEqual([state.abyssal.open, state.boss], [true, null]);

    // 열린 북쪽 문까지 걸어가면 같은 난이도의 심연의 방, 서쪽 포탈로 돌아오면 문은 열린 채다
    const self = () => state.players.find(p => p.id === state.self);
    const walk = async (tx, ty, until) => {
      for (let i = 0; i < 250 && !until(); i++) {
        const dx = tx - self().x * 4.8, dy = ty - self().y * 2.7;
        state = await json('/move', { id: a.token, dx: Math.abs(dx) > 8 ? Math.sign(dx) : 0, dy: Math.abs(dy) > 8 ? Math.sign(dy) : 0 });
        await wait(40);
      }
    };
    await walk(520, 170, () => Math.abs(self().x * 4.8 - 520) <= 12 && Math.abs(self().y * 2.7 - 170) <= 12);
    await walk(520, 50, () => state.zone === 'abyssal_lair');
    assert.equal(state.zone, 'abyssal_lair', JSON.stringify([self(), state.life]));
    state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.deepEqual([state.abyssal.part, state.abyssal.mode, state.boss?.kind, state.boss?.maxHp], ['lair', 'challenge', 'abyssal', ABYSSAL.modes.challenge.wardenHp]);
    assert.deepEqual(state.monsters, [], '보스방에는 잡몹이 없다');
    await walk(30, 208, () => state.zone === 'abyssal_sanctum');
    assert.equal(state.zone, 'abyssal_sanctum');
    state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.deepEqual([state.abyssal.mode, state.abyssal.open], ['challenge', true]);

    // 봉인을 풀지 않은 채 보스방 좌표로 접속하면 사막의 신전 앞으로 돌려보낸다
    await offline(db => db.prepare("UPDATE characters SET zone='abyssal_lair',x=?,y=? WHERE id=?").run(abyss_lair.ENTRY.x / 4.8, abyss_lair.ENTRY.y / 2.7, a.self));
    await json('/join', { id: a.token });
    await json('/move', { id: a.token, dx: 0, dy: 0 });
    state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.deepEqual([state.zone, state.abyssal], ['desert', undefined]);
  } finally { child.kill(); }
});
