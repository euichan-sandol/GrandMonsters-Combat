import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pose, jelly, flashing, shakeFor, BREATH_MS, STEP_MS, JELLY_MS, stars, chargeAlert } from './play/boss-juice.mjs';

const plan = { fromX: 100, fromY: 100, toX: 180, toY: 140, crouchMs: 500 };
const range = (from, to, step = 10) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

test('대기 숨쉬기: 1.2~1.5초 주기, ±2~3% 가 가로·세로 반대로 움직인다', () => {
  assert.ok(BREATH_MS >= 1200 && BREATH_MS <= 1500);
  const ys = range(0, BREATH_MS).map(t => pose('idle', t).sy);
  assert.ok(Math.max(...ys) >= 1.02 && Math.max(...ys) <= 1.03 && Math.min(...ys) <= 0.98);
  for (const t of range(0, BREATH_MS)) assert.ok(Math.abs(pose('idle', t).sx + pose('idle', t).sy - 2) < 1e-9);
});

test('걷기: 발 디딜 때 눌리고 중간에 떠오른다', () => {
  const down = pose('walk', 0), up = pose('walk', STEP_MS / 2);
  assert.ok(down.sy < 1 && down.sx > 1 && Math.abs(down.oy) < 1e-9);
  assert.ok(up.sy > 1 && up.oy <= -3);
});

test('돌진 준비: 좌우 1~2px 떨림', () => {
  const xs = range(0, 1000, 3).map(t => pose('charge_windup', t).ox);
  assert.ok(Math.max(...xs) >= 1 && Math.max(...xs) <= 2 && Math.min(...xs) <= -1);
});

test('배치기: 웅크렸다가 포물선으로 착지점에 간다', () => {
  const o = { plan, duration: 1500 };
  assert.ok(pose('flop_windup', 490, o).sy < 0.85);
  assert.ok(pose('flop_windup', 1000, o).oy < -30);
  const end = pose('flop_windup', 1500, o);
  assert.ok(Math.abs(end.ox - 80) < 1e-6 && Math.abs(end.oy - 40) < 1e-6);
});

test('착지하면 납작해졌다가 복구된다', () => {
  assert.ok(pose('flop_impact', 0).sy < 0.8);
  assert.deepEqual([pose('flop_impact', 300).sx, pose('flop_impact', 300).sy], [1, 1]);
});

test('그로기는 충돌 컷 뒤 엉덩방아, 처치는 뒤집힌 뒤 KO', () => {
  assert.deepEqual(pose('groggy', 0).frame, ['charge', 3]);
  assert.deepEqual(pose('groggy', 800).frame, ['down', 1]);
  assert.deepEqual(pose('dead', 0).frame, ['down', 2]);
  assert.deepEqual(pose('dead', 5000).frame, ['down', 3]);
});

test('피격: 짧은 흰 플래시와 잦아드는 젤리 반동', () => {
  assert.ok(flashing(0) && !flashing(120) && !flashing(-1));
  assert.ok(jelly(0).sx > 1.1 && jelly(0).sy < 0.9);
  assert.ok(Math.abs(jelly(250).sx - 1) < 0.02);
  assert.deepEqual(jelly(JELLY_MS), { sx: 1, sy: 1 });
});

test('움직임 줄이기 설정에서는 배율·떨림·흔들림이 없다', () => {
  for (const state of ['idle', 'walk', 'charge_windup', 'flop_impact']) {
    const p = pose(state, 90, { calm: true });
    assert.deepEqual([p.sx, p.sy, p.ox, p.oy], [1, 1, 0, 0], state);
  }
  assert.deepEqual(jelly(0, true), { sx: 1, sy: 1 });
  assert.equal(shakeFor('flop_impact', true), 0);
  assert.ok(shakeFor('flop_impact') > 0 && shakeFor('groggy') > 0 && shakeFor('idle') === 0);
});

test('모든 상태가 고른 프레임은 실제 파일이 있다', () => {
  const rig = JSON.parse(readFileSync(new URL('assets/boss-kkureutan-v2.3-gemini/boss_rig_v2.3.json', import.meta.url), 'utf8'));
  for (const state of ['idle', 'walk', 'charge_windup', 'charge', 'groggy', 'flop_windup', 'flop_impact', 'recover', 'dead'])
    for (const t of range(-20, 2000, 70)) {
      const [row, i] = pose(state, t, { plan, duration: 1500 }).frame;
      assert.ok(rig.frames[row]?.[i], `${state} ${t} ${row}${i}`);
      readFileSync(new URL('assets/boss-kkureutan-v2.3-gemini/' + rig.frames[row][i], import.meta.url));
    }
});

test('그로기 별은 머리 둘레를 돌고, 돌진 예고는 마지막 500ms 에 깜빡인다', () => {
  assert.equal(stars(0).length, 3);
  assert.notDeepEqual(stars(0)[0], stars(200)[0]);
  assert.deepEqual(stars(0, true), stars(200, true));
  assert.equal(chargeAlert(400, 1000), 0);
  assert.equal(chargeAlert(500, 1000), 2 - (Math.floor(500 / 100) % 2 === 0 ? 1 : 0));
  assert.equal(chargeAlert(700, 1000), 2);
  assert.equal(chargeAlert(700, 1000, true), 1);
});
