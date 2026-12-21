import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { encodePng, decodePng } from '../tools/png.mjs';
import { convertForge, manifest } from '../tools/sprite-forge-convert.mjs';
import { checkSheet } from '../client/src/sheet-check.mjs';

// A fake Forge frame: transparent canvas with an off-centre body block (size varies per frame).
function frame(w, h, bw, bh, shift, soft = false) {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = h - 8 - bh; y < h - 8; y++) for (let x = 10 + shift; x < 10 + shift + bw; x++) { const i = (y * w + x) * 4; rgba.set([30, 160, 60, soft ? 200 : 255], i); }
  return encodePng(w, h, rgba);
}
function build(dirs, states = Object.keys(manifest.motions)) {
  const root = mkdtempSync(join(tmpdir(), 'forge-'));
  for (const s of states) for (const d of dirs) {
    mkdirSync(join(root, s, d), { recursive: true });
    for (let i = 0; i < manifest.motions[s]?.length + 1; i++) writeFileSync(join(root, s, d, `frame_${String(i).padStart(2, '0')}.png`), frame(160, 200, 70 + i, 120 + (i % 2) * 6, i * 3));
  }
  return root;
}
test('converts Forge-style frames (aliases, extra frames, fallbacks) into a valid 384x1152 sheet', () => {
  const root = build(['right']); // east only, Forge names, one extra frame per state
  const res = convertForge(root);
  assert.equal(res.w, 384); assert.equal(res.h, 1152);
  assert.equal(decodePng(Buffer.from(res.png)).h, 1152);
  assert.ok(res.report.fallbacks.some(f => f.startsWith('idle/west <- east (mirrored)')));
  assert.ok(res.report.fallbacks.some(f => f.startsWith('idle/south <- west')));
  assert.ok(res.report.resampled.length > 0);
  const check = checkSheet(res.rgba, res.w, res.h, manifest);
  assert.deepEqual(check.problems.filter(p => p.level === 'error'), []);
  assert.ok(res.report.scale < 1);
});
test('missing states are rejected unless --partial, and the checker flags empty/swapped cells', () => {
  const root = build(['east', 'west', 'north', 'south'], ['idle', 'walk']);
  assert.throws(() => convertForge(root), /missing inputs/);
  const res = convertForge(root, { partial: true });
  const check = checkSheet(res.rgba, res.w, res.h, manifest);
  assert.ok(check.problems.some(p => p.msg === 'empty frame'));
  // write a pixel into an unused cell (idle has 2 frames, column 5 is unused) => flagged as overflow
  res.rgba[((0 * 48 + 20) * 384 + 5 * 48 + 20) * 4 + 3] = 255;
  assert.ok(checkSheet(res.rgba, res.w, res.h, manifest).problems.some(p => /unused cell/.test(p.msg)));
  assert.equal(checkSheet(new Uint8Array(16), 2, 2, manifest).ok, false);
});

test('--keep-x keeps each frame\'s own horizontal position and grounds the feet on the last row', () => {
  const root = mkdtempSync(join(tmpdir(), 'forge-keep-'));
  const cellPng = shift => { const rgba = new Uint8Array(48 * 48 * 4); for (let y = 10; y < 44; y++) for (let x = 14 + shift; x < 30 + shift; x++) rgba.set([30, 160, 60, 255], (y * 48 + x) * 4); return encodePng(48, 48, rgba); };
  for (const s of Object.keys(manifest.motions)) {
    mkdirSync(join(root, s, 'east'), { recursive: true });
    for (let i = 0; i < manifest.motions[s].length; i++) writeFileSync(join(root, s, 'east', `f${i}.png`), cellPng(i * 2));
  }
  const res = convertForge(root, { scale: 1, keepX: true });
  const at = (x, y) => res.rgba[(y * res.w + x) * 4 + 3];
  // east idle frame 2 (shift 2): own position kept (x 16..31), feet moved from row 43 to row 47
  assert.ok(at(48 + 16, 47) && !at(48 + 15, 47) && at(48 + 31, 47) && !at(48 + 32, 47));
  assert.ok(at(0 + 14, 47) && !at(0 + 13, 47));
  const check = checkSheet(res.rgba, res.w, res.h, manifest);
  assert.deepEqual(check.problems.filter(p => p.level === 'error'), []);
});
