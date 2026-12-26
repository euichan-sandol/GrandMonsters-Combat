// 남쪽 쉼터 2차: 낚시·생선 굽기·주간 낚시왕·GM 보물상자·축제의 온기·콜로세움 연승 왕관
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pct, isBlocked } from './maps.mjs';
import { SHORE } from './shore-layout.mjs';
import { FISHING, SKEWER, CHEST_EVENT, FESTIVAL, CAMP, DUEL, ARENA_CHEER, FOOD_SHOP } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createCamp } from './camp.mjs';
import { createDuel } from './duel.mjs';
import { createDex } from './dex.mjs';
import { createFishing, weekKey, atDock } from './fishing.mjs';
import { createChests } from './chests.mjs';

const T = Date.UTC(2026, 11, 25, 3);   // 한국 시간 12/25(금) 12시
const player = (id, x = SHORE.deck.x + 40, y = SHORE.deck.y + 20, over = {}) => ({ id, name: id, species: 0, zone: 'shore', ...pct(x, y), ...over });
// 뽑기 순서를 정해 주는 난수
const sequence = (...values) => { let i = 0; return () => values[i++ % values.length]; };
// 목록 순서에서 kind 가 뽑히는 값
function pickOf(kind) {
  const table = [...Object.entries(FISHING.fish).map(([id, f]) => [id, f.weight]), ['junk', FISHING.junk.weight], ['pouch', FISHING.pouch.weight]];
  const total = table.reduce((a, [, w]) => a + w, 0);
  let before = 0;
  for (const [id, w] of table) { if (id === kind) return (before + w / 2) / total; before += w; }
}
function world(db = new DatabaseSync(':memory:'), random = () => 0.5) {
  const rewards = createRewards(db), dex = createDex(db, rewards), says = [], bags = new Map();
  const shop = { give(id, item, n) { bags.set(id + item, (bags.get(id + item) ?? 0) + n); return true; } };
  const fishing = createFishing(db, { rewards, shop, flag: (id, name) => dex.flag(id, name), say: text => says.push(text), random });
  return { db, rewards, dex, fishing, says, bags };
}
function catchOne(s, p, kind, now, size = 0.5) {
  const f = createFishing(s.db, { rewards: s.rewards, shop: null, flag: (id, name) => s.dex.flag(id, name), random: sequence(0, pickOf(kind), size) });
  f.cast(p, now);
  return f.hook(p, now + FISHING.biteMin + 100).catch;
}

test('낚시: 데크에서만, 2.5~6초 뒤 입질, 1.8초(+보정) 안에 챔질해야 낚이고 이동·성급함은 실패', () => {
  const s = world(undefined, () => 0), p = player('a');
  assert.equal(atDock(p), true);
  assert.equal(s.fishing.cast(player('far', 200, 200), T).reason, 'far');
  assert.equal(FISHING.windowMs, 1800);
  assert.equal(s.fishing.cast(p, T).ok, true);
  assert.equal(s.fishing.cast(p, T).reason, 'busy');
  assert.equal(s.fishing.view(p, T + 100).bite, false);
  assert.equal(s.fishing.view(p, T + FISHING.biteMin).bite, true);
  assert.equal(s.fishing.hook(p, T + FISHING.biteMin + 800).ok, true);
  s.fishing.cast(p, T);
  assert.equal(s.fishing.hook(p, T + FISHING.biteMin + FISHING.windowMs + FISHING.graceMs + 1).reason, 'late');
  s.fishing.cast(p, T);
  assert.equal(s.fishing.hook(p, T + 1000).reason, 'early');
  s.fishing.cast(p, T);
  assert.equal(s.fishing.hook({ ...p, x: p.x + 3 }, T + FISHING.biteMin).reason, 'moved');
  s.fishing.cast(p, T); s.fishing.step(T + FISHING.biteMin + FISHING.windowMs + FISHING.graceMs + 100, [p]);
  assert.equal(s.fishing.casting('a'), false);
  assert.equal(p.fishMissed.why, 'late');
});

test('보상: 어종·크기(cm) 기록, 보물 주머니, 판매, 강태공 칭호와 최대 HP +20', () => {
  const s = world(), p = player('a'), hp = () => s.rewards.progress('a').gold;
  const carp = catchOne(s, p, 'carp', T);
  assert.equal(carp.fish, 'carp');
  assert.equal(carp.cm, 40);
  assert.equal(s.fishing.board(p, T).log.carp.best, 40);
  assert.equal(s.dex.view('a').titles.find(t => t.id === 'angler').unlocked, false);
  const gold = hp();
  const pouch = catchOne(s, p, 'pouch', T + 10000);
  assert.equal(pouch.type, 'pouch');
  assert.equal(hp(), gold + pouch.gold);
  assert.ok(s.rewards.material('a', 'metal') >= FISHING.pouch.metal[0]);
  const before = s.dex.bonus('a').hp;
  const rare = catchOne(s, p, 'golden_koi', T + 20000);
  assert.equal(rare.rare, true);
  assert.equal(s.dex.view('a').titles.find(t => t.id === 'angler').unlocked, true);
  assert.equal(s.dex.bonus('a').hp, before + FISHING.title.hp);
  catchOne(s, p, 'golden_koi', T + 30000);
  assert.equal(s.dex.bonus('a').hp, before + FISHING.title.hp, '보너스는 한 번만');
  const sold = s.fishing.sell(p);
  assert.equal(sold.gold, FISHING.fish.carp.gold + FISHING.fish.golden_koi.gold * 2);
  assert.equal(s.fishing.sell(p).reason, 'empty');
});

test('생선 굽기: 모닥불 곁에서 가장 싼 물고기를 꼬치로, 15분 버프이고 상점에서는 팔지 않는다', () => {
  const s = world(), p = player('a');
  catchOne(s, p, 'carp', T); catchOne(s, p, 'sardine', T + 10000);
  assert.equal(s.fishing.cook(p, 'food-skewer').reason, 'far');
  const near = player('a', SHORE.fire.x + 30, SHORE.fire.y);
  assert.equal(s.fishing.cook(near, 'food-meat').reason, 'invalid');
  const done = s.fishing.cook(near, 'food-skewer');
  assert.deepEqual([done.ok, done.fish], [true, 'sardine']);
  assert.equal(s.bags.get('afood-skewer'), 1);
  assert.deepEqual(s.fishing.bag('a'), { carp: 1 });
  assert.equal(SKEWER.durationMs, 15 * 60000);
  assert.equal(FOOD_SHOP.items.includes('food-skewer'), false);
});

test('주간 낚시왕: 한 사람당 최대어 TOP 5 정렬, SQLite 유지, 월요일 0시(KST) 초기화와 1회 보상 수령', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-fish-')), file = join(dir, 'f.sqlite');
  try {
    let s = world(new DatabaseSync(file));
    [['a', 0.2], ['b', 0.9], ['c', 0.5], ['d', 0.7], ['e', 0.1], ['f', 0.3]].forEach(([id, size], i) => catchOne(s, player(id), 'carp', T + i * 10000, size));
    catchOne(s, player('a'), 'carp', T + 90000, 0.95);
    assert.deepEqual(s.fishing.top(weekKey(T)).map(r => r.id), ['a', 'b', 'd', 'c', 'f']);
    s.db.close();
    s = world(new DatabaseSync(file));
    assert.equal(s.fishing.top(weekKey(T))[0].cm, 58);
    // 일요일 23:59:59 → 월요일 0시
    const monday = Date.UTC(2026, 11, 27, 15);
    assert.equal(weekKey(monday - 1000), '2026-12-21');
    assert.equal(weekKey(monday), '2026-12-28');
    assert.equal(s.fishing.board(player('a'), monday).top.length, 0);
    assert.equal(s.fishing.board(player('a'), monday).prize.shards, FISHING.weekly.shards[0]);
    assert.equal(s.fishing.claim(player('a'), monday).shards, FISHING.weekly.shards[0]);
    assert.equal(s.fishing.claim(player('a'), monday).ok, false);
    assert.equal(s.fishing.claim(player('e'), monday).ok, false, '6위는 없음');
    assert.equal(s.rewards.progress('a').shards, FISHING.weekly.shards[0]);
    s.db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GM 보물상자: 뭍에 10개, 먼저 연 한 사람만 받고 60초 뒤 사라진다', () => {
  const s = world(), says = [];
  const chests = createChests({ rewards: s.rewards, say: t => says.push(t) });
  assert.equal(chests.start(T).count, 10);
  assert.equal(chests.start(T).reason, 'running');
  const boxes = chests.view(T).boxes;
  assert.equal(boxes.length, 10);
  for (const b of boxes) assert.equal(isBlocked('shore', b.x, b.y), false);
  const [box, other] = boxes, a = player('a', box.x, box.y), b = player('b', box.x, box.y);
  assert.equal(chests.open(player('far', box.x > 480 ? 40 : 900, 300), box.id, T + 1).reason, 'far');
  const got = chests.open(a, box.id, T + 100);
  assert.ok(got.ok && got.gold >= CHEST_EVENT.gold[0] && got.shards >= 1);
  assert.equal(chests.open(b, box.id, T + 100).reason, 'taken');
  assert.equal(s.rewards.progress('b').gold, 0);
  assert.equal(chests.view(T + 200).boxes.length, 9);
  assert.equal(chests.open(player('a', other.x, other.y), other.id, T + 60000).reason, 'over');
  chests.step(T + 60000);
  assert.equal(chests.view(T + 60000), null);
  assert.ok(says.some(t => t.includes('남은 상자 9개')));
});

test('축제의 온기: 4명이 모이면 경험치·골드 +15% 30분, 3명이면 캠핑의 온기', () => {
  const db = new DatabaseSync(':memory:'), camp = createCamp(db);
  const four = ['a', 'b', 'c', 'd'].map((id, i) => player(id, SHORE.fire.x - 30 + i * 20, SHORE.fire.y + 14));
  camp.step(T, four.slice(0, 3)); camp.step(T + CAMP.dwellMs, four.slice(0, 3));
  assert.equal(camp.bonus('a', T + CAMP.dwellMs).xp, 1.1);
  camp.step(T + CAMP.dwellMs + 100, four);
  assert.equal(camp.festival('a', T + CAMP.dwellMs + 100), FESTIVAL.buffMs);
  assert.deepEqual(camp.bonus('a', T + CAMP.dwellMs + 100), { xp: 1.15, gold: 1.15 });
  assert.equal(camp.festival('d', T + CAMP.dwellMs + 100), 0, '막 온 사람은 20초를 머문 뒤');
  camp.step(T + CAMP.dwellMs * 2 + 100, four);
  assert.equal(camp.festival('d', T + CAMP.dwellMs * 2 + 100), FESTIVAL.buffMs);
  assert.equal(createCamp(db).festival('a', T + 60000) > 0, true, '재시작 유지');
});

test('콜로세움: 3연승 왕관, 패배하면 해제, 링 밖 관전자만 응원', () => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), says = [];
  const battle = createBattle({ rewards, speciesOf: () => 0, random: () => 0.99 });
  const duel = createDuel(db, { battle, say: t => says.push(t) });
  battle.useDuel(duel);
  const a = player('a', 240, 210), b = player('b', 260, 210), c = player('c', 600, 300);
  let now = T;
  const fight = loser => {
    duel.step(now, [a, b, c]);
    assert.equal(duel.request(a, b, now).ok, true);
    assert.equal(duel.accept(b, now).ok, true);
    assert.deepEqual(duel.cheer(c, now + 10), { ok: true });
    assert.equal(duel.cheer(c, now + 20).reason, 'wait');
    assert.equal(duel.cheer(a, now + 20).reason, 'fighter');
    assert.equal(duel.view(c, now + 30).cheer.name, 'c');
    now += DUEL.countdownMs + 10;
    duel.step(now, [a, b, c]);
    assert.equal(duel.forfeit(loser.id, now), true);
    now += 10000;
  };
  fight(b); fight(b);
  assert.equal(duel.crowned('a'), false);
  fight(b);
  assert.equal(duel.crowned('a'), true);
  assert.equal(duel.streak('a'), ARENA_CHEER.crownStreak);
  assert.ok(says.some(t => t.includes('3연승')));
  fight(a);
  assert.equal(duel.crowned('a'), false);
  assert.equal(duel.cheer(c, now).reason, 'none');
});

test('서버: 낚시 API·보물상자 GM 명령·그림 경로', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-fish-srv-')), file = join(dir, 't.sqlite'), port = 19000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  await start();
  let db = new DatabaseSync(file);
  try {
    const a = await json('/join', { nickname: 'Angler', species: 10 });
    assert.equal((await json('/fish', { id: a.token, action: 'cast' })).reason, 'far');
    await stop();
    db.prepare("UPDATE characters SET zone='shore',x=?,y=? WHERE id=?").run((SHORE.deck.x + 40) / 4.8, (SHORE.deck.y + 20) / 2.7, a.self);
    db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(a.self);
    await start();
    await json('/join', { id: a.token });
    assert.equal((await json('/fish', { id: a.token, action: 'cast' })).ok, true);
    let state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.equal(state.shore.fishing.bite, false);
    assert.ok(state.players.find(p => p.id === a.self).fishing);
    assert.equal((await json('/fish', { id: a.token, action: 'hook' })).reason, 'early');
    assert.deepEqual((await json('/fish', { id: a.token, action: 'board' })).top, []);
    assert.equal((await json('/gm', { id: a.token, cmd: 'chest' })).ok, true);
    state = await json('/move', { id: a.token, dx: 0, dy: 0 });
    assert.equal(state.shore.chests.boxes.length, 10);
    assert.ok(state.event.text.includes('보물상자'));
    assert.equal((await json('/chest', { id: a.token, slot: 999999 })).reason, 'taken');
    for (const path of ['/shore-v1/bite.png', '/shore-v1/rod_hold.png', '/shore-v1/chest.png', '/shore-v1/fire3_0.png', '/shore-ui.mjs']) assert.equal((await fetch('http://127.0.0.1:' + port + path)).status, 200, path);
  } finally { db.close(); child.kill(); rmSync(dir, { recursive: true, force: true }); }
});

test('어종 개편: 일반 70 · 희귀 25 · 보물상자 5, 새 8종만 낚인다', () => {
  const live = Object.values(FISHING.fish).filter(f => !f.legacy), sum = list => list.reduce((a, f) => a + f.weight, 0);
  assert.equal(live.length, 8);
  assert.equal(sum(live.filter(f => !f.rare)), 70);
  assert.equal(sum(live.filter(f => f.rare)), 25);
  assert.equal(FISHING.pouch.weight, 5);
  assert.equal(FISHING.junk.weight, 0);
  assert.equal(sum(Object.values(FISHING.fish).filter(f => f.legacy)), 0);
  assert.deepEqual([FISHING.biteMin, FISHING.biteMax, FISHING.windowMs], [2500, 6000, 1800]);
});

test('어종 도감: 이전 기록을 옮기고 마릿수·최대 크기·첫 획득을 SQLite 에 남긴다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-fishc-')), file = join(dir, 'f.sqlite');
  try {
    const old = new DatabaseSync(file);
    old.exec('CREATE TABLE fishing_log (character_id TEXT NOT NULL, fish TEXT NOT NULL, n INTEGER NOT NULL, best_cm REAL NOT NULL, PRIMARY KEY (character_id,fish))');
    old.exec("INSERT INTO fishing_log VALUES ('a','carp',3,55),('a','minnow',2,9)");
    let s = world(old);
    assert.deepEqual(s.fishing.board(player('a'), T).log.carp, { n: 3, best: 55, firstAt: 0 });
    assert.equal(catchOne(s, player('a'), 'carp', T, 0).first, false);
    const koi = catchOne(s, player('a'), 'golden_koi', T + 10000, 0.5);
    assert.equal(koi.first, true);
    catchOne(s, player('a'), 'golden_koi', T + 20000, 0);
    assert.equal(catchOne(s, player('a'), 'pouch', T + 30000).first, true);
    s.db.close();
    s = world(new DatabaseSync(file));
    const log = s.fishing.board(player('a'), T).log;
    assert.deepEqual([log.carp.n, log.carp.best, log.golden_koi.n, log.golden_koi.best, log.golden_koi.firstAt > T, log.chest.n], [4, 55, 2, koi.cm, true, 1]);
    assert.equal(s.fishing.board(player('a'), T).fish.filter(f => !f.legacy).length, 8);
    s.db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('어획 알림: 일반·희귀 어획은 채팅에 올리지 않고 머리 위 표시만, 서버 최대 크기를 넘으면 채팅에 [신기록]', () => {
  const s = world();
  const hook = (p, kind, size, now) => {
    const f = createFishing(s.db, { rewards: s.rewards, shop: null, say: text => s.says.push(text), random: sequence(0, pickOf(kind), size) });
    f.cast(p, now);
    return f.hook(p, now + FISHING.biteMin + 100).catch;
  };
  const a = player('a'), b = player('b');
  const first = hook(a, 'golden_koi', 0.3, T);
  assert.equal(first.record, undefined, '아무도 낚은 적 없는 어종의 첫 마리는 신기록 알림이 아니다');
  assert.deepEqual(s.says, []);
  assert.deepEqual([a.caught.icon, a.caught.grade], ['golden_koi', 'rare']);
  assert.equal(a.caught.label, '황금 왕관 비단잉어 ' + first.cm + 'cm');
  hook(b, 'golden_koi', 0.1, T + 10000);
  hook(b, 'golden_koi', 0.3, T + 20000);
  assert.deepEqual(s.says, [], '같은 크기나 더 작은 것은 갱신이 아니다');
  const big = hook(b, 'golden_koi', 0.8, T + 30000);
  assert.equal(big.record, true);
  assert.deepEqual(s.says, ['🏆 [신기록] b님이 황금 왕관 비단잉어(' + big.cm + 'cm)를 낚았습니다!']);
  assert.equal(b.caught.grade, 'record');
  const before = b.caught.seq;
  hook(b, 'pouch', 0.5, T + 40000);
  assert.deepEqual([b.caught.icon, b.caught.grade, b.caught.seq > before], ['chest', 'chest', true]);
  assert.equal(s.says.length, 1);
});

test('황금 낚싯대: 10만 골드를 빼고 한 번만 사며, 장착하면 입질·유예·확률·크기 보너스가 붙는다', () => {
  const rod = FISHING.RODS.golden;
  assert.deepEqual([rod.price, rod.biteMin, rod.biteMax, rod.windowMs, rod.rareBonus, FISHING.RODS.basic.windowMs], [100000, 1700, 4200, 2500, 0.12, 1800]);
  let next = 0.5;
  const s = world(new DatabaseSync(':memory:'), () => next), p = player('rich');
  s.rewards.grant({ characterId: p.id, xp: 0, gold: 99999 });
  assert.deepEqual(s.fishing.buyRod(p, 'golden', T), { ok: false, reason: 'gold' });
  assert.equal(s.rewards.progress(p.id).gold, 99999);
  s.rewards.grant({ characterId: p.id, xp: 0, gold: 5001 });
  assert.equal(s.fishing.buyRod(player('rich', 0, 0, { zone: 'village' }), 'golden', T).reason, 'far');
  assert.equal(s.fishing.buyRod(p, 'basic', T).reason, 'invalid');
  assert.deepEqual(s.fishing.buyRod(p, 'golden', T), { ok: true, rod: 'golden' });
  assert.equal(s.rewards.progress(p.id).gold, 5000);
  assert.equal(s.fishing.buyRod(p, 'golden', T).reason, 'owned');
  assert.equal(s.rewards.progress(p.id).gold, 5000);
  assert.equal(world(s.db).fishing.rodOf(p.id), 'golden', '다시 켜도 장착이 남는다');
  assert.equal(s.fishing.equipRod(player('poor'), 'golden').reason, 'missing');

  // 확률: 희귀+상자 30% → 42%
  const share = id => { const t = s.fishing.odds(id), all = t.reduce((a, [, w]) => a + w, 0); return t.filter(([k]) => k === 'pouch' || FISHING.fish[k]?.rare).reduce((a, [, w]) => a + w, 0) / all; };
  assert.ok(Math.abs(share('basic') - 0.30) < 1e-9 && Math.abs(share('golden') - 0.42) < 1e-9);

  // 입질 대기와 유예
  next = 0;
  s.fishing.cast(p, T);
  assert.equal(s.fishing.view(p, T + 1699).phase, 'waiting');
  assert.equal(s.fishing.view(p, T + 1700).phase, 'bite');
  assert.equal(s.fishing.equipRod(p, 'basic').reason, 'busy');
  const got = s.fishing.hook(p, T + 1700 + 2500);
  assert.equal(got.ok, true, '2.5초까지 낚인다');
  assert.equal(got.catch.rod, 'golden');
  assert.equal(p.caught.gold, true);
  // 크기: 최소 크기 정어리에 +10%
  assert.equal(got.catch.cm, Math.round(FISHING.fish[got.catch.fish].cm[0] * 1.1 * 10) / 10);

  assert.equal(s.fishing.equipRod(p, 'basic').ok, true);
  s.fishing.cast(p, T);
  assert.equal(s.fishing.view(p, T + 2499).phase, 'waiting');
  const plain = s.fishing.hook(p, T + 2500);
  assert.equal(plain.catch.cm, FISHING.fish[plain.catch.fish].cm[0]);
  assert.equal(plain.catch.rod, undefined);
});

test('희귀 어종별 영구 보너스와 상향된 주간 보상', () => {
  const s = world(), p = player('collector');
  const dex = createDex(s.db, s.rewards, { caught: (id, fish) => s.fishing.hasCaught(id, fish) });
  assert.deepEqual(dex.bonus(p.id), { hp: 0, mp: 0, attack: 0 });
  const grab = (kind, at) => {
    const f = createFishing(s.db, { rewards: s.rewards, shop: null, flag: (id, name) => dex.flag(id, name), random: sequence(0, pickOf(kind), 0.5) });
    f.cast(p, at); assert.equal(f.hook(p, at + FISHING.biteMin).ok, true);
  };
  grab('sardine', T);
  assert.deepEqual(dex.bonus(p.id), { hp: 0, mp: 0, attack: 0 }, '일반 어종은 보너스가 없다');
  grab('jelly', T);
  assert.equal(dex.bonus(p.id).mp, 30);
  assert.equal(dex.bonus(p.id).hp, FISHING.title.hp);
  for (const kind of ['jelly', 'angler', 'crystal_shrimp', 'golden_koi']) grab(kind, T);
  assert.deepEqual(dex.bonus(p.id), { hp: FISHING.title.hp + 50, mp: 30, attack: 4, crit: 0.02 }, '어종마다 한 번씩만');
  // 예전에 낚은 기록도 인정한다
  assert.equal(createDex(s.db, s.rewards, { caught: (id, fish) => s.fishing.hasCaught(id, fish) }).bonus(p.id).attack, 4);

  const next = T + 7 * 86400000, gold = s.rewards.progress(p.id).gold, shards = s.rewards.progress(p.id).shards;
  const got = s.fishing.claim(p, next);
  assert.deepEqual([got.rank, got.gold, got.shards], [1, 30000, 150]);
  assert.equal(s.rewards.progress(p.id).gold, gold + 30000);
  assert.equal(s.rewards.progress(p.id).shards, shards + 150);
  assert.equal(s.fishing.claim(p, next).ok, false);
});
