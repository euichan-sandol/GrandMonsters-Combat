// 탈것: 구매·중복 방지·영속, 장착/해제의 이속 반영과 다른 접속자 동기화
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MOUNTS } from './balance.mjs';
import { createMounts, mountBonus, isRiding } from './mounts.mjs';
import { createBattle } from './battle.mjs';
import { MONSTER } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createMountView, seatOffset, mountFrame, bobOf, tiltOf, FRAMES, SEATS } from './play/mount-view.mjs';

const IDS = ['mount_slime', 'mount_cat', 'mount_anubis', 'mount_abyssal'];
const read = name => readFileSync(new URL(name, import.meta.url));

test('탈것 4종: 가격·이속 보너스(15~25%)와 72×52 프레임·아이콘', () => {
  assert.deepEqual(Object.keys(MOUNTS).filter(id => !MOUNTS[id].drop), IDS);
  assert.deepEqual(IDS.map(id => MOUNTS[id].price), [60000, 144000, 240000, 300000]);
  assert.deepEqual(Object.keys(SEATS).sort(), Object.keys(MOUNTS).sort());
  for (const id of IDS) {
    assert.ok(MOUNTS[id].speedBonus >= .15 && MOUNTS[id].speedBonus <= .25, id);
    for (const frame of FRAMES) { const png = read(`assets/mounts-v1/${id}_${frame}.png`); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [72, 52], id + frame); }
    const icon = read(`assets/mounts-v1/${id}_icon.png`);
    assert.equal(icon.readUInt32BE(16), icon.readUInt32BE(20));
  }
  assert.equal(mountBonus(null), 0);
  assert.equal(mountBonus('__proto__'), 0);
});

test('구매는 골드를 한 번만 빼고, 중복·골드 부족·없는 탈것을 거절하며 다시 열어도 남는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mount-')), file = join(dir, 'm.db');
  try {
    let gold = 1_000_000;
    const rewards = { transact: run => run(), spendGold: (_, n) => (gold >= n ? (gold -= n, true) : false) };
    let db = new DatabaseSync(file), mounts = createMounts(db, { rewards });
    assert.equal(mounts.set('a', 'mount_cat').reason, 'owner');
    for (const id of IDS) assert.equal(mounts.buy('a', id).ok, true, id);
    assert.equal(gold, 1_000_000 - 744_000);
    for (const id of IDS) assert.equal(mounts.buy('a', id).reason, 'owned', id);
    assert.equal(gold, 256_000);
    assert.equal(mounts.buy('a', 'dragon').reason, 'invalid');
    gold = 59_999;
    assert.equal(mounts.buy('b', 'mount_slime').reason, 'gold');
    assert.equal(gold, 59_999);
    assert.equal(mounts.set('a', 'mount_abyssal').ok, true);
    db.close();
    db = new DatabaseSync(file); mounts = createMounts(db, { rewards });
    assert.equal(mounts.active('a'), 'mount_abyssal');
    assert.equal(mounts.shop('a').filter(m => m.owned).length, 4);
    assert.equal(mounts.shop('b').filter(m => m.owned).length, 0);
    assert.equal(mounts.set('a', null).ok, true);
    assert.equal(mounts.active('a'), null);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('그림이 다 오기 전이나 탈것이 없으면 캐릭터만 그린다. 방향을 바꾸면 안장도 뒤집힌다', async () => {
  assert.deepEqual(seatOffset('mount_cat', true), { x: 6, y: -14 });
  assert.equal(seatOffset('mount_cat', false).x, -6);
  assert.deepEqual([bobOf('idle0'), bobOf('idle1'), bobOf('move1')], [0, -1.5, -2.5]);
  assert.deepEqual([tiltOf(true, true, 'right'), tiltOf(true, false, 'down-right'), tiltOf(false, true, 'right'), tiltOf(true, true, 'up')], [-2.5, 2.5, 0, 0]);
  assert.equal(seatOffset(null, false), null);
  assert.deepEqual([mountFrame(false, 0), mountFrame(true, 180)], ['idle0', 'move1']);
  const view = createMountView(() => new Promise(() => {}));
  const marker = { classList: { remove() {} }, style: { removeProperty() {} } }, r = { canvas: { style: {} } };
  assert.equal(view.draw(marker, r, 'mount_cat', { view: { w: 160, h: 144 } }), false);
  assert.equal(view.draw(marker, r, null, { view: { w: 160, h: 144 } }), false);
});

test('탑승 판정: 4초 조용해야 다시 타고, 쓰러지면 내린다. 맞은 시각은 전투가 남긴다', () => {
  assert.equal(MOUNTS.remountDelayMs, 4000);
  assert.equal(mountBonus('remountDelayMs'), 0);
  const mount = 'mount_cat';
  assert.equal(isRiding({ mount }, 100), true);
  assert.equal(isRiding({ mount, lastCombatAt: 1000 }, 4999), false);
  assert.equal(isRiding({ mount, lastCombatAt: 1000 }, 5000), true);
  assert.equal(isRiding({ mount, down: true }, 100), false);
  assert.equal(isRiding({ mount: null }, 100), false);
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
  assert.equal(battle.hurtAt('a'), undefined);
  battle.damagePlayer({ id: 'a', species: 0, x: 10, y: 10, zone: 'field' }, 5, 7000);
  assert.equal(battle.hurtAt('a'), 7000);
});

test('서버: 장착하면 그만큼 빨라지고 같은 구역 사람에게 보이며, 해제하면 되돌아온다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mount-s-')), port = 19433;
  const server = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'g.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const call = async (path, body) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  try {
    await wait(900);
    const a = (await call('/join', { nickname: '기수', species: 0 })).data, b = (await call('/join', { nickname: '구경', species: 10 })).data;
    const me = state => state.players.find(p => p.name === '기수');
    const move = async (dx = 0) => (await call('/move', { id: a.token, dx, dy: 0 })).data;
    // 서버는 지난 요청부터 흐른 시간(최대 200ms)만큼 걷는다. 200ms 넘게 쉬면 항상 같은 시간이다
    const stride = async dx => { await wait(260); const from = me(await move()).x; await wait(260); return Math.abs(me(await move(dx)).x - from); };
    assert.equal((await call('/village', { id: a.token, op: 'mount-buy', data: { mount: 'mount_abyssal' } })).data.reason, 'gold');
    assert.equal((await call('/village', { id: a.token, op: 'mount-equip', data: { mount: 'mount_abyssal' } })).data.reason, 'owner');
    const walk = await stride(1);
    assert.ok(walk > 0);
    const db = new DatabaseSync(join(dir, 'g.db'));
    db.exec('PRAGMA busy_timeout=3000');
    db.prepare('INSERT INTO owned_mounts (character_id,mount) VALUES (?,?)').run(a.self ?? (await move()).self, 'mount_abyssal');
    db.close();
    const on = (await call('/village', { id: a.token, op: 'mount-equip', data: { mount: 'mount_abyssal' } })).data;
    assert.equal(on.ok, true);
    assert.equal(on.view.mounts.find(m => m.id === 'mount_abyssal').on, true);
    const ride = await stride(-1);
    assert.ok(Math.abs(ride / walk - 1.25) < .03, `${ride} / ${walk}`);
    assert.equal(me((await call('/move', { id: b.token, dx: 0, dy: 0 })).data).gear.mount, 'mount_abyssal');
    // 공격하면 바로 내려 기본 속도가 되고, 장착은 그대로다. 4초 조용하면 다시 탄다
    const seen = async () => me((await call('/move', { id: b.token, dx: 0, dy: 0 })).data).gear;
    assert.equal((await seen()).riding, true);
    for (const path of ['/attack', '/skill', '/dash']) {
      assert.equal((await call(path, { id: a.token, dx: 1, dy: 0 })).status, 200, path);
      assert.deepEqual([(await seen()).mount, (await seen()).riding], ['mount_abyssal', false], path);
      if (path !== '/dash') { await wait(MOUNTS.remountDelayMs); assert.equal((await seen()).riding, true); }
    }
    await wait(1200);   // 회피 이동이 끝난 뒤에 걸음을 잰다
    assert.ok(Math.abs(await stride(1) / walk - 1) < .03);
    assert.equal((await seen()).riding, false);
    await wait(MOUNTS.remountDelayMs);
    assert.equal((await seen()).riding, true);
    assert.ok(Math.abs(await stride(-1) / walk - 1.25) < .03);
    assert.ok((await call('/skill2', { id: a.token, dx: 1, dy: 0 })).status >= 400);   // 잠긴 스킬
    assert.equal((await seen()).riding, true);
    assert.equal((await call('/village', { id: a.token, op: 'mount-equip', data: { mount: null } })).data.ok, true);
    assert.ok(Math.abs(await stride(1) / walk - 1) < .03);
    assert.equal(me((await call('/move', { id: b.token, dx: 0, dy: 0 })).data).gear.mount, undefined);
    for (const path of ['/mount-view.mjs', '/mounts/mount_cat_move1.png', '/mounts/mount_slime_icon.png']) assert.equal((await fetch('http://127.0.0.1:' + port + path)).status, 200, path);
  } finally {
    server.kill();
    await new Promise(ok => server.once('exit', ok));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('서버: 몬스터에게 맞으면 내린다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mount-h-')), port = 19434;
  const start = () => spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'g.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const call = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) })).json();
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  let server = start();
  try {
    await wait(900);
    const a = await call('/join', { nickname: '기수', species: 0 });
    const self = (await call('/move', { id: a.token, dx: 0, dy: 0 })).self;
    server.kill(); await wait(400);
    const spot = MONSTER.spawns[0], db = new DatabaseSync(join(dir, 'g.db'));
    db.prepare('INSERT INTO owned_mounts (character_id,mount) VALUES (?,?)').run(self, 'mount_cat');
    db.prepare('INSERT OR REPLACE INTO equipped_mount (character_id,mount) VALUES (?,?)').run(self, 'mount_cat');
    assert.equal(db.prepare("UPDATE characters SET zone='field',x=?,y=? WHERE id=?").run(spot.x, spot.y, self).changes, 1);
    db.close();
    server = start(); await wait(900);
    await call('/join', { id: a.token });
    const poll = async () => {
      const state = await call('/move', { id: a.token, dx: 0, dy: 0 });
      return { hit: state.hurts.some(h => h.player === self), gear: state.players.find(p => p.name === '기수').gear };
    };
    let now = await poll();
    assert.equal(now.hit, false);
    assert.equal(now.gear.riding, true);
    for (let i = 0; i < 80 && !now.hit; i++) { await wait(150); now = await poll(); }
    assert.equal(now.hit, true);
    assert.deepEqual([now.gear.mount, now.gear.riding], ['mount_cat', false]);
  } finally { server.kill(); }
});
