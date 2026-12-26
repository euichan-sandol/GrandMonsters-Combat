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
  trade: [120, (c, o, t) => notes(c, o, t, [1568, 2093], 0.07, { dur: 0.08, gain: 0.16 })],
  bossWarn: [600, (c, o, t) => {
    for (const d of [0, 0.19]) tone(c, o, t + d, { type: 'sawtooth', f0: 130, f1: 105, dur: 0.16, gain: 0.4 });
  }],
  bossCrash: [400, (c, o, t) => {
    tone(c, o, t, { type: 'sine', f0: 120, f1: 36, dur: 0.42, gain: 0.8 });
    noise(c, o, t, { filter: 'lowpass', f0: 500, f1: 80, dur: 0.3, gain: 0.7 });
  }],
};

export function createSound(win = typeof window !== 'undefined' ? window : undefined) {
  const Context = win?.AudioContext ?? win?.webkitAudioContext;
  let ctx = null, out = null, muted = false, active = 0;
  const last = new Map();
  try { muted = win?.localStorage?.getItem(MUTE_KEY) === '1'; } catch { /* 저장소를 못 쓰면 켜 둔다 */ }

  // 모바일은 터치·클릭·키 입력 안에서만 소리를 켤 수 있다.
  function unlock() {
    if (!Context || muted) return;
    try {
      if (!ctx) {
        ctx = new Context();
        out = ctx.createGain(); out.gain.value = VOLUME;
        const limit = ctx.createDynamicsCompressor(); // 여러 소리가 겹쳐도 찢어지지 않게
        out.connect(limit); limit.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
    } catch { ctx = null; }
  }
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) win?.addEventListener?.(type, unlock, true);

  return {
    get supported() { return Boolean(Context); },
    get muted() { return muted; },
    setMuted(value) {
      muted = Boolean(value);
      try { win?.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* 이번 접속에만 적용 */ }
      if (!muted) unlock();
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
