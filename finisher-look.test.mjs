import test from 'node:test';
import assert from 'node:assert/strict';
import { SLASH_LOOK, ARROW_LOOK, ORB_LOOK, HOLY_LOOK, slashLook } from './play/finisher-look.mjs';

test('무기마다 3타 색이 다르고, 상위 무기일수록 크다', () => {
  for (const table of [SLASH_LOOK, ARROW_LOOK, ORB_LOOK, HOLY_LOOK]) {
    const colors = Object.values(table).map(l => l.rgb ?? l.colors.join());
    assert.equal(new Set(colors).size, colors.length);
  }
  const [wood, iron, great] = ['training-weapon', 'iron-sword', 'greatsword'].map(slashLook);
  assert.ok(wood.wide < iron.wide && iron.wide < great.wide && wood.grow < iron.grow && iron.grow < great.grow);
  assert.ok(great.crack && great.stop > 90 && great.shake.px > 5 && !wood.crack && !iron.crack);
  assert.ok(ARROW_LOOK['elf-longbow'].width > ARROW_LOOK['elf-bow'].width && ARROW_LOOK['elf-longbow'].ringScale > ARROW_LOOK['elf-bow'].ringScale);
  assert.ok(ORB_LOOK['flame-staff'].circle > ORB_LOOK['bone-staff'].circle && ORB_LOOK['flame-staff'].drops > 0);
  assert.equal(slashLook(null), wood);
});
