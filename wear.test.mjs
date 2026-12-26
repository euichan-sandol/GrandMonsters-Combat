// 치장 소품: 구매·부위별 착용·저장, 상점 창구와 화면 전달, 그림 파일
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { COSMETICS } from './balance.mjs';
import { createWear } from './wear.mjs';

const rewards = gold => ({ gold, spendGold(_, n) { if (this.gold < n) return false; this.gold -= n; return true; }, transact: f => f() });

test('가격과 부위', () => {
  const list = Object.entries(COSMETICS.items).filter(([, c]) => !c.drop).map(([id, c]) => [id, c.slot, c.price]);
  assert.deepEqual(list, [['back_jelly', 'back', 250000], ['wing_ice_flame', 'back', 500000], ['crown_coral', 'head', 500000],
    ['trail_water', 'trail', 120000], ['trail_snow', 'trail', 120000], ['trail_sakura', 'trail', 120000], ['trail_paw', 'trail', 120000]]);
  for (const [id, c] of Object.entries(COSMETICS.items)) {
    for (const part of c.parts ?? []) for (let i = 0; i < 4; i++) assert.ok(existsSync(new URL('assets/cosmetics-v1/' + id + (part.suffix ?? '') + '_' + i + '.png', import.meta.url)), id);
    assert.ok(existsSync(new URL('assets/cosmetics-v1/' + id + '_icon.png', import.meta.url)), id);
  }
});

test('사고, 부위마다 하나씩 끼고, 다시 켜도 남는다', () => {
  const db = new DatabaseSync(':memory:'), money = rewards(1500000), wear = createWear(db, { rewards: money });
  assert.equal(wear.set('a', 'back_jelly').reason, 'owner');
  assert.equal(wear.buy('a', 'nope').reason, 'invalid');
  for (const id of ['back_jelly', 'wing_ice_flame', 'crown_coral', 'trail_paw']) assert.equal(wear.buy('a', id).ok, true);
  assert.equal(money.gold, 130000);
  assert.equal(wear.buy('a', 'back_jelly').reason, 'owned');
  assert.equal(wear.active('a'), null);
  for (const id of ['back_jelly', 'crown_coral', 'trail_paw', 'wing_ice_flame']) wear.set('a', id);
  assert.deepEqual(createWear(db, { rewards: money }).active('a'), { back: 'wing_ice_flame', head: 'crown_coral', trail: 'trail_paw' });
  wear.set('a', 'back_jelly', false);      // 끼고 있지 않은 것을 벗어도 그대로
  assert.equal(wear.active('a').back, 'wing_ice_flame');
  wear.set('a', 'wing_ice_flame', false);
  assert.equal(wear.active('a').back, undefined);
  assert.equal(wear.active('b'), null);
});

test('서버: 외형 상점에서 사서 끼면 같은 구역 사람에게도 보인다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'wear-')), dbPath = join(dir, 'db.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); return; } catch { await sleep(100); } }
  };
  t.after(() => server.kill());
  await start();
  const url = 'http://127.0.0.1:' + port;
  const post = async (path, body) => (await (await fetch(url + path, { method: 'POST', body: JSON.stringify(body) })).json().catch(() => null));
  const config = await (await fetch(url + '/wear-config.mjs')).text();
  assert.match(config, /^export default \{/);
  assert.equal((await fetch(url + '/cosmetics/crown_coral_0.png')).status, 200);
  const a = await post('/join', { nickname: '멋쟁이', species: 0 }), b = await post('/join', { nickname: '구경꾼', species: 10 });
  const move = token => post('/move', { id: token, dx: 0, dy: 0 });
  const self = (await move(a.token)).self;
  server.kill(); await sleep(400);
  const db = new DatabaseSync(dbPath);
  db.prepare('INSERT OR IGNORE INTO reward_progress (character_id) VALUES (?)').run(self);
  db.prepare('UPDATE reward_progress SET gold=700000 WHERE character_id=?').run(self);
  db.prepare("UPDATE characters SET zone='shore'").run();
  db.close(); await start();
  await post('/join', { id: a.token }); await post('/join', { id: b.token });
  const village = (op, data) => post('/village', { id: a.token, op, data });
  const open = await village('deco', {});
  assert.deepEqual(open.view.wears.map(w => w.id), ['back_jelly', 'wing_ice_flame', 'crown_coral']);
  assert.equal((await village('trail', {})).view.wears.length, 4);
  assert.equal((await village('deco-buy', { item: 'crown_coral' })).ok, true);
  assert.equal((await village('trail-buy', { item: 'trail_snow' })).ok, true);
  assert.equal((await village('deco-buy', { item: 'wing_ice_flame' })).reason, 'gold');
  await village('deco-equip', { item: 'crown_coral', on: true });
  await village('trail-equip', { item: 'trail_snow', on: true });
  const seen = (await move(b.token)).players.find(p => p.id === self);
  assert.deepEqual(seen.gear.wear, { head: 'crown_coral', trail: 'trail_snow' });
});
