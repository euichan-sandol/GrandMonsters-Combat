// "Smash" impact effect: pure-white flash -> radial sparks -> shock ring -> dust. 6 frames, 64px, 1px black outline.
import { Grid } from './raster.mjs';
export const FX_FRAME = 64;
export const FX_FRAMES = 6;
export const FX_DURATIONS = [40, 50, 60, 60, 70, 80];
const C = 31.5;
function star(g, r, inner, n, color, rot = 0) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + Math.PI * i / n, rr = i % 2 ? inner : r;
    pts.push([C + Math.cos(a) * rr, C + Math.sin(a) * rr]);
  }
  g.poly(pts, color);
}
function rays(g, from, to, n, t, color, rot = 0) {
  for (let i = 0; i < n; i++) {
    const a = rot + Math.PI * 2 * i / n;
    g.line(C + Math.cos(a) * from, C + Math.sin(a) * from, C + Math.cos(a) * to, C + Math.sin(a) * to, t, color);
  }
}
function ring(g, r, t, color) {
  for (let y = 0; y < FX_FRAME; y++) for (let x = 0; x < FX_FRAME; x++) {
    const d = Math.hypot(x - C, (y - C) * 1.15);
    if (Math.abs(d - r) <= t / 2) g.set(x, y, color);
  }
}
function layer(fn) { const l = new Grid(FX_FRAME, FX_FRAME); fn(l); l.outline(); return l; }
export function drawSmash(i) {
  const g = new Grid(FX_FRAME, FX_FRAME);
  if (i === 0) g.blit(layer(l => { star(l, 15, 8, 8, '#ffffff'); l.ellipse(C, C, 7, 7, '#ffffff'); }));
  if (i === 1) {
    g.blit(layer(l => { star(l, 25, 10, 8, '#ffe14a'); }));
    g.blit(layer(l => { star(l, 18, 8, 8, '#ffffff', Math.PI / 8); l.ellipse(C, C, 9, 9, '#ffffff'); }));
  }
  if (i === 2) {
    g.blit(layer(l => { rays(l, 12, 29, 12, 3, '#ff9c1f'); }));
    g.blit(layer(l => { star(l, 20, 11, 8, '#ffe14a'); star(l, 12, 7, 8, '#ffffff', Math.PI / 8); }));
  }
  if (i === 3) {
    g.blit(layer(l => { ring(l, 22, 5, '#ffe14a'); ring(l, 22, 1, '#ffffff'); }));
    g.blit(layer(l => { rays(l, 25, 30, 12, 2, '#ff9c1f', Math.PI / 12); }));
  }
  if (i === 4) {
    g.blit(layer(l => { ring(l, 27, 3, '#ffb13a'); }));
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + .3; g.blit(layer(l => l.rect(Math.round(C + Math.cos(a) * 18), Math.round(C + Math.sin(a) * 18), 3, 3, '#fff3b0'))); }
  }
  if (i === 5) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + .2; g.blit(layer(l => l.rect(Math.round(C + Math.cos(a) * 25), Math.round(C + Math.sin(a) * 22), 2, 2, '#e6ddc2'))); }
  return g;
}
export function bakeSmashSheet() {
  const s = new Grid(FX_FRAME * FX_FRAMES, FX_FRAME);
  for (let i = 0; i < FX_FRAMES; i++) s.blit(drawSmash(i), i * FX_FRAME, 0);
  return s;
}
