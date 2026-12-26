// 8비트 효과음: 음원 파일 없이 Web Audio 로 합성한다. 브라우저가 아니면 아무것도 하지 않는다.
export const MUTE_KEY = 'grand-monsters-muted';
export const VOLUME = 0.6;
const MAX_ACTIVE = 8;

// 음 하나: f0 → f1 로 미끄러지는 파형. 시작·끝을 부드럽게 해 딱딱 끊기는 소리를 막는다.
function tone(ctx, out, at, { type = 'square', f0, f1 = f0, dur, gain = 0.3 }) {
  const osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, at);
  osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp); amp.connect(out);
  osc.start(at); osc.stop(at + dur + 0.02);
}
// 필터를 거친 잡음: 휘두름·바람·타격
const noiseCache = new WeakMap();
function noise(ctx, out, at, { filter = 'bandpass', f0, f1 = f0, q = 1, dur, gain = 0.3 }) {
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
  }],
  finish: [150, (c, o, t) => {
    noise(c, o, t, { filter: 'lowpass', f0: 900, f1: 90, dur: 0.2, gain: 0.75 });
    tone(c, o, t, { type: 'square', f0: 150, f1: 42, dur: 0.22, gain: 0.45 });
    tone(c, o, t + 0.03, { type: 'square', f0: 98, f1: 36, dur: 0.18, gain: 0.3 });
  }],
  crit: [90, (c, o, t) => {
    noise(c, o, t, { filter: 'highpass', f0: 3000, f1: 6000, dur: 0.07, gain: 0.5 });
    tone(c, o, t, { type: 'square', f0: 1760, f1: 880, dur: 0.09, gain: 0.32 });
    notes(c, o, t + 0.05, [1319, 2637], 0.04, { dur: 0.09, gain: 0.26 });
  }],
  forge: [200, (c, o, t) => { for (const at of [0, 0.15, 0.3]) { noise(c, o, t + at, { filter: 'highpass', f0: 2600, f1: 1400, dur: 0.04, gain: 0.45 }); tone(c, o, t + at, { type: 'square', f0: 620, f1: 410, dur: 0.06, gain: 0.25 }); } }],
  enhanceOk: [300, (c, o, t) => { notes(c, o, t, [659, 880, 1319, 1760], 0.07, { dur: 0.12, gain: 0.28 }); notes(c, o, t + 0.3, [2093], 0, { type: 'triangle', dur: 0.35, gain: 0.25 }); }],
  enhanceFail: [300, (c, o, t) => notes(c, o, t, [392, 330, 220], 0.11, { type: 'triangle', dur: 0.16, gain: 0.35 })],
  coin: [120, (c, o, t) => notes(c, o, t, [784, 988, 1319], 0.055, { dur: 0.09, gain: 0.2 })],
  dash: [150, (c, o, t) => noise(c, o, t, { f0: 500, f1: 4200, q: 2.2, dur: 0.2, gain: 0.6 })],
  roll: [150, (c, o, t) => {
    tone(c, o, t, { type: 'triangle', f0: 150, f1: 300, dur: 0.07, gain: 0.55 });
    tone(c, o, t + 0.09, { type: 'triangle', f0: 180, f1: 80, dur: 0.09, gain: 0.55 });
    noise(c, o, t + 0.09, { filter: 'lowpass', f0: 600, f1: 200, dur: 0.07, gain: 0.3 });
  }],
  blink: [150, (c, o, t) => notes(c, o, t, [523, 784, 1047, 1568, 2093], 0.035, { type: 'triangle', dur: 0.1, gain: 0.3 })],
  heal: [200, (c, o, t) => notes(c, o, t, [392, 494, 587, 784], 0.07, { type: 'triangle', dur: 0.22, gain: 0.28 })],
  levelup: [1000, (c, o, t) => {
    notes(c, o, t, [523, 659, 784], 0.09, { dur: 0.1, gain: 0.25 });
    notes(c, o, t + 0.29, [1047], 0, { dur: 0.45, gain: 0.3 });
    notes(c, o, t + 0.29, [659, 784], 0, { type: 'triangle', dur: 0.45, gain: 0.25 });
  }],
  stat: [60, (c, o, t) => notes(c, o, t, [659, 988, 1319], 0.045, { type: 'triangle', dur: 0.12, gain: 0.3 })],
  trade: [120, (c, o, t) => notes(c, o, t, [1568, 2093], 0.07, { dur: 0.08, gain: 0.16 })],
  bossWarn: [600, (c, o, t) => {
    for (const d of [0, 0.19]) tone(c, o, t + d, { type: 'sawtooth', f0: 130, f1: 105, dur: 0.16, gain: 0.4 });
  }],
  bossCrash: [400, (c, o, t) => {
    tone(c, o, t, { type: 'sine', f0: 120, f1: 36, dur: 0.42, gain: 0.8 });
    noise(c, o, t, { filter: 'lowpass', f0: 500, f1: 80, dur: 0.3, gain: 0.7 });
  }],
};

// ── 배경음악: 구역별 8비트 루프 ──
export const BGM_KEY = 'grand-monsters-bgm-muted';
export const BGM_VOLUME = VOLUME * 0.3;      // 효과음 묶음의 30%
export const BGM_TRIM = 0.6;                 // 곡은 음이 계속 이어져 한 번 더 낮춘다(실측 기준)
export const BGM_FADE = 0.25;                // 구역 전환 페이드(초)
const BGM_AHEAD = 0.35;                      // 미리 예약하는 시간(초)
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const beep = (c, o, t, midi, type, dur, gain) => tone(c, o, t, { type, f0: hz(midi), dur, gain });

// 구역 → { step: 한 박 길이(초), steps: 루프 길이, at(ctx, out, 시각, 박 번호) }
export const BGM = {
  // 마을: C - Am - F - G 잔잔한 아르페지오
  village: { step: 0.3, steps: 32, at(c, o, t, i) {
    const chord = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]][i >> 3];
    beep(c, o, t, chord[[0, 1, 2, 3, 2, 1, 2, 1][i % 8]], 'triangle', 0.55, 0.42);
    if (i % 8 === 0) beep(c, o, t, chord[0] - 12, 'sine', 1.9, 0.45);
  } },
  // 사냥터: 통통 튀는 모험 선율 + 번갈아 치는 베이스 + 하이햇
  field: { step: 0.17, steps: 32, at(c, o, t, i) {
    const lead = [67, 0, 72, 74, 76, 0, 74, 72, 69, 0, 72, 0, 74, 72, 69, 0, 65, 0, 69, 72, 77, 0, 76, 74, 67, 71, 74, 0, 79, 0, 74, 0][i];
    const root = [48, 45, 41, 43][i >> 3];
    if (lead) beep(c, o, t, lead, 'square', 0.15, 0.2);
    if (i % 2 === 0) beep(c, o, t, root + (i % 4 ? 7 : 0), 'triangle', 0.2, 0.55);
    if (i % 4 === 2) noise(c, o, t, { filter: 'highpass', f0: 6000, dur: 0.04, gain: 0.18 });
  } },
  // 보스: 낮은 베이스 반복 + 빠른 북 + 불안한 반음 선율
  boss: { step: 0.125, steps: 32, at(c, o, t, i) {
    const bass = [40, 40, 52, 40, 40, 51, 40, 40][i % 8] + (i >= 24 ? 1 : 0);
    beep(c, o, t, bass, 'sawtooth', 0.11, 0.34);
    if (i % 4 === 0) tone(c, o, t, { type: 'sine', f0: 150, f1: 45, dur: 0.12, gain: 0.8 });
    if (i % 2 === 1) noise(c, o, t, { filter: 'highpass', f0: 7000, dur: 0.03, gain: 0.16 });
    if (i % 8 === 4) noise(c, o, t, { f0: 1600, q: 0.7, dur: 0.09, gain: 0.4 });
    const stab = { 0: 64, 6: 65, 12: 64, 16: 67, 22: 65, 26: 64, 28: 63 }[i];
    if (stab) beep(c, o, t, stab, 'square', 0.22, 0.18);
  } },
};

export function createSound(win = typeof window !== 'undefined' ? window : undefined) {
  const Context = win?.AudioContext ?? win?.webkitAudioContext;
  let ctx = null, out = null, mix = null, muted = false, bgmMuted = false, active = 0;
  let zone = null, track = null;       // zone: 원하는 곡, track: 재생 중인 { zone, gain, i, next }
  const last = new Map();
  try { bgmMuted = win?.localStorage?.getItem(BGM_KEY) === '1'; } catch { /* 켜 둔다 */ }
  try { muted = win?.localStorage?.getItem(MUTE_KEY) === '1'; } catch { /* 저장소를 못 쓰면 켜 둔다 */ }

  // 모바일은 터치·클릭·키 입력 안에서만 소리를 켤 수 있다.
  function unlock() {
    if (!Context || (muted && bgmMuted)) return;
    try {
      if (!ctx) {
        ctx = new Context();
        out = ctx.createGain(); out.gain.value = VOLUME;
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
        gain.gain.value = BGM_VOLUME * BGM_TRIM;
        gain.connect(mix);
        // 앞 곡이 사라진 뒤에 시작한다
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
    // 'village' | 'field' | 'boss', 그 밖에는 정지. 같은 값을 반복해서 불러도 된다.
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
