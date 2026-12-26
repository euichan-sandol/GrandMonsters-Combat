import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCasts, castR } from './skills.mjs';
import { RSKILL } from './balance.mjs';
import { SFX } from './play/sound.mjs';

const source = readFileSync(new URL('./play/ult-fx.mjs', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '');
const { ultDetail, ultTime, ULT } = await import('data:text/javascript,' + encodeURIComponent('const createPool=0,halo=0,lite={},VARIANT_LOOK={};' + source));

const cast = (species, look) => {
  const casts = createCasts(), player = { id: 'me', species, zone: 'field', x: 50, y: 50 }, struck = [];
  const mob = { x: 52, y: 50, hp: 10 };
  castR(player, 10, 1000, { casts, look, facing: [1, 0], foes: () => [mob], nearest: () => null, strike: t => struck.push(t.length), allies: () => [player, { id: 'you', x: 55, y: 50 }], heal() {}, bless() {} });
  return { list: casts.view('field', 1000), casts, struck };
};

test('R 스킬 시전 표시: 5직업 모두 쓴 사람·정확한 반지름·변형 색을 싣는다', () => {
  for (const [species, spec] of Object.entries(RSKILL)) {
    const { list } = cast(Number(species), 'magma');
    assert.ok(list.length > 0);
    for (const c of list) {
      assert.deepEqual([c.ult, c.by, c.v, c.kind], [1, 'me', 'magma', spec.id]);
      assert.equal(c.r, spec.radius ?? 34);
      assert.ok(ULT[c.kind], c.kind);
    }
  }
  assert.deepEqual(cast(11).list.map(c => c.to), ['me', 'you']);
  assert.equal('v' in cast(0).list[0], false);
});

test('R 스킬 판정 시간은 그대로: 화살 4파·메테오 700ms·대지 강타 3자리', () => {
  const rain = cast(10), meteor = cast(4), quake = cast(2);
  const at = (c, now) => { c.casts.step(now); return c.struck.length; };
  assert.deepEqual([at(rain, 1249), at(rain, 1250), at(rain, 2000)], [0, 1, 4]);
  assert.deepEqual([at(meteor, 1699), at(meteor, 1700)], [0, 1]);
  assert.deepEqual(quake.list.map(c => c.delay), [0, 120, 240]);
});

test('R 연출: 히트스톱 50~70ms, 섬광 60~80ms, 저사양은 절반 이하, 동작 줄이기는 흔들림·섬광·회전 없음', () => {
  for (const spec of Object.values(ULT)) {
    assert.ok(spec.stop >= 50 && spec.stop <= 70 && spec.flash >= 60 && spec.flash <= 80);
  }
  assert.equal(ULT.meteor.impact, RSKILL[4].delayMs);
  assert.deepEqual([ultTime(100, 700, 70), ultTime(730, 700, 70), ultTime(800, 700, 70)], [100, 700, 730]);
  const full = ultDetail(false, false), low = ultDetail(true, false), calm = ultDetail(false, true);
  for (const key of ['debris', 'arrows', 'arcs']) assert.ok(low[key] * 2 <= full[key], key);
  assert.deepEqual([low.flash, low.shake, low.afterimage], [false, false, false]);
  assert.deepEqual([calm.flash, calm.shake, calm.spin], [false, false, 0]);
  for (const name of ['ultSteel', 'ultBoom', 'ultDrum', 'ultBell']) assert.ok(SFX[name], name);
});
