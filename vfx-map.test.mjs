import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pickVfx, shakeTier } from './play/vfx-map.mjs';
import { SHAKE } from './play/feel.mjs';

test('무기·스킬별 도트 이펙트 매핑', () => {
  assert.equal(pickVfx({ kind: 'human', feel: 'skill' }).name, 'vfx_slash');
  assert.equal(pickVfx({ kind: 'human', feel: 'attack' }), null);   // 평타는 휘두를 때 검기가 나온다
  assert.equal(pickVfx({ kind: 'slime_nun', feel: 'attack', ranged: true }).name, 'vfx_water');
  assert.equal(pickVfx({ kind: 'skeleton', feel: 'skill', ranged: true }).name, 'vfx_fire');
  assert.equal(pickVfx({ kind: 'dragon_kin', feel: 'attack' }).name, 'vfx_fire');
  assert.equal(pickVfx({ kind: 'goblin', feel: 'finish' }).name, 'vfx_fire');
  assert.equal(pickVfx({ kind: 'elf', feel: 'skill', zone: 'volcano' }).name, 'vfx_fire');
  assert.equal(pickVfx({ kind: 'elf', feel: 'skill', ult: true }).name, 'vfx_lightning');
});

test('흔들림은 평타 1px · 스킬·치명타 3px · 궁극기·브레스 5~7px', () => {
  assert.equal(SHAKE[shakeTier({ kind: 'human', feel: 'attack' })].px, 1);
  assert.equal(SHAKE[shakeTier({ kind: 'human', feel: 'skill' })].px, 3);
  assert.equal(SHAKE[shakeTier({ kind: 'human', feel: 'attack', crit: true })].px, 3);
  const big = SHAKE[shakeTier({ kind: 'dragon_kin_dragon', feel: 'skill' })];
  assert.ok(big.px >= 5 && big.px <= 7 && big.ms === 250);
});

test('도트 이펙트 그림 4종이 있고 서버가 내보낸다', () => {
  for (const name of ['vfx-v1', 'vfx_slash', 'vfx_water', 'vfx_fire', 'vfx_lightning']) assert.ok(existsSync(new URL('assets/vfx-v1/' + name + '.png', import.meta.url)), name);
  assert.match(readFileSync(new URL('server.mjs', import.meta.url), 'utf8'), /\/vfx\/vfx-v1\.png/);
});
