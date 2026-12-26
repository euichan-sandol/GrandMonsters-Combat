import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const size = path => { const b = readFileSync(path); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('VFX 시트 크기: 상자 4x4(64px), 전투 5x4(128px)', () => {
  assert.deepEqual(size('assets/vfx-v2.3/rare-drop-chest.png'), [256, 256]);
  assert.deepEqual(size('assets/vfx-v2.3/combat-vfx.png'), [640, 512]);
});

test('화면 연결: 서버 경로, 코드 초승달 끄기, 희귀 장비만 상자', () => {
  const server = readFileSync('server.mjs', 'utf8'), page = readFileSync('play/index.html', 'utf8');
  for (const path of ['/pixel-vfx.mjs', '/vfx/']) assert.ok(server.includes(path), path);
  assert.match(readFileSync('skin-rig.mjs', 'utf8'), /rigFx\.pixelSlash\) return/);
  assert.match(page, /startsWith\?\.\('aff\.'\)&&drop\.x!==undefined&&fx\?\.vfx\.addChest/);
});

// 브라우저 모듈의 절대 경로를 파일 주소로 바꿔 불러온다
async function load() {
  const dir = mkdtempSync(join(tmpdir(), 'gm-vfx-'));
  const source = readFileSync('play/pixel-vfx.mjs', 'utf8')
    .replace("'/pool.mjs'", JSON.stringify(pathToFileURL('pool.mjs').href))
    .replace("'/lite.mjs'", JSON.stringify(pathToFileURL('play/lite.mjs').href));
  writeFileSync(join(dir, 'vfx.mjs'), source);
  const mod = await import(pathToFileURL(join(dir, 'vfx.mjs')).href);
  rmSync(dir, { recursive: true, force: true });
  return mod;
}

test('보물상자는 낙하 → 닫힘 → 열림 → 소멸, 저사양에서도 핵심 연출은 남는다', async t => {
  globalThis.fetch = t.mock.fn(async () => ({ blob: async () => ({}) }));
  globalThis.createImageBitmap = async () => ({});
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { createPixelVfx, VFX } = await load();
  const { lite } = await import(pathToFileURL('play/lite.mjs').href);
  const fx = createPixelVfx();
  assert.equal(await fx.ready, true);
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  let opened = 0;
  fx.addChest({ x: 100, y: 100, name: '상자' }, () => opened++);
  fx.near(100, 100);
  assert.equal(opened, 0, '착지 전에는 열리지 않는다');
  now += VFX.fall + VFX.settle; fx.near(200, 100);
  assert.equal(opened, 0, '멀면 열리지 않는다');
  fx.near(110, 100); fx.near(110, 100);
  assert.equal(opened, 1);
  now += 5000; fx.drawChests(ctx, now, null);
  assert.equal(fx.chestCount(), 0);
  fx.addChest({ x: 0, y: 0, name: '' }, () => opened++);
  fx.clear();
  assert.equal(opened, 2, '화면을 비워도 획득 알림은 나간다');

  lite.on = true;
  t.after(() => { lite.on = false; });
  fx.spawn('slash', 0, 0);
  for (let i = 0; i < 50; i++) fx.spawn('spark', i * 40, 0);
  fx.spawn('ice', 500, 500);
  let drawn = 0;
  fx.drawEffects({ save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, drawImage: () => drawn++ }, now + 1, null);
  assert.equal(drawn, VFX.liteCap);
  assert.equal(fx.stats.slash + fx.stats.ice, 2);
});
