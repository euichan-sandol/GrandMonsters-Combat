import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('서버: 용족 입장 → Lv.5 미만 잠금 → 변신·브레스·흡수·재사용 대기', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-dk-')), file = join(dir, 't.sqlite'), port = 21000 + Math.floor(Math.random() * 900);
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
    assert.ok(dk.token && mate.token);
    assert.equal((await post('/skill3', { id: dk.token })).status, 403);
    const { DUMMIES } = await import('./maps.mjs'), dummy = DUMMIES[0];
    await stop();
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    for (const p of [dk, mate]) db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,100000,0) ON CONFLICT(character_id) DO UPDATE SET xp=100000').run(p.self);
    db.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE id=?').run('village', dummy.x - 4, dummy.y, dk.self);
    db.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE id=?').run('village', dummy.x - 6, dummy.y, mate.self);
    await start();
    for (const p of [dk, mate]) await json('/join', { id: p.token });
    const move = (p, dx = 0) => json('/move', { id: p.token, dx, dy: 0 });
    await move(dk, 1); await move(mate, 1);
    const before = await move(dk);
    assert.equal(before.qSkill.kind, 'claw');
    assert.equal(before.skillR.name, '용의 각성');
    // 파티를 맺는다
    await json('/party', { id: dk.token, action: 'invite', target: mate.self });
    await json('/party', { id: mate.token, action: 'accept', target: dk.self });
    const cast = await json('/skill3', { id: dk.token });
    assert.ok(cast.form > 14000, JSON.stringify(cast));
    let state = await move(dk);
    assert.ok(state.players.find(p => p.id === dk.self).dragonForm > 0);
    assert.equal((await move(mate)).players.find(p => p.id === dk.self).dragonForm > 0, true);   // 남에게도 보인다
    const hp = (await move(mate)).life.hp;
    await wait(700);
    assert.equal((await post('/attack', { id: dk.token })).status, 200);
    state = await move(dk);
    assert.ok(state.casts.some(c => c.kind === 'breath'), 'breath fx');
    assert.ok(state.casts.some(c => c.kind === 'drain'), 'drain fx');
    const link = state.casts.find(c => c.kind === 'drain');   // 연결선 시작점과 "혈염 공명!" 당사자
    assert.ok(link.by === dk.self && link.target === mate.self && Number.isFinite(link.fx) && Number.isFinite(link.fy), JSON.stringify(link));
    assert.equal(state.skillR.boost, 1);
    assert.ok((await move(mate)).life.hp < hp);
    assert.ok(state.hits.some(h => h.by === dk.self && h.ranged), 'breath hit ' + JSON.stringify([state.hits, state.players.map(p => [p.name, p.x, p.y, p.dir, p.flip]), dummy]));
    await wait(700);
    assert.equal((await post('/skill3', { id: dk.token })).status, 429);
    assert.equal((await post('/skill2', { id: dk.token })).status, 200);
    await wait(700);
    assert.equal((await post('/skill', { id: dk.token })).status, 200);
  } finally { await stop(); }
});
