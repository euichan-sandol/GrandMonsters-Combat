import test from 'node:test';
import assert from 'node:assert/strict';
import { slim } from './diet.mjs';

test('slim: 꺼진 값은 빼고 켜진 값·0 체력·방향 값은 남긴다', () => {
  const s = slim({
    players: [{ id: 'a', x: 12.916666666666668, y: 67.4074074074074, moving: false, flip: false, down: false, bless: 0, act: null, title: null, dash: { kind: 'roll' } }],
    monsters: [{ id: 1, x: 1, y: 2, hp: 0, alert: 0, attack: null, tele: { at: 1 }, slow: true, mark: false, downAt: 0 }],
  });
  assert.deepEqual(s.players[0], { id: 'a', x: 12.917, y: 67.407, moving: false, flip: false, down: false, dash: { kind: 'roll' } });
  assert.deepEqual(s.monsters[0], { id: 1, x: 1, y: 2, hp: 0, tele: { at: 1 }, slow: true });
  assert.deepEqual(slim({}), {});
});
