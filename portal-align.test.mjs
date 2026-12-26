import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PORTAL_SPOTS, PORTAL_R, GATE_AT, GATES, TRAVEL, DOORS, canStand, exitFor, passGate } from './maps.mjs';

const at = (x, y) => [x / 4.8, y / 2.7];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const spots = Object.entries(PORTAL_SPOTS).flatMap(([zone, list]) => list.map(([x, y]) => ({ zone, x, y })));

test('보이는 빛기둥마다 테두리 안은 어느 방향으로 걸어도 넘어가고, 바깥은 넘어가지 않는다', () => {
  for (const { zone, x, y } of spots) {
    const name = zone + ' ' + x + ',' + y;
    assert.ok(canStand(zone, ...at(x, y)), name + ' 중심에 설 수 있다');
    const to = exitFor(zone, ...at(x, y), 1, 0)?.zone;
    assert.ok(to, name);
    for (const [dx, dy] of DIRS) for (let i = 0; i < 16; i++) {
      const c = Math.cos(i * Math.PI / 8), s = Math.sin(i * Math.PI / 8);
      const edge = k => at(x + c * PORTAL_R.rx * k, y + s * PORTAL_R.ry * k);
      assert.equal(exitFor(zone, ...edge(.97), dx, dy)?.zone, to, name + ' 안쪽');
      assert.equal(exitFor(zone, ...edge(1.03), dx, dy), null, name + ' 바깥');
    }
  }
});

test('모든 관문이 같은 좌표 상수를 쓴다', () => {
  for (const [zone, gates] of Object.entries(GATE_AT)) for (const p of Object.values(gates))
    assert.ok(PORTAL_SPOTS[zone].some(([x, y]) => x === p.x && y === p.y), zone);
  for (const [zone, list] of Object.entries(GATES)) for (const [to, x, y] of list) {
    assert.ok(PORTAL_SPOTS[zone].some(s => s[0] === x && s[1] === y), zone + '>' + to);
    assert.equal(exitFor(zone, ...at(x, y), 0, 1).zone, to);
  }
  const fx = readFileSync(new URL('./play/portal-fx.mjs', import.meta.url), 'utf8');
  assert.ok(fx.includes('PORTAL_R.rx, PORTAL_R.ry'), '발판 빛은 판정 타원 크기로 그린다');
});

test('도착 지점은 다른 포탈 테두리에서 12px 넘게 떨어져 있어 되돌아가지 않는다', () => {
  const landings = TRAVEL.map(t => [t.zone, t.x * 4.8, t.y * 2.7]).concat(Object.values(DOORS).map(d => [d.zone, ...d.back]));
  for (const { zone, x, y } of spots) { const g = exitFor(zone, ...at(x, y), 1, 0); landings.push([g.zone, g.x * 4.8, g.y * 2.7]); }
  for (const [zone, x, y] of landings) {
    assert.ok(canStand(zone, ...at(x, y)), '설 수 있는 도착점 ' + zone + ' ' + x + ',' + y);
    for (const [px, py] of PORTAL_SPOTS[zone] ?? [])
      assert.ok(((x - px) / (PORTAL_R.rx + 12)) ** 2 + ((y - py) / (PORTAL_R.ry + 12)) ** 2 > 1, zone + ' ' + x + ',' + y + ' ↔ ' + px + ',' + py);
  }
});

test('테두리에 발이 닿으면 한 번에 옮겨지고, 마을 북쪽은 원정 창이 한 번만 열리고 서쪽은 설원으로 간다', () => {
  const east = GATE_AT.village.field;
  const p = { zone: 'village', x: (east.x - PORTAL_R.rx + 1) / 4.8, y: east.y / 2.7 };
  assert.deepEqual(passGate(p, 1, 0), { zone: 'field' });
  assert.equal(passGate(p, -1, 0), null);
  const north = GATE_AT.village.travel;
  const t = { zone: 'village', x: north.x / 4.8, y: (north.y + PORTAL_R.ry - 1) / 2.7 };
  assert.deepEqual(passGate(t, 0, -1), { travel: true });
  assert.equal(t.zone, 'village');
  assert.equal(passGate(t, 0, -1), null);
  t.y = 100 / 2.7; passGate(t, 0, 1);
  t.y = north.y / 2.7;
  assert.deepEqual(passGate(t, 0, -1), { travel: true });
  const west = GATE_AT.village.snow;
  const s = { zone: 'village', x: (west.x + PORTAL_R.rx - 1) / 4.8, y: west.y / 2.7 };
  assert.ok(passGate(s, -1, 0).blocked, '해금 전에는 막힌다');
  assert.equal(s.zone, 'village');
  s.snowUnlocked = true; s.x = (west.x + PORTAL_R.rx - 1) / 4.8;
  assert.deepEqual(passGate(s, -1, 0), { zone: 'snow' });
});

test('원정·따라가기·GM 이동의 도착점도 포탈 위가 아니다(챌린지 입장 포함)', () => {
  const read = name => readFileSync(new URL('./' + name, import.meta.url), 'utf8');
  const found = [];
  for (const m of read('gm-commands.mjs').matchAll(/zone: '(\w+)', \.\.\.pct\((\d+), (\d+)\)/g)) found.push([m[1], +m[2], +m[3]]);
  for (const m of read('follow.mjs').matchAll(/(\w+): \{ name: '[^']*', \.\.\.pct\((\d+), (\d+)\)/g)) found.push([m[1], +m[2], +m[3]]);
  const rooms = read('server.mjs').match(/const ROOM_ENTRY=\{.*\};/)[0];
  for (const m of rooms.matchAll(/(\w+):at\((\d+),(\d+)\)/g)) found.push([m[1], +m[2], +m[3]]);
  assert.ok(found.length >= 12, String(found.length));
  for (const [zone, x, y] of found) assert.equal(exitFor(zone, ...at(x, y), 0, 0), null, zone + ' ' + x + ',' + y);
});
