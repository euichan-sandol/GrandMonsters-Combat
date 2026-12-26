import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test('천공 성채 서버: 4인 입장, 횟수 차감과 차단, 깃털 15개 확정 교환', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sky-')), port = 20000 + Math.floor(Math.random() * 20000), file = join(dir, 'db.sqlite');
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { SKY, AWAKEN, RECALL } from '${url('balance.mjs')}';
import { PLACES, SPAWN } from '${url('maps.mjs')}';
Object.assign(SKY, { level: 1, gatherRange: 4000 });
Object.assign(RECALL, { castMs: 50, cooldownMs: 0 });
Object.assign(AWAKEN, { level: 1, zone: 'village' });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });`);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await sleep(100); } }
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  // 도감은 접속 때 읽어 두므로, 만들어지는 순간 심해 감시자 처치 기록을 넣는다
  db.exec("CREATE TRIGGER cleared AFTER INSERT ON characters BEGIN INSERT INTO dex_kills (character_id,kind,n) VALUES (NEW.id,'abyssal_warden',1); END");
  const all = [];
  for (const name of ['하늘일', '하늘이', '하늘삼', '하늘사']) all.push(await post('/join', { nickname: name, species: 0 }));
  const [lead, ...rest] = all;
  const move = who => post('/move', { id: who.token, dx: 0, dy: 0 });
  const sky = (who, body) => post('/sky', { id: who.token, ...body });
  for (const p of all) { await post('/opening', { id: p.token }); await move(p); }
  await sleep(2600);
  for (const p of rest.slice(0, 2)) { await post('/party', { id: lead.token, action: 'invite', target: p.self }); await post('/party', { id: p.token, action: 'accept' }).catch(() => {}); }
  for (const p of all) {
    await move(p);
    const res = await post('/ascend', { id: p.token, action: 'list' });
    assert.ok((await post('/ascend', { id: p.token, action: 'awaken', choice: res.options[0].id })).ok);
  }
  assert.equal((await sky(lead, { action: 'enter' })).reason, 'party', '3인 파티는 못 들어간다');
  await post('/party', { id: lead.token, action: 'invite', target: rest[2].self });
  await post('/party', { id: rest[2].token, action: 'accept' }).catch(() => {});

  const left = () => all.map(p => db.prepare('SELECT used FROM sky_daily WHERE character_id=?').get(p.self)?.used ?? 0);
  const home = async () => { for (const p of all) await post('/recall', { id: p.token }); for (let i = 0; i < 80; i++) { await sleep(100); if ((await Promise.all(all.map(move))).every(v => v.zone === 'village')) return; } assert.fail('귀환'); };
  for (const [n, expected] of [2, 1, 0].entries()) {
    for (const p of all) await move(p);
    const done = await sky(lead, { action: 'enter' });
    assert.equal(done.ok, true, done.text);
    assert.equal(done.left, expected);
    assert.deepEqual(left(), [n + 1, n + 1, n + 1, n + 1]);
    const inside = await Promise.all(all.map(move));
    assert.ok(inside.every(v => v.zone === 'sky_citadel' && v.boss?.kind === 'sky' && v.sky.deaths === 2));
    if (n === 0) {   // 새 화면(pv 3): 바뀐 것이 없으면 cue 를 다시 보내지 않는다. 옛 화면은 위처럼 원래 모양
      const ask = have => post('/move', { id: lead.token, dx: 0, dy: 0, pv: 3, have });
      const first = await ask({});
      assert.equal(first.skyCue.scene.deaths, 2);
      assert.equal(first.boss.name, undefined);
      assert.equal(first.sky, undefined);
      const again = await ask({ skyCue: first.v.skyCue });
      assert.equal(again.skyCue, undefined);
      assert.equal(again.v.skyCue, first.v.skyCue);
    }
    await home();
  }
  assert.equal((await sky(lead, { action: 'enter' })).reason, 'daily');
  assert.deepEqual(left(), [3, 3, 3, 3], '막힌 입장은 차감하지 않는다');

  const feathers = n => db.prepare("INSERT INTO materials (character_id,item,qty) VALUES (?, 'sky_feather', ?) ON CONFLICT(character_id,item) DO UPDATE SET qty=excluded.qty").run(lead.self, n);
  feathers(14);
  assert.equal((await sky(lead, { action: 'exchange', prize: 'mount_cloud_board' })).reason, 'feather');
  assert.equal((await sky(lead, { action: 'info' })).shop.find(i => i.id === 'mount_cloud_board').owned, false);
  feathers(31);
  for (const prize of ['mount_cloud_board', 'wing_sky_citadel']) assert.equal((await sky(lead, { action: 'exchange', prize })).ok, true, prize);
  assert.equal((await sky(lead, { action: 'exchange', prize: 'mount_cloud_board' })).reason, 'owned');
  assert.equal((await sky(lead, { action: 'info' })).feathers, 1);
  // 전사에게는 전사 천공 무기만 나온다. 교환하면 무기 스킨으로 지급된다
  const weapons = (await sky(lead, { action: 'info' })).shop.filter(i => i.kind === '무기 스킨').map(i => i.id);
  assert.deepEqual(weapons, ['skin_wpn_sky_warrior']);
  assert.equal((await sky(lead, { action: 'exchange', prize: 'skin_wpn_sky_bow' })).reason, 'invalid');
  feathers(15);
  assert.equal((await sky(lead, { action: 'exchange', prize: 'skin_wpn_sky_warrior' })).ok, true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM owned_skins WHERE character_id=?').get(lead.self).n, 1);
  assert.equal((await sky(lead, { action: 'exchange', prize: 'dragon' })).reason, 'invalid');
});
