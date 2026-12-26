// 보스방의 공격 대상 배열(mobs): 빠지면 그 방의 보스는 아무리 때려도 체력이 닳지 않는다(빙결 거인·아누비스)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createBoss } from './boss.mjs';
import { createMush } from './mush.mjs';
import { createGolem } from './golem.mjs';
import { createGiant } from './giant.mjs';
import { createAnubis } from './anubis.mjs';

test('다섯 보스 모두 자기 공격 대상 배열을 내준다', () => {
  for (const create of [createBoss, createMush, createGolem, createGiant, createAnubis]) {
    const room = create({ battle: {}, rewards: {}, cold: {} });
    assert.ok(Array.isArray(room.mobs) && room.mobs.includes(room.mob), create.name);
  }
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function server(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gm-room-')), file = join(dir, 'r.sqlite'), port = 9300 + Math.floor(Math.random() * 90);
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  // 어디서 쏘든 닿고 보스는 움직이지 않게. 원정 포탈은 시작 자리로
  writeFileSync(preload, `import { ANUBIS, FROST_GIANT } from '${url('balance.mjs')}';
import { PLACES, SPAWN } from '${url('maps.mjs')}';
for (const b of [ANUBIS, FROST_GIANT]) Object.assign(b, { radius: 2000, aggroRange: 2000, firstDelayMs: 600000 });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });`);
  let child, log = '';
  const start = async () => {
    child = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { cwd: import.meta.dirname, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    child.stderr.on('data', d => { log += d; });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  };
  const stop = async () => { if (child.exitCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = async (path, body) => { const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) }); const text = await res.text(); return { status: res.status, ...(text && JSON.parse(text)) }; };
  await start();
  return { file, post, start, stop, alive: () => assert.equal(child.exitCode, null, log) };
}

for (const [label, zone, challenge] of [['빙결 거인 일반', 'throne', false], ['빙결 거인 챌린지', 'throne', true], ['아누비스 일반', 'anubis', false]])
  for (const [how, species] of [['근접', 0], ['원거리', 10]])
    test(`서버: ${label} · ${how} 공격이 보스 체력을 깎고 화면 상태에 실린다`, async t => {
      const s = await server(t);
      const me = await s.post('/join', { nickname: '사냥꾼', species });
      await s.stop();
      const db = new DatabaseSync(s.file);
      db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(me.self);
      db.prepare('INSERT OR IGNORE INTO dex_kills (character_id,kind,n) VALUES (?,?,1)').run(me.self, 'frost_giant');
      db.close();
      await s.start();
      await s.post('/join', { id: me.token });
      const view = () => s.post('/move', { id: me.token, dx: 0, dy: 0 });
      if (challenge) assert.equal((await s.post('/travel', { id: me.token, action: 'go', dest: 'giant', difficulty: 'challenge' })).ok, true);
      else assert.equal((await s.post('/gm', { id: me.token, cmd: 'warp', arg: zone === 'anubis' ? 'boss5' : 'boss4' })).ok, true);
      // 근접은 보는 쪽만 맞으므로 보스 쪽(오른쪽)으로 한 발
      await s.post('/move', { id: me.token, dx: 1, dy: 0 });
      const first = (await view()).boss;
      assert.equal(Boolean(first.challenge), challenge);
      assert.equal(first.hp, first.maxHp);
      let state = await view(), hp = first.hp;
      for (let i = 0; i < 12 && hp === first.hp; i++) {
        await s.post('/attack', { id: me.token });
        await sleep(300);
        state = await view(); hp = state.boss.hp;
      }
      s.alive();
      assert.ok(hp < first.hp, label + ' ' + how + ' ' + hp + '/' + first.hp);
      assert.ok(!state.boss.invincible && !state.boss.barrier);
    });
