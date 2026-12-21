// Slices the G1 sheet (art-src/g1-goblin) into tmp/sprite-forge/<state>/east/frame_NN.png with exactly the slot frame counts
// (idle 2, walk 4, attack 3, hit 2, dodge 3, down 2). G1 has no dodge row: dodge is a squash/stretch of idle frame 1 (placeholder).
// Usage: node tools/g1-to-forge-input.mjs [set] [east|south|north|west]. G2 already has the exact slot counts and a real dodge row (identity pick).
// Then: node tools/sprite-forge-convert.mjs --scale 1 --keep-x
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { decodePng, encodePng } from './png.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const set = process.argv[2] ?? 'g1-goblin';
// Optional 2nd argument: east (default, clears tmp/sprite-forge first) | south | north | west. Other directions are added next to east.
const DIR = process.argv[3] ?? 'east';
const dir = join(root, 'art-src', set), out = join(root, 'tmp/sprite-forge');
const sheet = decodePng(readFileSync(join(dir, 'sprite-sheet-alpha.png')));
const rows = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).frame_layout.rows;
// G1 frame indexes chosen for each slot frame (windup/strike/recover for attack, fall/lying for down)
const exact = !!rows.dodge && rows.idle.length === 2 && rows.walk.length === 4 && rows.attack.length === 3 && rows.hit.length === 2 && rows.dodge.length === 3 && rows.down.length === 2;
const PICK = exact ? Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.map((_, i) => i)])) : { idle: [0, 1], walk: [0, 2, 3, 5], attack: [1, 2, 3], hit: [0, 1], down: [1, 3] };
const cell = f => { const o = new Uint8Array(f.w * f.h * 4); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) o.set(sheet.rgba.subarray(((f.y + y) * sheet.w + f.x + x) * 4, ((f.y + y) * sheet.w + f.x + x) * 4 + 4), (y * f.w + x) * 4); return o; };
if (DIR === 'east') rmSync(out, { recursive: true, force: true });
const write = (state, i, rgba) => { const d = join(out, state, DIR); mkdirSync(d, { recursive: true }); writeFileSync(join(d, `frame_${String(i).padStart(2, '0')}.png`), encodePng(48, 48, rgba)); };
for (const [state, idx] of Object.entries(PICK)) idx.forEach((k, i) => write(state, i, cell(rows[state][k])));
if (!exact) { // dodge: vertical squash/stretch of idle frame 2, feet stay on the bottom of the figure
const base = cell(rows.idle[1]); let top = 48, bottom = 0;
for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (base[(y * 48 + x) * 4 + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
[0.82, 1.1, 0.82].forEach((k, i) => {
  const o = new Uint8Array(48 * 48 * 4), h = bottom - top + 1, nh = Math.max(1, Math.round(h * k));
  for (let y = 0; y < nh; y++) for (let x = 0; x < 48; x++) {
    const sy = top + Math.min(h - 1, Math.floor((y + .5) / k)), dy = bottom - nh + 1 + y;
    if (dy >= 0 && dy < 48) o.set(base.subarray((sy * 48 + x) * 4, (sy * 48 + x) * 4 + 4), (dy * 48 + x) * 4);
  }
  write('dodge', i, o);
});
}
console.log('wrote', out, exact ? '(exact slot counts)' : '(picked frames + derived dodge)');
