// 보스방 동선: 폐허 포탈은 항상 열림, 마을 북쪽 관문은 원정 포탈(보스 선택)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { passGate, travelTo, travelList } from './maps.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createMobility } from './mobility.mjs';

const hero = (zone, px, py, over = {}) => ({ id: 'a', species: 0, zone, x: px / 4.8, y: py / 2.7, dir: 'up', flip: false, facing: 1, bossShortcutUnlocked: false, ...over });

test('마을 북쪽 관문은 누구에게나 원정 포탈 창을 연다(바로 옮기지 않는다)', () => {
  const me = hero('village', 240, 30);
  assert.deepEqual(passGate(me, 0, -1), { travel: true });
  assert.deepEqual([me.zone, me.bossShortcutUnlocked], ['village', false]);
});

test('돌진·구르기·텔레포트도 북쪽 관문에서는 원정 포탈 창만 연다', () => {
  for (const species of [0, 10, 4]) {
    const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
    const me = hero('village', 240, 30, { species });
    const r = createMobility({ battle }).use(me, { dy: -1, now: 0 });
    assert.deepEqual([r.ok, r.travel, me.zone], [true, true, 'village'], String(species));
  }
});

test('폐허 포탈로 둥지에 가 본 캐릭터는 잡기 전에도 원정 포탈로 꾸르탄에게 갈 수 있다', () => {
  const none = () => 0;
  assert.equal(travelTo('kkurtan', none, false).reason, 'locked');
  assert.equal(travelTo('kkurtan', none, true).zone, 'boss');
  assert.equal(travelTo('mush', none, true).reason, 'locked');
  const list = travelList(none, true);
  assert.deepEqual(list.filter(t => t.unlocked).map(t => t.id), ['kkurtan']);
});

test('폐허 포탈은 조건 없이 들어가고 그때 해금된다. 이후 원정 포탈에서 꾸르탄이 열린다', () => {
  const me = hero('field', 2228, 108);
  assert.deepEqual(passGate(me, 1, 0), { zone: 'boss' });
  assert.equal(me.bossShortcutUnlocked, true);
  assert.equal(travelTo('kkurtan', () => 0, me.bossShortcutUnlocked).ok, true);
});

test('보스방에서 나가거나 마을 동쪽으로 가는 것은 해금과 무관하다', () => {
  for (const [zone, px, py, dx, dy, to] of [['boss', 240, 262, 0, 1, 'village'], ['boss', 48, 118, -1, 0, 'field'], ['village', 470, 150, 1, 0, 'field'], ['field', 12, 220, -1, 0, 'village']]) {
    const me = hero(zone, px, py);
    assert.deepEqual(passGate(me, dx, dy), { zone: to });
    assert.equal(me.bossShortcutUnlocked, false);
  }
});

test('서버: 폐허 포탈로 해금 → 재시작 뒤에도 마을 원정 포탈에서 꾸르탄으로 이동', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-gate-')), file = join(dir, 'gm.sqlite'), port = 18791;
  // 해금 열이 없는 예전 저장 파일에서 시작한다
  const seed = new DatabaseSync(file); seed.exec('PRAGMA busy_timeout=5000');
  seed.exec("CREATE TABLE characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, facing INTEGER NOT NULL, zone TEXT NOT NULL DEFAULT 'village')");
  seed.prepare('INSERT INTO characters VALUES (?,?,?,?,?,?,?,?)').run('t', 'c', 'Gate', 0, 50, 12 / 2.7, 1, 'village');
  seed.close();
  const place = (zone, px, py) => { const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000'); db.prepare('UPDATE characters SET zone=?,x=?,y=?').run(zone, px / 4.8, py / 2.7); db.close(); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const session = async run => {
    const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: file }, stdio: 'ignore' });
    const post = async (url, body) => (await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', body: JSON.stringify(body) })).json();
    try {
      for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await sleep(50); } }
      let state = await post('/join', { id: 't' });
      const walk = async (dx, dy, done) => { for (let i = 0; i < 30 && !done(state); i++) { await sleep(60); state = await post('/move', { id: 't', dx, dy }); } return state; };
      await run(state, walk);
    } finally { child.kill(); await once(child, 'exit'); }
  };
  try {
    await session(async (start, walk) => {
      assert.deepEqual([start.zone, start.bossShortcutUnlocked], ['village', false]);
      const s = await walk(0, -1, v => v.travel);
      assert.deepEqual([s.zone, s.travel, s.bossShortcutUnlocked], ['village', 1, false]);
    });
    place('field', 2218, 108);
    await session(async (start, walk) => {
      assert.equal(start.bossShortcutUnlocked, false);
      const s = await walk(1, 0, v => v.zone === 'boss');
      assert.deepEqual([s.zone, s.bossShortcutUnlocked], ['boss', true]);
    });
    place('village', 240, 12);
    await session(async (start, walk) => {
      assert.equal(start.bossShortcutUnlocked, true);
      await walk(0, -1, v => v.travel);
      const port_ = `http://127.0.0.1:${port}`;
      const go = await (await fetch(port_ + '/travel', { method: 'POST', body: JSON.stringify({ id: 't', action: 'go', dest: 'kkurtan' }) })).json();
      assert.equal(go.ok, true, go.reason);
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
