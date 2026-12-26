import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAIN, HIT, nextStep, createHitCombo } from './combo.mjs';
import { createBattle } from './battle.mjs';
import { createProjectiles } from './combat.mjs';
import { MONSTER } from './balance.mjs';

const rewards = { progress: () => ({ level: 1, xp: 0 }), recordKill() {} };
const battle = () => createBattle({ rewards, monster: { ...MONSTER, spawns: [[50, 50, 1]] }, random: () => 0.99 });
const hit = (b, mob, now, extra = {}) => { mob.hp = 1000; b.damageMob(mob, { by: 'a', seq: 1, type: 'attack', amount: 10, dx: 1, dy: 0, now, ...extra }); return b.hits.at(-1); };

test('평타는 창 안에서 1→2→3→1, 늦으면 1타로', () => {
  let chain = null;
  const steps = [0, 470, 940, 1410, 1410 + CHAIN.windowMs + 1].map(at => { const step = nextStep(chain, at, 450); chain = { step, at }; return step; });
  assert.deepEqual(steps, [1, 2, 3, 1, 1]);
  assert.equal(nextStep({ step: 1, at: 0 }, 900, 650), 2);   // 대검은 조금 더 봐준다
});

test('히트 콤보: 시간이 지나면 0, 회피는 시간을 다시 채운다', () => {
  const c = createHitCombo();
  c.add('a', 0); c.add('a', 100);
  assert.equal(c.view('a', 100).count, 2);
  c.refresh('a', 3000);
  assert.equal(c.view('a', 3000 + HIT.holdMs - 1).count, 2);
  assert.equal(c.view('a', 3000 + HIT.holdMs).count, 0);
  c.refresh('a', 99999);
  assert.equal(c.view('a', 99999).count, 0);
});

test('10 HIT 치명타 +5%, 20 HIT 피해 +10%', () => {
  const b = battle(), [mob] = b.mobs;
  for (let i = 0; i < HIT.damageAt; i++) assert.equal(hit(b, mob, i).damage, 10);
  assert.equal(hit(b, mob, 100).damage, 11);
  const b2 = createBattle({ rewards, monster: { ...MONSTER, spawns: [[50, 50, 1]] }, random: () => 0.07 });
  const [m2] = b2.mobs, crit = { chance: 0.05, multiplier: 1.5 };
  for (let i = 0; i < HIT.critAt; i++) assert.equal(hit(b2, m2, i, { crit }).crit, undefined);
  assert.equal(hit(b2, m2, 50, { crit }).crit, true);
});

test('맞으면 초기화, 구르기 무적으로 흘리면 유지', () => {
  const b = battle(), [mob] = b.mobs, me = { id: 'a', zone: 'field' };
  hit(b, mob, 0); hit(b, mob, 10);
  me.invulnUntil = 500;
  b.damagePlayer(me, 5, 100);
  b.dodged(me, 3000);
  assert.equal(b.combo.view('a', 5000).count, 2);
  b.damagePlayer(me, 5, 5000);
  assert.equal(b.combo.view('a', 5000).count, 0);
});

test('지팡이 피니시 구체는 착탄 때 둘레까지 터진다', () => {
  const at = (x, y) => ({ x: x / 4.8, y: y / 2.7, hp: 100 }), a = at(150, 100), b = at(155, 115), hits = [];
  const p = createProjectiles({ mobs: [a, b], hurt: m => hits.push(m) });
  p.fire({ style: 'staff', type: 'attack', seq: 1, by: { id: 's' }, from: at(100, 100), aim: [1, 0], damage: 13, now: 0, finisher: true });
  for (let t = 0; t <= 1000; t += 30) p.step(t);
  assert.equal(p.view(1000).shots.length, 0);
  assert.deepEqual(hits, [a, b]);
});
