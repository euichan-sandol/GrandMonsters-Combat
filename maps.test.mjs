import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, existsSync } from 'node:fs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createProjectiles, meleeTargets } from './combat.mjs';
import { findPath } from './path.mjs';
import { PLAYER, SHOPS } from './balance.mjs';
import { ZONES, SPAWN, PLACES, DUMMIES, DUMMY, BOSS_SPAWN, ARENA, isBlocked, blocksShot, moveInZone, exitFor, near } from './maps.mjs';

const px = p => [p.x * 4.8, p.y * 2.7];
// 한 방향으로 계속 걸은 결과
function walk(zone, x, y, dx, dy, steps = 2000) {
  for (let i = 0; i < steps; i++) {
    ({ x, y } = moveInZone(zone, x, y, dx, dy));
    const gate = exitFor(zone, x, y, dx, dy);
    if (gate) return gate;
  }
  return { zone, x, y };
}
const from = (x, y) => [x / 4.8, y / 2.7];
const setup = () => {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  return { rewards, battle: createBattle({ rewards }) };
};
const hit = (battle, mob, amount, now) => battle.damageMob(mob, { by: 'a', name: 'A', type: 'attack', seq: 1, amount, dx: 1, dy: 0, now });

test('마을 ↔ 사냥터: 동쪽 관문으로 나가고 서쪽 출구로 돌아온다', () => {
  const field = walk('village', ...from(440, 150), 0.3, 0);
  assert.equal(field.zone, 'field');
  assert.equal(isBlocked('field', ...px(field)), false);
  assert.equal(exitFor('field', field.x, field.y, 0.3, 0), null);   // 도착하자마자 되돌아가지 않는다
  const back = walk('field', field.x, field.y, -0.3, 0);
  assert.equal(back.zone, 'village');
  assert.equal(isBlocked('village', ...px(back)), false);
  assert.equal(exitFor('village', back.x, back.y, -0.3, 0), null);
});

test('마을 북쪽 다리 끝은 원정 포탈이고, 보스 아레나 남쪽 입구로 나오면 다리 아래에 선다', () => {
  const north = walk('village', ...from(240, 60), 0, -0.3);
  assert.equal(north.zone, 'travel', '관문 판정은 원정 창(passGate 가 옮기지 않는다)');
  assert.ok(near({ ...north, zone: 'village' }, PLACES.travel), '원정 포탈 창을 열 수 있는 거리');
  const back = walk('boss', 240 / 4.8, 204 / 2.7, 0, 0.3);
  assert.equal(back.zone, 'village');
  assert.equal(isBlocked('village', ...px(back)), false);
});

test('다리 밖으로는 강을 건너지 못한다', () => {
  const end = walk('village', ...from(200, 40), 0, -0.3);
  assert.equal(end.zone, 'village');
  assert.ok(end.y * 2.7 >= 19);
});

test('건물·분수대·나무·바위·기둥은 이동을 막는다', () => {
  for (const [zone, sprite] of [['village', 'smithy'], ['village', 'potion_shop'], ['village', 'inn'], ['village', 'fountain'],
    ['village', 'oak_0'], ['village', 'pine_1'], ['village', 'rock_0'], ['village', 'rock_1'], ['boss', 'pillar_0']]) {
    for (const o of ZONES[zone].objects.filter(o => o.sprite === sprite)) assert.equal(isBlocked(zone, o.x, o.y - 6), true, `${sprite} ${o.x},${o.y}`);
  }
  // 걸어가도 뚫지 못한다
  const tree = ZONES.village.objects.find(o => o.sprite === 'oak_0' && o.x === 298);
  const stopped = walk('village', ...from(tree.x - 30, tree.y - 4), 0.2, 0, 400);
  assert.ok(stopped.x * 4.8 < tree.x - 7);
  const smithy = walk('village', ...from(94, 140), 0, -0.3, 400);
  assert.ok(smithy.y * 2.7 >= 118);
});

test('보스 아레나는 타원형이고 모서리 기둥 4개와 중앙 스폰이 있다', () => {
  const pillars = ZONES.boss.objects.filter(o => o.sprite === 'pillar_0');
  assert.equal(pillars.length, 4);
  assert.equal(new Set(pillars.map(p => `${p.x > ARENA.x},${p.y > ARENA.y}`)).size, 4);
  assert.equal(isBlocked('boss', ...px(BOSS_SPAWN)), false);
  for (const [x, y] of [[30, 30], [472, 140], [240, 10], [100, 260]]) assert.equal(isBlocked('boss', x, y), true, `${x},${y}`);
  for (const p of pillars) assert.equal(blocksShot('boss', p.x, p.y - 6), true);
});

test('분수대 앞에서 모든 상인·시설·관문·허수아비까지 길이 있다', () => {
  const blocked = (x, y) => isBlocked('village', x, y);
  const goals = [...Object.values(SHOPS), ...Object.values(PLACES), ...DUMMIES.map(d => ({ x: d.x, y: d.y - 8 }))].map(px);
  for (const goal of [...goals, [470, 150], [240, 8]]) {
    assert.equal(blocked(...goal), false, `goal ${goal}`);
    assert.ok(findPath(px(SPAWN), goal, blocked), `path ${goal}`);
  }
});

test('시설은 가까이에서만 상호작용한다', () => {
  for (const place of Object.values(PLACES)) {
    assert.equal(near({ zone: 'village', x: place.x, y: place.y }, place), true);
    assert.equal(near({ zone: 'village', ...SPAWN }, place), false);
    assert.equal(near({ zone: 'field', x: place.x, y: place.y }, place), false);
  }
});

test('허수아비는 피해를 받지만 죽지 않고 잠시 뒤 회복한다', () => {
  const { rewards, battle } = setup();
  const [dummy] = battle.dummies;
  assert.equal(battle.dummies.length, 2);
  assert.equal(hit(battle, dummy, 30, 1000), false);
  assert.deepEqual([dummy.hp, battle.hits.at(-1).damage, battle.hits.at(-1).zone], [DUMMY.hp - 30, 30, 'village']);
  battle.step(1000 + DUMMY.recoverMs - 1, []);
  assert.equal(dummy.hp, DUMMY.hp - 30);
  battle.step(1000 + DUMMY.recoverMs, []);
  assert.equal(dummy.hp, DUMMY.hp);
  assert.equal(hit(battle, dummy, 9999, 9000), false);
  assert.deepEqual([dummy.hp, dummy.downAt, battle.hits.at(-1).damage], [DUMMY.hp, 0, 9999]);
  const p = rewards.progress('a');
  assert.deepEqual([p.gold, p.xp, rewards.drops().length], [0, 0, 0]);
});

test('허수아비는 평타와 화살에 맞고 때리지도 움직이지도 않는다', () => {
  const { battle } = setup();
  const [dummy] = battle.dummies, me = { id: 'a', species: 10, zone: 'village', x: dummy.x - 6, y: dummy.y };
  assert.ok(meleeTargets(battle.dummies, me, 'right', false).includes(dummy));
  const arrows = createProjectiles({ mobs: battle.dummies, solid: (x, y) => blocksShot('village', x, y), hurt: (mob, s) => hit(battle, mob, s.damage, 2000) });
  arrows.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a' }, from: me, aim: [1, 0], damage: 12, now: 1000 });
  arrows.step(2000);
  assert.equal(dummy.hp, DUMMY.hp - 12);
  const before = [dummy.x, dummy.y];
  battle.step(2100, [me]); battle.step(9000, [me]);
  assert.deepEqual([dummy.x, dummy.y], before);
  assert.equal(battle.hurts.length, 0);
});

test('사냥터에서 쓰러지면 마을 분수대 앞에서 부활한다', () => {
  const { battle } = setup();
  const me = { id: 'a', species: 0, zone: 'field', x: 50, y: 50 };
  battle.damagePlayer(me, 9999, 1000);
  assert.deepEqual(battle.step(1000 + PLAYER.respawnMs, [me]), [me]);
  assert.deepEqual([me.zone, me.x, me.y], ['village', SPAWN.x, SPAWN.y]);
  assert.equal(isBlocked('village', ...px(me)), false);
});

test('배치한 그림 파일이 모두 있다', () => {
  const { sprites } = JSON.parse(readFileSync(new URL('assets/map-derpy-v2.3-gemini/map_v2.3.json', import.meta.url), 'utf8'));
  for (const zone of Object.values(ZONES)) for (const o of zone.objects) {
    if (existsSync(new URL(`assets/village_social/${o.sprite}.png`, import.meta.url))) continue;
    if (o.sprite.startsWith('prop_')) { assert.ok(existsSync(new URL(`assets/campprops-v1/${o.sprite}.png`, import.meta.url)), o.sprite); continue; }
    if (o.sprite.startsWith('inn_')) { assert.ok(existsSync(new URL(`assets/inn-v1/${o.sprite}.png`, import.meta.url)), o.sprite); continue; }
    assert.ok(sprites[o.sprite], o.sprite);
    assert.ok(existsSync(new URL(`assets/map-derpy-v2.3-gemini/${o.sprite}.png`, import.meta.url)), o.sprite);
  }
});

test('서버: 마을에서 접속해 훈련·구역 이동·여관 요청을 처리한다', async () => {
  const port = 18788, base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: ':memory:' }, stdio: 'ignore' });
  const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base); break; } catch { await sleep(50); } }
    let state = await (await post('/join', { nickname: 'Mapper', species: 0 })).json();
    const id = state.token, self = () => state.players.find(p => p.id === state.self);
    const move = async (dx, dy) => { await sleep(100); state = await (await post('/move', { id, dx, dy })).json(); };
    assert.equal(state.zone, 'village');
    assert.equal(state.monsters.filter(m => m.dummy).length, 2);
    assert.equal((await post('/rest', { id })).status, 400);       // 여관에서 멀다
    assert.equal((await post('/attack', { id })).status, 200);     // 마을에서도 훈련할 수 있다
    // 분수대 앞 → 길 → 동쪽 관문
    for (let i = 0; i < 60 && self().y > 56; i++) await move(1, -1);
    for (let i = 0; i < 80 && state.zone === 'village'; i++) await move(1, self().y > 56.5 ? -0.3 : self().y < 54.5 ? 0.3 : 0);
    assert.equal(state.zone, 'field');
    assert.equal(state.monsters.length, 23);
    for (let i = 0; i < 20 && state.zone === 'field'; i++) await move(-1, 0);
    assert.equal(state.zone, 'village');
  } finally { child.kill(); await once(child, 'exit'); }
});
