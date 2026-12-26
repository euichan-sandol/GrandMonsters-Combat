import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPHINX_QUIZ } from './sphinx-quiz.mjs';

test('서버: 사막은 빙결 거인을 잡은 2인 파티만 → 스핑크스 오답 저주 → 정답 3번 → 그림 제공', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-sun-')), file = join(dir, 't.sqlite'), port = 22000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  const place = async (rows) => {
    await stop();
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    for (const [p, zone, x, y] of rows) {
      db.prepare('INSERT OR IGNORE INTO dex_kills (character_id,kind,n) VALUES (?,?,1)').run(p.self, 'frost_giant');
      db.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE id=?').run(zone, x / 4.8, y / 2.7, p.self);
    }
    db.close();
    await start();
    for (const [p] of rows) await json('/join', { id: p.token });
  };
  const move = (p, dx = 0) => json('/move', { id: p.token, dx, dy: 0 });
  const walkLeft = async p => { let s; for (let i = 0; i < 30; i++) { s = await move(p, -1); if (s.zone !== 'snow') break; await wait(60); } return s; };
  await start();
  try {
    const a = await json('/join', { nickname: 'Sun', species: 0 }), b = await json('/join', { nickname: 'Moon', species: 10 });
    await place([[a, 'snow', 92, 92], [b, 'snow', 100, 100]]);
    const alone = await walkLeft(a);
    assert.equal(alone.zone, 'snow', '혼자서는 못 들어간다');
    await json('/party', { id: a.token, action: 'invite', target: b.self });
    await json('/party', { id: b.token, action: 'accept', target: a.self });
    await place([[a, 'snow', 92, 92], [b, 'snow', 100, 100]]);
    await json('/party', { id: a.token, action: 'invite', target: b.self });
    await json('/party', { id: b.token, action: 'accept', target: a.self });
    const inside = await walkLeft(a);
    assert.equal(inside.zone, 'desert', '2인 파티는 들어간다: ' + JSON.stringify([inside.zone, inside.notice]));
    assert.ok(inside.desert && inside.desert.open === false);

    // 스핑크스 앞
    await place([[a, 'sphinx', 200, 210], [b, 'sphinx', 200, 240]]);
    await json('/party', { id: a.token, action: 'invite', target: b.self });
    await json('/party', { id: b.token, action: 'accept', target: a.self });
    const full = (await move(a)).life.maxHp;
    let out = await json('/desert', { id: a.token, action: 'quiz' });
    assert.ok(out.desert.question, JSON.stringify(out));
    const answerOf = q => q.choices.indexOf(SPHINX_QUIZ.find(x => x[0] === q.text)[1][0]);
    let q = out.desert.question;
    out = await json('/desert', { id: b.token, action: 'answer', choice: (answerOf(q) + 1) % 4, question: q.seq });
    assert.equal(out.desert.curse.stacks, 1, JSON.stringify(out));
    let state = await move(a);
    assert.equal(state.desert.curse.stacks, 1);
    assert.ok(state.life.maxHp < full, '최대 체력이 줄어든다 ' + state.life.maxHp + '/' + full);
    for (let i = 0; i < 3; i++) {
      await wait(2600);
      q = (await move(a)).desert.question;
      out = await json('/desert', { id: a.token, action: 'answer', choice: answerOf(q), question: q.seq });
    }
    assert.equal(out.desert.quiz, true, JSON.stringify(out));
    for (const path of ['/desert-view.mjs', '/desert-terrain.mjs', '/desert/t_sand.png', '/desert/anubis_idle0.png', '/mobs/mummy/idle_0.png', '/crafted/greatsword-sun.png', '/crafted/rig/tome-sun.png', '/crafted/sun-crown.png', '/dragon-kin-v23/claw_sun_r.png'])
      assert.equal((await fetch('http://127.0.0.1:' + port + path)).status, 200, path);
  } finally { await stop(); }
});
