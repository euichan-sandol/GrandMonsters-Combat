import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { CAMPPROPS } from './balance.mjs';
import { ZONES, SHORE_PLACES, isBlocked, near, pct, moveInZone } from './maps.mjs';
import { createLounge } from './lounge.mjs';

const at = (x, y, id = 'a') => ({ id, zone: 'shore', ...pct(x, y), facing: 1 });

test('소품 4종이 쉼터에 배치되고 그림 파일이 있다', () => {
  const files = new Set(readdirSync(new URL('assets/campprops-v1', import.meta.url)));
  for (const name of ['prop_campfire', 'prop_aquarium', 'prop_pedestal', 'prop_tent']) {
    assert.ok(ZONES.shore.objects.some(o => o.sprite === name), name);
    assert.ok(files.has(name + '.png'), name);
  }
  for (const o of CAMPPROPS.objects) if (o.sprite) assert.ok(files.has(o.sprite + '.png'), o.sprite);
});

test('통나무·어항·텐트 본체는 막고 단상 위와 돗자리는 밟을 수 있다', () => {
  for (const [x, y] of [[590, 363], [690, 363], [766, 184], [735, 446], [446, 78]]) assert.equal(isBlocked('shore', x, y), true, `${x},${y} 는 막혀야 한다`);
  for (const [x, y] of [[446, 98], [446, 130], [446, 158], [686, 470], [670, 478], [640, 340], [640, 420]]) assert.equal(isBlocked('shore', x, y), false, `${x},${y} 는 지날 수 있어야 한다`);
});

test('상호작용 자리에는 걸어서 다가갈 수 있다', () => {
  for (const [id, x, y] of [['seatLeft', 590, 388], ['seatRight', 690, 388], ['mat', 686, 484], ['podium', 446, 130], ['aquarium', 766, 222]]) {
    assert.equal(isBlocked('shore', x, y), false, id);
    assert.equal(near(at(x, y), SHORE_PLACES[id]), true, id);
  }
  assert.ok(moveInZone('shore', ...Object.values(pct(446, 150)), 0, -5).y < pct(446, 150).y);
});

test('의자에 앉았다가 다시 누르면 원래 자리로 일어선다', () => {
  const lounge = createLounge(), p = at(590, 388), before = { x: p.x, y: p.y };
  assert.deepEqual(lounge.use(p, 'seatLeft', 1000), { ok: true, kind: 'sit' });
  assert.equal(p.lounge.kind, 'sit');
  assert.deepEqual({ x: p.x, y: p.y }, pct(590, 371));
  assert.equal(lounge.resting(p), true);
  assert.equal(lounge.use(p, 'seatLeft', 2000).up, true);
  assert.equal(p.lounge, null);
  assert.deepEqual({ x: p.x, y: p.y }, before);
});

test('돗자리 휴식: 맞으면 풀리고, 다른 곳으로 옮겨졌으면 그 자리에 둔다', () => {
  const lounge = createLounge(), p = at(686, 484);
  lounge.use(p, 'mat', 1000);
  assert.equal(p.lounge.kind, 'rest');
  lounge.step(p, 1500);
  assert.ok(p.lounge);
  lounge.step(p, 2000, 1800);
  assert.equal(p.lounge, null);
  lounge.use(p, 'mat', 3000);
  Object.assign(p, { zone: 'village', x: 50, y: 50 });
  lounge.step(p, 3100);
  assert.equal(p.lounge, null);
  assert.deepEqual([p.zone, p.x, p.y], ['village', 50, 50]);
});

test('거리·중복 자리·포즈 시간·어항 대사', () => {
  const lounge = createLounge({ random: () => 0 }), a = at(590, 388), b = at(590, 388, 'b');
  assert.equal(lounge.use(at(100, 100), 'seatLeft', 0).status, 409);
  assert.equal(lounge.use(a, 'nope', 0).status, 400);
  lounge.use(a, 'seatLeft', 0);
  assert.equal(lounge.use(b, 'seatLeft', 0, [a, b]).status, 409);
  const c = at(446, 130, 'c');
  lounge.use(c, 'podium', 0);
  lounge.step(c, CAMPPROPS.poseMs - 1);
  assert.equal(c.lounge.kind, 'pose');
  assert.equal(lounge.resting(c), false);
  lounge.step(c, CAMPPROPS.poseMs);
  assert.equal(c.lounge, null);
  const d = at(766, 222, 'd');
  assert.equal(lounge.use(d, 'aquarium', 0).line, '말랑한 해파리와 복어가 헤엄치고 있다!');
  assert.equal(d.lounge, undefined);
});
