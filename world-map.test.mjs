// 전체 지도: 모든 구역·포탈이 그래프에 있고, worldPos 없는 새 구역도 자동 배치된다
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ZONES, PORTAL_LINKS, GATE_AT, GATES, DOORS, exitFor } from './maps.mjs';
import { buildWorld, zoneInfo } from './world-map.mjs';

const cells = w => new Set(w.nodes.map(n => n.col + ',' + n.row));
const linked = (w, a, b) => w.edges.some(e => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a));

test('모든 구역과 포탈 연결이 지도에 있고 칸이 겹치지 않는다', () => {
  const world = buildWorld();
  assert.deepEqual(world.nodes.map(n => n.id).sort(), Object.keys(ZONES).sort());
  assert.equal(cells(world).size, world.nodes.length);
  const expected = [...PORTAL_LINKS, ['village', 'inn']];
  for (const [from, gates] of Object.entries(GATE_AT)) for (const to of Object.keys(gates)) if (to !== 'travel') expected.push([from, to === 'back' ? DOORS[from].zone : to]);
  for (const [from, list] of Object.entries(GATES)) for (const [to] of list) expected.push([from, to]);
  for (const [a, b] of expected) assert.ok(linked(world, a, b), a + ' - ' + b);
  assert.ok(world.nodes.every(n => n.links.length > 0), '홀로 떨어진 구역 없음');
  assert.ok(exitFor && world.cols <= 9 && world.rows <= 6);
});

test('구역 정보: 이름·색·난이도·보스·몬스터', () => {
  assert.equal(zoneInfo('field').level, 1);
  assert.ok(zoneInfo('field').monsters.includes('도토리 몬스터'));
  assert.equal(zoneInfo('throne').boss, '빙결 거인');
  assert.equal(zoneInfo('anubis').difficulty, '보스 · Lv.5');
  assert.equal(zoneInfo('village').difficulty, '안전 구역');
});

test('worldPos 없는 새 구역은 이웃의 빈 칸에 놓이고, worldPos 가 있으면 그 칸을 쓴다', () => {
  const zones = { ...ZONES, cave: { name: '새 동굴' }, island: { name: '외딴 섬' } };
  const world = buildWorld({ zones, links: [...PORTAL_LINKS, ['village', 'cave']] });
  assert.equal(world.nodes.length, Object.keys(ZONES).length + 2);
  assert.equal(cells(world).size, world.nodes.length);
  const cave = world.nodes.find(n => n.id === 'cave');
  assert.deepEqual([cave.name, cave.links, cave.difficulty], ['새 동굴', ['village'], '탐험 구역']);
  assert.deepEqual(world.nodes.find(n => n.id === 'island').links, []);
  const fixed = buildWorld({ zones: { a: { name: 'a', worldPos: { col: 3, row: 1 } }, b: { name: 'b', worldPos: { col: 0, row: 0 } }, c: { name: 'c' } }, links: [['a', 'c'], ['a', 'ghost']], root: 'a', direction: () => null });
  assert.deepEqual(fixed.nodes.map(n => [n.col, n.row]), [[3, 1], [0, 0], [4, 1]]);
});

test('서버: /world 는 잠긴 구역과 보스 쿨타임을 주고 지도 모듈을 내려준다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-map-')), port = 9500 + Math.floor(Math.random() * 90);
  const server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, stdio: 'ignore', env: { ...process.env, GM_DB: join(dir, 'r.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
  t.after(async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } rmSync(dir, { recursive: true, force: true }); });
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  for (const path of ['/world-map.mjs', '/world-map-ui.mjs', '/field-terrain.mjs', '/dark-terrain.mjs', '/desert-terrain.mjs']) assert.equal((await fetch(url + path)).status, 200, path);
  const me = await (await fetch(url + '/join', { method: 'POST', body: JSON.stringify({ nickname: '지도', species: 0 }) })).json();
  const out = await (await fetch(url + '/world', { method: 'POST', body: JSON.stringify({ id: me.token }) })).json();
  assert.ok(out.locks.snow && out.locks.anubis && !out.locks.field);
  assert.equal(out.raid.throne, 0);
});
