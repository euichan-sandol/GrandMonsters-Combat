// Checks external art against art-src/palette.json and the slot layouts:
//   node tools/check-art-palette.mjs            (all active external sprite slots + informational built-in colour counts)
//   node tools/check-art-palette.mjs --file x.png --slot goblin
// Rules: <= maxColorsPerSheet opaque colours besides the pure-black outline, binary alpha, edge/feet/centre alignment.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';
import { checkLayout, combatLayout, monsterLayout, paletteStats } from '../client/src/sheet-check.mjs';
import slots from '../client/src/art-slots.json' with { type: 'json' };
import palette from '../art-src/palette.json' with { type: 'json' };
const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'client/src/combat-actor-manifest.json'), 'utf8'));
const layoutFor = spec => spec.kind === 'monster' ? monsterLayout(spec) : { ...combatLayout(manifest), frameSize: spec.frame ?? manifest.frameSize };

export function checkFile(file, spec) {
  const img = decodePng(readFileSync(file));
  return { ...checkLayout(img.rgba, img.w, img.h, layoutFor(spec), { palette: { ...palette, maxColorsPerSheet: spec.maxColors ?? palette.maxColorsPerSheet } }), stats: paletteStats(img.rgba, palette.outline) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/').replace(/^([a-z]):/, m => m.toUpperCase()) || process.argv[1]?.endsWith('check-art-palette.mjs')) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  let failed = false;
  const jobs = opt('--file') ? [[opt('--slot'), join(process.cwd(), opt('--file'))]]
    : Object.entries(slots.sprites).map(([id, s]) => [id, join(root, 'client/public' + slots.dir, s.file)]).filter(([, f]) => existsSync(f));
  if (!jobs.length) console.log('no external sprite files present (built-in art in use)');
  for (const [id, file] of jobs) {
    const spec = slots.sprites[id]; if (!spec) { console.error('unknown slot ' + id); process.exit(2); }
    const r = checkFile(file, spec);
    console.log(`${id}: ${r.ok ? 'OK' : 'FAIL'} · ${r.stats.colors} colours (+outline) · ${r.problems.length} problems`);
    for (const p of r.problems.slice(0, 15)) console.log(`  ${p.level} ${p.where}: ${p.msg}`);
    if (!r.ok) failed = true;
  }
  const dir = join(root, 'client/public/assets/actors');
  for (const f of readdirSync(dir).filter(f => f.endsWith('.png'))) { // informational only: built-in art is not enforced
    const img = decodePng(readFileSync(join(dir, f)));
    console.log(`built-in ${f}: ${paletteStats(img.rgba, palette.outline).colors} colours (informational)`);
  }
  process.exit(failed ? 1 : 0);
}
