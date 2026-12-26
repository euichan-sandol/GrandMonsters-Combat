import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createHoly } from './holy.mjs';
import { createParty } from './party.mjs';
import { createRaid } from './raid.mjs';
import { RSKILL, SPECIES, SKILL2 } from './balance.mjs';
import { passGate, moveInZone, canStand, DOORS, DARK_GATE, PORTALS } from './maps.mjs';
import { ROOM_ZONES } from './rooms.mjs';
import { findPath } from './path.mjs';
import { isBlocked as fieldBlocked, NORTH_ROAD } from './field-terrain.mjs';

const walk = (p, dx, dy, steps = 600) => {
  for (let i = 0; i < steps; i++) {
    const zone = p.zone;
    Object.assign(p, moveInZone(p.zone, p.x, p.y, dx, dy));
    passGate(p, dx, dy);
    if (p.zone !== zone) return true;
  }
  return false;
};
const at = (zone, px, py, id = 'a') => ({ id, zone, x: px / 4.8, y: py / 2.7 });

test('보스방 입장과 귀환: 어두운 숲 ↔ 버섯킹의 공터, 화산 ↔ 심연의 제단', () => {
  for (const [room, outside] of [['mushroom', 'dark'], ['altar', 'volcano']]) {
    const d = DOORS[room], p = at(outside, ...d.back);
    assert.ok(canStand(outside, p.x, p.y));
    const dx = d.x - d.back[0], dy = d.y - d.back[1], len = Math.hypot(dx, dy);
    assert.ok(walk(p, dx / len * .5 / 1.6, dy / len * .5 / .9), room + ' 입장');
    assert.equal(p.zone, room);
    assert.ok(canStand(room, p.x, p.y));
    assert.ok(walk(p, -.5, 0), room + ' 귀환');
    assert.equal(p.zone, outside);
    assert.ok(canStand(outside, p.x, p.y));
    assert.equal(passGate(p, 0, 1), null);   // 도착한 자리에서 바로 다시 빨려 들어가지 않는다
    const r = ROOM_ZONES[room];
    assert.ok(findPath([r.ENTRY.x, r.ENTRY.y], [r.LAIR.x, r.LAIR.y], r.isBlocked));
  }
});

test('새 보스방은 사람마다 따로 열리고 모두 나가면 사라진다', () => {
  const party = createParty(), raid = createRaid({ db: new DatabaseSync(':memory:'), party, create: () => ({ boss: { respawnAt: () => 0 } }) });
  for (const zone of ['mushroom', 'altar', 'throne']) {
    const a = at(zone, 200, 208), o = at(zone, 120, 208, 'o');
    raid.update(1000, [a, o]);
    assert.notEqual(a.zone, o.zone);
    assert.deepEqual([raid.holds(a.zone, 'a'), raid.holds(a.zone, 'o')], [true, false]);
    raid.update(1200, []);
    assert.equal(raid.all().length, 0);
  }
});

test('초원 북쪽 길은 걸어서 어두운 숲까지 이어진다', () => {
  for (const [x, y] of NORTH_ROAD) for (const side of [-16, 0, 16]) assert.ok(!fieldBlocked(x + side, Math.max(2, y)), `${x + side},${y}`);
  assert.ok(findPath([NORTH_ROAD[0][0], NORTH_ROAD[0][1]], [NORTH_ROAD[0][0], 20], fieldBlocked));
  const p = at('field', ...NORTH_ROAD[0]);
  assert.ok(walk(p, 0, -.5));
  assert.equal(p.zone, 'dark');
  assert.ok(DARK_GATE.right - DARK_GATE.left >= 50);
  assert.ok(PORTALS.field.some(([, , name]) => name.includes('어두운 숲')));
});

test('슬라임 수녀 서포터: 딜 하향, R 은 MP 10 이고 10초 동안 HP·MP 를 채운다', () => {
  assert.deepEqual([SPECIES.slime_nun.basic, SKILL2.slime_nun.multiplier], [0.43, 0.92]);
  const spec = RSKILL[11];
  assert.deepEqual([spec.mp, spec.buffMs, spec.tickMs], [10, 10000, 1000]);
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const speciesOf = () => 11, battle = createBattle({ rewards, speciesOf });
  const holy = createHoly({ battle });
  rewards.grant({ characterId: 'a', xp: 40000, gold: 0, shards: 0 });
  assert.equal(battle.skillCost('a', 'skill3'), 10);
  const nun = { id: 'a', zone: 'field', x: 10, y: 50 };
  battle.spendMp('a', battle.maxMp('a'), 0);
  battle.damagePlayer(nun, 50, 0);
  const before = [battle.view('a', 0).hp, battle.view('a', 0).mp];
  holy.angel(nun, nun, spec, 0);
  const instant = battle.view('a', 0).mp;
  assert.ok(instant > before[1]);
  for (let now = 100; now <= 10100; now += 100) holy.step(now, [nun]);
  assert.ok(battle.view('a', 10100).mp > instant);
  assert.ok(battle.view('a', 10100).hp > before[0]);
  const count = holy.heals.length;
  holy.step(20000, [nun]);
  assert.equal(holy.heals.length, count);
});
