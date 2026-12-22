import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePng } from '../tools/png.mjs';
import { loadExternalArt, externalArt, externalSheetFor, externalMonster, ART_SLOTS, ART_PALETTE } from '../client/src/art-slots.mjs';
import { checkLayout, monsterLayout, combatLayout, checkPalette, paletteStats } from '../client/src/sheet-check.mjs';
import manifest from '../client/src/combat-actor-manifest.json' with { type: 'json' };

const blank = (w, h) => Buffer.from(encodePng(w, h, new Uint8Array(w * h * 4)));
const fakeFetch = files => async url => {
  const bytes = files[url.split('/').pop()] ?? Buffer.from('<!doctype html>');
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};

test('external check never blocks start: hanging requests time out and fall back', async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  const t0 = Date.now();
  await loadExternalArt(hang, { timeoutMs: 60 });
  assert.ok(Date.now() - t0 < 1000, 'bounded by one timeout, not one per slot');
  assert.equal(externalArt.timedOut, true);
  assert.equal(externalSheetFor(2), null);
  assert.ok(Object.values(externalArt.sprites).every(s => !s.active));
  const never = () => new Promise(() => {}); // ignores abort entirely
  await loadExternalArt(never, { timeoutMs: 60 });
  assert.equal(externalArt.loaded, true);
  assert.equal(ART_SLOTS.timeoutMs, 2000);
  await assert.doesNotReject(loadExternalArt(async () => { throw new Error('network'); }));
});
test('slots cover all ten species, both monsters and four HUD frames with the agreed specs', async () => {
  const combat = Object.values(ART_SLOTS.sprites).filter(s => s.kind === 'combat');
  assert.deepEqual(combat.map(s => s.species).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(combat.every(s => [48, 64, 96, 128].includes(s.frame) && s.columns === 8 && (s.rows === 24 || (s.rows === 48 && s.file === 'human-sd.png')) && /^[a-z]+-sd\.png$/.test(s.file)));
  assert.deepEqual([ART_SLOTS.sprites.acorn.frame, ART_SLOTS.sprites.kkureutan.frame], [48, 64]);
  assert.deepEqual(Object.keys(ART_SLOTS.hudFrames).sort(), ['bar', 'button', 'card', 'modal']);
  assert.ok(Object.values(ART_SLOTS.hudFrames).every(f => f.slice === 8));
  await loadExternalArt(fakeFetch({
    'orc-sd.png': blank(512, 1536), 'acorn-sd.png': blank(384, 144), 'kkureutan-sd.png': blank(512, 192),
    'hud-bar.png': blank(24, 24), 'hud-modal.png': blank(32, 32), 'slime-sd.png': blank(384, 1000),
  }));
  assert.equal(externalSheetFor(3), '/assets/external/orc-sd.png');
  assert.equal(externalSheetFor(1), null, 'wrong size rejected');
  assert.ok(externalMonster('acorn') && externalMonster('kkureutan'));
  assert.equal(externalArt.hudFrames.bar.active && externalArt.hudFrames.modal.active, true);
  assert.equal(externalArt.hudFrames.card.active, false);
  await loadExternalArt(fakeFetch({}));
});
test('layout checks: monster rows, combat compatibility and the 16-colour palette rule', () => {
  assert.equal(monsterLayout(ART_SLOTS.sprites.acorn).rows.length, 3);
  assert.equal(combatLayout(manifest).rows.length, 24);
  const F = 48, w = 8 * F, h = 3 * F, px = new Uint8Array(w * h * 4);
  const rows = [2, 3, 2];
  for (const [r, n] of rows.entries()) for (let c = 0; c < n; c++) for (let y = 20; y < 48; y++) for (let x = 14; x < 34; x++) px.set([40 + c * 20, 120, 60, 255], (((r * F + y) * w) + c * F + x) * 4);
  const ok = checkLayout(px, w, h, monsterLayout(ART_SLOTS.sprites.acorn), { palette: ART_PALETTE });
  assert.deepEqual(ok.problems.filter(p => p.level === 'error'), []);
  // 20 distinct colours => rejected by the palette rule
  const many = new Uint8Array(20 * 4); for (let i = 0; i < 20; i++) many.set([i * 10, 5, 5, 255], i * 4);
  assert.equal(paletteStats(many).colors, 20);
  assert.equal(checkPalette(many, ART_PALETTE)[0].level, 'error');
  // black outline pixels do not count against the budget
  const few = new Uint8Array(17 * 4); few.set([0, 0, 0, 255], 0); for (let i = 1; i < 17; i++) few.set([i * 10, 5, 5, 255], i * 4);
  assert.equal(checkPalette(few, ART_PALETTE).filter(p => p.level === 'error').length, 0);
});

import { artDebugSummary, artDebugLines } from '../client/src/art-slots.mjs';
test('debug summary lists every slot, flags timeouts and the active ones', async () => {
  await loadExternalArt(fakeFetch({ 'orc-sd.png': blank(512, 1536), 'hud-bar.png': blank(24, 24) }));
  const sum = artDebugSummary();
  assert.equal(sum.sprites.orc, 'active'); assert.equal(sum.sprites.goblin, 'missing'); assert.equal(sum.hudFrames.bar, 'active');
  assert.deepEqual(sum.active.sort(), ['bar', 'orc']);
  assert.equal(artDebugLines(sum)[0], 'external art checked');
  assert.equal(Object.keys(sum.sprites).length, 12); assert.equal(Object.keys(sum.hudFrames).length, 4);
  await loadExternalArt(() => new Promise(() => {}), { timeoutMs: 40 });
  assert.match(artDebugLines()[0], /TIMED OUT \(2000ms\)/);
  await loadExternalArt(fakeFetch({}));
});

import { partyRows, partyKey } from '../client/src/raid-ui.mjs';
test('party rows: others only, sorted, sanitised numbers, key changes with hp and down', () => {
  const players = new Map([
    ['s1', { id: 'a', name: 'Zed', hp: 40, maxHp: 100, down: false }],
    ['s2', { id: 'b', name: 'Amy', hp: 0, maxHp: 100, down: true }],
    ['me', { id: 'c', name: 'Me', hp: 100, maxHp: 100, down: false }],
  ]);
  const rows = partyRows(players, 'me');
  assert.deepEqual(rows.map(r => r.name), ['Amy', 'Zed']);
  assert.equal(rows[0].down, true);
  assert.deepEqual(partyRows(new Map([['me', { id: 'c', name: 'Me', hp: 1, maxHp: 1 }]]), 'me'), []);
  assert.deepEqual(partyRows(undefined, 'me'), []);
  assert.equal(partyRows(new Map([['x', { name: 'N', hp: 'bad', maxHp: 0 }]]), 'me')[0].maxHp, 1);
  const k1 = partyKey(rows); players.get('s1').hp = 41; assert.notEqual(partyKey(partyRows(players, 'me')), k1);
});

import { mobFrame, bossFrame, cellIndex, HIT_WINDOW_MS } from '../client/src/mob-frames.mjs';
import { buildMonsterSlot } from '../tools/art-slot-build.mjs';
import { decodePng } from '../tools/png.mjs';
test('monster frames: idle loops, attack/hit hold, boss phases pick windup/lunge/flinch', () => {
  const spec = ART_SLOTS.sprites.acorn; // columns 8, rows idle(2) attack(3) hit(2)
  assert.deepEqual([0, 333, 666, 999].map(t => mobFrame(spec, 'idle', t)), [0, 1, 0, 1]);
  assert.equal(mobFrame(spec, 'attack', 0), 8); assert.equal(mobFrame(spec, 'attack', 90), 9); assert.equal(mobFrame(spec, 'attack', 5000), 10);
  assert.equal(mobFrame(spec, 'hit', 0), 16); assert.equal(mobFrame(spec, 'hit', 100), 17); assert.equal(cellIndex(spec, 'hit', 9), 17);
  const boss = ART_SLOTS.sprites.kkureutan;
  assert.equal(bossFrame(boss, { phase: 'telegraph' }), 8); assert.equal(bossFrame(boss, { phase: 'charge' }), 9);
  assert.equal(bossFrame(boss, { phase: 'recover', elapsed: 100 }), 10); assert.equal(bossFrame(boss, { phase: 'recover', elapsed: 900, now: 0 }), 0);
  assert.equal(bossFrame(boss, { phase: 'charge', hitSince: 10 }), 16, 'a fresh hit shows the flinch');
  assert.equal(bossFrame(boss, { phase: 'ready', hitSince: HIT_WINDOW_MS + 1, now: 400 }), 1);
});
test('committed acorn and kkureutan art builds into valid slot sheets', () => {
  for (const [id, w, h] of [['acorn', 384, 144], ['kkureutan', 512, 192]]) {
    const spec = ART_SLOTS.sprites[id], built = buildMonsterSlot(id), img = decodePng(Buffer.from(built.png));
    assert.deepEqual([img.w, img.h], [w, h]);
    const res = checkLayout(img.rgba, img.w, img.h, monsterLayout(spec), { palette: ART_PALETTE });
    assert.deepEqual(res.problems.filter(p => p.level === 'error'), [], id);
    assert.ok(paletteStats(img.rgba).colors <= 15, id + ' colours');
  }
});
