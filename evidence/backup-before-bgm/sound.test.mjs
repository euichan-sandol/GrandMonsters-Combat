import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound, SFX, MUTE_KEY } from './play/sound.mjs';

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
