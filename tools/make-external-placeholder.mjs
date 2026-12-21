// Writes a temporary goblin-sd.png (384x1152, transparent) that proves the slot wiring and frame alignment:
// every defined frame cell gets a 1px #000000 box, a state label, a frame number, a direction letter,
// a facing marker and a head:body (1:1, two-head SD) guide line. Replace the file with the real art.
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodePng } from './png.mjs';
import { Grid, BLACK } from '../art-src/sd/raster.mjs';
const url = p => fileURLToPath(new URL(p, import.meta.url));
const manifest = JSON.parse(readFileSync(url('../client/src/combat-actor-manifest.json'), 'utf8'));
const F = manifest.frameSize, kinds = Object.keys(manifest.motions);
const FONT = { // 3x5 glyphs
  A: '010101111101101', C: '111100100100111', D: '110101101101110', E: '111100110100111', H: '101101111101101',
  I: '111010010010111', K: '101101110101101', L: '100100100100111', N: '110101101101101', O: '010101101101010',
  S: '011100010001110', T: '111010010010010', W: '101101101111101', M: '101111111101101', U: '101101101101111',
  1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
};
const LABEL = { idle: 'IDLE', walk: 'WALK', attack: 'ATK', hit: 'HIT', dodge: 'DODGE', down: 'DOWN' };
const HUE = { idle: 205, walk: 130, attack: 28, hit: 350, dodge: 275, down: 0 };
function hsl(h, s, l) {
  s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}
function text(g, str, cx, y, color) {
  const w = str.length * 4 - 1; let x = Math.round(cx - w / 2);
  for (const ch of str) { const bits = FONT[ch]; if (bits) for (let i = 0; i < 15; i++) if (bits[i] === '1') g.set(x + i % 3, y + Math.floor(i / 3), color); x += 4; }
}
const g = new Grid(manifest.columns * F, manifest.directions.length * kinds.length * F);
for (const [di, dir] of manifest.directions.entries()) for (const [ki, kind] of kinds.entries()) for (let f = 0; f < manifest.motions[kind].length; f++) {
  const c = new Grid(F, F), sat = 45 + f * 12; // saturation steps per frame so swaps/shifts show
  c.rect(14, 5, 20, 20, hsl(HUE[kind], sat, 72)); // head 20 tall
  c.rect(17, 26, 14, 19, hsl(HUE[kind], sat, 58)); // body 19 tall, 1:1 => two-head figure
  c.rect(14, 25, 20, 1, BLACK); // head:body guide line
  for (let x = 14; x < 34; x += 2) c.set(x, 25, BLACK);
  c.outline();
  text(c, LABEL[kind], 24, 17, BLACK); text(c, String(f + 1), 24, 30, BLACK);
  text(c, dir === 'east' ? 'E' : dir === 'west' ? 'W' : dir === 'north' ? 'N' : 'S', 6, 4, BLACK);
  const fx = dir === 'east' ? 41 : dir === 'west' ? 6 : 24, fy = dir === 'north' ? 3 : dir === 'south' ? 41 : 36; // facing tick
  c.rect(fx - 1, fy, 3, 3, BLACK);
  c.rect(0, 0, F, 1, BLACK); c.rect(0, F - 1, F, 1, BLACK); c.rect(0, 0, 1, F, BLACK); c.rect(F - 1, 0, 1, F, BLACK); // 1px cell box
  g.blit(c, f * F, (di * kinds.length + ki) * F);
}
writeFileSync(url('../client/public/assets/external/goblin-sd.png'), encodePng(g.w, g.h, g.toRgba()));
console.log('wrote goblin-sd.png', g.w + 'x' + g.h);
