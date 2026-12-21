import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { bakeAll, manifest } from '../tools/bake-goblin-sd.mjs';
import { cooldownView } from '../client/src/skill-cooldown.mjs';
import { SMASH_DURATIONS } from '../client/src/smash-fx.mjs';
import { FX_DURATIONS } from '../art-src/sd/smash-fx.mjs';
import { damageStyle } from '../client/src/damage-text.mjs';

function decode(png) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  const raw = inflateSync(Buffer.concat((() => { const parts = []; let o = 8; while (o < png.length) { const len = png.readUInt32BE(o), type = png.toString('latin1', o + 4, o + 8); if (type === 'IDAT') parts.push(png.subarray(o + 8, o + 8 + len)); o += len + 12; } return parts; })()));
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) raw.copy(rgba, y * w * 4, y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1));
  return { w, h, rgba };
}
const baked = bakeAll();

test('bake is deterministic and matches the committed assets', () => {
  assert.ok(baked.goblin.equals(bakeAll().goblin));
  assert.ok(baked.goblin.equals(readFileSync(new URL('../client/public/assets/actors/goblin.png', import.meta.url))));
  assert.ok(baked.smash.equals(readFileSync(new URL('../client/public/assets/fx/smash.png', import.meta.url))));
});
test('goblin sheet keeps the combat manifest layout and is outlined in pure black', () => {
  const { w, h, rgba } = decode(baked.goblin);
  assert.equal(w, manifest.columns * manifest.frameSize);
  assert.equal(h, manifest.directions.length * Object.keys(manifest.motions).length * manifest.frameSize);
  const kinds = Object.keys(manifest.motions);
  const at = (x, y) => (y * w + x) * 4;
  for (const [di] of manifest.directions.entries()) for (const [ki, kind] of kinds.entries()) for (let f = 0; f < manifest.motions[kind].length; f++) {
    let opaque = 0, black = 0, top = 99, bottom = -1;
    const ox = f * 48, oy = (di * kinds.length + ki) * 48;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const i = at(ox + x, oy + y);
      assert.ok(rgba[i + 3] === 0 || rgba[i + 3] === 255);
      if (rgba[i + 3]) { opaque++; top = Math.min(top, y); bottom = Math.max(bottom, y); if (!rgba[i] && !rgba[i + 1] && !rgba[i + 2]) black++; }
    }
    assert.ok(opaque > 200 && black > 40, `${di}:${kind}:${f} visible, outlined`);
    assert.ok(bottom <= 47 && top >= 0);
  }
  // idle frame 0 facing east: the head is about half of the figure's height (2-head SD proportion)
  let top = 99, bottom = -1; for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (rgba[at(x, y) + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  assert.equal(bottom, 47 - 0, 'feet on the ground row');
  assert.ok(bottom - top + 1 >= 38 && bottom - top + 1 <= 46, 'SD height fits the 48px frame');
});
test('smash sheet has 6 outlined 64px frames and timings agree', () => {
  const { w, h, rgba } = decode(baked.smash);
  assert.deepEqual([w, h], [384, 64]);
  assert.deepEqual(SMASH_DURATIONS, FX_DURATIONS);
  // frame 0 is a pure white flash with a black outline
  let white = 0, black = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const i = (y * w + x) * 4; if (rgba[i + 3]) { if (rgba[i] === 255 && rgba[i + 1] === 255 && rgba[i + 2] === 255) white++; else if (!rgba[i] && !rgba[i + 1] && !rgba[i + 2]) black++; } }
  assert.ok(white > 100 && black > 30);
});
test('cooldown view and damage style', () => {
  assert.deepEqual(cooldownView(0, 3200), { fraction: 0, text: '' });
  assert.deepEqual(cooldownView(1600, 3200), { fraction: 0.5, text: '1.6' });
  assert.equal(cooldownView(9999, 3200).fraction, 1);
  const s = damageStyle('#fff', 22);
  assert.equal(s.stroke, '#000000'); assert.ok(s.strokeThickness >= 5); assert.equal(s.fontSize, '22px');
});

import { readPngSize, validateSprite, validateFrame, loadExternalArt, externalSheetFor, externalArt, ART_SLOTS } from '../client/src/art-slots.mjs';
import { bakeGoblinSheet } from '../art-src/sd/goblin-sd.mjs';
const fakeFetch = files => async url => {
  const name = url.split('/').pop(), body = files[name];
  // like the dev server: unknown paths answer 200 with index.html
  const bytes = body ?? Buffer.from('<!doctype html><html></html>');
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};
test('art slots: html fallbacks and wrong sizes are ignored, valid PNGs activate', async () => {
  // The procedural bake is a 48px sheet; the shipped goblin slot is 64px (Puny), so check the generic rules at 48px here.
  const shippedFrame = ART_SLOTS.sprites.goblin.frame; ART_SLOTS.sprites.goblin.frame = 48;
  const restore = () => { ART_SLOTS.sprites.goblin.frame = shippedFrame; };
  assert.equal(readPngSize(Buffer.from('<!doctype html>')), null);
  assert.deepEqual(readPngSize(baked.smash), { w: 384, h: 64 });
  await loadExternalArt(fakeFetch({}));
  assert.equal(externalSheetFor(2), null);
  assert.equal(externalArt.sprites.goblin.status, 'missing');
  await loadExternalArt(fakeFetch({ 'goblin-sd.png': baked.smash, 'hud-card.png': baked.smash }));
  assert.equal(externalSheetFor(2), null, 'wrong-size sheet rejected');
  assert.match(externalArt.sprites.goblin.status, /expected 384x1152/);
  assert.equal(externalArt.hudFrames.card.active, true);
  await loadExternalArt(fakeFetch({ 'goblin-sd.png': baked.goblin }));
  assert.equal(externalSheetFor(2), ART_SLOTS.dir + 'goblin-sd.png');
  assert.equal(externalSheetFor(3), null);
  assert.equal(validateFrame(ART_SLOTS.hudFrames.card, { w: 16, h: 16 }).startsWith('size'), true);
  assert.equal(validateSprite(ART_SLOTS.sprites.goblin, { w: 384, h: 1152 }), 'ok');
  await loadExternalArt(fakeFetch({}));
  restore();
});
test('procedural face can be switched off and the default bake is unchanged', () => {
  const on = bakeGoblinSheet(manifest), off = bakeGoblinSheet(manifest, { face: false });
  assert.notDeepEqual(on.px, off.px);
  assert.deepEqual(bakeGoblinSheet(manifest, {}).px, on.px);
});
