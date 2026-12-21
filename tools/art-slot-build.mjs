// Builds an external monster slot PNG from a cleaned sprite-gen sheet: node tools/art-slot-build.mjs <acorn|kkureutan>
// Reads art-src/<name>/sprite-sheet-alpha.png + manifest.json (rows idle/attack/hit), grounds every frame on the last row
// (keeping its horizontal position), pads to the slot's 8 columns and writes client/public/assets/external/<name>-sd.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { decodePng, encodePng } from './png.mjs';
import slots from '../client/src/art-slots.json' with { type: 'json' };
const root = fileURLToPath(new URL('..', import.meta.url));
export function buildMonsterSlot(name) {
  const spec = slots.sprites[name];
  if (!spec || spec.kind !== 'monster') throw Error('not a monster slot: ' + name);
  const dir = join(root, 'art-src', process.env.GM_MOB_SET ?? name), F = spec.frame;
  const sheet = decodePng(readFileSync(join(dir, 'sprite-sheet-alpha.png')));
  const rows = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).frame_layout.rows;
  const w = spec.columns * F, h = spec.rows * F, out = new Uint8Array(w * h * 4);
  spec.layout.forEach((state, r) => {
    const frames = rows[state]; if (!frames || frames.length !== spec.frames[r]) throw Error(`${name}: ${state} needs ${spec.frames[r]} frames`);
    frames.forEach((f, c) => {
      if (f.w !== F || f.h !== F) throw Error(`${name}: cell ${f.w}x${f.h}, slot wants ${F}`);
      let bottom = -1;
      for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) if (sheet.rgba[((f.y + y) * sheet.w + f.x + x) * 4 + 3]) bottom = y;
      if (bottom < 0) throw Error(`${name}: empty ${state} frame ${c}`);
      const shift = F - 1 - bottom;
      for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
        const s = ((f.y + y) * sheet.w + f.x + x) * 4, dy = y + shift; if (!sheet.rgba[s + 3] || dy >= F) continue;
        out.set(sheet.rgba.subarray(s, s + 4), (((r * F + dy) * w) + c * F + x) * 4);
      }
    });
  });
  return { png: encodePng(w, h, out), w, h, file: join(root, 'client/public' + slots.dir, spec.file) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/').replace(/^([a-z]):/, m => m.toUpperCase()) || process.argv[1]?.endsWith('art-slot-build.mjs')) {
  const r = buildMonsterSlot(process.argv[2]); writeFileSync(r.file, r.png); console.log('wrote', r.file, r.w + 'x' + r.h);
}
