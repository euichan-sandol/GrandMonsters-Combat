// 전투·UI·콜로세움·이모티콘 효과음: 음원 파일 없이 Web Audio 로 합성한다.
// AudioContext 와 음소거는 sound.mjs 것을 함께 쓴다(첫 터치에 켜짐, 토글 하나). 지원하지 않으면 아무것도 하지 않는다.
// 여기에 없는 이름은 sound.mjs 의 효과음으로 넘긴다.
import { tone, noise } from './sound.mjs';

export const SFX_VOLUME_KEY = 'grand-monsters-sfx-volume';
export const SFX_DEFAULT = 70;          // 설정 창 슬라이더(0~100) 기본값. 이 값이 예전 크기와 같다
const MAX_ACTIVE = 8;

const seq = (c, o, t, freqs, step, opts) => freqs.forEach((f, i) => tone(c, o, t + i * step, { f0: f, ...opts }));

// 이름 → [최소 간격(ms, 40~80), 합성]
export const PRESETS = {
  slash: [60, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 1800, f1: 6500, dur: 0.1, gain: 0.55 });
    tone(c, o, t + 0.02, { type: 'sawtooth', f0: 1900, f1: 520, dur: 0.09, gain: 0.2 });
  }],
  // 삼연속 베기 마지막 타: 낮게 깔린 묵직한 일격
  slash_heavy: [80, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 1200, f1: 5200, dur: 0.14, gain: 0.6 });
    tone(c, o, t, { type: 'sawtooth', f0: 1100, f1: 260, dur: 0.14, gain: 0.28 });
    tone(c, o, t + 0.015, { type: 'sine', f0: 120, f1: 38, dur: 0.22, gain: 0.7 });
    tone(c, o, t + 0.02, { type: 'square', f0: 1320, f1: 660, dur: 0.1, gain: 0.2 });
  }],
  water: [60, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 2400, f1: 420, dur: 0.18, gain: 0.45 });
    [[0, 420], [0.045, 620], [0.085, 520]].forEach(([d, f]) => tone(c, o, t + d, { type: 'sine', f0: f, f1: f * 2.1, dur: 0.06, gain: 0.3 }));
  }],
  fire: [70, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 2200, f1: 140, dur: 0.26, gain: 0.7 });
    tone(c, o, t, { type: 'sawtooth', f0: 170, f1: 48, dur: 0.22, gain: 0.35 });
  }],
  lightning: [80, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 7000, f1: 2200, dur: 0.12, gain: 0.65 });
    [2400, 900, 1800, 500].forEach((f, i) => tone(c, o, t + i * 0.022, { type: 'square', f0: f, f1: f * 0.55, dur: 0.035, gain: 0.22 }));
    tone(c, o, t + 0.08, { type: 'sine', f0: 110, f1: 42, dur: 0.18, gain: 0.45 });
  }],
  hit: [50, (c, o, t) => {
    noise(c, o, t, { f0: 1800, f1: 600, q: 0.8, dur: 0.055, gain: 0.55 });
    tone(c, o, t, { type: 'sine', f0: 150, f1: 55, dur: 0.1, gain: 0.55 });
  }],
  crit: [80, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 3000, f1: 6500, dur: 0.07, gain: 0.55 });
    tone(c, o, t, { type: 'square', f0: 1760, f1: 660, dur: 0.11, gain: 0.34 });
    tone(c, o, t, { type: 'sine', f0: 130, f1: 45, dur: 0.16, gain: 0.6 });
    seq(c, o, t + 0.02, [3136, 4699], 0.015, { type: 'triangle', dur: 0.22, gain: 0.18 });
  }],
  dodge: [80, (c, o, t) => {
    noise(c, o, t, { f0: 3200, f1: 380, q: 2.2, dur: 0.2, gain: 0.55 });
    tone(c, o, t, { type: 'sine', f0: 620, f1: 240, dur: 0.14, gain: 0.14 });
  }],
  click: [40, (c, o, t) => tone(c, o, t, { type: 'square', f0: 880, f1: 660, dur: 0.035, gain: 0.12, attack: 0.003 })],
  buy: [80, (c, o, t) => {
    seq(c, o, t, [1319, 1760], 0.06, { dur: 0.08, gain: 0.2 });
    seq(c, o, t + 0.11, [2637, 3520], 0.025, { type: 'triangle', dur: 0.2, gain: 0.2 });
  }],
  equip: [80, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 2600, f1: 1800, dur: 0.03, gain: 0.5 });
    tone(c, o, t + 0.05, { type: 'square', f0: 340, f1: 220, dur: 0.06, gain: 0.3 });
    noise(c, o, t + 0.05, { f0: 1200, f1: 700, q: 1.2, dur: 0.04, gain: 0.35 });
  }],
  enhance_ok: [80, (c, o, t) => {
    seq(c, o, t, [1047, 1568], 0.12, { type: 'triangle', dur: 0.32, gain: 0.32 });
    seq(c, o, t + 0.24, [2093, 2637, 3136], 0.05, { type: 'sine', dur: 0.3, gain: 0.18 });
  }],
  enhance_fail: [80, (c, o, t) => {
    tone(c, o, t, { type: 'square', f0: 150, f1: 70, dur: 0.22, gain: 0.35 });
    noise(c, o, t, { filter: 'lowpass', f0: 500, f1: 90, dur: 0.2, gain: 0.55 });
    tone(c, o, t + 0.16, { type: 'triangle', f0: 130, f1: 80, dur: 0.24, gain: 0.4 });
  }],
  countdown: [80, (c, o, t) => tone(c, o, t, { type: 'square', f0: 784, dur: 0.12, gain: 0.28 })],
  fight: [80, (c, o, t) => {
    seq(c, o, t, [523, 784, 1047], 0, { type: 'square', dur: 0.4, gain: 0.18 });
    tone(c, o, t, { type: 'triangle', f0: 2093, f1: 2000, dur: 0.6, gain: 0.2 });
    noise(c, o, t, { filter: 'highpass', f0: 4000, f1: 2500, dur: 0.12, gain: 0.4 });
  }],
  win: [80, (c, o, t) => {
    seq(c, o, t, [523, 659, 784], 0.11, { dur: 0.12, gain: 0.24 });
    seq(c, o, t + 0.36, [1047, 1319, 1568], 0, { type: 'triangle', dur: 0.6, gain: 0.22 });
  }],
  emote: [60, (c, o, t) => tone(c, o, t, { type: 'sine', f0: 380, f1: 1100, dur: 0.09, gain: 0.34 })],
};

const clamp = v => Math.max(0, Math.min(100, Math.round(Number(v))));

export function createSfx(win, sound) {
  let volume = SFX_DEFAULT, active = 0;
  const last = new Map();
  try { const saved = win?.localStorage?.getItem(SFX_VOLUME_KEY); if (saved != null && Number.isFinite(Number(saved))) volume = clamp(saved); } catch { /* 기본 크기 */ }
  sound?.setSfxGain?.(volume / SFX_DEFAULT);
  return {
    get volume() { return volume; },
    setVolume(value) {
      if (!Number.isFinite(Number(value))) return;
      volume = clamp(value);
      try { win?.localStorage?.setItem(SFX_VOLUME_KEY, String(volume)); } catch { /* 이번 접속에만 적용 */ }
      sound?.setSfxGain?.(volume / SFX_DEFAULT);
    },
    get muted() { return Boolean(sound?.muted); },
    setMuted(value) { sound?.setMuted?.(value); },
    play(name) {
      const preset = PRESETS[name];
      if (!preset) return sound?.play?.(name) ?? false;
      const bus = sound?.bus?.();
      if (!bus || sound.muted || !volume || win?.document?.hidden || active >= MAX_ACTIVE) return false;
      const now = bus.ctx.currentTime * 1000;
      if (now - (last.get(name) ?? -Infinity) < preset[0]) return false;
      last.set(name, now);
      try { preset[1](bus.ctx, bus.out, bus.ctx.currentTime + 0.005); } catch { return false; }
      active++; (win?.setTimeout ?? setTimeout)(() => { active--; }, 300);
      return true;
    },
  };
}
