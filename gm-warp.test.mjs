// GM 이동: 모든 구역에 이동 명령과 툴바 버튼이 있어야 한다(새 맵을 만들고 빠뜨리지 않게)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ZONES } from './maps.mjs';
import { WARPS } from './gm-commands.mjs';

test('GM 이동: 모든 구역이 warp 장소에 있고, 모든 장소가 툴바 버튼에 있다', () => {
  const reached = new Set(Object.values(WARPS).map(([, to]) => to.zone));
  assert.deepEqual(Object.keys(ZONES).filter(z => !reached.has(z)), []);
  const tools = readFileSync(new URL('play/gm-tools.mjs', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(WARPS).filter(k => !tools.includes("'warp " + k + "'")), []);
});
