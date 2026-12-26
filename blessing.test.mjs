import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('서버: 수녀의 축복 파동 이벤트는 시전자의 발밑 (x, y) 를 담는다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-bless-')), file = join(dir, 'b.sqlite'), port = 19300 + Math.floor(Math.random() * 500), url = 'http://127.0.0.1:' + port;
  let server;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const start = async () => { server = spawn(process.execPath, ['server.mjs'], { stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'bk') } }); for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await wait(50); } } };
  const stop = async () => { if (server.exitCode === null && !server.signalCode) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  await start();
  const post = async (path, body) => { const r = await fetch(url + path, { method: 'POST', body: JSON.stringify(body) }); const s = await r.text(); return s ? JSON.parse(s) : null; };
  const nun = await post('/join', { nickname: '수녀님', species: 11 });
  await stop();
  const db = new DatabaseSync(file);
  db.prepare('INSERT OR IGNORE INTO equipment_items VALUES (?, ?)').run(nun.self, 'wand-t2');
  db.prepare('INSERT OR IGNORE INTO equipment_defaulted VALUES (?)').run(nun.self);
  db.prepare("INSERT OR REPLACE INTO equipment_slots VALUES (?, 'mainhand', 'wand-t2')").run(nun.self);
  db.prepare("UPDATE characters SET zone='field', x=?, y=? WHERE id=?").run(240 / 4.8, 150 / 2.7, nun.self);
  db.close();
  await start();
  await post('/join', { id: nun.token });
  await post('/opening', { id: nun.token });
  await wait(2600);
  await post('/skill', { id: nun.token });
  const view = await post('/move', { id: nun.token, dx: 0, dy: 0 });
  const wave = view.casts.filter(c => c.kind === 'blessing'), angel = view.casts.filter(c => c.kind === 'angel');
  assert.deepEqual([wave.length, angel.length], [1, 1]);
  for (const c of [...wave, ...angel]) assert.deepEqual([Math.round(c.x * 4.8), Math.round(c.y * 2.7)], [240, 150]);
  assert.equal(wave[0].r, 160);
});

test('화면: 스킬 원에는 글자 배치용 transform 이 겹치지 않는다', () => {
  const html = readFileSync(join(import.meta.dirname, 'play', 'index.html'), 'utf8');
  assert.match(html, /#world span\.cast\{transform:none\}/);
  assert.doesNotMatch(html.match(/@keyframes ember-burn\{.*/)[0], /translate/);
  assert.match(html, /\.cast-blessing\{[^}]*animation:cast-bless/);
});
