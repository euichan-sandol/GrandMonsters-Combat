import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKSTEP, DASH } from './balance.mjs';
import { createMobility } from './mobility.mjs';
import { createBackstep } from './backstep.mjs';
import { SPAWN, DUMMIES } from './maps.mjs';

const kin = extra => ({ id: 1, species: 3, zone: 'village', x: SPAWN.x, y: SPAWN.y, dir: 'right', flip: false, facing: 1, ...extra });

test('백스텝: 누른 방향과 상관없이 바라보는 반대쪽으로 뛰고, 앞을 본 채 짧게 무적', () => {
  const mobility = createMobility({ battle: { isDown: () => false } }), player = kin();
  const done = mobility.use(player, { dx: 1, dy: 0, now: 10000 });
  assert.equal(done.kind, 'backstep');
  assert.ok(player.x < SPAWN.x, 'x ' + player.x);
  assert.equal(player.flip, false);
  assert.equal(player.facing, 1);
  assert.equal(player.invulnUntil, 10000 + DASH.dragon_kin.invulnMs);
  assert.ok(DASH.dragon_kin.invulnMs < 500);
  // 왼쪽을 보고 있으면 오른쪽으로
  const other = kin({ flip: true, facing: -1 });
  mobility.use(other, { now: 20000 });
  assert.ok(other.x > SPAWN.x);
  assert.equal(other.flip, true);
  // 2단계 돌진은 무적을 주지 않는다
  const before = player.invulnUntil;
  mobility.lunge(player, { ux: 1, uy: 0, distance: 60, now: 10400 });
  assert.equal(player.invulnUntil, before);
  assert.equal(player.dash.kind, 'lunge');
});

test('연계 창: 1.0~1.5초 안에서만 2단계, 지나면 평타', () => {
  assert.ok(BACKSTEP.comboMs >= 1000 && BACKSTEP.comboMs <= 1500);
  const combo = createBackstep({ dragon: { cut: () => 0 } }), player = kin();
  combo.start(player, 1000);
  assert.deepEqual(combo.take(player, 1000 + BACKSTEP.comboMs), { powered: false, damage: 1 });
  assert.equal(combo.take(player, 1000 + BACKSTEP.comboMs), null);   // 한 번만
  combo.start(player, 5000);
  assert.equal(combo.take(player, 5001 + BACKSTEP.comboMs), null);
});

test('저스트 회피: 다음 2단계 1.5배·확정, 변신 재사용 단축은 한 번', () => {
  const cuts = [], combo = createBackstep({ dragon: { cut: (id, ms) => cuts.push(ms) } }), player = kin();
  combo.start(player, 1000);
  assert.equal(combo.dodged(player, 1100), true);
  assert.equal(combo.dodged(player, 1150), false);
  assert.deepEqual(cuts, [BACKSTEP.just.transformCutMs]);
  assert.ok(cuts[0] >= 1500 && cuts[0] <= 2000);
  assert.deepEqual(combo.take(player, 1500), { powered: true, damage: 1.5 });
  // 무적 구간이 지난 뒤의 회피는 보상이 없다
  combo.start(player, 9000);
  assert.equal(combo.dodged(player, 9001 + DASH.dragon_kin.invulnMs), false);
  assert.deepEqual(combo.take(player, 9500), { powered: false, damage: 1 });
});

test('서버: 백스텝 → 창 안의 평타는 돌진 펀치, 창이 지나면 일반 평타, 다른 사람에게도 보인다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-bs-')), file = join(dir, 't.sqlite'), port = 22000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  await start();
  try {
    const dk = await json('/join', { nickname: 'Wyrm', species: 3 }), mate = await json('/join', { nickname: 'Mate', species: 10 });
    const dummy = DUMMIES[1];   // 오른쪽에 다른 표적이 없는 허수아비
    await stop();
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    for (const [p, dx] of [[dk, -4], [mate, -12]]) db.prepare('UPDATE characters SET zone=?,x=?,y=?,facing=-1 WHERE id=?').run('village', dummy.x - dx, dummy.y, p.self);
    await start();
    for (const p of [dk, mate]) await json('/join', { id: p.token });
    const see = async p => json('/move', { id: p.token, dx: 0, dy: 0 });
    const mine = state => state.players.find(p => p.id === dk.self);
    await see(mate);
    await see(dk);
    // 왼쪽(허수아비 쪽)을 보게 한 뒤
    await json('/move', { id: dk.token, dx: -0.2, dy: 0 });
    const start0 = mine(await see(dk));
    assert.equal(start0.dir, 'right');   // 좌우 반전(flip)된 '오른쪽' 그림
    assert.equal(start0.flip, true);
    const back = await json('/dash', { id: dk.token, dx: -1, dy: 0 });
    assert.equal(back.kind, 'backstep');
    assert.equal(back.comboMs, BACKSTEP.comboMs);
    const moved = mine(await see(mate));
    assert.ok(moved.x > start0.x, JSON.stringify([start0.x, moved.x]));
    assert.equal(moved.dash.kind, 'backstep');
    const hit = await json('/attack', { id: dk.token });
    assert.equal(hit.lunge, true, JSON.stringify(hit));
    assert.equal(hit.hit, true);
    const after = mine(await see(mate));
    assert.ok(after.x < moved.x);
    assert.equal(after.dash.kind, 'lunge');
    // 쿨타임이 돈 뒤 다시 백스텝하고, 창을 넘기면 평타
    await wait(DASH.cooldownMs);
    await see(mate);
    assert.equal((await json('/dash', { id: dk.token })).kind, 'backstep');
    await wait(BACKSTEP.comboMs + 200);
    const plain = await json('/attack', { id: dk.token });
    assert.ok(!plain.lunge, JSON.stringify(plain));
  } finally { await stop(); }
});
