import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { COLOSSEUM } from './balance.mjs';
import { SHORE, arenaWall } from './shore-layout.mjs';
import { isBlocked } from './maps.mjs';

const { ring } = SHORE;

test('콜로세움 담: 동·서 게이트로만 드나들고 선수 자리는 열려 있다', () => {
  assert.equal(arenaWall(ring.x + 118, ring.y), false, '동쪽 게이트');
  assert.equal(arenaWall(ring.x - 118, ring.y), false, '서쪽 게이트');
  for (const [dx, dy] of [[0, 86], [0, -86], [86, 62], [-86, -62]]) assert.equal(arenaWall(ring.x + dx, ring.y + dy), true, dx + ',' + dy);
  for (const [x, y] of SHORE.starts) assert.equal(isBlocked('shore', x, y), false);
});

test('콜로세움 에셋과 서버 경로', () => {
  const server = readFileSync(new URL('server.mjs', import.meta.url), 'utf8');
  for (const name of ['tile_sand', 'tile_border', 'tile_emblem', 'border_strip', 'prop_pillar', 'prop_fence', 'prop_fence_flat', 'prop_gate'])
    assert.ok(existsSync(new URL('assets/colosseum-v1/' + name + '.png', import.meta.url)), name);
  assert.match(server, /'\/colosseum\/'\+f/);
  assert.match(server, /'\/colosseum-view\.mjs'/);
  assert.ok(COLOSSEUM.fence.degrees.every(d => Math.abs(Math.sin(d * Math.PI / 180) * COLOSSEUM.fence.ry) > SHORE.arena.gate), '울타리는 게이트를 가리지 않는다');
});
