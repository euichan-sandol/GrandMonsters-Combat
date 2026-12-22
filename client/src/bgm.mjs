// Code-synthesised chiptune BGM per zone (Web Audio, no audio files). A 100ms lookahead scheduler plays a looping
// 16-step pattern; changing zone fades the old loop out and the new one in. It shares the master gain of sfx.mjs,
// so the mute button silences music and effects together. Music sits at ~30% of the effects level.
import { audio, onUnlock } from "./sfx.mjs";

const N = (name) => { // note name -> Hz, e.g. "C4", "F#3"
  const m = /^([A-G])(#?)(\d)$/.exec(name); if (!m) return 0;
  const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0);
  return 440 * 2 ** ((semi - 9 + (Number(m[3]) - 4) * 12) / 12);
};
// Each zone: tempo, wave per voice, and 16-step lines (null = rest). Two bars per loop for the chords.
const R = null;
export const TRACKS = {
  village: { bpm: 84, lead: "triangle", bass: "triangle", step: 0.5,
    lead16: ["E5", R, "G5", R, "A5", R, "G5", R, "E5", R, "D5", R, "C5", R, R, R, "D5", R, "F5", R, "G5", R, "F5", R, "D5", R, "C5", R, R, R, "E5", R, "G5", R, "C6", R, "B5", R, "A5", R, "G5", R, "E5", R, R, R, "D5", R, "E5", R, "F5", R, "E5", R, "D5", R, "C5", R, R, R],
    bass16: ["C3", R, R, R, "G3", R, R, R, "A3", R, R, R, "E3", R, R, R, "F3", R, R, R, "C3", R, R, R, "G3", R, R, R, "G3", R, R, R] .flatMap((n) => [n, R]) },
  field: { bpm: 128, lead: "square", bass: "triangle", step: 0.5,
    lead16: ["D5", R, "F5", "A5", R, "G5", "F5", R, "D5", R, "F5", "E5", R, "C5", R, R, "E5", R, "G5", "A5", R, "G5", "E5", R, "C5", R, "E5", "D5", R, "A4", R, R,
             "F5", R, "A5", "C6", R, "A5", "G5", R, "F5", R, "D5", "E5", R, "G5", R, R, "A5", R, "G5", "F5", R, "E5", "D5", R, "F5", R, "E5", "D5", R, R, R],
    bass16: ["D3", R, "D3", R, "D3", R, "A3", R, "C3", R, "C3", R, "C3", R, "G3", R, "A#2", R, "A#2", R, "F3", R, "F3", R, "A3", R, "A3", R, "E3", R, "A3", R] },
  raid: { bpm: 156, lead: "sawtooth", bass: "square", step: 0.5,
    lead16: ["A4", R, R, "A4", R, "C5", R, "A4", R, R, "G4", R, "A4", R, R, R, "A4", R, R, "A4", R, "E5", R, "D5", R, R, "C5", R, "B4", R, R, R,
             "F4", R, R, "F4", R, "A4", R, "F4", R, R, "E4", R, "F4", R, R, R, "G4", R, R, "G4", R, "B4", R, "D5", R, R, "E5", R, "D#5", R, R, R],
    bass16: ["A2", "A2", R, "A2", "A2", R, "A2", "E3", "A2", "A2", R, "A2", "A2", R, "G2", "A2", "A2", "A2", R, "A2", "A2", R, "A2", "E3", "A2", "A2", R, "A2", "B2", R, "B2", "B2",
             "F2", "F2", R, "F2", "F2", R, "F2", "C3", "F2", "F2", R, "F2", "F2", R, "E2", "F2", "G2", "G2", R, "G2", "G2", R, "G2", "D3", "G2", "G2", R, "G2", "E3", R, "E3", "E3"] },
};

let bus = null, timer = null, current = null, wanted = null, stepIx = 0, nextTime = 0;
const LEVEL = 0.3; // music bus gain relative to the master (effects peak around 0.5-0.7 of master)

function tone(ctx, dest, freq, t, dur, type, vol) {
  if (!freq) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function tick() {
  const a = audio(); if (!a || !bus || !current) return;
  const tr = TRACKS[current], stepSec = 60 / tr.bpm * tr.step * 0.5; // 16th-ish grid: each array slot is one step
  while (nextTime < a.ctx.currentTime + 0.25) {
    const L = tr.lead16, B = tr.bass16;
    const l = L[stepIx % L.length], b = B[stepIx % B.length];
    if (l) tone(a.ctx, bus, N(l), nextTime, stepSec * 1.8, tr.lead, 0.22);
    if (b) tone(a.ctx, bus, N(b), nextTime, stepSec * 1.6, tr.bass, 0.38);
    nextTime += stepSec; stepIx++;
  }
}
function stopCurrent(a) {
  const old = bus; bus = null;
  if (timer) { clearInterval(timer); timer = null; }
  if (old) { old.gain.cancelScheduledValues(a.ctx.currentTime); old.gain.setValueAtTime(old.gain.value, a.ctx.currentTime); old.gain.linearRampToValueAtTime(0.0001, a.ctx.currentTime + 0.8);
    setTimeout(() => { try { old.disconnect(); } catch { /* gone */ } }, 1000); }
}
function start() {
  const a = audio(); if (!a || !wanted || TRACKS[wanted] === undefined) return;
  if (current === wanted && bus) return;
  if (bus) stopCurrent(a);
  current = wanted; stepIx = 0;
  bus = a.ctx.createGain(); bus.gain.setValueAtTime(0.0001, a.ctx.currentTime);
  bus.gain.linearRampToValueAtTime(LEVEL, a.ctx.currentTime + 1.0); bus.connect(a.master);
  nextTime = a.ctx.currentTime + 0.12;
  timer = setInterval(tick, 100); tick();
}

// zone: "village" | "field" | "raid". Safe before unlock: the music starts on the first gesture.
export function setBgmZone(zone) { wanted = TRACKS[zone] ? zone : "village"; if (audio()) start(); }
onUnlock(start);
export const bgmState = () => ({ wanted, current, playing: !!bus });
