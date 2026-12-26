import test from 'node:test';
import assert from 'node:assert/strict';
import { finalAttack } from './formulas.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createMobility } from './mobility.mjs';
import { createStats } from './stats.mjs';
import { createBoss, crashAt, castCharge, knock, BOSS_ID } from './boss.mjs';
import { createProjectiles, meleeTargets, nearest } from './combat.mjs';
import { BOSS, PLAYER } from './balance.mjs';
import { ARENA, BOSS_SPAWN, ZONES, canStand } from './maps.mjs';

const HOME = [BOSS_SPAWN.x * 4.8, BOSS_SPAWN.y * 2.7];
const px = o => [o.x * 4.8, o.y * 2.7];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// random=0 이면 돌진, 0.99 면 배치기가 뽑힌다(첫 패턴은 늘 돌진)
function setup({ random = () => 0, config = BOSS } = {}) {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), stats = createStats(db, rewards);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id) });
  const boss = createBoss({ battle, rewards, config, random });
  return { db, rewards, stats, battle, boss, mobility: createMobility({ battle }) };
}
const hero = (dx, dy, over = {}) => ({ id: 'a', species: 0, zone: 'boss', x: (HOME[0] + dx) / 4.8, y: (HOME[1] + dy) / 2.7, dir: 'right', flip: false, facing: 1, ...over });
const hit = (battle, mob, amount, now, by = 'a') => battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });
// 30ms 간격으로 상태가 want 가 될 때까지 돌리고 그 시각을 돌려준다
function until(boss, players, want, from = 0, limit = 20000) {
  for (let now = from; now <= from + limit; now += 30) { boss.step(now, players); if (boss.view(now).state === want) return now; }
  assert.fail(`${want} 상태가 되지 않음: ${boss.view(from + limit).state}`);
}
const run = (boss, players, from, ms) => { for (let now = from; now <= from + ms; now += 30) boss.step(now, players); return from + ms; };

test('보스는 중앙 제단에서 가득 찬 체력으로 대기한다', () => {
  const { boss } = setup(), v = boss.view(0);
  assert.deepEqual(px(boss.mob), HOME);
  assert.deepEqual([v.id, v.name, v.state, v.hp, v.maxHp, v.engaged], [BOSS_ID, '꾸르탄', 'idle', BOSS.hp, BOSS.hp, false]);
});

test('아레나 기둥 4개·외벽은 충돌, 중앙은 비어 있다', () => {
  assert.equal(crashAt(...HOME), null);
  for (const o of ZONES.boss.objects.filter(o => o.sprite === 'pillar_0')) assert.equal(crashAt(o.x, o.y - 4), 'obstacle', `${o.x},${o.y}`);
  for (const [x, y] of [[ARENA.x, ARENA.y - ARENA.ry + 5], [ARENA.x + ARENA.rx - 5, ARENA.y], [ARENA.x, ARENA.y + ARENA.ry - 5]]) assert.ok(crashAt(x, y), `${x},${y}`);
});

test('돌진 도착점 계산: 벽에 닿으면 crash, 거리가 모자라면 null', () => {
  const far = castCharge(...HOME, 1, 0, 300);
  assert.ok(far.crash && far.distance < 220 && crashAt(far.x, far.y) === null);
  assert.deepEqual([castCharge(...HOME, 1, 0, 40).crash, castCharge(...HOME, 1, 0, 40).distance], [null, 40]);
});

test('멀리 있으면 전투를 시작하지 않고, 다가가면 시작한다', () => {
  const { boss } = setup(), me = hero(0, 100);
  run(boss, [me], 0, 6000);
  assert.deepEqual([boss.view(6000).engaged, boss.view(6000).state, px(boss.mob)], [false, 'idle', HOME]);
  me.y = (HOME[1] + 60) / 2.7;
  boss.step(6030, [me]);
  assert.equal(boss.view(6030).engaged, true);
});

test('때리면 멀리서도 전투가 시작된다', () => {
  const { boss, battle } = setup(), me = hero(0, 100);
  hit(battle, boss.mob, 10, 0);
  assert.equal(boss.view(0).engaged, true);
  run(boss, [me], 0, 600);
  assert.equal(boss.view(600).state, 'walk');
  assert.ok(px(boss.mob)[1] > HOME[1]);
});

test('어그로: 피해를 더 많이 준 사람을 노리고, 쓰러지면 다른 사람을 노린다', () => {
  const { boss, battle } = setup(), a = hero(-60, 0), b = hero(70, 0, { id: 'b' });
  hit(battle, boss.mob, 10, 0, 'a'); hit(battle, boss.mob, 50, 0, 'b');
  boss.step(30, [a, b]);
  assert.equal(boss.view(30).target, 'b');
  battle.damagePlayer(b, 9999, 40);
  boss.step(60, [a, b]);
  assert.equal(boss.view(60).target, 'a');
});

test('응답이 끊긴 접속자와 다른 구역 사람은 노리지 않는다', () => {
  const { boss } = setup(), stale = hero(20, 0, { seen: 0 }), village = hero(20, 0, { id: 'v', zone: 'village' });
  boss.step(BOSS.targetTimeoutMs + 100, [stale, village]);
  assert.equal(boss.view(BOSS.targetTimeoutMs + 100).engaged, false);
});

test('체력은 인원수에 맞춰 늘고 사람이 줄어도 줄지 않는다', () => {
  const { boss } = setup(), players = [hero(0, 100), hero(10, 100, { id: 'b' }), hero(-10, 100, { id: 'c' })];
  boss.step(0, players);
  assert.equal(boss.mob.maxHp, BOSS.hp + 2 * BOSS.hpPerExtraPlayer);
  boss.step(30, players.slice(0, 1));
  assert.deepEqual([boss.mob.hp, boss.mob.maxHp], [BOSS.hp + 2 * BOSS.hpPerExtraPlayer, BOSS.hp + 2 * BOSS.hpPerExtraPlayer]);
});

test('돌진 예고: 1초 동안 제자리에서 방향을 고정하고 예고선을 알려 준다', () => {
  const { boss } = setup(), me = hero(0, 60);
  const t = until(boss, [me], 'charge_windup');
  const v = boss.view(t);
  assert.equal(v.duration, 1000);
  assert.ok(v.plan.toY > v.plan.fromY + 60 && Math.abs(v.plan.toX - v.plan.fromX) < 2);
  me.x = (HOME[0] + 60) / 4.8;                          // 예고 뒤에 피해도 방향은 그대로
  const at = px(boss.mob);
  run(boss, [me], t, 960);
  assert.deepEqual(px(boss.mob), at);
  assert.equal(boss.view(t + 960).plan.toX, v.plan.toX);
});

test('돌진에 맞으면 큰 피해를 한 번 받고 밀려난다', () => {
  const { boss, battle } = setup(), me = hero(0, 60);
  const t = until(boss, [me], 'charge_windup'), before = px(me);
  const moved = [];
  for (let now = t; now < t + 2500; now += 30) moved.push(...boss.step(now, [me]));
  assert.equal(battle.view('a', t + 2500).hp, PLAYER.hp - BOSS.charge.damage);
  assert.equal(moved.length, 1);
  assert.ok(dist(px(me), before) > 15);
  assert.equal(canStand('boss', me.x, me.y), true);
});

test('예고 뒤에 옆으로 비키면 돌진을 피한다', () => {
  const { boss, battle } = setup(), me = hero(0, 60);
  const t = until(boss, [me], 'charge_windup');
  me.x = (HOME[0] + 60) / 4.8;
  run(boss, [me], t, 2000);
  assert.equal(battle.view('a', t + 2000).hp, PLAYER.hp);
});

test('외벽에 부딪치면 1.5초 그로기 뒤 회복한다', () => {
  const { boss } = setup(), me = hero(0, 60);
  const g = until(boss, [me], 'groggy');
  assert.equal(boss.view(g).crash, 'wall');
  boss.step(g + BOSS.groggyMs - 30, [me]);
  assert.equal(boss.view(g + BOSS.groggyMs - 30).state, 'groggy');
  boss.step(g + BOSS.groggyMs, [me]);
  assert.equal(boss.view(g + BOSS.groggyMs).state, 'recover');
});

test('모서리 기둥 4개에 부딪쳐도 그로기가 된다', () => {
  for (const o of ZONES.boss.objects.filter(o => o.sprite === 'pillar_0')) {
    const { boss } = setup();
    const me = hero((o.x - HOME[0]) * 0.55, (o.y - 4 - HOME[1]) * 0.55);
    const g = until(boss, [me], 'groggy');
    assert.equal(boss.view(g).crash, 'obstacle', `${o.x},${o.y}`);
    assert.equal(crashAt(...px(boss.mob)), null);
  }
});

test('부딪치지 않는 돌진은 그로기 없이 끝난다', () => {
  const { boss } = setup({ config: { ...BOSS, charge: { ...BOSS.charge, distance: 30 } } }), me = hero(50, 0);
  const t = until(boss, [me], 'charge');
  const from = boss.view(t).plan.fromX;
  const end = until(boss, [me], 'recover', t);
  assert.equal(boss.view(end).crash, null);
  assert.ok(Math.abs(px(boss.mob)[0] - from - 30) < 1);
});

test('그로기 중에는 받는 피해가 1.5배다', () => {
  const { boss, battle } = setup(), me = hero(0, 60);
  const g = until(boss, [me], 'groggy'), before = boss.mob.hp;
  hit(battle, boss.mob, 20, g);
  assert.equal(before - boss.mob.hp, 30);
  assert.equal(battle.hits.at(-1).damage, 30);
  const r = until(boss, [me], 'recover', g), mid = boss.mob.hp;
  hit(battle, boss.mob, 20, r);
  assert.equal(mid - boss.mob.hp, 20);
});

// 첫 돌진을 흘려보내고 배치기 예고까지 진행한다
function toFlop(extra = []) {
  const env = setup({ random: () => 0.99 });
  const me = hero(0, -60);
  const r = until(env.boss, [me, ...extra], 'recover');
  Object.assign(me, hero(0, 60));
  const t = until(env.boss, [me, ...extra], 'flop_windup', r);
  return { ...env, me, t };
}

test('배치기 예고: 1.5초, 대상 자리에 원을 그린다', () => {
  const { boss, me, t, battle } = toFlop();
  const v = boss.view(t), before = battle.view('a', t).hp;
  assert.equal(v.duration, 1500);
  assert.equal(v.plan.radius, BOSS.flop.radius);
  assert.ok(dist([v.plan.toX, v.plan.toY], px(me)) < 6);
  run(boss, [me], t, 1440);
  assert.equal(battle.view('a', t + 1440).hp, before);
});

test('배치기: 원 안의 모든 사람이 피해를 받고 밖으로 밀려난다', () => {
  const near = hero(20, 62, { id: 'b' });
  const { boss, me, t, battle } = toFlop();
  const hpA = battle.view('a', t).hp, at = boss.view(t).plan;
  Object.assign(near, { x: (at.toX + 30) / 4.8, y: at.toY / 2.7 });
  run(boss, [me, near], t, 1600);
  assert.equal(battle.view('a', t + 1600).hp, hpA - BOSS.flop.damage);
  assert.equal(battle.view('b', t + 1600).hp, PLAYER.hp - BOSS.flop.damage);
  assert.ok(dist(px(near), [at.toX, at.toY]) > 50);
  assert.ok(dist(px(boss.mob), [at.toX, at.toY]) < 1);
});

test('배치기: 원 밖으로 나가면 피한다', () => {
  const { boss, me, t, battle } = toFlop();
  const hp = battle.view('a', t).hp, at = boss.view(t).plan;
  Object.assign(me, { x: (at.toX + BOSS.flop.radius + 4) / 4.8, y: at.toY / 2.7 });
  run(boss, [me], t, 1600);
  assert.equal(battle.view('a', t + 1600).hp, hp);
});

test('배치기: 구르기 무적이면 피해도 넉백도 없다', () => {
  const { boss, me, t, battle } = toFlop();
  const hp = battle.view('a', t).hp;
  run(boss, [me], t, 1440);
  me.invulnUntil = t + 1700;
  const before = px(me);
  run(boss, [me], t + 1470, 150);
  assert.equal(battle.view('a', t + 1650).hp, hp);
  assert.deepEqual(px(me), before);
});

test('공중에 뜬 동안에는 맞지 않는다', () => {
  const { boss, me, t, battle } = toFlop();
  run(boss, [me], t, 900);
  const hp = boss.mob.hp, count = battle.hits.length;
  hit(battle, boss.mob, 50, t + 900);
  assert.deepEqual([boss.mob.hp, battle.hits.length, boss.mob.airborne], [hp, count, true]);
  run(boss, [me], t + 930, 900);
  hit(battle, boss.mob, 50, t + 1830);
  assert.equal(boss.mob.hp, hp - 50);
});

test('같은 패턴은 세 번 연속 나오지 않는다', () => {
  for (const random of [() => 0, () => 0.99]) {
    const { boss, battle } = setup({ random }), me = hero(60, 0), seen = [];
    let last = '';
    for (let now = 0; now < 60000; now += 30) {
      battle.heal('a', 999); boss.step(now, [me]);
      const s = boss.view(now).state;
      if (s !== last && s.endsWith('_windup')) seen.push(s);
      last = s;
    }
    assert.ok(seen.length >= 6, String(seen.length));
    seen.forEach((s, i) => assert.ok(i < 2 || !(s === seen[i - 1] && s === seen[i - 2]), seen.join()));
  }
});

test('보스는 걷거나 착지해도 벽·기둥 안으로 들어가지 않는다', () => {
  const { boss, battle } = setup({ random: Math.random }), me = hero(0, 90);
  hit(battle, boss.mob, 1, 0);
  for (let now = 0; now < 90000; now += 30) {
    if (now % 2100 === 0) Object.assign(me, hero(Math.cos(now) * 100, Math.sin(now * 3) * 100));
    battle.heal('a', 999); boss.step(now, [me]);
    if (boss.view(now).state !== 'dead') assert.equal(crashAt(...px(boss.mob)), null, `${now} ${boss.view(now).state} ${px(boss.mob)}`);
  }
});

test('처치 보상: 피해를 준 모두가 경험치·골드를 한 번 받는다(쓰러진 사람 포함)', () => {
  const { boss, battle, rewards } = setup();
  hit(battle, boss.mob, 100, 0, 'a'); hit(battle, boss.mob, 100, 0, 'b');
  battle.damagePlayer({ id: 'a', zone: 'boss' }, 9999, 10);
  assert.equal(hit(battle, boss.mob, 99999, 20, 'b'), true);
  assert.equal(hit(battle, boss.mob, 99999, 30, 'b'), false);
  for (const id of ['a', 'b']) assert.deepEqual([rewards.progress(id).xp, rewards.progress(id).gold], [BOSS.reward.xp, BOSS.reward.gold]);
  assert.equal(rewards.progress('c').xp, 0);
  assert.equal(rewards.drops().length, 0);
  assert.equal(boss.view(20).state, 'dead');
});

test('보스 보상으로 레벨업하면 스탯 포인트 3을 받고 투자할 수 있다', () => {
  const { boss, battle, stats } = setup();
  hit(battle, boss.mob, 99999, 0);
  assert.equal(stats.get('a').statPoints, 3);
  const base = battle.progress({ id: 'a', species: 0 }).attack;
  assert.equal(stats.allocate('a', { str: 2, vit: 1 }).ok, true);
  assert.equal(battle.progress({ id: 'a', species: 0 }).attack, finalAttack({ base, stat: 2 }));
  assert.equal(stats.allocate('a', { str: 1 }).reason, 'points');
});

test('처치 30초 뒤 가득 찬 체력으로 제단에 다시 나온다', () => {
  const { boss, battle, rewards } = setup(), me = hero(0, 110);
  hit(battle, boss.mob, 99999, 1000);
  boss.step(1000 + BOSS.respawnMs - 30, [me]);
  assert.deepEqual([boss.mob.hp, boss.view(1000 + BOSS.respawnMs - 30).state], [0, 'dead']);
  boss.step(1000 + BOSS.respawnMs, [me]);
  assert.deepEqual([boss.mob.hp, boss.mob.maxHp, boss.view(1000 + BOSS.respawnMs).state], [BOSS.hp, BOSS.hp, 'idle']);
  assert.deepEqual(px(boss.mob), HOME);
  // 새 판의 보상 대상은 새로 센다
  hit(battle, boss.mob, 99999, 40000, 'b');
  assert.deepEqual([rewards.progress('a').xp, rewards.progress('b').xp], [BOSS.reward.xp, BOSS.reward.xp]);
});

test('레이드에서 쓰러진 사람은 5초 뒤 마을에서 부활한다', () => {
  const { battle } = setup(), me = hero(0, 60);
  battle.damagePlayer(me, 9999, 1000);
  battle.step(1000 + PLAYER.respawnMs - 1, [me]);
  assert.equal(me.zone, 'boss');
  assert.deepEqual(battle.step(1000 + PLAYER.respawnMs, [me]), [me]);
  assert.deepEqual([me.zone, battle.view('a', 6000).hp], ['village', PLAYER.hp * 0.8]);
});

test('아레나가 5초 비면 체력과 위치가 복구된다', () => {
  const { boss, battle } = setup(), me = hero(0, 70);
  hit(battle, boss.mob, 200, 0);
  run(boss, [me], 0, 900);
  me.zone = 'village';
  run(boss, [me], 930, BOSS.resetMs - 100);
  assert.equal(boss.mob.hp, BOSS.hp - 200);
  run(boss, [me], 930 + BOSS.resetMs - 70, 200);
  assert.deepEqual([boss.mob.hp, boss.view(6200).engaged, px(boss.mob)], [BOSS.hp, false, HOME]);
});

test('넉백은 벽을 넘지 않는다', () => {
  const me = hero(0, 0, { x: (ARENA.x + ARENA.rx - 12) / 4.8 });
  knock(me, 1, 0, 80);
  assert.ok(px(me)[0] <= ARENA.x + ARENA.rx && canStand('boss', me.x, me.y));
});

test('큰 몸: 평타·투사체가 가장자리에 닿는다', () => {
  const { boss } = setup();
  const from = hero(-(24 + 28 - 1), 0);
  assert.equal(meleeTargets([boss.mob], from, 'right', false).length, 1);
  assert.equal(nearest([boss.mob], hero(-160, 0), 150), boss.mob);
  const hitList = [];
  const shots = createProjectiles({ mobs: [boss.mob], hurt: m => hitList.push(m) });
  shots.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a' }, from: hero(-80, 24), aim: [1, 0], damage: 5, now: 0 });
  shots.step(2000);
  assert.equal(hitList.length, 1);
});

test('서버: 아레나 입장, 보스 상태 방송, 공격이 체력에 반영된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-boss-')), file = join(dir, 'db.sqlite');
  const seed = new DatabaseSync(file); seed.exec('PRAGMA busy_timeout=5000');
  seed.exec("CREATE TABLE characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, facing INTEGER NOT NULL, zone TEXT NOT NULL DEFAULT 'village')");
  seed.prepare('INSERT INTO characters VALUES (?,?,?,?,?,?,?,?)').run('t', 'r', 'Raider', 10, BOSS_SPAWN.x, (HOME[1] + 70) / 2.7, 1, 'boss');
  seed.close();
  const port = 18790, child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file }, stdio: 'ignore' });
  const post = async (url, body) => { const r = await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    for (const file of ['/boss-view.mjs', '/boss-juice.mjs', '/boss/boss_rig_v2.3.json', '/boss/idle_0.png', '/boss/down_3.png']) assert.equal((await fetch(`http://127.0.0.1:${port}${file}`)).status, 200, file);
    let { data } = await post('/join', { id: 't' });
    const id = data.token;
    assert.equal(data.zone, 'boss');
    assert.deepEqual([data.boss.name, data.boss.hp, data.boss.maxHp, data.monsters.length], ['꾸르탄', BOSS.hp, BOSS.hp, 0]);
    await post('/move', { id, dx: 0, dy: -1 });
    assert.equal((await post('/attack', { id })).status, 200);
    await new Promise(r => setTimeout(r, 900));
    data = (await post('/move', { id, dx: 0, dy: 0 })).data;
    assert.ok(data.boss.hp < BOSS.hp, String(data.boss.hp));
    assert.equal(data.boss.engaged, true);
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});

test('처치 안내는 피해를 준 사람에게만 6초 동안 보인다', () => {
  const { boss } = setup();
  boss.mob.receive({ by: 'a', amount: 120, now: 1000 });
  boss.mob.receive({ by: 'z', amount: 0, now: 1000 });
  boss.mob.receive({ by: 'b', amount: 100000, now: 2000 });
  const a = boss.clearFor('a', 2100), b = boss.clearFor('b', 2100);
  assert.equal(a.count, 2);
  assert.equal(a.share + b.share, 100);
  assert.equal(a.gold, BOSS.reward.gold);
  assert.equal(boss.clearFor('z', 2100), null);
  assert.equal(boss.clearFor('a', 8000), null);
});

// ── 2페이즈 ──
const E = BOSS.enrage;
const NO_ADDS = { ...BOSS, enrage: { ...E, adds: { ...E.adds, waves: [] } } };
const half = (battle, boss, now) => hit(battle, boss.mob, Math.ceil(boss.mob.maxHp / 2), now);
test('체력 50% 이하가 되는 순간 한 번만 광폭화하고, 초기화하면 풀린다', () => {
  const { battle, boss } = setup(), players = [hero(-60, 0)];
  boss.step(0, players);
  hit(battle, boss.mob, BOSS.hp / 2 - 1, 10);
  assert.equal(boss.view(10).enraged, false);
  hit(battle, boss.mob, 1, 20);
  assert.deepEqual([boss.view(20).state, boss.view(20).enraged, boss.view(20).duration], ['roar', true, E.roarMs]);
  const seq = boss.view(20).seq;
  hit(battle, boss.mob, 10, 30);
  assert.equal(boss.view(30).seq, seq);
  boss.reset(100);
  assert.equal(boss.view(100).enraged, false);
});

test('2페이즈 첫 패턴은 연속 내려찍기 3번, 넓은 원 안이면 큰 피해와 넉백', () => {
  assert.ok(E.leap.radius > BOSS.flop.radius && E.leap.windupMs >= 600 && E.leap.windupMs <= 750);
  const { battle, boss } = setup({ config: NO_ADDS }), me = hero(-60, 0, { species: 10 }), players = [me];
  boss.step(0, players); half(battle, boss, 10);
  let now = until(boss, players, 'leap_windup', 40);
  const first = boss.view(now);
  assert.equal(first.plan.radius, E.leap.radius);
  const before = px(me), hp = battle.view('a', now).hp;
  now = until(boss, players, 'leap_impact', now);
  assert.equal(hp - battle.view('a', now).hp, E.leap.damage);
  assert.ok(dist(before, px(me)) > 30);
  let slams = 1;
  for (let i = 0; i < 2; i++) { now = until(boss, players, 'leap_windup', now); me.x = (HOME[0] - 150) / 4.8; now = until(boss, players, 'leap_impact', now); slams++; }
  assert.equal(slams, E.leap.count);
  now = until(boss, players, 'recover', now);
});

test('광폭화하면 돌진 예고가 약 15% 짧아진다', () => {
  const { battle, boss } = setup(), players = [hero(-150, 0, { invulnUntil: 1e9 })];
  boss.step(0, players); half(battle, boss, 10);
  let now = until(boss, players, 'leap_windup', 40);
  now = until(boss, players, 'recover', now);
  now = until(boss, players, 'charge_windup', now);
  assert.equal(boss.view(now).duration, Math.round(BOSS.charge.windupMs / E.tempo));
});

test('내려찍기: 구르기 무적이나 직전 이동기로 빠지면 DODGE, 피해 없음', () => {
  assert.ok(E.leap.damage >= 32 && E.leap.damage <= 35 && E.leap.damage * 2 < 75);
  for (const how of ['roll', 'dash']) {
    const { battle, boss } = setup({ config: NO_ADDS }), me = hero(-60, 0, { species: 10 }), players = [me];
    boss.step(0, players); half(battle, boss, 10);
    let now = until(boss, players, 'leap_windup', 40);
    const hp = battle.view('a', now).hp, at = now + E.leap.windupMs - 100;
    run(boss, players, now, E.leap.windupMs - 150);
    if (how === 'roll') me.invulnUntil = at + 400;
    else { me.dash = { at, from: { x: me.x, y: me.y } }; me.x = (HOME[0] - 160) / 4.8; }
    now = until(boss, players, 'leap_impact', at);
    assert.equal(battle.view('a', now).hp, hp, how);
    assert.ok(me.dodge, how);
  }
});

test('가시 3갈래: 선 위는 맞고 옆으로 비키면 안 맞는다', () => {
  for (const [shift, hurt] of [[0, E.spikes.damage], [45, 0]]) {
    const { battle, boss } = setup({ config: NO_ADDS }), me = hero(-150, 0, { species: 10, invulnUntil: 0 }), players = [me];
    boss.step(0, players); half(battle, boss, 10);
    me.invulnUntil = 1e9;
    let now = until(boss, players, 'spikes_windup', 40);
    me.invulnUntil = 0; me.dodge = undefined;
    const plan = boss.view(now).plan, hp = battle.view('a', now).hp;
    assert.equal(plan.lines.length, 3);
    // 가운데 선 위 100px 지점, shift 만큼 옆으로
    const dx = plan.toX - plan.fromX, dy = plan.toY - plan.fromY, len = Math.hypot(dx, dy);
    me.x = (plan.fromX + dx / len * 100 - dy / len * shift) / 4.8;
    me.y = (plan.fromY + dy / len * 100 + dx / len * shift) / 2.7;
    now = until(boss, players, 'spikes_impact', now);
    assert.equal(hp - battle.view('a', now).hp, hurt);
  }
});

test('소환: 광폭화 직후 2마리, 4마리면 더 부르지 않고, 잡으면 드롭 없이 사라진다', () => {
  const { battle, boss, rewards } = setup(), players = [hero(-60, 0, { invulnUntil: 1e9 })];
  const list = boss.mobs;
  boss.step(0, players); half(battle, boss, 10);
  assert.equal(list.length, 1);
  let now = run(boss, players, 40, E.roarMs + 100);
  assert.equal(list.length, 3);
  assert.equal(boss.summon(now), true);
  assert.equal(boss.summon(now), false);
  assert.equal(list.length, 5);
  const gold = rewards.progress('a').gold;
  assert.equal(hit(battle, list[1], 9999, now), true);
  assert.equal(rewards.progress('a').gold, gold + E.adds.gold);
  assert.equal(rewards.drops().length, 0);
  now = run(boss, players, now, 1200);
  assert.equal(list.length, 4);
  boss.reset(now);
  assert.equal(list.length, 1);
  assert.equal(boss.mobs, list);
});

test('처치 보상은 피해를 준 모두에게 마정석까지', () => {
  const { battle, boss, rewards } = setup();
  hit(battle, boss.mob, 1, 0, 'a'); hit(battle, boss.mob, 999999, 10, 'b');
  for (const id of ['a', 'b']) assert.deepEqual([rewards.progress(id).gold, rewards.progress(id).xp, rewards.progress(id).shards], [BOSS.reward.gold, BOSS.reward.xp, BOSS.reward.shards]);
});
