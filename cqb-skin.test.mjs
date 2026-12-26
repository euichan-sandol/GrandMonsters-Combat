// ROK CQB 전투복 7종: 값, 프레임 메타데이터, 타이밍, 발바닥 정렬, 구매·착용·저장, 방향 유지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { backHitPose, leanPose, facingFrom, lookFrame, IMPACT_MS } from './skin-rig.mjs';
import { COSMETIC_SKINS, CQB_MS, atlasWidth, createCosmetics, createSkinLoader, skinsFor } from './skins.mjs';

const CQB = Object.entries(COSMETIC_SKINS).filter(([id]) => id.endsWith('_cqb'));
const file = path => readFileSync(new URL('./assets' + path, import.meta.url));
function alpha(path) {   // 8bit RGBA PNG 의 알파
  const png = file(path), w = png.readUInt32BE(16), h = png.readUInt32BE(20), data = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('ascii', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(data)), out = Buffer.alloc(w * h * 4), line = w * 4;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const i = y * line + x, a = x >= 4 ? out[i - 4] : 0, b = y ? out[i - line] : 0, c = x >= 4 && y ? out[i - line - 4] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[i] = raw[y * (line + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
  }
  return { w, h, at: (x, y) => out[(y * w + x) * 4 + 3] };
}

test('7종 모두 40만 골드이고 직업마다 하나씩, 파츠 파일이 있다', () => {
  assert.equal(CQB.length, 7);
  assert.deepEqual(CQB.map(([, s]) => s.price), Array(7).fill(400000));
  assert.deepEqual(CQB.map(([, s]) => s.species).sort((a, b) => a - b), [0, 2, 3, 4, 10, 11, 12]);
  for (const [, skin] of CQB) for (const path of Object.values(skin.parts)) assert.ok(file(path).length > 60, path);
});

test('모든 프레임의 발바닥이 y=46 에 정렬되고 빈 칸이 없다', () => {
  for (const [, skin] of CQB) for (const path of [skin.body, ...Object.values(skin.forms ?? {})]) {
    const png = alpha(path);
    assert.deepEqual([png.w, png.h], [atlasWidth(skin), 240], path);
    for (let row = 0; row < 5; row++) for (let col = 0; col < png.w / 48; col++) {
      let bottom = -1;
      for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (png.at(col * 48 + x, row * 48 + y)) bottom = Math.max(bottom, y);
      assert.equal(bottom, 45, path + ' ' + row + ',' + col);
    }
  }
});

test('해골 3프레임과 용족 3프레임 공격이 동작 시간 안에 모두 보이고 타격 순간에 타격 컷이다', () => {
  for (const [id, skin] of CQB) {
    const look = { frames: skin.frames, ms: CQB_MS };
    for (const state of ['attack', 'skill']) {
      const seen = new Set();
      for (let t = 0; t < IMPACT_MS[state] * 2; t += 10) seen.add(lookFrame(look, state, t).col);
      assert.equal(seen.size, skin.frames[state].length, id + ' ' + state);
      const list = skin.frames[state];
      assert.equal(lookFrame(look, state, IMPACT_MS[state]).col, list[Math.min(list.length >= 4 ? 2 : list.length - 1, list.length - 1)]);
    }
    const walk = skin.frames.walk;
    assert.deepEqual([0, 1, 2, 3, 4].map(i => lookFrame(look, 'walk', i * 200).col), [0, 1, 2, 3, 4].map(i => walk[i % walk.length]));
    assert.equal(lookFrame(look, 'idle', 299).col, 0);
    assert.equal(lookFrame(look, 'idle', 300).col, 1);
  }
});

test('400,000 골드로 사서 입고 벗고, 다시 열어도 남는다. 파츠까지 받아야 그린다', async () => {
  let gold = 399999;
  const rewards = { transact: fn => fn(), spendGold: (_, price) => gold >= price && ((gold -= price), true), spendMaterial: () => true };
  const db = new DatabaseSync(':memory:'), cosmetics = createCosmetics(db, { rewards, price: 100000 });
  assert.equal(cosmetics.buy('a', 4, 'mage_cqb').reason, 'gold');
  gold = 400000;
  assert.equal(cosmetics.buy('a', 4, 'mage_cqb').ok, true);
  assert.equal(gold, 0);
  assert.equal(cosmetics.set('a', 4, 'mage_cqb').ok, true);
  assert.equal(createCosmetics(db, { rewards, price: 100000 }).active('a', 4), 'mage_cqb');
  assert.equal(cosmetics.view('a', 4).id, 'mage_cqb', '장비창은 입은 것을 보여 준다');
  assert.equal(cosmetics.set('a', 4, null).ok, true);
  assert.equal(cosmetics.view('a', 4).id, 'mage_cqb', '벗어도 가진 것을 보여 준다');
  assert.equal(skinsFor(4).length, 2);

  const get = createSkinLoader(src => Promise.resolve({ src, width: src.includes('mage_cqb/body') ? 624 : 24, height: src.includes('body') ? 240 : 8 }));
  assert.equal(get('mage_cqb', 'skeleton'), null);
  await new Promise(ok => setImmediate(ok));
  const image = get('mage_cqb', 'skeleton');
  assert.deepEqual(image.look.frames.skill, [8, 9, 10]);
  assert.ok(image.look.rifle && image.look.smear);
});

test('이동 방향은 경계에서 직전 방향을 붙든다', () => {
  const at = deg => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
  assert.equal(facingFrom(...at(24)).dir, 'down-right');
  assert.equal(facingFrom(...at(24), { dir: 'right', flip: false }).dir, 'right');
  assert.equal(facingFrom(...at(35), { dir: 'right', flip: false }).dir, 'down-right');
  assert.deepEqual(facingFrom(-0.05, 1, { dir: 'down', flip: false }), { dir: 'down', flip: false });
  assert.equal(facingFrom(-1, 0, { dir: 'right', flip: false }).flip, true);
});

test('용 폼 뒷모습 피격은 2~4px 밀리며 눌리고, 수녀는 옆으로 걸을 때만 기운다', () => {
  for (const t of [0, 100, 199]) {
    const pose = backHitPose('up', t);
    assert.ok(pose.y >= 2 && pose.y <= 4 && pose.x === 0 && pose.sy <= 1);
  }
  assert.ok(backHitPose('up-right', 0).x < 0 && backHitPose('up-right', 0).y > 0);
  assert.equal(backHitPose('up', 200), null);
  assert.equal(backHitPose('down', 0), null);
  assert.deepEqual(leanPose('right', 'walk'), { x: 1, deg: 2 });
  assert.equal(leanPose('down', 'walk'), null);
  assert.equal(leanPose('right', 'idle'), null);
  assert.equal(COSMETIC_SKINS.nun_cqb.lean, true);
  assert.deepEqual(COSMETIC_SKINS.dragon_cqb.backHit, ['dragon_kin_dragon']);
});
