// Converts Agent Sprite Forge frame output into the external goblin slot sheet (384x1152, 48px frames).
//
// Input convention (tmp/sprite-forge/, git-ignored): one folder per state, one sub-folder per direction,
// transparent frame PNGs in playback order (frame_00.png ...). Forge's own names are accepted:
//   states     idle | walk (move) | attack (atk) | hit | dodge | down (die, dead)
//   directions east (right, e) | west (left, w) | north (up, n) | south (down, s)
//   <state>/*.png with no direction folder = east only.
// Missing west is mirrored from east; missing north/south fall back to east/west and are flagged.
// Frames are alpha-binarised, scaled with ONE nearest-neighbour factor for the whole character,
// and anchored bottom-centre at (24,47) (--keep-x keeps each frame's own horizontal position instead; --scale 1 keeps native pixels). Output: the sheet PNG + a .report.json next to it.
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png.mjs';
import { checkSheet } from '../client/src/sheet-check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
export const manifest = JSON.parse(readFileSync(join(root, 'client/src/combat-actor-manifest.json'), 'utf8'));
const STATE_ALIASES = { idle: ['idle'], walk: ['walk', 'move', 'run'], attack: ['attack', 'atk'], hit: ['hit', 'hurt'], dodge: ['dodge', 'roll'], down: ['down', 'die', 'dead'] };
const DIR_ALIASES = { east: ['east', 'right', 'e'], west: ['west', 'left', 'w'], north: ['north', 'up', 'n'], south: ['south', 'down', 's'] };
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const isDir = p => existsSync(p) && statSync(p).isDirectory();

function framesIn(dir) {
  return readdirSync(dir).filter(f => /\.png$/i.test(f)).sort(natural).map(f => {
    const img = decodePng(readFileSync(join(dir, f)));
    for (let i = 0; i < img.w * img.h; i++) img.rgba[i * 4 + 3] = img.rgba[i * 4 + 3] >= 128 ? 255 : 0; // binary alpha
    return { name: f, ...img, bbox: bbox(img) };
  });
}
function bbox({ w, h, rgba }) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function findFrames(rootDir, state, dir) {
  for (const s of STATE_ALIASES[state]) {
    const sd = join(rootDir, s); if (!isDir(sd)) continue;
    for (const d of DIR_ALIASES[dir]) if (isDir(join(sd, d))) return framesIn(join(sd, d));
    if (dir === 'east' && readdirSync(sd).some(f => /\.png$/i.test(f))) return framesIn(sd);
  }
  return null;
}
function evenly(frames, n) { return frames.length === n ? frames : Array.from({ length: n }, (_, i) => frames[Math.round(i * (frames.length - 1) / Math.max(1, n - 1))]); }

export function convertForge(inputDir, { scale: forcedScale, partial = false, keepX = false } = {}) {
  const F = manifest.frameSize, kinds = Object.keys(manifest.motions), dirs = manifest.directions;
  const report = { input: inputDir, scale: 1, missing: [], fallbacks: [], resampled: [], cells: {} };
  const found = {};
  for (const state of kinds) for (const dir of dirs) found[state + '/' + dir] = findFrames(inputDir, state, dir);
  const resolved = {};
  for (const state of kinds) for (const dir of dirs) { // dirs run east, west, north, south
    let fr = found[state + '/' + dir], mirror = false;
    if (!fr) {
      const from = dir === 'west' ? ['east', true] : dir === 'north' ? ['east', false] : ['west', false];
      const src = resolved[state + '/' + from[0]];
      if (src) { fr = src.source; mirror = src.mirror !== from[1]; report.fallbacks.push(`${state}/${dir} <- ${from[0]}${mirror ? ' (mirrored)' : ''}`); }
    }
    if (!fr) { report.missing.push(state + '/' + dir); continue; }
    const want = manifest.motions[state].length;
    if (fr.length !== want && found[state + '/' + dir]) report.resampled.push(`${state}/${dir}: ${fr.length} -> ${want}`);
    resolved[state + '/' + dir] = { source: fr, frames: evenly(fr, want), mirror };
  }
  if (report.missing.length && !partial) throw Error('missing inputs (use --partial to leave cells empty): ' + report.missing.join(', '));
  let maxH = 1, maxW = 1;
  for (const r of Object.values(resolved)) for (const f of r.frames) if (f.bbox) { maxH = Math.max(maxH, f.bbox.h); maxW = Math.max(maxW, f.bbox.w); }
  const scale = forcedScale ?? Math.min((F - 6) / maxH, (F - 4) / maxW); report.scale = +scale.toFixed(4);
  const w = manifest.columns * F, h = dirs.length * kinds.length * F, out = new Uint8Array(w * h * 4);
  for (const [di, dir] of dirs.entries()) for (const [ki, state] of kinds.entries()) {
    const r = resolved[state + '/' + dir]; if (!r) continue;
    r.frames.forEach((fr, col) => {
      if (!fr.bbox) return;
      const b = fr.bbox, dw = Math.max(1, Math.round(b.w * scale)), dh = Math.max(1, Math.round(b.h * scale));
      const ox = Math.round(F / 2 - dw / 2), oy = F - dh; // bottom-centre anchor
      // keepX: keep the frame's own horizontal position (frames already aligned on foot-centroid, e.g. 48px cells);
      // only the vertical position is grounded (bbox bottom -> last row).
      const put = (px, py, sx, sy) => {
        if (px < 0 || py < 0 || px >= F || py >= F || sx < 0 || sy < 0 || sx >= fr.w || sy >= fr.h) return;
        const s = (sy * fr.w + sx) * 4; if (!fr.rgba[s + 3]) return;
        const x = r.mirror ? F - 1 - px : px;
        const d = (((di * kinds.length + ki) * F + py) * w + col * F + x) * 4;
        for (let k = 0; k < 4; k++) out[d + k] = fr.rgba[s + k];
      };
      // the dodge hop (frame 2) keeps its height above the ground of frame 1 instead of being grounded
      const groundY = keepX && state === 'dodge' && col === 1 && r.frames[0].bbox ? r.frames[0].bbox.y1 : b.y1;
      if (keepX) {
        for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
          const sx = Math.floor((x - F / 2 + .5) / scale + fr.w / 2), sy = Math.floor((y - (F - 1)) / scale + groundY);
          put(x, y, sx, sy);
        }
        return;
      }
      for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
        const sx = b.x0 + Math.min(b.w - 1, Math.floor((x + .5) / scale)), sy = b.y0 + Math.min(b.h - 1, Math.floor((y + .5) / scale));
        put(ox + x, oy + y, sx, sy);
      }
    });
  }
  const check = checkSheet(out, w, h, manifest);
  report.cells = { ok: check.ok, problems: check.problems.length };
  report.problems = check.problems;
  return { png: encodePng(w, h, out), report, rgba: out, w, h };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const input = resolve(opt('--input') ?? join(root, 'tmp/sprite-forge'));
  const output = resolve(opt('--out') ?? join(root, 'client/public/assets/external/goblin-sd.png'));
  if (!isDir(input)) { console.error(`No input folder: ${input}\nSee the header of tools/sprite-forge-convert.mjs for the folder convention.`); process.exit(2); }
  const res = convertForge(input, { partial: args.includes('--partial'), keepX: args.includes('--keep-x'), scale: opt('--scale') ? Number(opt('--scale')) : undefined });
  writeFileSync(output, res.png);
  writeFileSync(output.replace(/\.png$/, '.report.json'), JSON.stringify(res.report, null, 2));
  console.log(`wrote ${output} (${res.w}x${res.h}), scale ${res.report.scale}, ${res.report.problems.length} problems, ${res.report.fallbacks.length} fallbacks`);
  for (const p of res.report.problems.slice(0, 20)) console.log(`  ${p.level} ${p.where}: ${p.msg}`);
  process.exit(res.report.cells.ok ? 0 : 1);
}
