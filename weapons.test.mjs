import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createEquipment } from './equipment.mjs';
import { kit } from './combat.mjs';
import { meleeReach, meleeHalfAngle, attackInterval } from './balance.mjs';

test('대검만 넓고 느리며, 철검은 기본 검보다 길다', () => {
  assert.ok(meleeReach('attack', 'iron-sword') > meleeReach('attack', 'training-weapon'));
  assert.ok(meleeReach('attack', 'greatsword') > meleeReach('attack', 'iron-sword'));
  assert.deepEqual([meleeHalfAngle('greatsword'), meleeHalfAngle('iron-sword')], [85, 77]);
  assert.deepEqual([attackInterval('greatsword'), attackInterval('iron-sword')], [650, 450]);
});

test('활·지팡이는 같은 계열의 상위 무기만 바꿔 들고, 해제하면 기본으로 돌아간다', () => {
  const equipment = createEquipment(new DatabaseSync(':memory:'));
  for (const [species, base, up, other] of [[10, 'elf-bow', 'elf-longbow', 'flame-staff'], [4, 'bone-staff', 'flame-staff', 'elf-longbow']]) {
    const id = 'c' + species, k = kit(species, equipment, id);
    assert.equal(k.gear().main, base);
    equipment.grant(id, up);
    assert.equal(k.allows('mainhand', up, false), true);
    assert.equal(k.allows('mainhand', other, false), false);
    assert.equal(k.allows('mainhand', 'greatsword', false), false);
    assert.equal(k.allows('offhand', 'knight-shield', false), false);
    assert.equal(equipment.equip(id, 'mainhand', up).ok, true);
    assert.deepEqual([k.gear().main, k.attackBonus()], [up, 5]);
    equipment.unequip(id, 'mainhand');
    assert.deepEqual([k.gear().main, k.attackBonus()], [base, 2]);
  }
});
