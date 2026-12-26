import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createEquipment } from './equipment.mjs';
import { kit, meleeTargets, createProjectiles, styleOf, BLAST_RADIUS, SHOTS } from './combat.mjs';

const mob = (x, y) => ({ id: x + ',' + y, x, y, hp: 30 });
const from = { x: 50, y: 50 };
function rig(mobs, solid) {
  const log = [];
  const p = createProjectiles({ mobs, solid, hurt: (m, s, dx, dy) => { m.hp -= s.damage; log.push({ mob: m.id, kind: s.kind, dx, dy }); } });
  return { p, log };
}
const fire = (p, style, type, aim = [1, 0]) => p.fire({ style, type, seq: 1, by: 'a', from, aim, damage: 10, now: 0 });

test('species are fixed to their weapon style', () => {
  assert.deepEqual([styleOf(0), styleOf(10), styleOf(4), styleOf(2)], ['melee', 'bow', 'staff', 'club']);
  const e = createEquipment(new DatabaseSync(':memory:'));
  const elf = kit(10, e, 'a');
  assert.equal(elf.fixed, true);
  assert.equal(elf.gear().main, 'elf-bow');
  assert.equal(elf.attackBonus(), 2);
  assert.equal(elf.state().slots[0].item.name, '엘프 활');
  assert.ok(elf.state().slots.every(s => s.options.length === 0));
  assert.equal(kit(0, e, 'b').fixed, false);
});

test('melee hits only the front cone within range', () => {
  const front = mob(57, 50), behind = mob(43, 50), far = mob(63, 50);   // 34px, 34px(뒤), 62px
  assert.deepEqual(meleeTargets([front, behind, far], from, 'right', false), [front]);
  assert.deepEqual(meleeTargets([front, behind, far], from, 'right', true), [behind]);
});

test('arrow flies after the windup and hits the first target once', () => {
  const near = mob(65, 50), next = mob(72, 50);
  const { p, log } = rig([near, next]);
  fire(p, 'bow', 'attack');
  p.step(170);
  assert.equal(log.length, 0);
  p.step(2000);
  assert.deepEqual(log.map(h => h.mob), [near.id]);
  assert.equal(next.hp, 30);
});

test('a fast step cannot tunnel through a target, and a miss expires', () => {
  const side = mob(65, 70);
  const { p, log } = rig([side]);
  fire(p, 'bow', 'attack');
  p.step(700);
  assert.equal(log.length, 0);
  assert.equal(p.view(700).shots[0].end, SHOTS.bow.range);
});

test('elf skill fires a three arrow fan', () => {
  const { p } = rig([]);
  fire(p, 'bow', 'skill');
  const { shots } = p.view(0);
  assert.equal(shots.length, 3);
  assert.ok(shots[0].uy < 0 && shots[1].uy === 0 && shots[2].uy > 0);
});

test('skeleton skill explodes on contact and damages everything in radius', () => {
  const hit = mob(62, 50), close = mob(66, 56), outside = mob(90, 50);
  const { p, log } = rig([hit, close, outside]);
  fire(p, 'staff', 'skill');
  p.step(1000);
  assert.deepEqual(log.map(h => h.mob).sort(), [close.id, hit.id].sort());
  assert.equal(outside.hp, 30);
  assert.equal(p.view(1000).blasts[0].r, BLAST_RADIUS);
});

test('skeleton skill explodes ahead even without a target', () => {
  const { p } = rig([]);
  fire(p, 'staff', 'skill');
  p.step(1000);
  assert.equal(p.view(1000).blasts.length, 1);
});

// from = (240,135). 오른쪽 40px 지점부터 벽
const wall = x => x >= 280;

test('an obstacle stops the arrow and shields the target behind it', () => {
  const behind = mob(65, 50);
  const { p, log } = rig([behind], wall);
  fire(p, 'bow', 'attack');
  assert.equal(p.view(0).shots[0].wall, 40);
  p.step(500);
  assert.equal(log.length, 0);
  const [s] = p.view(500).shots;
  assert.deepEqual([s.end, s.blocked], [40, true]);
});

test('a target in front of an obstacle is still hit', () => {
  const front = mob(55, 50);
  const { p, log } = rig([front], wall);
  fire(p, 'bow', 'attack');
  p.step(500);
  assert.equal(log.length, 1);
  assert.equal(p.view(500).shots[0].blocked, false);
});

test('the skill orb explodes where it meets an obstacle', () => {
  const { p } = rig([], wall);
  fire(p, 'staff', 'skill');
  p.step(500);
  assert.equal(p.view(500).blasts[0].x, 280);
});

test('an obstacle under the shooter does not swallow the shot', () => {
  const { p } = rig([], x => x < 250);
  fire(p, 'bow', 'attack');
  assert.equal(p.view(0).shots[0].wall, null);
});

test('폭발 스킬만 화염색(fire) 폭발이고, 평타 3타 폭발은 아니다', () => {
  for (const [type, extra, expected] of [['skill', {}, true], ['attack', { finisher: true }, undefined]]) {
    const { p } = rig([]);
    p.fire({ style: 'staff', type, seq: 1, by: 'a', from, aim: [1, 0], damage: 10, now: 0, ...extra });
    p.step(5000);
    const [blast] = p.view(5000).blasts.length ? p.view(5000).blasts : [];
    assert.ok(blast, type);
    assert.equal(blast.fire, expected, type);
  }
});

test('3타 폭발은 finisher 표시가 붙고, 에메랄드 롱보우 3타 화살은 더 빠르다', () => {
  const { p } = rig([]);
  p.fire({ style: 'staff', type: 'attack', seq: 1, by: 'a', from, aim: [1, 0], damage: 10, now: 0, finisher: true, weapon: 'flame-staff' });
  p.step(5000);
  assert.equal(p.view(5000).blasts[0].finisher, true);
  const speed = weapon => { const { p } = rig([]); p.fire({ style: 'bow', type: 'attack', seq: 1, by: 'a', from, aim: [1, 0], damage: 1, now: 0, finisher: true, weapon }); return p.view(0).shots[0].speed; };
  assert.ok(speed('elf-longbow') > speed('elf-bow'));
});
