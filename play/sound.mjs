// 8비트 효과음: 음원 파일 없이 Web Audio 로 합성한다. 브라우저가 아니면 아무것도 하지 않는다.
export const MUTE_KEY = 'grand-monsters-muted';
export const VOLUME = 0.6;
const MAX_ACTIVE = 8;

// 음 하나: f0 → f1 로 미끄러지는 파형. 시작·끝을 부드럽게 해 딱딱 끊기는 소리를 막는다.
export function tone(ctx, out, at, { type = 'square', f0, f1 = f0, dur, gain = 0.3, attack = 0.008 }) {
  const osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, at);
  osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp); amp.connect(out);
  osc.onended = () => { osc.disconnect?.(); amp.disconnect?.(); };   // 끝난 노드는 바로 끊는다
  osc.start(at); osc.stop(at + dur + 0.02);
}
// 필터를 거친 잡음: 휘두름·바람·타격
const noiseCache = new WeakMap();
export function noise(ctx, out, at, { filter = 'bandpass', f0, f1 = f0, q = 1, dur, gain = 0.3 }) {
  let buffer = noiseCache.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.6), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // 같은 값을 몇 샘플씩 유지해 8비트 질감을 낸다.
    for (let i = 0, v = 0; i < data.length; i++) { if (i % 4 === 0) v = Math.random() * 2 - 1; data[i] = v; }
    noiseCache.set(ctx, buffer);
  }
  const src = ctx.createBufferSource(), pass = ctx.createBiquadFilter(), amp = ctx.createGain();
  src.buffer = buffer;
  pass.type = filter; pass.Q.value = q;
  pass.frequency.setValueAtTime(f0, at);
  pass.frequency.exponentialRampToValueAtTime(f1, at + dur);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(pass); pass.connect(amp); amp.connect(out);
  src.onended = () => { src.disconnect?.(); pass.disconnect?.(); amp.disconnect?.(); };
  src.start(at); src.stop(at + dur + 0.02);
}
const notes = (ctx, out, at, freqs, step, opts) => freqs.forEach((f, i) => tone(ctx, out, at + i * step, { f0: f, ...opts }));

// 이름 → [최소 간격(ms), 합성]
export const SFX = {
  swing: [90, (c, o, t) => noise(c, o, t, { f0: 900, f1: 3200, q: 1.4, dur: 0.11, gain: 0.5 })],
  smash: [200, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 1400, f1: 180, dur: 0.18, gain: 0.7 });
    tone(c, o, t, { type: 'square', f0: 220, f1: 55, dur: 0.24, gain: 0.35 });
  }],
  hit: [70, (c, o, t) => {
    noise(c, o, t, { f0: 1800, f1: 600, q: 0.8, dur: 0.055, gain: 0.55 });
    tone(c, o, t, { f0: 330, f1: 150, dur: 0.07, gain: 0.25 });
    tone(c, o, t, { type: 'sine', f0: 140, f1: 55, dur: 0.1, gain: 0.55 });   // 둔탁한 저음
  }],
  finish: [150, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 900, f1: 90, dur: 0.2, gain: 0.75 });
    tone(c, o, t, { type: 'square', f0: 150, f1: 42, dur: 0.22, gain: 0.45 });
    tone(c, o, t + 0.03, { type: 'square', f0: 98, f1: 36, dur: 0.18, gain: 0.3 });
  }],
  quake: [180, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 700, f1: 60, dur: 0.32, gain: 0.85 });
    tone(c, o, t, { type: 'square', f0: 110, f1: 30, dur: 0.34, gain: 0.5 });
    tone(c, o, t + 0.06, { type: 'sawtooth', f0: 70, f1: 28, dur: 0.26, gain: 0.35 });
  }],
  bash: [150, (c, o, t) => {
    noise(c, o, t, { f0: 400, f1: 2200, q: 1.6, dur: 0.14, gain: 0.55 });
    tone(c, o, t + 0.08, { type: 'square', f0: 180, f1: 60, dur: 0.12, gain: 0.4 });
  }],
  leap: [150, (c, o, t) => tone(c, o, t, { type: 'square', f0: 160, f1: 520, dur: 0.16, gain: 0.28 })],
  holy: [160, (c, o, t) => {
    tone(c, o, t, { type: 'square', f0: 180, f1: 90, dur: 0.18, gain: 0.3 });
    [784, 1046, 1568].forEach((f, i) => tone(c, o, t + i * 0.04, { type: 'triangle', f0: f, f1: f, dur: 0.22, gain: 0.25 }));
  }],
  crit: [90, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 3000, f1: 6000, dur: 0.07, gain: 0.5 });
    tone(c, o, t, { type: 'square', f0: 1760, f1: 880, dur: 0.09, gain: 0.32 });
    notes(c, o, t + 0.05, [1319, 2637], 0.04, { dur: 0.09, gain: 0.26 });
    tone(c, o, t, { type: 'sine', f0: 130, f1: 50, dur: 0.12, gain: 0.5 });
    notes(c, o, t + 0.01, [3136, 4699], 0.012, { type: 'triangle', dur: 0.22, gain: 0.16 });   // 금속 배음
  }],
  forge: [200, (c, o, t) => { for (const at of [0, 0.15, 0.3]) { noise(c, o, t + at, { filter: 'highpass', f0: 2600, f1: 1400, dur: 0.04, gain: 0.45 }); tone(c, o, t + at, { type: 'square', f0: 620, f1: 410, dur: 0.06, gain: 0.25 }); } }],
  enhanceOk: [300, (c, o, t) => { notes(c, o, t, [659, 880, 1319, 1760], 0.07, { dur: 0.12, gain: 0.28 }); notes(c, o, t + 0.3, [2093], 0, { type: 'triangle', dur: 0.35, gain: 0.25 }); }],
  enhanceFail: [300, (c, o, t) => notes(c, o, t, [392, 330, 220], 0.11, { type: 'triangle', dur: 0.16, gain: 0.35 })],
  coin: [120, (c, o, t) => notes(c, o, t, [784, 988, 1319], 0.055, { dur: 0.09, gain: 0.2 })],
  dash: [150, (c, o, t) => noise(c, o, t, { f0: 500, f1: 4200, q: 2.2, dur: 0.2, gain: 0.6 })],
  backstep: [150, (c, o, t) => noise(c, o, t, { f0: 2600, f1: 500, q: 2, dur: 0.16, gain: 0.55 })],
  lunge: [150, (c, o, t) => { noise(c, o, t, { f0: 600, f1: 5200, q: 2.4, dur: 0.14, gain: 0.55 }); tone(c, o, t + 0.1, { type: 'square', f0: 180, f1: 60, dur: 0.12, gain: 0.35 }); }],
  roll: [150, (c, o, t) => {
    tone(c, o, t, { type: 'triangle', f0: 150, f1: 300, dur: 0.07, gain: 0.55 });
    tone(c, o, t + 0.09, { type: 'triangle', f0: 180, f1: 80, dur: 0.09, gain: 0.55 });
    noise(c, o, t + 0.09, { filter: 'lowpass', f0: 600, f1: 200, dur: 0.07, gain: 0.3 });
  }],
  blink: [150, (c, o, t) => notes(c, o, t, [523, 784, 1047, 1568, 2093], 0.035, { type: 'triangle', dur: 0.1, gain: 0.3 })],
  heal: [200, (c, o, t) => notes(c, o, t, [392, 494, 587, 784], 0.07, { type: 'triangle', dur: 0.22, gain: 0.28 })],
  summon: [1400, (c, o, t) => {
    noise(c, o, t, { f0: 300, f1: 4200, q: 2, dur: 0.55, gain: 0.3 });
    notes(c, o, t, [392, 494, 587, 784, 988, 1175], 0.09, { dur: 0.14, gain: 0.22 });
    noise(c, o, t + 0.85, { filter: 'lowpass', f0: 900, f1: 60, dur: 0.3, gain: 0.8 });
    tone(c, o, t + 0.85, { type: 'square', f0: 130, f1: 34, dur: 0.32, gain: 0.45 });
    notes(c, o, t + 0.9, [1319, 1760, 2093], 0.07, { type: 'triangle', dur: 0.28, gain: 0.28 });
  }],
  variantDrop: [900, (c, o, t) => { notes(c, o, t, [1047, 1319, 1568, 2093], 0.06, { type: 'triangle', dur: 0.2, gain: 0.3 }); notes(c, o, t + 0.3, [1568, 2093, 2637], 0.09, { dur: 0.34, gain: 0.22 }); }],
  loot: [700, (c, o, t) => notes(c, o, t, [659, 880, 1109, 1319], 0.09, { dur: 0.18, gain: 0.3 })],
  legend: [1100, (c, o, t) => notes(c, o, t, [523, 659, 784, 1047, 1319, 1568, 2093], 0.1, { dur: 0.3, gain: 0.3 })],
  levelup: [1000, (c, o, t) => {
    notes(c, o, t, [523, 659, 784], 0.09, { dur: 0.1, gain: 0.25 });
    notes(c, o, t + 0.29, [1047], 0, { dur: 0.45, gain: 0.3 });
    notes(c, o, t + 0.29, [659, 784], 0, { type: 'triangle', dur: 0.45, gain: 0.25 });
  }],
  // 저스트 회피 '팅!'
  ting: [300, (c, o, t) => { notes(c, o, t, [2093, 3136], 0.03, { type: 'triangle', dur: 0.2, gain: 0.3 }); tone(c, o, t + 0.03, { type: 'sine', f0: 4186, dur: 0.14, gain: 0.12 }); }],
  // 얼음 감옥 파괴: 쨍 하고 깨진 뒤 조각이 흩어진다
  iceBreak: [250, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 5200, f1: 2600, dur: 0.16, gain: 0.7 });
    for (const [d, f] of [[0, 3520], [0.03, 4699], [0.07, 2794], [0.12, 5274]]) tone(c, o, t + d, { type: 'triangle', f0: f, f1: f * 0.82, dur: 0.11, gain: 0.22 });
    tone(c, o, t, { type: 'sine', f0: 180, f1: 70, dur: 0.14, gain: 0.45 });
  }],
  // 희귀 장비: 묵직한 보물함 → 짧은 팡파르
  treasure: [1200, (c, o, t) => {
    tone(c, o, t, { type: 'sine', f0: 110, f1: 38, dur: 0.28, gain: 0.85 });
    noise(c, o, t, { filter: 'lowpass', f0: 700, f1: 120, dur: 0.18, gain: 0.55 });
    notes(c, o, t + 0.24, [523, 659, 784], 0.1, { dur: 0.12, gain: 0.26 });
    notes(c, o, t + 0.56, [1047, 1319, 1568], 0, { type: 'triangle', dur: 0.55, gain: 0.2 });
  }],
  // 뿅망치: 통통 튀는 '뿅'과 가벼운 '콩'
  bonk: [250, (c, o, t) => { tone(c, o, t, { type: 'sine', f0: 320, f1: 980, dur: 0.09, gain: 0.5 }); tone(c, o, t + 0.09, { type: 'triangle', f0: 620, f1: 240, dur: 0.14, gain: 0.45 }); noise(c, o, t, { filter: 'lowpass', f0: 900, f1: 300, dur: 0.05, gain: 0.3 }); }],
  alert: [220, (c, o, t) => notes(c, o, t, [988, 1480], 0.07, { type: 'square', dur: 0.09, gain: 0.22 })],
  stat: [60, (c, o, t) => notes(c, o, t, [659, 988, 1319], 0.045, { type: 'triangle', dur: 0.12, gain: 0.3 })],
  // 양피지: 바스락(종이) → 떼는 소리
  paper: [200, (c, o, t) => { for (const [d, f] of [[0, 2600], [0.05, 4200], [0.11, 1900]]) noise(c, o, t + d, { f0: f, f1: f * 1.5, q: 0.8, dur: 0.06, gain: 0.32 }); noise(c, o, t + 0.18, { filter: 'highpass', f0: 1500, f1: 5200, dur: 0.14, gain: 0.3 }); }],
  stamp: [200, (c, o, t) => { tone(c, o, t, { type: 'sine', f0: 160, f1: 55, dur: 0.13, gain: 0.7 }); noise(c, o, t, { filter: 'lowpass', f0: 700, f1: 200, dur: 0.08, gain: 0.55 }); }],
  trade: [120, (c, o, t) => notes(c, o, t, [1568, 2093], 0.07, { dur: 0.08, gain: 0.16 })],
  bossWarn: [600, (c, o, t) => {
    for (const d of [0, 0.19]) tone(c, o, t + d, { type: 'sawtooth', f0: 130, f1: 105, dur: 0.16, gain: 0.4 });
  }],
  bossRoar: [900, (c, o, t) => {
    for (const d of [0, 0.12]) tone(c, o, t + d, { type: 'square', f0: 880, f1: 660, dur: 0.09, gain: 0.22 });
    tone(c, o, t + 0.24, { type: 'sawtooth', f0: 190, f1: 55, dur: 0.6, gain: 0.55 });
    noise(c, o, t + 0.24, { filter: 'lowpass', f0: 900, f1: 150, dur: 0.55, gain: 0.5 });
  }],
  // R 스킬: 금속 타격, 낮은 폭발, 북과 바위, 종·하프
  ultSteel: [200, (c, o, t) => { noise(c, o, t, { filter: 'highpass', f0: 4200, f1: 1800, dur: 0.09, gain: 0.55 }); notes(c, o, t, [1568, 1175], 0.02, { type: 'square', dur: 0.16, gain: 0.24 }); tone(c, o, t, { type: 'square', f0: 240, f1: 90, dur: 0.12, gain: 0.35 }); }],
  ultBoom: [300, (c, o, t) => { tone(c, o, t, { type: 'sine', f0: 90, f1: 26, dur: 0.6, gain: 0.9 }); noise(c, o, t, { filter: 'lowpass', f0: 420, f1: 50, dur: 0.5, gain: 0.8 }); tone(c, o, t + 0.05, { type: 'sawtooth', f0: 60, f1: 30, dur: 0.35, gain: 0.3 }); }],
  ultDrum: [300, (c, o, t) => { tone(c, o, t, { type: 'sine', f0: 150, f1: 40, dur: 0.2, gain: 0.85 }); tone(c, o, t + 0.12, { type: 'sine', f0: 120, f1: 36, dur: 0.22, gain: 0.7 }); noise(c, o, t + 0.02, { f0: 900, f1: 250, q: 0.7, dur: 0.2, gain: 0.6 }); }],
  ultBell: [400, (c, o, t) => { notes(c, o, t, [1047, 1568], 0.02, { type: 'sine', dur: 0.55, gain: 0.3 }); notes(c, o, t + 0.1, [523, 659, 784, 1047, 1319, 1568], 0.05, { type: 'triangle', dur: 0.3, gain: 0.2 }); }],
  bossCrash: [400, (c, o, t) => {
    tone(c, o, t, { type: 'sine', f0: 120, f1: 36, dur: 0.42, gain: 0.8 });
    noise(c, o, t, { filter: 'lowpass', f0: 500, f1: 80, dur: 0.3, gain: 0.7 });
  }],
};

// ── 배경음악: 구역별 칩튠 루프(음원 파일 없이 합성) ──
export const BGM_KEY = 'grand-monsters-bgm-muted';
export const BGM_VOLUME_KEY = 'grand-monsters-bgm-volume';
export const BGM_VOLUME = VOLUME * 0.3;      // 기본 크기: 효과음 묶음의 30%
export const BGM_TRIM = 0.6;                 // 곡은 음이 계속 이어져 한 번 더 낮춘다(실측 기준)
export const BGM_DEFAULT = 70;               // 설정 창 볼륨(0~100)의 기본값
export const BGM_FADE = 0.45;                // 구역 전환 페이드 아웃·인(초)
const BGM_AHEAD = 0.35;                      // 미리 예약하는 시간(초)
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const beep = (c, o, t, midi, type, dur, gain, attack) => tone(c, o, t, { type, f0: hz(midi), dur, gain, attack });
const kick = (c, o, t, gain = 0.6) => tone(c, o, t, { type: 'sine', f0: 140, f1: 42, dur: 0.14, gain });
const hat = (c, o, t, gain = 0.14) => noise(c, o, t, { filter: 'highpass', f0: 6500, dur: 0.03, gain });
const snare = (c, o, t, gain = 0.3) => noise(c, o, t, { f0: 1700, q: 0.7, dur: 0.09, gain });
const tune = text => text.split(' ').map(Number);   // 0 은 쉼표

const VILLAGE_FLUTE = tune('76 0 0 79 0 0 77 76 74 0 0 0 72 0 0 0 69 0 0 72 0 0 76 74 72 0 74 0 71 0 0 0 76 0 0 79 0 0 81 79 77 0 0 76 74 0 0 0 72 0 74 76 0 0 72 0 74 0 71 0 72 0 0 0');
const FIELD_LEAD = tune('72 0 76 79 81 0 79 76 74 0 77 0 76 74 72 0 69 0 72 76 77 0 76 74 71 74 79 0 81 0 79 0 72 0 76 79 84 0 83 79 81 0 77 0 79 77 76 0 74 76 77 81 79 0 77 74 76 0 72 0 72 0 0 0');
const DARK_LEAD = tune('64 0 0 67 0 0 71 70 67 0 0 0 64 0 0 0 62 0 0 63 0 0 59 0 0 0 0 0 0 0 0 0 64 0 0 67 0 0 72 71 67 0 0 0 66 0 0 0 63 0 0 66 0 0 64 0 0 0 0 0 0 0 0 0');
const VOLCANO_BRASS = { 0: 62, 6: 63, 8: 62, 14: 58, 16: 65, 22: 63, 24: 62, 32: 67, 38: 65, 40: 63, 46: 62, 48: 58, 54: 57, 56: 58 };
// 설원: 오르골 선율(0 은 쉼표). A단조에서 C장조로 잔잔하게 돈다
const SNOW_BOX = tune('81 0 0 88 0 0 84 0 83 0 0 0 79 0 0 0 77 0 0 84 0 0 81 0 79 0 0 0 0 0 0 0 76 0 0 84 0 0 79 0 81 0 0 0 83 0 0 0 84 0 83 0 79 0 76 0 81 0 0 0 0 0 0 0');
const BOSS_LEAD = tune('64 0 0 0 0 0 65 0 0 0 0 0 64 0 0 0 67 0 0 0 0 0 65 0 0 0 64 0 63 0 0 0 76 0 75 0 72 0 71 0 72 0 71 0 68 0 67 0 71 0 72 0 75 0 76 0 77 0 76 0 75 0 71 0');

// 구역 → { step: 한 박 길이(초), steps: 루프 길이, at(ctx, out, 시각, 박 번호) }
export const BGM = {
  // 초보자 마을: 느린 플루트 선율 + 하프 아르페지오 (C - Am - F - G)
  village: { step: 0.3, steps: 64, at(c, o, t, i) {
    const chord = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]][(i >> 3) % 4];
    const lead = VILLAGE_FLUTE[i];
    if (lead) { beep(c, o, t, lead, 'sine', 0.75, 0.34, 0.07); beep(c, o, t, lead + 12, 'triangle', 0.5, 0.05, 0.09); }
    beep(c, o, t, chord[[0, 1, 2, 3, 2, 1, 2, 1][i % 8]], 'triangle', 0.5, 0.26);
    if (i % 8 === 0) beep(c, o, t, chord[0] - 12, 'sine', 2.1, 0.4, 0.05);
  } },
  // 초원 사냥터: 업템포 모험 선율 + 통통 튀는 베이스 + 북
  field: { step: 0.15, steps: 64, at(c, o, t, i) {
    const lead = FIELD_LEAD[i], root = [48, 45, 41, 43][(i >> 3) % 4];
    if (lead) beep(c, o, t, lead, 'square', 0.14, 0.18);
    if (i % 2 === 0) beep(c, o, t, root + (i % 4 ? 7 : 0), 'triangle', 0.18, 0.52);
    if (i % 8 === 0) kick(c, o, t, 0.45);
    if (i % 8 === 4) snare(c, o, t, 0.2);
    if (i % 2 === 1) hat(c, o, t);
  } },
  // 어두운 숲: 느린 단조 선율, 늦게 따라오는 메아리, 낮은 울림
  dark: { step: 0.25, steps: 64, at(c, o, t, i) {
    const lead = DARK_LEAD[i], echo = DARK_LEAD[(i + 62) % 64];
    if (lead) beep(c, o, t, lead, 'triangle', 0.42, 0.33, 0.03);
    if (echo) beep(c, o, t, echo, 'square', 0.2, 0.045);
    if (i % 8 === 0) beep(c, o, t, [40, 36, 40, 35, 40, 36, 33, 35][i >> 3], 'sine', 1.9, 0.6, 0.12);
    if (i % 16 === 10) beep(c, o, t, 83, 'sine', 0.8, 0.07, 0.2);
    if (i % 8 === 6) noise(c, o, t, { filter: 'highpass', f0: 5000, dur: 0.05, gain: 0.09 });
  } },
  // 화산 고대 유적: 묵직한 톱니파 베이스 + 급한 북 + 웅장한 금관
  volcano: { step: 0.15, steps: 64, at(c, o, t, i) {
    const root = [38, 38, 34, 33][i >> 4];
    if (i % 2 === 0) beep(c, o, t, root + [0, 0, 12, 0, 1, 0, 7, 0][(i >> 1) % 8], 'sawtooth', 0.17, 0.27);
    if (i % 16 === 0) beep(c, o, t, root - 12, 'sine', 2.2, 0.6, 0.05);
    const brass = VOLCANO_BRASS[i];
    if (brass) { beep(c, o, t, brass, 'square', 0.6, 0.13, 0.04); beep(c, o, t, brass - 7, 'sawtooth', 0.6, 0.09, 0.04); }
    if (i % 4 === 0 || i % 16 === 10) kick(c, o, t, 0.65);
    if (i % 8 === 4) snare(c, o, t, 0.28);
    if (i % 16 >= 14) kick(c, o, t + 0.075, 0.45);
  } },
  // 설원: 느린 오르골 선율 + 드문 종소리 + 부드러운 화음 (Am - F - C - G). 북 없이 잔잔하게
  snow: { step: 0.28, steps: 64, at(c, o, t, i) {
    const chord = [[57, 64, 69, 72], [53, 60, 65, 69], [48, 55, 64, 72], [55, 62, 67, 71]][i >> 4];
    const lead = SNOW_BOX[i];
    // 오르골: 빠르게 울리고 길게 사라지는 음 + 한 옥타브 위의 맑은 배음
    if (lead) { beep(c, o, t, lead, 'sine', 1.1, 0.3, 0.004); beep(c, o, t, lead + 12, 'sine', 0.45, 0.07, 0.004); }
    if (i % 2 === 0) beep(c, o, t, chord[[0, 1, 2, 3, 2, 1, 2, 1][(i >> 1) % 8]], 'triangle', 0.7, 0.16, 0.02);
    if (i % 16 === 0) beep(c, o, t, chord[0] - 12, 'sine', 3.6, 0.36, 0.3);
    if (i % 32 === 14 || i % 32 === 30) { beep(c, o, t, 93, 'sine', 1.6, 0.06, 0.004); beep(c, o, t + 0.09, 96, 'sine', 1.4, 0.04, 0.004); }
  } },
  // 보스방: 빠른 베이스 반복 + 북 + 반음 선율
  boss: { step: 0.11, steps: 64, at(c, o, t, i) {
    const bass = [40, 40, 52, 40, 40, 51, 40, 40][i % 8] + (i % 32 >= 24 ? 1 : 0);
    beep(c, o, t, bass, 'sawtooth', 0.1, 0.32);
    if (i % 4 === 0) kick(c, o, t, 0.75);
    if (i % 2 === 1) hat(c, o, t, 0.15);
    if (i % 8 === 4) snare(c, o, t, 0.38);
    const lead = BOSS_LEAD[i];
    if (lead) beep(c, o, t, lead, 'square', 0.2, 0.17);
  } },
};

export function createSound(win = typeof window !== 'undefined' ? window : undefined) {
  const Context = win?.AudioContext ?? win?.webkitAudioContext;
  let ctx = null, out = null, mix = null, muted = false, bgmMuted = false, bgmVolume = BGM_DEFAULT, active = 0;
  let sfxGain = 1;                     // 설정 창 효과음 크기(1 = 기본)
  let zone = null, track = null;       // zone: 원하는 곡, track: 재생 중인 { zone, gain, i, next }
  const last = new Map();
  try { bgmMuted = win?.localStorage?.getItem(BGM_KEY) === '1'; } catch { /* 켜 둔다 */ }
  const clampVolume = v => Math.max(0, Math.min(100, Math.round(Number(v))));
  try { const saved = win?.localStorage?.getItem(BGM_VOLUME_KEY); if (saved != null && Number.isFinite(Number(saved))) bgmVolume = clampVolume(saved); } catch { /* 기본 크기 */ }
  const level = () => Math.max(0.0001, BGM_VOLUME * BGM_TRIM * bgmVolume / BGM_DEFAULT);
  try { muted = win?.localStorage?.getItem(MUTE_KEY) === '1'; } catch { /* 저장소를 못 쓰면 켜 둔다 */ }

  // 모바일은 터치·클릭·키 입력 안에서만 소리를 켤 수 있다.
  function unlock() {
    if (!Context || (muted && bgmMuted)) return;
    try {
      if (!ctx) {
        ctx = new Context();
        out = ctx.createGain(); out.gain.value = VOLUME * sfxGain;
        const limit = ctx.createDynamicsCompressor(); // 여러 소리가 겹쳐도 찢어지지 않게
        out.connect(limit); limit.connect(ctx.destination);
        mix = limit;   // 배경음악은 효과음 볼륨·음소거와 따로 연결한다
      }
      if (ctx.state !== 'running') ctx.resume()?.then?.(tick)?.catch?.(() => {});
      else tick();
    } catch { ctx = null; }
  }
  function stopTrack() {
    if (!track) return;
    const { gain } = track, now = ctx.currentTime;
    track = null;
    gain.gain.cancelScheduledValues?.(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime?.(0.0001, now + BGM_FADE);
    win.setTimeout?.(() => gain.disconnect?.(), (BGM_FADE + BGM_AHEAD + 2) * 1000);
  }
  // 곡을 바꾸고, 조금 앞의 음을 예약한다. 화면이 가려지면 쉰다.
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    try {
      const want = bgmMuted || win.document?.hidden ? null : zone;
      if (track && track.zone !== want) stopTrack();
      if (!want) return;
      const now = ctx.currentTime;
      if (!track) {
        const gain = ctx.createGain();
        gain.gain.value = level();
        gain.connect(mix);
        // 앞 곡이 사라진 뒤에 작게 시작해 키운다
        gain.gain.setValueAtTime?.(0.0001, now + BGM_FADE);
        gain.gain.linearRampToValueAtTime?.(level(), now + BGM_FADE * 2);
        track = { zone: want, gain, i: 0, next: now + BGM_FADE };
      }
      const song = BGM[want];
      if (track.next < now) track.next = now + 0.02;      // 탭이 멈췄던 만큼은 건너뛴다
      while (track.next < now + BGM_AHEAD) {
        song.at(ctx, track.gain, track.next, track.i);
        track.i = (track.i + 1) % song.steps;
        track.next += song.step;
      }
    } catch { track = null; }
  }
  win?.setInterval?.(tick, 100);
  win?.document?.addEventListener?.('visibilitychange', tick);
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) win?.addEventListener?.(type, unlock, true);

  return {
    get supported() { return Boolean(Context); },
    get muted() { return muted; },
    // sfx.mjs 가 같은 출력으로 소리를 낸다
    bus() { return ctx && ctx.state === 'running' ? { ctx, out } : null; },
    setSfxGain(ratio) { sfxGain = Math.max(0, Number(ratio) || 0); if (out) out.gain.value = VOLUME * sfxGain; },
    setMuted(value) {
      muted = Boolean(value);
      try { win?.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* 이번 접속에만 적용 */ }
      if (!muted) unlock();
    },
    get bgmMuted() { return bgmMuted; },
    get bgmZone() { return track?.zone ?? null; },
    setBgmMuted(value) {
      bgmMuted = Boolean(value);
      try { win?.localStorage?.setItem(BGM_KEY, bgmMuted ? '1' : '0'); } catch { /* 이번 접속에만 적용 */ }
      if (!bgmMuted) unlock();
      tick();
    },
    get bgmVolume() { return bgmVolume; },
    setBgmVolume(value) {
      if (!Number.isFinite(Number(value))) return;
      bgmVolume = clampVolume(value);
      try { win?.localStorage?.setItem(BGM_VOLUME_KEY, String(bgmVolume)); } catch { /* 이번 접속에만 적용 */ }
      if (!track) return;
      const gain = track.gain.gain;
      gain.cancelScheduledValues?.(ctx.currentTime);
      gain.value = level();
      gain.setValueAtTime?.(level(), ctx.currentTime);
    },
    // 'village' | 'field' | 'dark' | 'volcano' | 'snow' | 'boss', 그 밖에는 정지. 같은 값을 반복해서 불러도 된다.
    setZone(value) {
      const next = BGM[value] ? value : null;
      if (next === zone) return;
      zone = next; tick();
    },
    play(name) {
      const sfx = SFX[name];
      if (!sfx || muted || !ctx || ctx.state !== 'running' || win.document?.hidden || active >= MAX_ACTIVE) return false;
      const now = ctx.currentTime * 1000;
      if (now - (last.get(name) ?? -Infinity) < sfx[0]) return false;
      last.set(name, now);
      try { sfx[1](ctx, out, ctx.currentTime + 0.005); } catch { return false; }
      active++; win.setTimeout(() => { active--; }, 300);
      return true;
    },
  };
}
