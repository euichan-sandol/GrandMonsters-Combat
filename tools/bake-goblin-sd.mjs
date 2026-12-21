// Bakes the SD goblin sheet, the smash effect sheet and the compare sheet inputs. Deterministic.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { encodePng } from './png.mjs';
import { bakeGoblinSheet } from '../art-src/sd/goblin-sd.mjs';
import { bakeSmashSheet } from '../art-src/sd/smash-fx.mjs';
const url = p => fileURLToPath(new URL(p, import.meta.url));
export const manifest = JSON.parse(readFileSync(url('../client/src/combat-actor-manifest.json'), 'utf8'));
export function bakeAll(opts = {}) {
  const g = bakeGoblinSheet(manifest, opts), s = bakeSmashSheet();
  return {
    goblin: encodePng(g.w, g.h, g.toRgba()),
    smash: encodePng(s.w, s.h, s.toRgba()),
  };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/').replace(/^([a-z]):/, m => m.toUpperCase()) || process.argv[1]?.endsWith('bake-goblin-sd.mjs')) {
  const noFace = process.argv.includes('--no-face');
  const out = bakeAll({ face: !noFace });
  if (noFace) { // faceless reference body for artists; never overwrites the game assets
    const dir = url('../art-src/sd/'); writeFileSync(dir + 'goblin-body-noface.png', out.goblin); console.log('baked art-src/sd/goblin-body-noface.png'); process.exit(0);
  }
  if (process.argv.includes('--verify')) {
    const again = bakeAll();
    for (const k of Object.keys(out)) if (!out[k].equals(again[k])) throw Error('non deterministic ' + k);
    for (const k of Object.keys(out)) console.log(k, createHash('sha256').update(out[k]).digest('hex'));
  } else {
    mkdirSync(url('../client/public/assets/fx'), { recursive: true });
    writeFileSync(url('../client/public/assets/actors/goblin.png'), out.goblin);
    writeFileSync(url('../client/public/assets/fx/smash.png'), out.smash);
    console.log('baked goblin.png + fx/smash.png');
  }
}
