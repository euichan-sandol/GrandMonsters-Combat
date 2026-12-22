// The human is built from separate parts (art-src/human-parts, art-src/human-styles) and drawn at runtime into a sheet that has the same layout as the combat
// sheets: 8 columns x 24 rows of 64px cells = 4 directions (east, west, north, south) x 6 motions (idle, walk, attack, hit, dodge, down) x up to 4 frames.
// A look (hair + outfit + helmet) gets its own cached texture, so equipping a helmet or changing job only swaps the texture.
import partsMeta from "./human-parts.json" with { type: "json" };
import stylesMeta from "./human-styles.json" with { type: "json" };

export const HUMAN_PARTS_KEY = "humanParts", HUMAN_STYLES_KEY = "humanStyles";
const CELL = 64, COLS = 8;
export const DIRS8 = ["east", "west", "north", "south", "southeast", "southwest", "northeast", "northwest"]; // the first four are the combat sheet layout
const DIRS = DIRS8;
const MOTIONS = { idle: 2, walk: 4, attack: 3, hit: 2, dodge: 3, down: 2 };
const KINDS = Object.keys(MOTIONS);
import { HAIRS, STYLES } from "../../shared/look.mjs";
export { HAIRS };
const OUTFIT_OF_JOB = { warrior: "sword", mage: "staff", archer: "bow" };

export function hashString(s) { let h = 2166136261; for (const c of String(s ?? "")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// look of a player: hair from the id (stable), outfit from the job, helmet from the equipment
// hair / style are the choices stored at character creation; without them the look falls back to the id and the job.
export function lookFor({ id, job, helm, hair, style }) {
  return { hair: HAIRS.includes(hair) ? hair : HAIRS[hashString(id) % HAIRS.length], outfit: STYLES.includes(style) ? style : OUTFIT_OF_JOB[job] ?? "sword", helm: !!helm };
}
export const lookKey = (look) => `human-modular-${look.hair}-${look.outfit}-${look.helm ? "helm" : "bare"}`;

const VIEW_OF = { east: ["side", false], west: ["side", true], north: ["back", false], south: ["front", false], southeast: ["fdiag", false], southwest: ["fdiag", true], northeast: ["bdiag", false], northwest: ["bdiag", true] };
const FWD = { east: [1, 0], west: [1, 0], north: [0, -1], south: [0, 1], southeast: [0.75, 0.75], southwest: [0.75, 0.75], northeast: [0.75, -0.75], northwest: [0.75, -0.75] }; // forward in view space (west is the mirrored east view)

// Pose offsets in view space for frame `i` of motion `kind`: whole figure (dx, dy), `lift` of everything but the legs (breathing, walk bounce),
// legs / arms / weapon / head offsets, a tilt or lying angle around the feet, and the slash effect of a strike frame.
export function poseOf(kind, i, dir) {
  const f = FWD[dir]; const p = { dx: 0, dy: 0, lift: 0, legA: [0, 0], legB: [0, 0], armA: [0, 0], armB: [0, 0], weapon: [0, 0], head: [0, 0], lie: 0, tilt: 0, slash: 0, fwd: f };
  const move = (k) => { p.dx += Math.round(f[0] * k); p.dy += Math.round(f[1] * k); };
  if (kind === "idle") p.lift = i ? -1 : 0;                       // slow 1px breathing
  else if (kind === "walk") {
    const side = dir === "east" || dir === "west", sw = [1, 0, -1, 0][i];
    if (side) { p.legA = [2 * sw, 0]; p.legB = [-2 * sw, 0]; p.armA = [-2 * sw, 0]; p.armB = [2 * sw, 0]; }          // legs and arms swing in opposite directions
    else { p.legA = [0, i === 0 ? -1 : 0]; p.legB = [0, i === 2 ? -1 : 0]; p.armA = [0, i === 0 ? 1 : i === 2 ? -1 : 0]; p.armB = [0, i === 0 ? -1 : i === 2 ? 1 : 0]; }
    p.lift = i % 2 ? -1 : 0;                                       // 1px bounce
  } else if (kind === "attack") {                                  // wind-up, strike (weapon swing + slash), recovery
    move([-1, 2, 1][i]); p.armB = [[0, -1], [Math.round(f[0] * 2), Math.round(f[1] * 2)], [0, 0]][i];
    p.weapon = [[0, -2], [Math.round(f[0] * 4), Math.round(f[1] * 4)], [Math.round(f[0] * 1), Math.round(f[1] * 1)]][i]; p.slash = [0, 2, 1][i];
  } else if (kind === "hit") move(-[2, 1][i]);
  else if (kind === "dodge") { move(-[2, 4, 2][i]); p.lift = [0, -1, 0][i]; p.tilt = Math.sign(f[0]) * [6, 11, 6][i]; }   // lean into the direction, afterimages and dust come from the motion system
  else if (kind === "down") p.lie = [70, 90][i];
  return p;
}

const crop = (ctx, img, fr, x, y) => ctx.drawImage(img, fr[0], fr[1], fr[2], fr[3], x, y, fr[2], fr[3]);
function drawFigure(ctx, parts, styles, view, look, pose) {
  const lay = partsMeta.layout[view], dx = pose.dx, dy = pose.dy, lift = pose.lift;
  const frame = (n) => stylesMeta.atlasFrames[n];
  for (const m of stylesMeta.markers[view]) {
    if (m === "HAIR") {
      const [n, x, y] = look.helm ? stylesMeta.helm[view] : stylesMeta.hair[look.hair][view]; if (look.helm || look.hair) crop(ctx, styles, frame(n), x + dx + pose.head[0], y + dy + pose.head[1] + lift);
    } else if (m === "OUTFIT") { const [n, x, y] = stylesMeta.outfit[look.outfit][view]; crop(ctx, styles, frame(n), x + dx, y + dy + lift); }
    else if (m === "WEAPON") { const [n, x, y] = stylesMeta.weapon[look.outfit][view]; crop(ctx, styles, frame(n), x + dx + pose.weapon[0] + pose.armB[0], y + dy + pose.weapon[1] + pose.armB[1] + lift); }
    else {
      const p = lay.pos[m], leg = m === "legA" || m === "legB";
      const off = m === "legA" ? pose.legA : m === "legB" ? pose.legB : m === "head" ? pose.head : m === "armA" ? pose.armA : m === "armB" ? pose.armB : [0, 0];
      crop(ctx, parts, partsMeta.frames[`${view}_${m}`], p[0] + dx + off[0], p[1] + dy + off[1] + (leg ? 0 : lift));
    }
  }
  if (pose.slash) { // a short white crescent in front of the figure on the strike frame
    const torso = lay.pos.torso, th = partsMeta.parts[`${view}_torso`][1], cx = 32 + dx, cy = torso[1] + th / 2 + dy, f = pose.fwd, base = Math.atan2(f[1], f[0]);
    for (let a = -0.9; a <= 0.9; a += 0.12) for (const r of pose.slash > 1 ? [12, 13] : [13]) {
      ctx.fillStyle = pose.slash > 1 ? (Math.abs(a) > 0.6 ? "#f4d35e" : "#ffffff") : "#d8d8d8";
      ctx.fillRect(Math.round(cx + Math.cos(base + a) * r), Math.round(cy + Math.sin(base + a) * r), 1, 1);
    }
  }
}

// Builds (or returns) the sheet texture for a look. parts / styles are the loaded atlas images (scene.textures.get(KEY).getSourceImage()).
export function ensureHumanSheet(scene, look) {
  const key = lookKey(look);
  if (scene.textures.exists(key)) return key;
  const parts = scene.textures.get(HUMAN_PARTS_KEY)?.getSourceImage?.(), styles = scene.textures.get(HUMAN_STYLES_KEY)?.getSourceImage?.();
  if (!parts || !styles) return null;
  const tex = scene.textures.createCanvas(key, COLS * CELL, DIRS.length * KINDS.length * CELL), ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false; const tmp = document.createElement("canvas"); tmp.width = tmp.height = CELL; const tc = tmp.getContext("2d"); tc.imageSmoothingEnabled = false;
  DIRS.forEach((dir, di) => KINDS.forEach((kind, ki) => {
    for (let i = 0; i < MOTIONS[kind]; i++) {
      const [view, flip] = VIEW_OF[dir]; const pose = poseOf(kind, i, dir);
      tc.clearRect(0, 0, CELL, CELL); tc.save();
      if (pose.lie || pose.tilt) { tc.translate(CELL / 2, CELL - 1); tc.rotate(((pose.lie || pose.tilt) * Math.PI) / 180); tc.translate(-CELL / 2, -(CELL - 1)); }
      drawFigure(tc, parts, styles, view, look, pose); tc.restore();
      const x = i * CELL, y = (di * KINDS.length + ki) * CELL;
      ctx.save(); if (flip) { ctx.translate(x + CELL, y); ctx.scale(-1, 1); ctx.drawImage(tmp, 0, 0); } else ctx.drawImage(tmp, x, y); ctx.restore();
    }
  }));
  tex.refresh();
  for (let r = 0; r < DIRS.length * KINDS.length; r++) for (let c = 0; c < COLS; c++) tex.add(r * COLS + c, 0, c * CELL, r * CELL, CELL, CELL);
  return key;
}

// ---- eight facings from the movement ----
// The server tracks four facings; the diagonal ones are derived from how the figure actually moves on screen.
const CARDINALS_OF = { southeast: ["south", "east"], southwest: ["south", "west"], northeast: ["north", "east"], northwest: ["north", "west"] };
export function dir8Of(mv, cardinal, prev, moving) {
  const ax = Math.abs(mv.x), ay = Math.abs(mv.y);
  if (moving && Math.max(ax, ay) > 0.15 && Math.min(ax, ay) / Math.max(ax, ay) > 0.45) return (mv.y > 0 ? "south" : "north") + (mv.x > 0 ? "east" : "west");
  if (!moving && prev && CARDINALS_OF[prev]?.includes(cardinal)) return prev;    // stopped after a diagonal walk: keep the diagonal while the facing agrees
  return cardinal;
}
// frame index of a figure facing `dir8` for combat frame `cf` ({action, offset}), valid for the sheet built by ensureHumanSheet
export function frameIndexFor(dir8, cf) { return (DIRS8.indexOf(dir8) * KINDS.length + KINDS.indexOf(cf.action)) * COLS + cf.offset; }

// Draws the standing figure (facing the viewer) of a look into a 64x64 canvas, for the character creation screen. parts / styles are loaded atlas images.
export function drawLookPreview(canvas, look, parts, styles) {
  canvas.width = canvas.height = CELL; const ctx = canvas.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, CELL, CELL);
  drawFigure(ctx, parts, styles, "front", { hair: look.hair, outfit: look.style ?? look.outfit, helm: false }, poseOf("idle", 0, "south"));
}
