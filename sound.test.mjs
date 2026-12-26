import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound, SFX, MUTE_KEY, BGM, BGM_KEY, BGM_VOLUME, VOLUME } from './play/sound.mjs';

test('sound is a silent no-op without a browser', () => {
  const sound = createSound();
  assert.equal(sound.supported, false);
  for (const name of Object.keys(SFX)) assert.equal(sound.play(name), false);
  sound.setMuted(true);
});

test('unlocks on touch, plays every effect, remembers mute', () => {
  const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({ gain: param, frequency: param, Q: param, connect() {}, start() {}, stop() {} });
  class Fake {
    state = 'suspended'; currentTime = 0; sampleRate = 100; destination = {};
    resume() { this.state = 'running'; win.ctx = this; }
    createGain = node; createOscillator = node; createBufferSource = node; createBiquadFilter = node; createDynamicsCompressor = node;
    createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; }
  }
  const stored = new Map(), handlers = {};
  const win = {
    AudioContext: Fake, setTimeout: run => run(),
    localStorage: { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) },
    addEventListener: (type, run) => { handlers[type] = run; },
  };
  const sound = createSound(win);
  assert.equal(sound.play('hit'), false, '첫 터치 전에는 소리 없음');
  handlers.pointerdown();
  for (const name of Object.keys(SFX)) assert.equal(sound.play(name), true, name);
  assert.equal(sound.play('hit'), false, '같은 소리는 간격 제한');
  sound.setMuted(true);
  assert.equal(stored.get(MUTE_KEY), '1');
  win.ctx.currentTime = 10;
  assert.equal(sound.play('hit'), false);
  assert.equal(createSound(win).muted, true);
});

test('배경음악: 구역에 맞춰 바뀌고 효과음과 따로 끈다', () => {
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), connect() {}, start() {}, stop() {} });
  let notes = 0, tick = () => {};
  class Fake {
    state = 'running'; currentTime = 0; sampleRate = 100; destination = {};
    createGain = node; createBufferSource = node; createBiquadFilter = node; createDynamicsCompressor = node;
    createOscillator() { notes++; return node(); }
    createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; }
  }
  const stored = new Map([[MUTE_KEY, '1']]), handlers = {};
  const win = {
    AudioContext: Fake, setTimeout: run => run(), setInterval: run => { tick = run; },
    localStorage: { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) },
    addEventListener: (type, run) => { handlers[type] = run; },
  };
  const sound = createSound(win);
  sound.setZone('village');
  assert.equal(sound.bgmZone, null, '첫 터치 전에는 재생 없음');
  handlers.pointerdown();                       // 효과음을 꺼 둬도 배경음악은 켜진다
  assert.equal(sound.bgmZone, 'village');
  for (const zone of ['field', 'snow', 'boss']) { sound.setZone(zone); assert.equal(sound.bgmZone, zone); }
  const before = notes; tick(); assert.ok(notes >= before);
  sound.setBgmMuted(true);
  assert.equal(sound.bgmZone, null);
  assert.equal(stored.get(BGM_KEY), '1');
  sound.setBgmMuted(false);
  assert.equal(sound.bgmZone, 'boss');
  sound.setZone(null);
  assert.equal(sound.bgmZone, null);
  assert.deepEqual(Object.keys(BGM), ['village', 'field', 'dark', 'volcano', 'snow', 'boss']);
  assert.ok(BGM_VOLUME / VOLUME >= 0.25 && BGM_VOLUME / VOLUME <= 0.35);
});
