import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createRaid, ROOMS, isRoom, cooldownText, FIGHTING_TEXT } from './raid.mjs';
import { createParty } from './party.mjs';
import { backupNow } from './backup.mjs';
import { mmss, PORTALS, baseZone, canStand } from './maps.mjs';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { BOSS, MUSH, GOLEM, MONSTER, DARK_MOBS, VOLCANO_MOBS, SKILL2_UNLOCK_LEVEL, SKILL_UNLOCK_LEVEL, GEAR_SKILLS, BOSS_PERSONAL_COOLDOWN, CHALLENGE } from './balance.mjs';
import { CATALOG } from './equipment.mjs';

const setup = (over = {}) => {
  const db = new DatabaseSync(':memory:'), party = createParty(), removed = [], setups = [];
  const create = () => { const boss = { until: 0, engaged: false, respawnAt: () => boss.until, view: () => ({ engaged: boss.engaged }) }; return { boss }; };
  const raid = createRaid({ db, party, create, setup: inst => { inst.challenge = true; setups.push(inst.key); }, remove: inst => removed.push(inst.key), ...over });
  return { db, party, raid, removed, setups };
};
const at = (id, zone = 'boss') => ({ id, zone, x: 50, y: 50 });

test('같은 보스방 문으로 들어가도 솔로·파티마다 방이 따로 열린다', () => {
  const { raid, party } = setup();
  party.invite('c', 'd', 0); party.accept('d', 1);
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => at(id));
  raid.update(1000, [a, b, c, d]);
  assert.deepEqual([a.zone, b.zone, c.zone, d.zone], ['boss#1', 'boss#2', 'boss#3', 'boss#3']);
  assert.equal(raid.all().length, 3);
  assert.notEqual(raid.get(a.zone).boss, raid.get(b.zone).boss);
  assert.deepEqual([raid.holds('boss#3', 'd'), raid.holds('boss#1', 'b')], [true, false]);
  assert.deepEqual([baseZone('boss#12'), baseZone('village'), isRoom('throne#2'), isRoom('village')], ['boss', 'village', true, false]);
});

test('재도전 대기는 처치한 캐릭터에게만, 보스별로 걸리고 DB·백업에 남는다', () => {
  const { db, raid, party } = setup(), now = 5_000_000;
  assert.deepEqual(BOSS_PERSONAL_COOLDOWN, { boss: 180000, mushroom: 240000, altar: 300000, throne: 300000, anubis: 300000, abyssal_lair: 300000, sky_citadel: 0 });
  raid.penalize('boss#1', 'a', now);
  assert.deepEqual([raid.remaining('boss', 'a', now), raid.remaining('boss', 'b', now), raid.remaining('mushroom', 'a', now)], [180000, 0, 0]);
  const a = at('a'), b = at('b');
  assert.deepEqual(raid.check(a, now), { ok: false, reason: 'cooldown', text: cooldownText(180000) });
  assert.ok(cooldownText(180000).includes(mmss(180000)));
  const { ejected } = raid.update(now + 1, [a, b]);
  assert.deepEqual(ejected.map(e => e.player.id), ['a']);
  assert.deepEqual([a.zone, b.zone], ['village', 'boss#1']);
  assert.equal(raid.remaining('boss', 'a', now + 180000), 0);
  db.exec('CREATE TABLE characters (id TEXT)'); db.exec("INSERT INTO characters VALUES ('a')");
  const dir = mkdtempSync(join(tmpdir(), 'gm-raid-'));
  try {
    const copy = new DatabaseSync(join(dir, backupNow(db, dir)));
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM boss_cooldown').get().n, 1);
    copy.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const again = createRaid({ db, party, create: () => ({}) });
  assert.equal(again.remaining('boss', 'a', now + 1000), 179000);
});

test('모두 나가거나 접속이 끊기면 빈 방을 치우고, 한 명이라도 남으면 유지한다', () => {
  const { raid, party, removed } = setup();
  party.invite('a', 'm', 0); party.accept('m', 1);
  const a = at('a'), m = at('m');
  raid.update(1000, [a, m]);
  a.zone = 'village';
  raid.update(1100, [a, m]);
  assert.deepEqual([removed.length, raid.all().length], [0, 1]);
  raid.update(1200, [a]);   // m 접속 종료
  assert.deepEqual([removed, raid.all().length], [['boss#1'], 0]);
  for (let i = 0; i < 200; i++) { const p = at('p' + i); raid.update(2000 + i, [p]); }
  raid.update(3000, []);
  assert.deepEqual([raid.all().length, removed.length], [0, 201]);
});

test('파티원은 싸우는 방에만 합류하고, 난이도가 다르면 막는다. GM 은 대기를 받지 않는다', () => {
  const { raid, party, setups } = setup({ exempt: id => id === 'gm' });
  party.invite('a', 'm', 0); party.accept('m', 1);
  const a = at('a'), m = at('m');
  assert.equal(raid.enter(a, 0, { challenge: true }).key, 'boss#1');
  assert.deepEqual(setups, ['boss#1']);
  assert.deepEqual(raid.check(m, 0, { challenge: false }), { ok: false, reason: 'fighting', text: FIGHTING_TEXT });
  assert.equal(raid.enter(m, 0).key, 'boss#1', '걸어 들어오면 파티 방으로');
  raid.get('boss#1').boss.until = 999999;   // 처치된 방에는 새로 온 파티원을 넣지 않는다
  assert.equal(raid.enter(at('m'), 0).key, 'boss#2');
  raid.penalize('boss', 'gm', 0);
  assert.equal(raid.remaining('boss', 'gm', 1), 0);
});

test('밀려난 자리는 방 밖의 걸을 수 있는 곳', () => {
  for (const [zone, { out }] of Object.entries(ROOMS)) { assert.equal(isRoom(out.zone), false, zone); assert.ok(canStand(out.zone, out.x, out.y), zone); }
});

test('존별 난이도 계단: 초원 → 어두운 숲 HP 5배 안팎, 화산은 그 위 3배 안팎', () => {
  const avg = (list, key) => list.reduce((s, m) => s + m[key], 0) / list.length;
  const meadow = Object.values(MONSTER.types).filter(m => m.tier === 2);
  const dark = [DARK_MOBS.poison_slime, DARK_MOBS.moss_goblin];
  const volcano = [VOLCANO_MOBS.poison_slime, VOLCANO_MOBS.moss_goblin];
  const within = (v, lo, hi) => assert.ok(v >= lo && v <= hi, v + ' 은(는) ' + lo + '~' + hi + ' 밖');
  within(avg(dark, 'hp') / avg(meadow, 'hp'), 5, 6);
  within(avg(dark, 'damage') / avg(meadow, 'damage'), 3.9, 4.8);
  within(avg(volcano, 'hp') / avg(dark, 'hp'), 2.8, 3.3);
  within(avg(volcano, 'damage') / avg(dark, 'damage'), 1.8, 2.2);
  const risks = Object.values(PORTALS).flat().filter(p => p[4]).map(p => p[4]);
  assert.deepEqual([...new Set(risks)].sort(), ['green', 'orange', 'red']);
});

test('해금 조건: E Lv.3, R Lv.5, 보스 장비 효과는 실제 장비에만', () => {
  assert.deepEqual([SKILL2_UNLOCK_LEVEL, SKILL_UNLOCK_LEVEL], [3, 5]);
  for (const id of Object.keys(GEAR_SKILLS)) assert.ok(CATALOG[id], id);
});

test('서버: A·B가 각자 보스를 상대하고, A의 처치·대기는 B에게 영향이 없다. 챌린지는 광폭화까지', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-inst-')), file = join(dir, 'r.sqlite'), port = 8100 + Math.floor(Math.random() * 500);
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { BOSS, BOSS_PERSONAL_COOLDOWN, CHALLENGE, RECALL } from '${url('balance.mjs')}';
import { PLACES, SPAWN, TRAVEL } from '${url('maps.mjs')}';
Object.assign(BOSS, { hp: 60, radius: 2000, firstDelayMs: 600000 });
BOSS.enrage.at = 0; CHALLENGE.extra.boss = []; CHALLENGE.damage = 0.01;
BOSS_PERSONAL_COOLDOWN.boss = 5000; CHALLENGE.berserk.afterMs.boss = 700;
Object.assign(RECALL, { castMs: 50, cooldownMs: 0 });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });
TRAVEL.find(t => t.id === 'kkurtan').need = [];`);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
  t.after(async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  const join_ = nickname => post('/join', { nickname, species: 0 });
  const view = who => post('/move', { id: who.token, dx: 0, dy: 0 });
  const travel = (who, difficulty) => post('/travel', { id: who.token, action: 'go', dest: 'kkurtan', ...(difficulty && { difficulty }) });
  const goHome = async who => {
    await post('/recall', { id: who.token });
    for (let i = 0; i < 40; i++) { await sleep(100); if ((await view(who)).zone === 'village') return; }
    assert.fail('귀환하지 못했다');
  };
  const a = await join_('에이'), b = await join_('비비');
  const [inA, inB] = await Promise.all([travel(a), travel(b)]);
  assert.deepEqual([inA.zone, inB.zone], ['boss', 'boss']);
  let va = await view(a), vb = await view(b);
  assert.deepEqual([va.boss.hp, va.boss.maxHp, vb.boss.hp, vb.boss.maxHp], [60, 60, 60, 60]);
  assert.deepEqual([va.players.map(p => p.name), vb.players.map(p => p.name)], [['에이'], ['비비']], '서로의 방은 보이지 않는다');
  for (let i = 0; i < 60 && va.boss.state !== 'dead'; i++) { await post('/attack', { id: a.token }).catch(() => {}); await sleep(250); va = await view(a); await view(b); }
  assert.equal(va.boss.state, 'dead');
  vb = await view(b);
  assert.deepEqual([vb.boss.state === 'dead', vb.boss.hp], [false, 60], 'B의 보스는 그대로');
  assert.ok(va.raid.boss > 2000 && va.raid.boss <= 5000, String(va.raid.boss));
  assert.equal(vb.raid.boss, 0);
  await goHome(a); await goHome(b);
  assert.equal((await travel(a)).reason, 'cooldown');
  const entry = (await post('/travel', { id: a.token, action: 'list' })).list.find(r => r.id === 'kkurtan');
  assert.equal(entry.status, 'respawn'); assert.ok(entry.respawnRemainMs > 500);
  assert.equal((await post('/travel', { id: b.token, action: 'list' })).list.find(r => r.id === 'kkurtan').status, 'alive');
  assert.equal((await travel(b)).zone, 'boss');
  assert.equal((await view(b)).boss.hp, 60);
  // 대기가 끝난 A는 다시 들어갈 수 있다. 챌린지: 체력 5.5배, 제한 시간이 지나면 광폭화
  await sleep(entry.respawnRemainMs + 200);
  assert.equal((await view(a)).raid.boss, 0);
  await view(b);
  const rc = await travel(a, 'challenge'); assert.equal(rc.zone, 'boss', JSON.stringify(rc));
  let vc = await view(a);
  assert.deepEqual([vc.boss.challenge, vc.boss.maxHp, vc.boss.berserk], [true, Math.round(60 * CHALLENGE.hp), false]);
  // 남은 시간은 방이 생긴 뒤 응답까지 흐른 만큼 줄어 있을 수 있다
  assert.ok(vc.boss.berserkIn > 0 && vc.boss.berserkIn <= 700, String(vc.boss.berserkIn));
  assert.equal((await view(b)).boss.maxHp, 60, '다른 방의 일반 보스는 그대로');
  await post('/attack', { id: a.token });
  for (let i = 0; i < 20 && !vc.boss.berserk; i++) { await sleep(150); vc = await view(a); }
  assert.equal(vc.boss.berserk, true);
});

test('경험치 곡선: Lv.9 까지는 그대로, 그 뒤 가팔라지며 기존 캐릭터 레벨은 유지', async () => {
  const { needFor, levelInfo, fromOldCurve } = await import('./rewards.mjs');
  assert.equal(needFor(9), 500);
  assert.equal(needFor(10), 688);
  assert.equal(needFor(20), 3938);
  const oldTotal = level => { let t = 0; for (let l = 1; l < level; l++) t += 50 * l + 50; return t; };
  for (const level of [1, 9, 10, 14, 30]) {
    const before = oldTotal(level) + Math.floor((50 * level + 50) / 2), after = levelInfo(fromOldCurve(before));
    assert.equal(after.level, level);
    assert.ok(Math.abs(after.levelXp / after.nextXp - 0.5) < 0.01);
  }
});
