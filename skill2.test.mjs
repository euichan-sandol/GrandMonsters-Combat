import test from 'node:test';
import assert from 'node:assert/strict';
import { SKILL2, whirlRadius, skill2For, SPECIES } from './balance.mjs';
import { createProjectiles, aroundTargets } from './combat.mjs';
import { createBuffer, BUFFER_MS } from './play/input-buffer.mjs';

// 좌표는 px 로 만들고 퍼센트로 바꾼다
const mob = (x, y) => ({ x: x / 4.8, y: y / 2.7, hp: 100 });
const from = mob(100, 100);

test('종족마다 2번째 스킬이 있다', () => {
  assert.equal(skill2For(SPECIES.human.species).id, 'whirl');
  assert.equal(skill2For(SPECIES.elf.species).id, 'fan');
  assert.equal(skill2For(SPECIES.skeleton.species).id, 'frost');
});

test('회오리는 뒤까지 360도를 맞히고, 대검은 더 넓다', () => {
  const near = [mob(130, 100), mob(70, 100), mob(100, 130), mob(100, 70)], far = mob(160, 100);
  assert.deepEqual(aroundTargets([...near, far], from, whirlRadius(null)), near);
  assert.ok(aroundTargets([far], from, whirlRadius('greatsword')).length === 1);
});

test('관통 화살 3발은 한 줄의 두 마리를 모두 한 번씩 맞힌다', () => {
  const a = mob(140, 100), b = mob(190, 100), hits = [];
  const p = createProjectiles({ mobs: [a, b], hurt: m => hits.push(m) });
  p.fire({ style: 'bow', type: 'skill2', seq: 1, by: { id: 'e' }, from, aim: [1, 0], damage: 10, now: 0 });
  assert.equal(p.view(0).shots.length, 3);
  for (let t = 0; t <= 1000; t += 30) p.step(t);
  assert.equal(hits.filter(m => m === a).length, 1);
  assert.equal(hits.filter(m => m === b).length, 1);
});

test('서리 장판은 2.5초 동안 5번 피해를 주고 느리게 한 뒤 사라진다', () => {
  const inside = mob(100, 100), outside = mob(200, 100), hits = [];
  const p = createProjectiles({ mobs: [inside, outside], hurt: m => hits.push(m) });
  p.frost({ seq: 1, by: { id: 's' }, x: inside.x, y: inside.y, r: SKILL2.skeleton.radius, damage: 5, now: 0 });
  for (let t = 0; t <= 3500; t += 30) p.step(t);
  assert.equal(hits.length, 5);
  assert.ok(hits.every(m => m === inside));
  assert.equal(inside.slow, SKILL2.skeleton.slow);
  assert.ok(inside.slowUntil > 2000 && inside.slowUntil < 3500);
  assert.equal(outside.slowUntil, undefined);
  assert.equal(p.view(3500).fields.length, 0);
});

test('선입력: 동작 중에 누른 기술은 끝나는 즉시 한 번 나간다', () => {
  const b = createBuffer();
  assert.equal(b.press('skill2', 1000, { lockUntil: 1120 }), 'queued');
  assert.equal(b.take(1100, { lockUntil: 1120 }), null);
  assert.equal(b.take(1120, { lockUntil: 1120 }), 'skill2');
  assert.equal(b.take(1200), null);
});

test('선입력: 쿨타임은 0.15초 안쪽만 받고, 마지막에 누른 것이 남는다', () => {
  const b = createBuffer();
  assert.equal(b.press('skill', 0, { readyAt: BUFFER_MS + 1 }), 'rejected');
  assert.equal(b.press('skill', 0, { readyAt: BUFFER_MS }), 'queued');
  assert.equal(b.press('skill2', 0, { readyAt: 100 }), 'queued');
  assert.equal(b.take(150, { readyAt: () => 100 }), 'skill2');
});

test('회피 캔슬: 이동기는 동작 잠금을 보지 않고 바로 나가며 예약을 지운다', () => {
  const b = createBuffer();
  b.press('skill', 0, { lockUntil: 400 });
  assert.equal(b.press('dash', 50, { readyAt: 0 }), 'fire');
  assert.equal(b.queued, null);
});
