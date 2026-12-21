// GM-09 SD goblin: two-head-tall chibi, huge head, big club silhouette, 1px pure-black (#000000) outline per part.
import { Grid, BLACK } from './raster.mjs';

export const FRAME = 48;
export const SD_PALETTE = Object.freeze({
  skin: '#8bd34a', skinLight: '#c2ee7d', skinShade: '#58a03a', ear: '#f4a3a0',
  cloth: '#c4693a', clothShade: '#8a4426', belt: '#f2c545', boot: '#6b3f27',
  white: '#ffffff', cheek: '#ff8f8f', tooth: '#fff2c8',
  wood: '#d49650', woodShade: '#97612c', stone: '#b9bccb', stoneShade: '#7c8099',
});
const P = SD_PALETTE;
const BASE_X = 22; // body centre; leaves room on the right for the club swing

// pose: oy body drop, lean head/body shift, club: [handX, handY, tipX, tipY], eyes, view, headRy, legs
const POSES = {
  idle: [
    { oy: 0, club: [31, 31, 37, 18], arm: 1 },
    { oy: 1, club: [31, 32, 37, 19], arm: 1 },
  ],
  walk: [
    { oy: 0, legs: [-3, 3], club: [31, 31, 37, 18] },
    { oy: -1, legs: [0, 0], club: [31, 30, 38, 17] },
    { oy: 0, legs: [3, -3], club: [31, 31, 37, 18] },
    { oy: -1, legs: [0, 0], club: [31, 30, 36, 17] },
  ],
  attack: [
    { oy: 2, lean: -3, club: [27, 25, 17, 9], eyes: 'angry' },
    { oy: 1, lean: 5, club: [36, 31, 41, 41], eyes: 'angry', mouth: 'open', stride: 3 },
    { oy: 0, lean: 1, club: [32, 33, 39, 36], eyes: 'open' },
  ],
  hit: [
    { oy: 1, lean: -4, club: [29, 33, 33, 38], eyes: 'hurt', flash: true },
    { oy: 0, lean: -2, club: [30, 32, 35, 30], eyes: 'hurt' },
  ],
  dodge: [
    { oy: 4, lean: 0, club: [29, 34, 34, 40], eyes: 'closed', headRy: 8 },
    { oy: -6, lean: 0, club: [30, 25, 35, 14], eyes: 'open', legs: [-2, 2] },
    { oy: 4, lean: 0, club: [29, 34, 34, 40], eyes: 'open', headRy: 8 },
  ],
  down: [
    { oy: 6, lean: -3, club: [29, 38, 36, 44], eyes: 'x', headRy: 9, legs: [0, 0] },
    { oy: 11, lean: -2, club: [28, 44, 42, 44], eyes: 'x', headRy: 7, down: true },
  ],
};
export const KINDS = Object.keys(POSES);
export const FRAME_COUNTS = Object.fromEntries(KINDS.map(k => [k, POSES[k].length]));

function club(g, [hx, hy, tx, ty]) {
  const w = new Grid(FRAME, FRAME);
  w.line(hx, hy, tx, ty, 3, P.wood);
  w.line(hx - 1, hy - 1, tx - 1, ty - 1, 1, P.woodShade);
  const hw = 5, hh = 4; // big stone-studded head
  w.rect(tx - hw, ty - hh, hw * 2 + 1, hh * 2 + 1, P.stone);
  w.rect(tx - hw + 1, ty - hh + 1, hw * 2 - 1, 2, '#e3e5ee');
  w.rect(tx - hw, ty + hh - 1, hw * 2 + 1, 2, P.stoneShade);
  for (const [sx, sy] of [[tx - 3, ty - 1], [tx + 2, ty - 1], [tx, ty + 1]]) w.rect(sx, sy, 2, 2, P.stoneShade);
  w.outline();
  return w;
}
function limb(g, x0, y0, x1, y1, t, c, shade) {
  const w = new Grid(FRAME, FRAME); w.line(x0, y0, x1, y1, t, c); if (shade) w.line(x0 + 1, y0 + 1, x1 + 1, y1 + 1, 1, shade); w.outline(); g.blit(w);
}
function leg(g, x, y, foot) {
  const w = new Grid(FRAME, FRAME);
  w.rect(x - 2, y, 4, 4, P.skinShade);
  w.rect(x - 3 + foot, y + 4, 7, 3, P.boot);
  w.rect(x - 3 + foot, y + 4, 7, 1, '#9a5d39');
  w.outline(); g.blit(w);
}
function head(g, cx, cy, pose) {
  const w = new Grid(FRAME, FRAME), ry = pose.headRy ?? 10, rx = 11, view = pose.view ?? 'side';
  const earY = cy - 2;
  if (view === 'side') {
    w.poly([[cx - 8, earY - 5], [cx - 20, earY - 11], [cx - 11, earY + 5]], P.skin); w.poly([[cx - 9, earY - 3], [cx - 16, earY - 8], [cx - 11, earY + 2]], P.ear);
    w.poly([[cx + 8, earY - 5], [cx + 20, earY - 12], [cx + 11, earY + 5]], P.skin); w.poly([[cx + 9, earY - 3], [cx + 16, earY - 9], [cx + 11, earY + 2]], P.ear);
  } else {
    w.poly([[cx - 8, earY - 5], [cx - 21, earY - 9], [cx - 11, earY + 5]], P.skin); w.poly([[cx - 9, earY - 3], [cx - 17, earY - 6], [cx - 11, earY + 2]], P.ear);
    w.poly([[cx + 8, earY - 5], [cx + 21, earY - 9], [cx + 11, earY + 5]], P.skin); w.poly([[cx + 9, earY - 3], [cx + 17, earY - 6], [cx + 11, earY + 2]], P.ear);
  }
  w.ellipse(cx, cy, rx, ry, P.skinShade);
  w.ellipse(cx - 1, cy - 1, rx - 1, ry - 1, P.skin);
  w.rect(cx - 7, cy - ry + 2, 6, 1, P.skinLight); w.rect(cx - 8, cy - ry + 3, 2, 2, P.skinLight);
  if (view !== 'back' && pose.face !== false) {
    const fx = view === 'side' ? 3 : 0, ey = cy - 1; // face centre offset
    const eyes = pose.eyes ?? 'open';
    for (const ex of [cx + fx - 5, cx + fx + 2]) {
      if (eyes === 'closed') { w.rect(ex, ey + 2, 4, 1, BLACK); continue; }
      if (eyes === 'x') { w.line(ex, ey, ex + 3, ey + 3, 1, BLACK); w.line(ex + 3, ey, ex, ey + 3, 1, BLACK); continue; }
      if (eyes === 'hurt') { w.line(ex, ey, ex + 3, ey + 1, 1, BLACK); w.line(ex + 3, ey + 1, ex, ey + 3, 1, BLACK); continue; }
      w.rect(ex - 1, ey - 2, 6, 7, BLACK); w.rect(ex - 1, ey - 2, 1, 1, P.skin); w.rect(ex + 4, ey - 2, 1, 1, P.skin);
      w.rect(ex, ey - 1, 2, 2, P.white); w.set(ex + 3, ey + 2, '#7fd6ff');
      if (eyes === 'angry') w.line(ex - 1, ey - 3, ex + 4, ey - 2 + (ex < cx + fx ? 1 : 0), 1, BLACK);
    }
    w.rect(cx + fx - 8, cy + 3, 3, 2, P.cheek); w.rect(cx + fx + 6, cy + 3, 3, 2, P.cheek);
    if (pose.mouth === 'open') { w.rect(cx + fx - 2, cy + 5, 6, 3, BLACK); w.rect(cx + fx - 1, cy + 5, 2, 1, P.tooth); w.rect(cx + fx + 2, cy + 5, 2, 1, P.tooth); }
    else { w.rect(cx + fx - 2, cy + 5, 5, 1, BLACK); w.rect(cx + fx - 2, cy + 4, 1, 1, P.tooth); w.rect(cx + fx + 2, cy + 4, 1, 1, P.tooth); }
  } else {
    w.rect(cx - 3, cy - ry + 1, 7, 2, P.skinShade); w.rect(cx - 2, cy - ry + 4, 5, 1, P.skinShade);
  }
  w.outline(); g.blit(w);
}
function body(g, cx, by, pose) {
  const w = new Grid(FRAME, FRAME);
  w.ellipse(cx, by, 7, 6, P.clothShade); w.ellipse(cx - 1, by - 1, 6, 5, P.cloth);
  w.rect(cx - 6, by + 1, 13, 2, P.belt); w.rect(cx - 1, by + 1, 3, 2, '#fff1a8');
  w.outline(); g.blit(w);
}

function drawGoblinRaw(kind, index, view, opts = {}) {
  const pose = { ...POSES[kind][index], view, face: opts.face };
  const g = new Grid(FRAME, FRAME);
  const lean = pose.lean ?? 0, oy = pose.oy, cx = BASE_X + lean * .5 | 0;
  const hx = BASE_X + lean, ground = 47;
  const legs = pose.legs ?? [0, 0];
  const headCy = 16 + oy + (pose.headRy && pose.headRy < 10 ? 10 - pose.headRy : 0);
  if (pose.down) { // collapsed: flat on the ground with the club beside it
    g.blit(club(g, pose.club));
    body(g, cx + 3, 41, pose); head(g, hx, 36, { ...pose, headRy: 8 });
    return g;
  }
  leg(g, BASE_X - 3 + legs[0], 38 + Math.max(0, oy) * 0 + (oy > 2 ? oy - 3 : 0), 0);
  limb(g, hx - 6, 29 + oy, hx - 9, 33 + oy, 3, P.skin, P.skinShade);
  body(g, BASE_X + (lean >> 1), 33 + oy, pose);
  leg(g, BASE_X + 4 + legs[1] + (pose.stride ?? 0), 38 + (oy > 2 ? oy - 3 : 0), 1);
  g.blit(club(g, pose.club));
  limb(g, hx + 5, 30 + oy, pose.club[0], pose.club[1], 4, P.skin, P.skinShade);
  head(g, hx, headCy, pose);
  if (pose.flash) { /* kept for the hit flash row: the engine tints this frame white */ }
  return g;
}

// Feet sit on the last frame row (the game anchors sprites at the bottom centre); the dodge hop stays airborne.
// opts.face === false switches the procedural eyes/mouth/cheeks off (external art supplies the face).
export function drawGoblin(kind, index, view = 'side', opts = {}) {
  const g = drawGoblinRaw(kind, index, view, opts);
  if (kind === 'dodge' && index === 1) return g;
  let bottom = -1;
  for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) if (g.get(x, y)) bottom = y;
  const out = new Grid(FRAME, FRAME); out.blit(g, 0, FRAME - 1 - bottom); return out;
}

// Full sheet in the game's combat layout: 8 columns, 4 directions x 6 motions, 48px frames.
export function bakeGoblinSheet(manifest, opts = {}) {
  const { directions, motions, columns } = manifest, kinds = Object.keys(motions);
  const sheet = new Grid(columns * FRAME, directions.length * kinds.length * FRAME);
  for (const [di, dir] of directions.entries()) for (const [ki, kind] of kinds.entries()) {
    const key = kind === 'hit' ? 'hit' : kind, count = motions[kind].length;
    for (let f = 0; f < count; f++) {
      let fr;
      if (dir === 'east') fr = drawGoblin(key, f, 'side', opts);
      else if (dir === 'west') fr = drawGoblin(key, f, 'side', opts).mirror();
      else fr = drawGoblin(key, f, dir === 'north' ? 'back' : 'front', opts);
      sheet.blit(fr, f * FRAME, (di * kinds.length + ki) * FRAME);
    }
  }
  return sheet;
}
