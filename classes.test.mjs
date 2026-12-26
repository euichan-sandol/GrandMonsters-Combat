import test from 'node:test';
import assert from 'node:assert/strict';
import { damageTaken } from './formulas.mjs';
import { createBattle } from './battle.mjs';
import { SPECIES, SKILL2, ITEMS, WEAPON_SHOT } from './balance.mjs';
import { CHAIN } from './combo.mjs';

const { human, elf, skeleton } = SPECIES;
const rewards = { progress: () => ({ level: 1, xp: 0, gold: 0 }), recordKill() {}, drops: () => [] };
const battle = (species, defense = 0) => createBattle({ rewards, speciesOf: () => species.species, defenseBonus: () => defense });

test('체력은 전사 > 궁수 > 마법사', () => {
  assert.deepEqual([human, elf, skeleton].map(c => battle(c).view('a', 0).maxHp), [150, 100, 75]);
});

test('전사는 덜 아프고 방패를 끼면 더 덜 아프다', () => {
  const taken = (species, shield) => { const b = battle(species, shield), full = b.view('a', 0).hp; b.damagePlayer({ id: 'a' }, 20, 0); return full - b.view('a', 0).hp; };
  assert.equal(taken(skeleton, 0), 20);
  assert.equal(taken(human, 0), damageTaken(20, human.defense));
  assert.equal(taken(human, ITEMS['iron-shield'].defense), damageTaken(20, human.defense + ITEMS['iron-shield'].defense));
});

test('피해 계수: 궁수가 가장 낮고 마법사의 폭발이 가장 높다', () => {
  // [평타, 3타, Q, E 한 번 전체] × 처음 공격력
  const e = SKILL2.skeleton, ticks = e.durationMs / e.tickMs;
  const power = (c, e2) => { const atk = c.baseAttack + (c.weapon?.attack ?? 2); return [c.basic, c.basic * c.finisher, c.skill.multiplier, e2].map(m => Math.round(atk * m)); };
  const h = power(human, SKILL2.human.multiplier), a = power(elf, SKILL2.elf.multiplier), m = power(skeleton, e.multiplier * ticks);
  h.forEach((v, i) => assert.ok(a[i] < v && v < m[i], `${i}: ${a[i]} < ${v} < ${m[i]}`));
});

test('폭발 범위와 사거리', () => {
  assert.ok(skeleton.skill.blastRadius >= 50 && CHAIN.blast >= 38 && e2() >= 56);
  assert.ok(elf.range > skeleton.range && WEAPON_SHOT['elf-longbow'].range > WEAPON_SHOT['flame-staff'].range);
  function e2() { return SKILL2.skeleton.radius; }
});
