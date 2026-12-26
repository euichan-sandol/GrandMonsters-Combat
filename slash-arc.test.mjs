import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { meleeReach } from './balance.mjs';
import { WEAPON_SKILL } from './weapon-skills.mjs';
import { BLADE_ARC, TRIPLE_CUT, isTripleBlade } from './play/finisher-look.mjs';

// 검기 그림의 프레임별 바깥 끝(칸 가운데에서 px)과 무기 끝 거리(리그 실측, 월드 px)
const FRONT = [40, 55, 62], TIP = { 'training-weapon': 26, 'iron-sword': 34, greatsword: 41 };

test('평타 검기의 바깥 끝은 무기 끝보다 바깥, 판정 거리+몸통 안쪽', () => {
  for (const [weapon, tip] of Object.entries(TIP)) {
    const reach = meleeReach('attack', weapon), outer = FRONT.map(f => f * reach / BLADE_ARC.edge + BLADE_ARC.forward);
    assert.ok(outer[0] >= tip, weapon + ' ' + outer[0]);
    assert.ok(outer[2] <= reach + 13, weapon + ' ' + outer[2]);
  }
});

test('3단 연출은 한손검 Q 에만, 간격은 서버 타격과 같다', () => {
  assert.equal(isTripleBlade('training-weapon'), true);
  assert.equal(isTripleBlade('iron-sword'), true);
  assert.equal(isTripleBlade('greatsword'), false);
  assert.equal(TRIPLE_CUT.everyMs, WEAPON_SKILL.sword.everyMs);
  assert.equal(TRIPLE_CUT.strokes.length + 1, WEAPON_SKILL.sword.hits);
  assert.ok(TRIPLE_CUT.fadeMs >= 120 && TRIPLE_CUT.fadeMs <= 180);
  assert.equal(TRIPLE_CUT.finish.scale, 1.35);
  assert.match(readFileSync('play/index.html', 'utf8'), /sfx\?\.play\('slash_heavy'\)/);
});
