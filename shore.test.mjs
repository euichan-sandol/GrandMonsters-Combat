import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exitFor, isBlocked, pct } from './maps.mjs';
import { SHORE, crowdSeats } from './shore-layout.mjs';
import { CAMP, DUEL } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createCamp } from './camp.mjs';
import { createDuel } from './duel.mjs';

const at = (x, y) => pct(x, y);
const player = (id, over = {}) => ({ id, name: id, species: 0, zone: 'shore', ...at(240, 210), ...over });
function world(db = new DatabaseSync(':memory:')) {
  const rewards = createRewards(db), camp = createCamp(db), says = [];
  rewards.setHuntBonus(id => camp.bonus(id));
  const battle = createBattle({ rewards, speciesOf: () => 0, random: () => 0.99 });
  const duel = createDuel(db, { battle, say: text => says.push(text) });
  battle.useDuel(duel);
  battle.useCamp(camp.warm);
  return { db, rewards, camp, battle, duel, says };
}
const hit = (s, by, amount, now) => s.battle.damageMob(s.duel.foes(by)[0], { by, name: by, type: 'attack', seq: now, amount, ranged: false, dx: 1, dy: 0, now });

test('쉼터 지형: 마을 남쪽 출구와 북쪽 귀환, 모닥불·호수는 막히고 데크는 걷는다', () => {
  assert.equal(exitFor('village', 240 / 4.8, 259 / 2.7, 0, 1).zone, 'shore');
  assert.equal(exitFor('shore', 600 / 4.8, 20 / 2.7, 0, -1).zone, 'village');
  assert.equal(isBlocked('village', 240, 255), false);
  assert.equal(isBlocked('shore', ...SHORE.entry), false);
  assert.equal(isBlocked('shore', SHORE.fire.x, SHORE.fire.y - 4), true);
  assert.equal(isBlocked('shore', 900, 120), true);
  assert.equal(isBlocked('shore', 840, 416), false);
  for (const [x, y] of SHORE.starts) assert.equal(isBlocked('shore', x, y), false);
});

test('모닥불: 곁에서 초당 8% 회복, 20초 머물면 캠핑의 온기 20분(다시 쬐면 갱신)·사냥 보상 +10%·재시작 유지', () => {
  const s = world(), near = player('a', at(SHORE.fire.x + 30, SHORE.fire.y)), far = player('b', at(60, 250));
  const t0 = 1000000;
  s.battle.damagePlayer(near, 60, t0); s.battle.damagePlayer(far, 60, t0);
  s.camp.step(t0, [near, far]);
  const hurt = s.battle.view('a', t0).hp, other = s.battle.view('b', t0).hp, max = s.battle.view('a', t0).maxHp;
  for (let t = t0; t <= t0 + 1000; t += 100) { s.battle.regen('a', 'shore', t); s.battle.regen('b', 'shore', t); }
  const healed = s.battle.view('a', t0 + 1000).hp - hurt;
  assert.ok(Math.abs(healed - max * CAMP.regen) <= 2, '회복 ' + healed);
  assert.ok(healed > s.battle.view('b', t0 + 1000).hp - other, '모닥불 밖보다 빠르다');
  s.camp.step(t0 + CAMP.dwellMs - 1, [near, far]);
  assert.equal(s.camp.left('a', t0 + CAMP.dwellMs - 1), 0);
  s.camp.step(t0 + CAMP.dwellMs, [near, far]);
  assert.equal(s.camp.left('a', t0 + CAMP.dwellMs), CAMP.buffMs);
  assert.equal(s.camp.left('b', t0 + CAMP.dwellMs), 0);
  // 떠나도 남고(사냥터), 다시 쬐면 20분으로
  const later = t0 + CAMP.dwellMs + 600000;
  near.zone = 'field'; s.camp.step(later, [near]);
  assert.equal(s.camp.left('a', later), CAMP.buffMs - 600000);
  near.zone = 'shore'; s.camp.step(later, [near]); s.camp.step(later + CAMP.dwellMs, [near]);
  assert.equal(s.camp.left('a', later + CAMP.dwellMs), CAMP.buffMs);
  assert.equal(createCamp(s.db).left('a', later + CAMP.dwellMs), CAMP.buffMs);
  // 사냥 보상
  const now = Date.now(), fresh = world();
  fresh.camp.step(now - CAMP.dwellMs, [player('a', at(SHORE.fire.x + 30, SHORE.fire.y))]);
  fresh.camp.step(now, [player('a', at(SHORE.fire.x + 30, SHORE.fire.y))]);
  fresh.rewards.rewardBoss({ characterId: 'a', xp: 100, gold: 50 });
  fresh.rewards.recordKill({ killId: 'k1', characterId: 'b', name: 'b', x: 1, y: 1, gold: 50, xp: 100, now, zone: 'field', shards: 0 });
  assert.deepEqual([fresh.rewards.progress('a').xp, fresh.rewards.progress('a').gold], [110, 55]);
  assert.equal(fresh.rewards.progress('b').xp, 100);
});

test('결투: 신청·수락 → 카운트다운 → 45% 피해 → KO(패널티 없음·즉시 회복) → 전적 저장', () => {
  const s = world(), a = player('a'), b = player('b'), c = player('c', at(300, 230)), all = [a, b, c], t0 = 5000000;
  s.rewards.addGold('b', 500);
  assert.equal(s.duel.request(a, b, t0).ok, true);
  assert.equal(s.duel.accept(b, t0).ok, true);
  assert.deepEqual([a.x, a.y, b.x, b.y], [...Object.values(at(...SHORE.starts[0])), ...Object.values(at(...SHORE.starts[1]))]);
  assert.equal(s.duel.request(c, a, t0).reason, 'busy');
  assert.equal(s.duel.holding('a'), true);
  assert.deepEqual(s.duel.foes('a'), []);
  s.duel.step(t0 + DUEL.countdownMs, all);
  assert.equal(s.duel.fighting('a'), true);
  assert.deepEqual(s.duel.foes('a').map(m => m.duelist), ['b']);
  assert.deepEqual(s.duel.foes('c'), []);
  // 링 밖으로는 못 나가고 구경꾼은 못 들어온다
  Object.assign(a, at(240, 150)); Object.assign(c, at(SHORE.ring.x, SHORE.ring.y));
  s.duel.step(t0 + DUEL.countdownMs + 10, all);
  assert.ok(a.x * 4.8 <= SHORE.ring.x + SHORE.ring.rx && Math.hypot((c.x * 4.8 - SHORE.ring.x) / SHORE.ring.rx, (c.y * 2.7 - SHORE.ring.y) / SHORE.ring.ry) > 1);
  const full = s.battle.view('b', t0).maxHp, plain = world();
  plain.battle.damagePlayer(player('b'), Math.round(40 * DUEL.DAMAGE_SCALE), t0);
  hit(s, 'a', 40, t0 + 4000);
  assert.equal(full - s.battle.view('b', t0 + 4000).hp, full - plain.battle.view('b', t0).hp, '45% 보정 뒤 평소 방어');
  hit(s, 'a', 100000, t0 + 5000);
  assert.equal(s.duel.involved('a'), false);
  assert.equal(s.battle.isDown('b'), false);
  assert.equal(s.battle.view('b', t0 + 5000).hp, full);
  assert.equal(s.rewards.progress('b').gold, 500);
  assert.deepEqual(s.says, ['⚔️ [콜로세움] a님이 b님과의 친선전에서 승리했습니다!']);
  assert.deepEqual(createDuel(s.db, { battle: s.battle }).record('a'), { wins: 1, losses: 0, draws: 0 });
  assert.deepEqual(s.duel.record('b'), { wins: 0, losses: 1, draws: 0 });
});

test('결투: 링에 둘이 들어가면 시작, 90초가 지나면 HP 비율로·같으면 무승부, 나가면 패배', () => {
  const s = world(), a = player('a', at(200, 300)), b = player('b', at(300, 300)), t0 = 9000000;
  s.duel.step(t0, [a, b]);
  assert.equal(s.duel.holding('a'), true);
  s.duel.step(t0 + DUEL.countdownMs, [a, b]);
  s.duel.step(t0 + DUEL.countdownMs + DUEL.limitMs, [a, b]);
  assert.deepEqual(s.duel.record('a'), { wins: 0, losses: 0, draws: 1 });
  s.duel.step(t0 + 200000, [a, b]);
  assert.equal(s.duel.involved('a'), false, '링에 남아 있어도 다시 시작하지 않는다');
  s.duel.request(a, b, t0 + 200000); s.duel.accept(b, t0 + 200000);
  s.duel.step(t0 + 200000 + DUEL.countdownMs, [a, b]);
  b.zone = 'village'; s.duel.step(t0 + 204000, [a, b]);
  assert.deepEqual(s.duel.record('a'), { wins: 1, losses: 0, draws: 1 });
});

test('서버: 마을 ↔ 쉼터 이동, 링 밖 공격 차단, 모닥불 버프, 결투 진행과 재시작 후 전적 유지', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-shore-')), file = join(dir, 't.sqlite'), port = 17000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(here, name)).href;
  writeFileSync(preload, `import { CRIT, CAMP, DUEL } from '${url('balance.mjs')}';\nCRIT.base = 0; CRIT.perLuk = 0; CRIT.max = 0; CAMP.dwellMs = 600; DUEL.countdownMs = 700; DUEL.limitMs = 2500;`);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  await start();
  const db = new DatabaseSync(file);
  try {
    const a = await json('/join', { nickname: 'Alpha', species: 10 }), b = await json('/join', { nickname: 'Bravo', species: 10 });
    const move = (p, dx = 0, dy = 0) => json('/move', { id: p.token, dx, dy });
    db.exec('PRAGMA busy_timeout=5000');
    const place = async positions => {
      await stop();
      for (const [p, zone, x, y] of positions) db.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE id=?').run(zone, x / 4.8, y / 2.7, p.self);
      await start();
      for (const p of [a, b]) await json('/join', { id: p.token });
    };
    const walk = async (p, dy, zone) => { for (let i = 0; i < 40; i++) { await wait(80); const s = await move(p, 0, dy); if (s.zone === zone) return s; } return move(p); };
    await place([[a, 'village', 240, 245], [b, 'shore', 600, 300]]);
    assert.equal((await walk(a, 1, 'shore')).zone, 'shore');
    assert.equal((await walk(a, -1, 'village')).zone, 'village');
    assert.equal((await walk(a, 1, 'shore')).zone, 'shore');
    for (const path of ['/attack', '/skill', '/skill2']) {
      const res = await post(path, { id: a.token });
      assert.deepEqual([res.status, (await res.json()).reason], [409, 'safe'], path);
    }
    // 모닥불
    await place([[a, 'shore', SHORE.fire.x + 22, SHORE.fire.y + 18], [b, 'shore', SHORE.fire.x - 22, SHORE.fire.y + 18]]);
    let state = await move(a);
    assert.equal(state.shore.crowd, 2);
    await wait(800);
    state = await move(a); await move(b);
    assert.ok(state.campBuff > 19 * 60000, '버프 ' + state.campBuff);
    assert.deepEqual(state.monsters, []);
    // 결투
    assert.equal((await json('/duel', { id: a.token, action: 'request', target: b.self })).ok, true);
    state = await move(b);
    assert.equal(state.shore.request.from, a.self);
    assert.equal((await json('/duel', { id: b.token, action: 'accept' })).ok, true);
    state = await move(a, 1, 0);
    assert.equal(state.shore.bout.phase, 'countdown');
    const startX = state.players.find(p => p.id === a.self).x;
    assert.ok(Math.abs(startX * 4.8 - SHORE.starts[0][0]) < 1, '카운트다운 중에는 제자리');
    assert.equal((await post('/attack', { id: a.token })).status, 409);
    await wait(800);
    await move(b);
    assert.equal((await post('/attack', { id: a.token })).status, 200);
    let lost = 0;
    for (let i = 0; i < 8 && !lost; i++) { await wait(100); await move(a); const s = await move(b), me = s.shore.bout?.fighters.find(f => f.id === b.self); if (me) lost = me.maxHp - me.hp; }
    assert.ok(lost > 0, '상대에게 피해');
    let result;
    for (let i = 0; i < 40 && !result; i++) { await wait(100); const s = await move(a); await move(b); if (!s.shore.bout) result = s; }
    assert.equal(result.shore.record.wins, 1);
    assert.equal(result.life.hp, result.life.maxHp);
    const after = await move(b);
    assert.equal(after.life.hp, after.life.maxHp);
    assert.ok(after.messages.some(m => m.content.includes('Alpha님이 Bravo님과의 친선전에서 승리')));
    await stop(); await start();
    await json('/join', { id: a.token });
    state = await move(a);
    assert.equal(state.shore.record.wins, 1);
    assert.ok(state.campBuff > 19 * 60000);
  } finally { db.close(); child.kill(); rmSync(dir, { recursive: true, force: true }); }
});

// 걸어서 닿는 칸(4px 격자)
function reach(from) {
  const seen = new Set(), queue = [from];
  seen.add(from.join());
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [nx, ny] of [[x + 4, y], [x - 4, y], [x, y + 4], [x, y - 4]]) if (!seen.has(nx + ',' + ny) && !isBlocked('shore', nx, ny)) { seen.add(nx + ',' + ny); queue.push([nx, ny]); }
  }
  return (x, y) => [...seen].some(key => { const [a, b] = key.split(',').map(Number); return Math.hypot(a - x, b - y) <= 6; });
}

test('경기장: 입구에서 결투장·관중석·모닥불·게시판 앞·데크까지 걸어가고, 담은 출입구로만 지난다', () => {
  const can = reach(SHORE.entry), { ring, arena, fire, board, deck } = SHORE;
  const north = { x: 600, half: 26, y: 12 };
  for (const [x, y] of [[ring.x, ring.y], ...SHORE.starts, [ring.x, ring.y + 146], [ring.x - 150, ring.y + 40], [ring.x + 150, ring.y - 40], [ring.x - 90, ring.y - 120],
    [fire.x, fire.y + 24], [board.x, board.y + 20], [deck.x + 60, deck.y + 20], [north.x, north.y]]) assert.equal(can(x, y), true, x + ',' + y);
  assert.equal(isBlocked('shore', ring.x, ring.y - ring.ry - 8), true, '북쪽 결투장 담');
  assert.equal(isBlocked('shore', ring.x + ring.rx + 8, ring.y), false, '동쪽 출입구');
  assert.equal(isBlocked('shore', ring.x, ring.y - arena.outer.ry + 6), true, '북쪽 성벽');
  assert.equal(isBlocked('shore', ring.x, ring.y + arena.outer.ry - 6), false, '남쪽 정문');
  assert.equal(isBlocked('shore', board.x + 70, board.y - 4), true, '게시판 밑변');
  for (const seat of crowdSeats()) assert.ok(Math.hypot((seat.x - ring.x) / ring.rx, (seat.y - ring.y) / ring.ry) > 1.4, '구경꾼은 결투장 밖');
});
