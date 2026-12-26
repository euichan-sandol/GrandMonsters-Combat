import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { bgmFiles, fileGain, createBgm, FILE_GAIN, CROSSFADE, ZONE_TRACKS } from './play/bgm.mjs';

function fakeWindow(names, { missing = false } = {}) {
  const handlers = {}, timers = [], ctxs = [];
  const param = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  class Fake {
    state = 'suspended'; currentTime = 0; destination = {};
    constructor() { ctxs.push(this); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
    createBufferSource() { return { connect() {}, start() {}, stop() {} }; }
    decodeAudioData() { return Promise.resolve({ duration: 35 }); }
  }
  const win = {
    AudioContext: Fake,
    fetch: async url => url === '/bgm/list.json' ? { ok: true, json: async () => names }
      : missing ? { ok: false, status: 404 } : { ok: true, arrayBuffer: async () => new ArrayBuffer(8) },
    addEventListener: (type, run) => { handlers[type] = run; },
    setInterval: run => timers.push(run),
  };
  return { win, handlers, ctxs, tick: () => timers.forEach(run => run()) };
}
const fakeSound = () => ({ bgmMuted: false, bgmVolume: 70, synth: undefined, setZone(z) { this.synth = z; } });
const settle = () => new Promise(done => setTimeout(done, 10));

test('구역별 배경음악 파일 매핑: ogg → mp3 → wav 순서, 그 밖의 파일은 무시', () => {
  assert.deepEqual(bgmFiles(['village.wav', 'village.ogg', 'field.mp3', 'note.txt', '../x.wav', 'boss.wav']),
    { village: '/bgm/village.ogg', field: '/bgm/field.mp3', boss: '/bgm/boss.wav' });
  assert.deepEqual(bgmFiles(null), {});
  assert.ok(CROSSFADE >= 0.8 && CROSSFADE <= 1.2);
});

test('첫 터치 뒤에 파일을 틀고, 파일이 없는 구역은 합성 곡에 넘긴다', async () => {
  const { win, handlers, ctxs } = fakeWindow(['village.wav']), sound = fakeSound(), bgm = createBgm(win, sound);
  bgm.setZone('village');
  await bgm.ready;
  assert.equal(sound.synth, null, '파일 구역에서는 합성 곡을 끈다');
  assert.equal(ctxs.length, 0, '터치 전에는 오디오를 만들지 않는다');
  handlers.pointerdown(); await settle();
  assert.equal(bgm.playing, '/bgm/village.wav');
  bgm.setZone('field'); await settle();
  assert.equal(bgm.playing, null);
  assert.equal(sound.synth, 'field');
});

test('파일이 없거나 받지 못해도 예외 없이 합성 곡으로 돌아간다', async () => {
  const { win, handlers } = fakeWindow(['village.wav'], { missing: true }), sound = fakeSound(), bgm = createBgm(win, sound);
  await bgm.ready;
  bgm.setZone('village'); handlers.pointerdown(); await settle();
  assert.equal(bgm.playing, null);
  assert.equal(sound.synth, 'village');
  const empty = createBgm({}, null);
  await empty.ready;
  assert.doesNotThrow(() => empty.setZone('village'));
  assert.doesNotThrow(() => createBgm(undefined, null).setZone('boss'));
});

test('음소거와 볼륨: 0~100으로 자르고, 음소거면 멈춘다', async () => {
  assert.equal(fileGain(70), FILE_GAIN);
  assert.equal(fileGain(500), fileGain(100));
  assert.equal(fileGain(-3), 0);
  assert.equal(fileGain('abc'), 0);
  assert.equal(fileGain(100, true), 0);
  const { win, handlers, tick } = fakeWindow(['village.wav']), sound = fakeSound(), bgm = createBgm(win, sound);
  await bgm.ready;
  bgm.setZone('village'); handlers.pointerdown(); await settle();
  sound.bgmVolume = 35; tick();
  assert.equal(bgm.level, FILE_GAIN / 2);
  sound.bgmMuted = true; tick();
  assert.equal(bgm.playing, null);
  sound.bgmMuted = false; tick();
  assert.equal(bgm.playing, '/bgm/village.wav');
});

test('마을 BGM 파일: 32~60초 16비트 WAV 이고 서버 경로가 있다', () => {
  const url = new URL('assets/audio/bgm/village.wav', import.meta.url);
  assert.ok(existsSync(url));
  const wav = readFileSync(url);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  const channels = wav.readUInt16LE(22), rate = wav.readUInt32LE(24), bits = wav.readUInt16LE(34);
  const seconds = (wav.length - 44) / (rate * channels * bits / 8);
  assert.equal(bits, 16);
  assert.ok(seconds >= 32 && seconds <= 60, String(seconds));
  assert.match(readFileSync(new URL('server.mjs', import.meta.url), 'utf8'), /\/bgm\/list\.json/);
});

test('모든 구역이 실제 있는 .wav 곡으로 이어진다', () => {
  const files = bgmFiles(readdirSync(new URL('assets/audio/bgm/', import.meta.url)));
  const expected = {
    village: ['village', 'inn', 'shore'], field: ['field'], dark: ['dark'], volcano: ['volcano'], snow: ['snow'],
    desert: ['desert', 'oasis', 'canyon', 'sphinx'], abyssal: ['abyssal_sanctum'],
    boss: ['boss', 'mushroom', 'altar', 'throne', 'anubis', 'abyssal_lair', 'sky_citadel'],
  };
  assert.equal(Object.values(expected).flat().length, Object.keys(ZONE_TRACKS).length);
  for (const [track, zones] of Object.entries(expected)) for (const zone of zones) {
    assert.equal(ZONE_TRACKS[zone], track, zone);
    assert.equal(files[track], '/bgm/' + track + '.wav', zone);
  }
});

test('새 곡을 받는 동안 앞 곡을 이어 틀고, 같은 곡인 구역끼리는 끊지 않는다', async () => {
  const { win, handlers, tick } = fakeWindow(['village.wav', 'desert.wav', 'boss.wav']), sound = fakeSound(), bgm = createBgm(win, sound);
  await bgm.ready;
  bgm.setZone('village', 'village'); handlers.pointerdown(); await settle();
  bgm.setZone('desert', 'volcano');
  assert.equal(bgm.playing, '/bgm/village.wav', '받기 전에는 앞 곡');
  await settle();
  assert.equal(bgm.playing, '/bgm/desert.wav');
  bgm.setZone('oasis', 'volcano'); tick();
  assert.equal(bgm.playing, '/bgm/desert.wav');
  bgm.setZone('boss', 'boss'); await settle();
  assert.equal(bgm.playing, '/bgm/boss.wav');
  assert.equal(sound.synth, null);
  bgm.setZone('dark', 'dark'); await settle();
  assert.equal(sound.synth, 'dark', '파일이 없는 구역은 넘겨받은 합성 곡');
});
