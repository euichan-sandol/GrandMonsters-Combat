// 코스메틱 고양이 잠옷: 5×14 프레임 매핑, 무기·오라·스탯 유지, 폴백
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drawRig, facingFrom } from './skin-rig.mjs';
import { COSMETIC_SKINS, atlasWidth, createCosmetics, createSkinLoader, validSkin, SKIN_RETRY_MS } from './skins.mjs';

const read = name => readFileSync(new URL(name, import.meta.url));
const RIGS = { human: 'assets/human-v2.3-gemini/human_rig_v2.3.json', elf: 'assets/elf-archer-v2.3-gemini/elf_archer_rig_v2.3.json' };
const PAJAMA = { human: 'warrior_cat_pajama', elf: 'archer_cat_pajama' };

// drawImage 호출만 기록하는 가짜 캔버스
function draw(kind, options) {
  const rig = JSON.parse(read(RIGS[kind]));
  const body = { id: 'base' }, calls = [], scales = [];
  const items = Object.fromEntries(['offhand_knight_shield', 'weapon_shortsword', 'weapon_greatsword', 'slash_1', 'slash_2', 'bow', 'arrow', 'smear'].map(n => [n, { id: n, width: 20, height: 8 }]));
  const ctx = new Proxy({}, { get: (_, key) => key === 'drawImage' ? (...a) => calls.push(a) : key === 'scale' ? (x, y) => scales.push([x, y]) : () => {}, set: () => true });
  drawRig(ctx, { rig, body, items }, { dir: 'down', flip: false, state: 'idle', elapsed: 0, externalShot: true,
    loadout: kind === 'human' ? { mainHand: 'weapon_shortsword', offHand: 'offhand_knight_shield' } : { mainHand: 'bow' }, ...options });
  const at = calls.findIndex(a => a.length === 9);
  return { rig, scales, order: calls.map((a, i) => i === at ? 'body' : a[0].id), source: calls[at][0], col: calls[at][1] / 48, row: calls[at][2] / 48 };
}

test('스킨 시트는 48px 5행이고 열 수는 스킨의 프레임 수와 같다', () => {
  for (const [id, skin] of Object.entries(COSMETIC_SKINS)) {
    const png = read('./assets/skins/' + id + '/body_48x48.png');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [atlasWidth(skin), 240], skin.name);
  }
});

test('상태별 프레임과 방향이 기본 몸통과 같은 칸에 그려지고, 왼쪽은 좌우 반전이다', () => {
  const FRAMES = { idle: [[0, 0], [500, 1]], walk: [[0, 2], [120, 3], [240, 4], [360, 5]], attack: [[0, 6], [90, 7], [180, 8], [270, 9]], skill: [[0, 10], [160, 11]], hit: [[0, 12]], down: [[0, 13]] };
  const image = { id: 'pajama' };
  for (const kind of Object.keys(RIGS)) for (const [row, dir] of ['down', 'down-right', 'right', 'up-right', 'up'].entries())
    for (const [state, frames] of Object.entries(FRAMES)) for (const [elapsed, col] of frames) {
      const worn = draw(kind, { dir, state, elapsed, bodyImage: image }), plain = draw(kind, { dir, state, elapsed });
      assert.deepEqual([worn.col, worn.row], [col, row], kind + ' ' + dir + ' ' + state);
      assert.deepEqual([plain.col, plain.row], [col, row]);
      assert.equal(worn.source, image);
      assert.equal(plain.source.id, 'base');
    }
  for (const [dx, dy, dir] of [[-1, 0, 'right'], [-1, 1, 'down-right'], [-1, -1, 'up-right']]) {
    const facing = facingFrom(dx, dy);
    assert.deepEqual(facing, { dir, flip: true });
    assert.deepEqual(draw('human', { ...facing, bodyImage: image }).scales[0], [-1, 1]);
  }
});

test('스킨을 입어도 무기·방패·활의 앞뒤 순서와 강화 오라 호출이 같다', () => {
  for (const kind of Object.keys(RIGS)) for (const dir of ['down', 'right', 'up']) for (const state of ['walk', 'attack']) {
    const options = { dir, state, elapsed: 190, plus: { mainHand: 6, offHand: 3 } };
    const worn = draw(kind, { ...options, bodyImage: { id: 'pajama' } });
    assert.deepEqual(worn.order, draw(kind, options).order, kind + ' ' + dir + ' ' + state);
    assert.ok(worn.order.length > 1, '손에 든 무기가 함께 그려진다');
  }
  const changed = draw('human', { bodyImage: { id: 'pajama' }, loadout: { mainHand: 'weapon_greatsword' } });
  assert.ok(changed.order.includes('weapon_greatsword') && !changed.order.includes('weapon_shortsword'));
});

test('잘못된 값은 벗은 것으로 보고, 받기 전·실패·다른 직업이면 기본 몸통이다', async () => {
  const rewards = { transact: fn => fn(), spendGold: () => true };
  const cosmetics = createCosmetics(new DatabaseSync(':memory:'), { rewards, price: 100000 });
  assert.equal(cosmetics.set('a', 0, 'archer_cat_pajama').ok, false);
  assert.equal(cosmetics.set('a', 0, 'warrior_cat_pajama').reason, 'owner', '사기 전에는 못 입는다');
  assert.equal(cosmetics.buy('a', 0, 'warrior_cat_pajama').ok, true);
  for (const bad of ['nope', '__proto__', 'constructor', 7, undefined]) assert.equal(cosmetics.set('a', 0, bad).ok, false, String(bad));
  assert.equal(cosmetics.set('a', 0, 'warrior_cat_pajama').ok, true);
  assert.equal(cosmetics.active('a', 0), 'warrior_cat_pajama');
  assert.equal(cosmetics.active('a', 10), null, '다른 직업에는 적용되지 않는다');
  assert.equal(cosmetics.set('a', 0, null).ok, true);
  assert.equal(cosmetics.active('a', 0), null);
  assert.equal(cosmetics.view('a', 99), null);
  assert.equal(validSkin(10, 'archer_cat_pajama'), true);

  const asked = [], image = { width: 672, height: 240 };
  const get = createSkinLoader(src => { asked.push(src); return src.includes('warrior') ? Promise.resolve(image) : Promise.reject(new Error('404')); });
  assert.equal(get(undefined, 'human'), null);
  assert.equal(get('nope', 'human'), null);
  assert.equal(get('warrior_cat_pajama', 'elf'), null);
  assert.deepEqual(asked, [], '입은 사람이 보이기 전에는 받지 않는다');
  assert.equal(get('warrior_cat_pajama', 'human'), null, '받는 중');
  assert.equal(get('archer_cat_pajama', 'elf'), null);
  await new Promise(ok => setImmediate(ok));
  assert.equal(get('warrior_cat_pajama', 'human'), image);
  assert.equal(get('archer_cat_pajama', 'elf'), null, '실패하면 계속 기본 몸통');
  assert.equal(asked.length, 2, '한 번씩만 받는다');
});

test('화면: 받기에 실패한 스킨은 잠시 뒤 다시 받아 보인다', async () => {
  let at = 0, asked = 0;
  const image = { width: 672, height: 240 };
  const get = createSkinLoader(() => ++asked === 1 ? Promise.reject(new Error('net')) : Promise.resolve(image), () => at);
  const settle = () => new Promise(ok => setImmediate(ok));
  assert.equal(get('archer_cat_pajama', 'elf'), null);
  await settle();
  at = SKIN_RETRY_MS - 1;
  assert.equal(get('archer_cat_pajama', 'elf'), null);
  assert.equal(asked, 1, '바로 다시 조르지 않는다');
  at = SKIN_RETRY_MS;
  get('archer_cat_pajama', 'elf');
  await settle();
  assert.equal(get('archer_cat_pajama', 'elf'), image);
  assert.equal(asked, 2);
});

test('서버: 입고 벗어도 능력치·장비·판정 값은 같고, 같은 맵 사람에게 외형만 전달된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cos-')), port = 19431;
  const server = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'g.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const call = async (path, body) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  try {
    await new Promise(ok => setTimeout(ok, 900));
    const a = (await call('/join', { nickname: '치즈', species: 0 })).data, b = (await call('/join', { nickname: '구경', species: 10 })).data;
    const look = async token => (await call('/move', { id: token, dx: 0, dy: 0 })).data;
    const before = await look(a.token);
    assert.equal(before.equipment.cosmetic.on, false);
    assert.equal((await call('/cosmetic', { id: a.token, skin: 'archer_cat_pajama' })).status, 400);
    assert.equal((await call('/cosmetic', { id: a.token, skin: 'warrior_cat_pajama' })).status, 400, '사기 전');
    assert.equal((await call('/village', { id: a.token, op: 'skin-buy', data: { skin: 'warrior_cat_pajama' } })).data.reason, 'gold');
    const db = new DatabaseSync(join(dir, 'g.db'));
    db.exec('PRAGMA busy_timeout=3000');
    db.prepare('INSERT OR REPLACE INTO character_skins (character_id,skin) VALUES (?,?)').run(before.self, 'warrior_cat_pajama');
    db.close();
    assert.equal((await call('/cosmetic', { id: a.token, skin: 'warrior_cat_pajama' })).status, 200);
    const after = await look(a.token);
    assert.equal(after.equipment.cosmetic.on, true);
    assert.deepEqual(after.formula, before.formula);
    assert.deepEqual(after.progress, before.progress);
    const me = state => state.players.find(p => p.name === '치즈');
    assert.equal(me(after).gear.cosmetic, 'warrior_cat_pajama');
    const { cosmetic, ...rest } = me(after).gear;
    assert.deepEqual(rest, me(before).gear);
    assert.deepEqual([me(after).x, me(after).y, me(after).life], [me(before).x, me(before).y, me(before).life]);
    assert.equal(me(await look(b.token)).gear.cosmetic, 'warrior_cat_pajama');
    const png = await fetch('http://127.0.0.1:' + port + COSMETIC_SKINS.warrior_cat_pajama.body);
    assert.equal(png.headers.get('content-type'), 'image/png');
  } finally {
    server.kill();
    await new Promise(ok => server.once('exit', ok));
    rmSync(dir, { recursive: true, force: true });
  }
});
