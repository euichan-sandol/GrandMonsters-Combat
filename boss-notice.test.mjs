// 보스 재등장 알림: 본인의 대기가 끝났을 때 boss_respawn_notice 만 보내고 채팅에는 남기지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBossNotice } from './boss-notice.mjs';

const bosses = { boss: { name: '꾸르탄', area: '꾸르탄의 둥지' } };

test('대기 중이던 보스가 돌아올 때 한 번만 알린다', () => {
  let until = 5000;
  const notice = createBossNotice({ bosses, remaining: (z, id, now) => id === 'a' ? Math.max(0, until - now) : 0, config: { checkMs: 1000, keepMs: 3000 } });
  assert.deepEqual(notice.view('a', 0), []);
  assert.deepEqual(notice.view('b', 0), [], '대기가 없던 사람에게는 없다');
  assert.deepEqual(notice.view('a', 4000), []);
  const [first] = notice.view('a', 5100);
  assert.equal(first.name, '꾸르탄');
  assert.equal(first.zone, 'boss');
  assert.equal(notice.view('a', 6200)[0].seq, first.seq, '잠깐 동안은 같은 번호로 다시 보낸다');
  assert.deepEqual(notice.view('a', 9000), []);
  assert.deepEqual(notice.view('b', 9000), []);
});

test('서버: 재등장 때 채팅은 늘지 않고 boss_respawn_notice 만 온다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-bossnotice-')), file = join(dir, 'r.sqlite'), port = 8890 + Math.floor(Math.random() * 30);
  const server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
  t.after(async () => { server.kill(); await new Promise(r => server.once('exit', r)); rmSync(dir, { recursive: true, force: true }); });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const post = async (url, body) => (await fetch('http://127.0.0.1:' + port + url, { method: 'POST', body: JSON.stringify(body) })).json();
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  const me = await post('/join', { nickname: 'Hunter', species: 0 });
  const db = new DatabaseSync(file);
  db.prepare('INSERT INTO boss_cooldown (character_id,boss,until) VALUES (?,?,?)').run(me.self, 'abyssal_lair', Date.now() + 2500);
  db.close();
  const chat = new Set();
  let got = null;
  for (let i = 0; i < 60 && !got; i++) {
    const view = await post('/move', { id: me.token, dx: 0, dy: 0 });
    for (const m of view.messages ?? []) chat.add(m.content);
    got = view.boss_respawn_notice?.[0] ?? null;
    await sleep(100);
  }
  assert.ok(got, '알림이 와야 한다');
  assert.deepEqual([got.zone, got.name, got.area, got.grade], ['abyssal_lair', '심해 감시자', '심해 신전', 'boss']);
  assert.ok(![...chat].some(c => /감시자|재등장|다시 나타/.test(c)), [...chat].join(' | '));
});
