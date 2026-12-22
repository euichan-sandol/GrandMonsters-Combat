// Code-synthesised 8-bit style sound effects (Web Audio, no audio files). The AudioContext is created on the first
// click / key / touch because browsers block autoplay; until then every play() is a silent no-op.
const KEY = "gm-muted";
let ctx = null, master = null, muted = false, lastAt = new Map();
try { muted = localStorage.getItem(KEY) === "1"; } catch { /* storage unavailable */ }

export const isMuted = () => muted;
export const audio = () => (ctx && master ? { ctx, master } : null); // for the BGM module
const unlockHooks = [];
export const onUnlock = (fn) => unlockHooks.push(fn);
export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(KEY, muted ? "1" : "0"); } catch { /* ignore */ }
  if (master) master.gain.value = muted ? 0 : 0.35;
}
export function unlock() {
  if (!ctx) {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.35; master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume?.().catch(() => {});
  if (globalThis.location?.search.includes("debug=1")) globalThis.__GM_AUDIO__ = { ctx, master }; // test hook, debug mode only
  for (const fn of unlockHooks) { try { fn(); } catch { /* never break input */ } }
}

// One tone: start/end frequency sweep, wave, volume envelope, optional delay (s).
function tone({ f0, f1 = f0, dur = 0.1, type = "square", vol = 0.5, at = 0, noise = false }) {
  const t0 = ctx.currentTime + at, g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur); g.connect(master);
  if (noise) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter();
    src.buffer = buf; flt.type = "lowpass"; flt.frequency.setValueAtTime(f0, t0); flt.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t0 + dur);
    src.connect(flt); flt.connect(g); src.start(t0); src.stop(t0 + dur); return;
  }
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  o.connect(g); o.start(t0); o.stop(t0 + dur + 0.02);
}
const arp = (notes, step, type = "square", vol = 0.4) => notes.forEach((f, i) => tone({ f0: f, dur: step * 1.6, type, vol, at: i * step }));

const SOUNDS = {
  attack: () => { tone({ f0: 1500, f1: 400, dur: 0.07, type: "sawtooth", vol: 0.3 }); tone({ f0: 3000, f1: 900, dur: 0.05, noise: true, vol: 0.3 }); },
  smash: () => { tone({ f0: 180, f1: 50, dur: 0.22, type: "square", vol: 0.6 }); tone({ f0: 900, f1: 120, dur: 0.15, noise: true, vol: 0.5 }); },
  ultimate: () => { tone({ f0: 200, f1: 1400, dur: 0.35, type: "sawtooth", vol: 0.4 }); tone({ f0: 1200, f1: 80, dur: 0.5, noise: true, vol: 0.5, at: 0.12 }); tone({ f0: 90, f1: 40, dur: 0.4, vol: 0.6, at: 0.12 }); },
  hurt: () => { tone({ f0: 140, f1: 60, dur: 0.18, type: "triangle", vol: 0.7 }); tone({ f0: 500, f1: 100, dur: 0.1, noise: true, vol: 0.3 }); },
  warn: () => { tone({ f0: 880, dur: 0.08, type: "square", vol: 0.35 }); tone({ f0: 880, dur: 0.08, type: "square", vol: 0.35, at: 0.14 }); },
  kill: () => { tone({ f0: 600, f1: 150, dur: 0.18, type: "square", vol: 0.4 }); tone({ f0: 1200, f1: 200, dur: 0.14, noise: true, vol: 0.3 }); },
  levelup: () => arp([523, 659, 784, 1047, 1319], 0.09, "square", 0.4),
  click: () => tone({ f0: 900, f1: 600, dur: 0.04, type: "square", vol: 0.25 }),
  heal: () => arp([523, 784], 0.07, "triangle", 0.4),
};
export const SOUND_NAMES = Object.keys(SOUNDS);

// Same sound at most every 45ms so a multi-hit spin does not stack into noise.
export function play(name) {
  if (!ctx || muted || ctx.state !== "running") return;
  const now = performance.now();
  if (now - (lastAt.get(name) ?? -1e9) < 45) return;
  lastAt.set(name, now);
  try { SOUNDS[name]?.(); } catch { /* audio must never break the game */ }
}

// Wires the first-gesture unlock, button click sounds and the mute toggle button.
export function attachSfx(muteButton) {
  const first = () => { unlock(); };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, first, { passive: true });
  addEventListener("click", (e) => { if (e.target instanceof Element && e.target.closest("button, .btn") && e.target.id !== "muteToggle") play("click"); }, true);
  const paint = () => { if (!muteButton) return; muteButton.textContent = muted ? "🔇" : "🔊"; muteButton.setAttribute("aria-pressed", String(muted)); muteButton.setAttribute("aria-label", muted ? "소리 켜기" : "소리 끄기"); };
  muteButton?.addEventListener("click", () => { unlock(); setMuted(!muted); paint(); if (!muted) play("click"); });
  paint();
}
