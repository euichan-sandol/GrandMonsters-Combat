import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createParty } from './party.mjs';
import { createDesert, stormAt } from './desert.mjs';
import { createAnubis } from './anubis.mjs';
import { createBattle } from './battle.mjs';
import { createRewards } from './rewards.mjs';
import { ANUBIS, DESERT, FROST_GIANT, GEMS } from './balance.mjs';
import { DESERT_AREAS, GATES, SPAWNS, SNOW_PORTAL } from './desert-terrain.mjs';
import { isBlocked, exitFor } from './maps.mjs';
import { isBlocked as snowBlocked } from './snow-terrain.mjs';
import { SPHINX_QUIZ } from './sphinx-quiz.mjs';

const at = (x, y) => ({ x: x / 4.8, y: y / 2.7 });
function setup({ random = () => 0 } = {}) {
  const party = createParty(), list = [], cleared = new Set(['a', 'b']);
  const add = (id, zone, px = 300, py = 200) => { const p = { id, name: id, zone, ...at(px, py) }; list.push(p); return p; };
  const desert = createDesert({ db: new DatabaseSync(':memory:'), party, players: () => list, cleared: id => cleared.has(id), random });
  const join = (a, b) => { party.invite(a, b, 0); party.accept(b, 0); };
  return { party, desert, add, join, cleared, list };
}

test('모든 사막 포탈과 도착 자리·몬스터 자리는 설 수 있는 곳이다', () => {
  for (const [zone, list] of Object.entries(GATES)) for (const [to, x, y, land] of list) {
    assert.ok(zone === 'anubis' || !isBlocked(zone, x, y), zone + ' 포탈 ' + to);
    assert.ok(!isBlocked(to, ...land), to + ' 도착 ' + land);
    assert.equal(exitFor(to, land[0] / 4.8, land[1] / 2.7, 0, 0), null, to + ' 도착 자리가 포탈 위');
  }
  for (const [zone, list] of Object.entries(SPAWNS)) for (const [, x, y] of list) assert.ok(!DESERT_AREAS[zone].isBlocked(x, y), zone + ' ' + x + ',' + y);
  assert.ok(!snowBlocked(SNOW_PORTAL.x, SNOW_PORTAL.y) && !snowBlocked(...SNOW_PORTAL.back));
  assert.equal(exitFor('snow', SNOW_PORTAL.x / 4.8, SNOW_PORTAL.y / 2.7, -1, 0).zone, 'desert');
});

test('입장: 빙결 거인을 잡은 사람이 2인 이상 파티일 때만', () => {
  const { desert, add, join } = setup();
  const a = add('a', 'desert'), b = add('b', 'desert'), c = add('c', 'desert');
  assert.ok(desert.barred(a, 'snow'), '솔로 차단');
  join('a', 'b'); join('a', 'c');
  assert.equal(desert.barred(a, 'snow'), null);
  assert.equal(desert.barred(b, 'snow'), null);
  assert.ok(desert.barred(c, 'snow'), '거인 미처치');
  assert.equal(desert.barred(c, 'oasis'), null, '사막 안에서의 이동은 막지 않는다');
});

test('3개 기믹을 마쳐야 신전이 열리고, 진행은 함께 있는 파티원이 나눠 받는다', () => {
  const { desert, add, join, list } = setup();
  const a = add('a', 'oasis'), b = add('b', 'oasis');
  join('a', 'b');
  a.zone = 'anubis'; assert.match(desert.barred(a, 'desert'), /봉인/); a.zone = 'oasis';
  for (let i = 0; i < DESERT.guardKills; i++) desert.guardKill('a');
  assert.ok(desert.state('a').tear && desert.state('b').tear);
  const relic = DESERT_AREAS.canyon.objects.find(o => o.sprite === 'relic');
  Object.assign(a, { zone: 'canyon', ...at(relic.x - 20, relic.y) });
  desert.step(0);
  assert.ok(desert.state('a').relic && desert.state('b').relic);
  assert.equal(desert.ready('a'), false);
  const s = DESERT_AREAS.sphinx.STATUE;
  for (const p of list) Object.assign(p, { zone: 'sphinx', ...at(s.x + 40, s.y + 50) });
  assert.ok(desert.start(a).ok);
  // random=0 이면 섞은 순서가 정해진다: 화면의 보기에서 정답(원본 첫 번째)을 골라 맞힌다
  for (let i = 0; i < DESERT.quiz.count; i++) {
    const q = desert.view(i % 2 ? b : a, i * 3000).question;
    const answer = SPHINX_QUIZ.find(([text]) => text === q.text)[1][0];
    assert.ok(desert.answer(i % 2 ? b : a, q.choices.indexOf(answer), q.seq, i * 3000 + 100).correct);
  }
  assert.ok(desert.ready('a') && desert.ready('b'));
  a.zone = 'anubis'; assert.equal(desert.barred(a, 'desert'), null);
});

test('스핑크스 오답: 파티 전원에게 저주가 쌓이고(상한 있음), 퇴장·이탈·전멸에도 남고, 보스 처치에만 풀린다', () => {
  const { desert, add, join } = setup();
  const s = DESERT_AREAS.sphinx.STATUE, a = add('a', 'sphinx', s.x, s.y + 60), b = add('b', 'desert');
  join('a', 'b');
  desert.start(a);
  for (let i = 0; i < 7; i++) {
    const q = desert.view(a, i * 3000).question, right = SPHINX_QUIZ.find(([text]) => text === q.text)[1][0];
    assert.equal(desert.answer(a, q.choices.findIndex(c => c !== right), q.seq, i * 3000).correct, false);
    assert.equal(desert.curse('a'), Math.min(DESERT.curse.max, i + 1));
    assert.equal(desert.curse('b'), desert.curse('a'));
  }
  const q = desert.view(a, 30000).question;
  assert.equal(desert.answer(a, 0, q.seq - 1, 30000).reason, 'stale');
  for (const p of [a, b]) p.zone = 'anubis';
  desert.step(31000);
  assert.equal(desert.curse('a'), 5, '보스방에서도 유지');
  b.zone = 'village'; desert.step(31100);
  assert.equal(desert.curse('b'), 5, '신전에서 나가도 유지');
  assert.equal(desert.active('b'), 0, '사막 밖에서는 능력치를 깎지 않는다');
  b.zone = 'anubis'; desert.step(31200);
  assert.equal(desert.active('b'), 5, '다시 들어가면 그대로');
  a.zone = 'village'; desert.step(31300); a.zone = 'desert'; desert.step(31400);
  assert.equal(desert.active('a'), 5);
  desert.bossDown('a');
  assert.equal(desert.curse('a'), 0, '처치하면 해제');
  assert.equal(desert.state('a').quiz, 0, '다음 판은 다시 봉인');
});

test('저주는 최대 HP 와 주는 피해를 깎는다', () => {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const battle = createBattle({ rewards, random: () => 0.99 });
  const full = battle.view('x', 0).maxHp;
  battle.useHex(() => ({ hp: 3 * DESERT.curse.hp, damage: 3 * DESERT.curse.damage, crit: 0.12 }));
  assert.equal(battle.view('x', 1).maxHp, Math.round(full * (1 - 3 * DESERT.curse.hp)));
  const mob = battle.desertMobs[0], before = mob.hp;
  battle.damageMob(mob, { by: 'x', name: 'x', type: 'attack', seq: 1, amount: 1000, now: 10 });
  assert.equal(before - mob.hp, Math.round(1000 * (1 - 3 * DESERT.curse.damage)));
});

test('모래폭풍은 주기적으로 오고 바위 뒤는 안전하다', () => {
  assert.equal(stormAt(0).phase, 'calm');
  assert.equal(stormAt(DESERT.storm.periodMs - 100).phase, 'storm');
  const { desert, add } = setup();
  const [rx, ry] = DESERT_AREAS.canyon.STORM_ROCKS[0], a = add('a', 'canyon', rx + 30, ry), b = add('b', 'canyon', 500, 230);
  desert.step(DESERT.storm.periodMs - 100);
  assert.equal(a.storm, false);
  assert.equal(b.storm, true);
});

function temple() {
  const hurt = [];
  const battle = { isDown: () => false, damagePlayer: (p, amount) => hurt.push([p.id, amount]), dodged: () => {}, view: () => ({ maxHp: 1000 }), threatOf: () => 1, shield: () => 0 };
  const rewards = { transact: f => f(), grant: () => {} }, done = [];
  const boss = createAnubis({ battle, rewards, onClear: id => done.push(id), random: () => 0 });
  const a = { id: 'a', zone: 'anubis', ...at(150, 208) }, b = { id: 'b', zone: 'anubis', ...at(150, 230) };
  return { boss, a, b, done, hurt };
}

test('아누비스: 체력은 거인의 4배 이상, 70%·40% 에서 무적, 두 사람이 발판에 서야 풀린다', () => {
  assert.ok(ANUBIS.hp >= FROST_GIANT.hp * 4);
  const { boss, a, b, done } = temple();
  const hit = (amount, now) => boss.mob.receive({ by: 'a', amount, now });
  boss.step(0, [a, b]);
  hit(1e9, 100);
  assert.equal(boss.mob.hp, Math.ceil(ANUBIS.hp * 0.7), '문턱에서 멈춘다');
  assert.equal(boss.view(100).invincible, true);
  assert.equal(hit(5000, 200).damage, 0);
  const plates = boss.view(200).plates;
  assert.equal(plates.length, 3);
  let now = 300;
  const stand = [null, null];   // 밀려나도 다시 그 자리에 선다
  const run = ms => { for (const end = now + ms; now < end; now += 100) { [a, b].forEach((p, i) => stand[i] && Object.assign(p, at(stand[i].x, stand[i].y))); boss.step(now, [a, b]); } };
  stand[0] = plates[0];
  run(2000);
  assert.equal(boss.view(now).invincible, true, '한 명으로는 안 풀린다');
  stand[1] = plates[1];
  run(ANUBIS.plateHoldMs + 200);
  assert.equal(boss.view(now).state, 'stun');
  assert.equal(boss.view(now).invincible, false);
  assert.equal(hit(1000, now).damage, 1500, '그로기에는 1.5배');
  hit(1e9, now);
  assert.equal(boss.mob.hp, Math.ceil(ANUBIS.hp * 0.4));
  run(ANUBIS.plateHoldMs + 300);
  assert.equal(boss.view(now).state, 'stun');
  hit(1e9, now);
  assert.equal(boss.mob.hp, 0);
  assert.deepEqual(done, ['a']);
  assert.ok(boss.respawnAt() - now <= ANUBIS.respawnMs);
});

test('아누비스: 모든 패턴이 돌아가고, 낙인은 곁의 파티원과 나누면 산다', () => {
  const { boss, a, b, hurt } = temple();
  Object.assign(b, at(150, 208));
  const seen = new Set();
  boss.mob.receive({ by: 'a', amount: 1, now: 0 });   // 때리면 싸움이 시작된다
  for (let now = 0; now < 90000; now += 100) { boss.step(now, [a, b]); seen.add(boss.view(now).state); Object.assign(a, at(150, 208)); Object.assign(b, at(150, 208)); }
  for (const name of new Set(ANUBIS.order)) assert.ok(seen.has(name), name);
  assert.ok(hurt.some(([, amount]) => amount === Math.ceil(1000 * ANUBIS.brand.shareRatio)));
  assert.ok(!hurt.some(([, amount]) => amount === Math.ceil(1000 * ANUBIS.brand.ratio)));
});

test('태양의 각성석은 아누비스 전용', () => assert.equal(GEMS['gem-sun'].boss, 'anubis'));
