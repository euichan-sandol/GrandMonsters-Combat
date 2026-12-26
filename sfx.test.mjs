import test from 'node:test';
import assert from 'node:assert/strict';
import { createSfx, PRESETS, SFX_VOLUME_KEY, SFX_DEFAULT } from './play/sfx.mjs';
import { createSound, MUTE_KEY, VOLUME } from './play/sound.mjs';

const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
function fakeWindow(saved = {}) {
  const handlers = {}, store = new Map(Object.entries(saved)), made = [];
  const node = () => ({ gain: param(), frequency: param(), Q: param(), connect() {}, disconnect() {}, start() {}, stop() {} });
  class Context {
    constructor() { this.currentTime = 1; this.state = 'running'; this.sampleRate = 8000; this.destination = {}; this.gains = []; made.push(this); }
    createOscillator() { return node(); }
    createGain() { const g = node(); this.gains.push(g); return g; }
    createBiquadFilter() { return node(); }
    createDynamicsCompressor() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    resume() { return Promise.resolve(); }
  }
  const win = { AudioContext: Context, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    addEventListener: (type, fn) => { handlers[type] = fn; }, setTimeout: () => 0, setInterval: () => 0 };
  return { win, store, made, touch: () => handlers.pointerdown() };
}

test('효과음: 요청한 이름이 모두 있고 간격은 40~80ms', () => {
  for (const name of ['slash', 'water', 'fire', 'lightning', 'hit', 'crit', 'dodge', 'click', 'buy', 'equip', 'enhance_ok', 'enhance_fail', 'countdown', 'fight', 'win', 'emote']) {
    assert.ok(PRESETS[name], name);
    assert.ok(PRESETS[name][0] >= 40 && PRESETS[name][0] <= 80, name);
  }
});

test('효과음: 첫 터치 전에는 조용하고, 터치 뒤 재생하며 같은 소리는 간격 안에서 한 번만', () => {
  const { win, made, touch } = fakeWindow(), sfx = createSfx(win, createSound(win));
  assert.equal(sfx.play('slash'), false);
  touch();
  assert.equal(sfx.play('slash'), true);
  assert.equal(sfx.play('slash'), false);
  assert.equal(sfx.play('water'), true, '다른 소리는 겹쳐 난다');
  made[0].currentTime += 0.07;
  assert.equal(sfx.play('slash'), true);
  for (const name of Object.keys(PRESETS)) { made[0].currentTime += 1; assert.doesNotThrow(() => sfx.play(name)); }
});

test('효과음: 음량·음소거는 저장되고 0이면 나지 않는다', () => {
  const a = fakeWindow(), sound = createSound(a.win), sfx = createSfx(a.win, sound);
  assert.equal(sfx.volume, SFX_DEFAULT);
  a.touch();
  sfx.setVolume(35);
  assert.equal(a.store.get(SFX_VOLUME_KEY), '35');
  assert.equal(a.made[0].gains[0].gain.value, VOLUME * 35 / SFX_DEFAULT);
  sfx.setVolume(0);
  assert.equal(sfx.play('click'), false);
  sfx.setVolume(500); assert.equal(sfx.volume, 100);
  sfx.setMuted(true);
  assert.equal(a.store.get(MUTE_KEY), '1');
  assert.equal(sfx.play('buy'), false);

  const b = fakeWindow({ [SFX_VOLUME_KEY]: '20' }), again = createSfx(b.win, createSound(b.win));
  b.touch();
  assert.equal(again.volume, 20);
  assert.ok(Math.abs(b.made[0].gains[0].gain.value - VOLUME * 20 / SFX_DEFAULT) < 1e-9, '저장한 크기로 켜진다');
});

test('효과음: AudioContext 가 없어도 오류 없이 아무것도 하지 않는다', () => {
  for (const sfx of [createSfx(undefined, createSound(undefined)), createSfx({}, createSound({})), createSfx()]) {
    assert.equal(sfx.play('slash'), false);
    assert.equal(sfx.play('coin'), false);
    assert.doesNotThrow(() => { sfx.setVolume(10); sfx.setMuted(true); });
  }
});
