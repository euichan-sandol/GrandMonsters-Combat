// Meadow art, drawn in code (no image files). The map is painted once at HALF world resolution
// (480x270 = the legacy terrain coordinates, 1 canvas px per terrain px) with integer-pixel shapes and a
// fixed pseudo-random sequence, then shown 2x with nearest filtering. Collision data comes from
// shared/field-terrain.mjs, so trees, water and the bridge are painted exactly where they block or allow walking.
import { FIELD } from "../../shared/field.mjs";
import fieldTiles from "./field-tiles.json";
import { externalMonster, monsterTextureKey } from "./art-slots.mjs";
import {
  W, H, MAIN_ROAD, WEST_BRANCH, EAST_BRANCH, waterCenter, waterHalf, CLIFF, BRIDGE, TREES, TREE_RX, TREE_RY, DECOR, hash,
} from "../../shared/field-terrain.mjs";

export const FIELD_MAP_TEXTURE = "field-map";
export const FIELD_MARGIN_TEXTURE = "field-top-margin";
export const FIELD_TOP_MARGIN = 80; // world px of camera-only space above the meadow (y = -80..0)
export const FIELD_MOB_TEXTURE = "field-acorn";
export const FIELD_DROP_TEXTURE = "field-shard";
export const FIELD_MOB_IDLE = "field-acorn-idle";
export const MOB_FRAME = 24;
export const DROP_SIZE = 12;

// Same warm dot palette as the village. Ground tones (grass, path) are one step lower in saturation and
// brightness (GM-09) so black character outlines, sparks and pure-white flashes stay readable on top.
// The free Puny World tileset (CC0, Shade) recolours the meadow: pack grass tiles under everything and the pack's
// dirt/water colours for the road and river. Without the image the original palette below is used.
let TILES = null;
let VT = null; // the Gemini hunting-ground atlas image (ground tiles at 16px, props at 32px scale); null = previous art
export function useFieldAtlas(img) { VT = img ?? null; }
const PUNY_COLORS = {
  grass: "#85a643", grassDark: "#7a9a3c", grassLight: "#9da747", tuft: "#5f8030",
  path: "#c4b253", pathLight: "#d3c366", pathDark: "#a99840", pathEdge: "#8c7d38",
  water: "#04a0b4", waterDark: "#0a8aa0", waterLight: "#2bc4c4",
};
export function useFieldTiles(img) { // call before painting; null restores the code palette
  TILES = img ?? null;
  if (img) Object.assign(C, PUNY_COLORS); else Object.assign(C, CODE_COLORS);
}
const C = {
  outline: "#3b2514",
  grass: "#58804a", grassDark: "#4a6c3e", grassLight: "#678f54", tuft: "#375e31",
  path: "#a88f62", pathLight: "#b9a177", pathDark: "#8d7648", pathEdge: "#755f3b",
  water: "#2f9aa0", waterDark: "#237a82", waterLight: "#5cc4c4", foam: "#bfe9e4",
  cliff: "#8a6a42", cliffDark: "#6a4f30", cliffLight: "#a98557",
  bridge: "#9a6a3a", bridgeDark: "#6e4824", bridgeLight: "#b88650", wood: "#7a4e2d", woodDark: "#55341b",
  trunk: "#5a3a1e", trunkLight: "#7a4e2d", leafOutline: "#24401f", leaf: "#2f6f34", leaf2: "#3f8a3f", leaf3: "#58a64a",
  stone: "#b8b2a3", stoneLight: "#d2ccbc", stoneDark: "#7d786b",
  plaster: "#e6d3a8", cap: "#b5442f", capLight: "#d1593f",
  flowers: ["#f2e268", "#f08fb0", "#ffffff", "#e8643c", "#9ab8f0"], gold: "#e0b13a", goldLight: "#f4d35e",
  nut: "#c89b55", nutLight: "#e0b878", nutDark: "#a97c3f", hat: "#7a4e2d", hatLight: "#9a6a3a", hatDark: "#55341b",
  sprout: "#58a64a", sproutDark: "#3f8a3c", cheek: "#e8907a", eye: "#2a1a0e",
};

const px = (g, x, y, w, h, color) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

const CODE_COLORS = { ...C };

// Filled ellipse from integer rows.
function ell(g, cx, cy, rx, ry, color) {
  g.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry || 1)) ** 2)) + 0.5);
    g.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
  }
}

// Thick polyline made of integer squares.
function thick(g, pts, width, color) {
  const half = width >> 1;
  g.fillStyle = color;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) {
      g.fillRect(Math.round(x0 + ((x1 - x0) * k) / n) - half, Math.round(y0 + ((y1 - y0) * k) / n) - half, width, width);
    }
  }
}

// y0..y1: the logical rows to paint (the whole map by default; the camera margin uses -40..0).
function paintGrass(g, y0 = 0, y1 = H) {
  px(g, 0, y0, W, y1 - y0, C.grass);
  if (VT) { // Gemini grass tiles (16px copies), mostly plain with two flower variants (the dark tall-grass tile showed as visible squares)
    g.save(); g.beginPath(); g.rect(0, y0, W, y1 - y0); g.clip();
    const f = fieldTiles.frames, pick = (h) => h < 0.84 ? f.grass_16 : h < 0.92 ? f.grass_yellow_16 : f.grass_white_16;
    for (let ty = Math.floor(y0 / 16) * 16; ty < y1; ty += 16) for (let tx = 0; tx < W; tx += 16) {
      const r = pick(hash(tx, ty, 9)); g.drawImage(VT, r[0], r[1], r[2], r[3], tx, ty, 16, 16);
    }
    g.restore();
    return;
  }
  if (TILES) { // pack grass tiles (3x3 variants at the top-left of the sheet), clipped to the rows being painted
    g.save(); g.beginPath(); g.rect(0, y0, W, y1 - y0); g.clip();
    for (let ty = Math.floor(y0 / 16) * 16; ty < y1; ty += 16) for (let tx = 0; tx < W; tx += 16) {
      const v = Math.floor(hash(tx, ty, 9) * 9);
      g.drawImage(TILES, (v % 3) * 16, Math.floor(v / 3) * 16, 16, 16, tx, ty, 16, 16);
    }
    g.restore();
    return;
  }
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < W; x++) {
      const h = hash(x, y, 1);
      if (h < 0.06) px(g, x, y, 1, 1, C.grassDark);
      else if (h > 0.95) px(g, x, y, 1, 1, C.grassLight);
      else if (h > 0.5 && h < 0.5035) { // a small tuft
        px(g, x, y, 1, 2, C.tuft);
        px(g, x + 1, y + 1, 1, 1, C.tuft);
      }
    }
  }
}

function paintRoads(g, roads = [[MAIN_ROAD, 11], [WEST_BRANCH, 9], [EAST_BRANCH, 9]]) {
  for (const [pts, w] of roads) thick(g, pts, w + 2, C.pathEdge);
  for (const [pts, w] of roads) thick(g, pts, w, C.path);
  for (const [pts, w] of roads) thick(g, pts, Math.max(3, w - 6), C.pathLight);
  for (const [pts, w] of roads) { // pebbles and ruts
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let k = 0; k <= n; k++) {
        const x = Math.round(x0 + ((x1 - x0) * k) / n);
        const y = Math.round(y0 + ((y1 - y0) * k) / n);
        const h = hash(x, y, 3);
        if (h < 0.18) px(g, x + Math.round((hash(x, y, 4) - 0.5) * (w - 2)), y + Math.round((hash(x, y, 5) - 0.5) * (w - 2)), 1, 1, h < 0.09 ? C.pathDark : C.pathLight);
      }
    }
  }
}

const inBridge = (y) => y >= BRIDGE.top && y <= BRIDGE.bottom;

function paintRiver(g, y0 = 0, y1 = H) {
  for (let y = y0; y < y1; y++) {
    if (inBridge(y)) continue; // the bridge covers the crossing
    const cx = waterCenter(y);
    const hw = waterHalf(y);
    for (let x = Math.floor(cx - hw - CLIFF) - 1; x <= Math.ceil(cx + hw + CLIFF) + 1; x++) {
      if (x < 0 || x >= W) continue;
      const d = Math.abs(x - cx) - hw; // < 0 water, < CLIFF cliff (both block)
      if (d >= CLIFF) continue;
      const h = hash(x, y, 6);
      if (d < 0) {
        let c = C.water;
        if (d > -1.5) c = h < 0.6 ? C.foam : C.waterLight;
        else if (h < 0.05) c = C.waterLight;
        else if (h < 0.12) c = C.waterDark;
        px(g, x, y, 1, 1, c);
        if (d <= -1.5 && h < 0.05 && x + 1 < W) px(g, x + 1, y, 1, 1, C.waterLight); // 2px ripple
      } else {
        const edge = d < 1 ? C.cliffDark : d > CLIFF - 1.2 ? C.cliffLight : C.cliff;
        px(g, x, y, 1, 1, h < 0.12 ? C.cliffDark : edge);
      }
    }
  }
}

function paintBridge(g) {
  for (let y = BRIDGE.top; y <= BRIDGE.bottom; y++) {
    const cx = waterCenter(y);
    const reach = waterHalf(y) + CLIFF + 2;
    const x0 = Math.floor(cx - reach);
    const x1 = Math.ceil(cx + reach);
    const rail = y <= BRIDGE.top + 1 || y >= BRIDGE.bottom - 1;
    for (let x = x0; x <= x1; x++) {
      if (rail) {
        const post = ((x - x0) % 12 === 0 || x === x1) && (y === BRIDGE.top || y === BRIDGE.bottom);
        px(g, x, y, 1, 1, post ? C.woodDark : y === BRIDGE.top + 1 || y === BRIDGE.bottom - 1 ? C.wood : C.bridgeDark);
      } else {
        const row = (y - BRIDGE.top) >> 1;
        const seam = (x - x0 + row * 5) % 9 === 0; // plank ends
        px(g, x, y, 1, 1, seam || (y - BRIDGE.top) % 2 === 0 ? C.bridgeDark : row % 2 ? C.bridge : C.bridgeLight);
      }
    }
  }
}

function paintDecor(g) {
  for (const [kind, x, y] of DECOR) {
    if (VT && (kind === "bush" || kind === "rock")) continue; // drawn as atlas sprites instead (drawFieldProps)
    if (kind === "bush") {
      ell(g, x, y - 3, 5, 4, C.leafOutline);
      ell(g, x, y - 3, 4, 3, C.leaf2);
      ell(g, x - 1, y - 4, 2, 1, C.leaf3);
      px(g, x + 2, y - 2, 1, 1, C.leaf);
    } else if (kind === "flower") {
      const col = C.flowers[Math.floor(hash(x, y, 7) * C.flowers.length)];
      px(g, x, y - 3, 1, 4, C.sproutDark);
      px(g, x - 1, y - 4, 3, 1, col);
      px(g, x, y - 5, 1, 3, col);
      px(g, x, y - 4, 1, 1, C.gold);
    } else if (kind === "rock") {
      ell(g, x, y - 2, 4, 3, C.outline);
      ell(g, x, y - 2, 3, 2, C.stone);
      px(g, x - 2, y - 3, 2, 1, C.stoneLight);
      px(g, x + 1, y - 1, 2, 1, C.stoneDark);
    } else if (kind === "mushroom") {
      px(g, x - 1, y - 3, 2, 3, C.plaster);
      ell(g, x, y - 5, 3, 2, C.outline);
      ell(g, x, y - 5, 2, 1, C.cap);
      px(g, x - 1, y - 6, 1, 1, "#ffffff");
      px(g, x + 1, y - 5, 1, 1, C.capLight);
    }
  }
}

function paintTree(g, [x, y, scale, flip]) {
  const r = Math.max(8, Math.round(scale * 40)); // canopy radius
  ell(g, x, y, TREE_RX, TREE_RY, "rgba(30,50,20,0.28)"); // shadow = the collision ellipse
  px(g, x - 2, y - 8, 5, 9, C.outline);
  px(g, x - 1, y - 8, 3, 8, C.trunk);
  px(g, x - 1, y - 8, 1, 8, C.trunkLight);
  const cy = y - 8 - Math.round(r * 0.7);
  const s = flip ? -1 : 1;
  ell(g, x, cy, r + 1, r, C.leafOutline);
  ell(g, x, cy, r, r - 1, C.leaf);
  ell(g, x - s * 2, cy - 2, r - 3, r - 4, C.leaf2);
  ell(g, x - s * 4, cy - 4, Math.max(2, r - 7), Math.max(2, r - 8), C.leaf3);
  for (let i = 0; i < 6; i++) { // leaf specks
    const dx = Math.round((hash(x, y, 10 + i) - 0.5) * r * 1.4);
    const dy = Math.round((hash(x, y, 20 + i) - 0.5) * r * 1.2);
    px(g, x + dx, cy + dy, 2, 1, i % 2 ? C.leaf : C.leaf3);
  }
}

// Paints the whole meadow into `canvas` (480x270). Exported so it can be tested without Phaser.
export function paintField(canvas) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  paintGrass(g);
  paintRoads(g);
  paintRiver(g);
  paintBridge(g);
  paintDecor(g);
  for (const t of [...TREES].sort((a, b) => a[1] - b[1])) paintTree(g, t); // far trees first
  return canvas;
}

// Draws the meadow once and shows it at 2x (960x540) behind everything.
export function drawField(scene) {
  if (!scene.textures.exists(FIELD_MAP_TEXTURE)) {
    useFieldTiles(scene.textures.exists("punyworld") ? scene.textures.get("punyworld").getSourceImage() : null);
    useFieldAtlas(scene.textures.exists("fieldTiles") ? scene.textures.get("fieldTiles").getSourceImage() : null);
    const canvas = paintField(document.createElement("canvas"));
    const tex = scene.textures.addCanvas(FIELD_MAP_TEXTURE, canvas);
    tex?.setFilter?.(1); // NEAREST
  }
  return scene.add.image(0, 0, FIELD_MAP_TEXTURE).setOrigin(0, 0).setDisplaySize(FIELD.width, FIELD.height).setDepth(-1000);
}

// Camera-only margin above the meadow entrance so a character standing there is not cut off at the top.
// It paints the meadow's own rows -40..-1 (80 world px at 2x) with the same painters as the map, shifted so
// logical y=-40 is canvas row 0: grass and river simply continue, the main road is extended up and to the right
// (365,0) -> (378,-40) in the same three layers, and every tree is drawn upright at its real position so only
// canopies that reach above y=0 show here. No collision, no exit: it is picture only.
export const MARGIN_ROWS = FIELD_TOP_MARGIN / 2; // 40 logical rows
const MARGIN_ROAD = [[...MAIN_ROAD.slice(-2), [378, -MARGIN_ROWS]], 11];

export function paintFieldMargin(canvas) {
  canvas.width = W;
  canvas.height = MARGIN_ROWS;
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.translate(0, MARGIN_ROWS); // logical y -40..-1 -> canvas y 0..39 (anything at y >= 0 falls off the canvas)
  paintGrass(g, -MARGIN_ROWS, 0);
  paintRoads(g, [MARGIN_ROAD]);
  paintRiver(g, -MARGIN_ROWS, 0);
  paintDecor(g);
  for (const t of [...TREES].sort((p, q) => p[1] - q[1])) paintTree(g, t);
  return canvas;
}

export function drawFieldMargin(scene) {
  if (!scene.textures.exists(FIELD_MARGIN_TEXTURE)) {
    useFieldTiles(scene.textures.exists("punyworld") ? scene.textures.get("punyworld").getSourceImage() : null);
    const canvas = paintFieldMargin(document.createElement("canvas"));
    scene.textures.addCanvas(FIELD_MARGIN_TEXTURE, canvas)?.setFilter?.(1); // NEAREST
  }
  return scene.add.image(0, -FIELD_TOP_MARGIN, FIELD_MARGIN_TEXTURE).setOrigin(0, 0)
    .setDisplaySize(FIELD.width, FIELD_TOP_MARGIN).setDepth(-1001);
}

// ---------- acorn monster (24x24, 2 frames) and shard drop (12x12) ----------

// breathe = 0 or 1: the cap and sprout rise 1px, the body stays planted.
export function paintAcorn(g, ox, breathe) {
  const b = breathe;
  px(g, ox + 7, 21, 4, 3, C.outline); // short feet
  px(g, ox + 13, 21, 4, 3, C.outline);
  px(g, ox + 8, 21, 2, 2, C.hatDark);
  px(g, ox + 14, 21, 2, 2, C.hatDark);

  ell(g, ox + 12, 15, 8, 7, C.outline); // body
  ell(g, ox + 12, 15, 7, 6, C.nut);
  ell(g, ox + 14, 17, 5, 3, C.nutDark);
  ell(g, ox + 9, 13, 2, 2, C.nutLight);

  ell(g, ox + 12, 9 - b, 10, 5, C.outline); // cap
  ell(g, ox + 12, 9 - b, 9, 4, C.hat);
  px(g, ox + 4, 10 - b, 17, 1, C.hatDark); // rim
  for (const [dx, dy] of [[7, 7], [11, 6], [15, 7], [9, 9], [13, 9], [18, 9]]) px(g, ox + dx, dy - b, 1, 1, C.hatLight);

  px(g, ox + 11, 2 - b, 2, 4, C.sproutDark); // sprout
  px(g, ox + 12, 2 - b, 1, 4, C.sprout);
  px(g, ox + 8, 2 - b, 3, 2, C.sprout);
  px(g, ox + 13, 1 - b, 3, 2, C.sprout);
  px(g, ox + 8, 3 - b, 1, 1, C.sproutDark);

  px(g, ox + 8, 13, 2, 3, C.eye); // face
  px(g, ox + 15, 13, 2, 3, C.eye);
  px(g, ox + 8, 13, 1, 1, "#ffffff");
  px(g, ox + 15, 13, 1, 1, "#ffffff");
  px(g, ox + 6, 17, 2, 1, C.cheek);
  px(g, ox + 17, 17, 2, 1, C.cheek);
  px(g, ox + 11, 18, 3, 1, C.eye);
}

// A glowing acorn chip.
export function paintShard(g) {
  ell(g, 6, 6, 5, 5, "rgba(244,211,94,0.22)");
  ell(g, 6, 6, 4, 4, "rgba(244,211,94,0.30)");
  ell(g, 6, 7, 3, 3, C.pathEdge);
  ell(g, 6, 7, 2, 2, C.gold);
  px(g, 3, 3, 7, 2, C.pathEdge); // little cap
  px(g, 4, 3, 5, 1, C.hat);
  px(g, 5, 6, 1, 2, C.goldLight);
  px(g, 8, 8, 1, 1, "#a97c3f");
  px(g, 9, 1, 1, 3, "#fff6c8"); // sparkle
  px(g, 8, 2, 3, 1, "#fff6c8");
  px(g, 2, 8, 1, 1, "#fff6c8");
}

// Which acorn art to draw: the external 48px sheet when its slot is active and loaded, else the built-in 24px
// canvas shown at 2x. Both end up 48px on screen with feet on the same point.
export function fieldMobArt(scene) {
  const key = monsterTextureKey("acorn");
  if (externalMonster("acorn") && scene.textures.exists(key)) {
    return { texture: key, anim: null, scale: 1, spec: externalMonster("acorn") }; // frames chosen per tick (mob-frames.mjs)
  }
  return { texture: FIELD_MOB_TEXTURE, anim: FIELD_MOB_IDLE, scale: 2 };
}

// Builds the acorn sheet (frames 0,1), the shard texture and the 2fps idle animation, once.
export function buildFieldTextures(scene) {
  if (!scene.textures.exists(FIELD_MOB_TEXTURE)) {
    const canvas = document.createElement("canvas");
    canvas.width = MOB_FRAME * 2;
    canvas.height = MOB_FRAME;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    paintAcorn(g, 0, 0);
    paintAcorn(g, MOB_FRAME, 1);
    const tex = scene.textures.addCanvas(FIELD_MOB_TEXTURE, canvas);
    tex.add(0, 0, 0, 0, MOB_FRAME, MOB_FRAME);
    tex.add(1, 0, MOB_FRAME, 0, MOB_FRAME, MOB_FRAME);
    tex.setFilter?.(1); // NEAREST
  }
  if (!scene.textures.exists(FIELD_DROP_TEXTURE)) {
    const canvas = document.createElement("canvas");
    canvas.width = DROP_SIZE;
    canvas.height = DROP_SIZE;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    paintShard(g);
    scene.textures.addCanvas(FIELD_DROP_TEXTURE, canvas)?.setFilter?.(1);
  }
  if (!scene.anims.exists(FIELD_MOB_IDLE)) {
    scene.anims.create({
      key: FIELD_MOB_IDLE,
      frames: [0, 1].map((frame) => ({ key: FIELD_MOB_TEXTURE, frame })),
      frameRate: 2,
      repeat: -1,
    });
  }
}

// Decor sprites from the hunting-ground atlas, 1:1 with the characters (world px = 2x the logical terrain coordinates): stumps, rocks,
// bushes, acorn piles, a small ruin and a campfire. Positions are picked deterministically from hashed candidates that keep clear of
// roads, the river, trees and each other, so every run draws the same meadow. Pure decoration, no collision.
const segDist = (px, py, [x0, y0], [x1, y1]) => {
  const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
};
const roadDist = (x, y) => Math.min(...[MAIN_ROAD, WEST_BRANCH, EAST_BRANCH].flatMap((pts) => pts.slice(1).map((p, i) => segDist(x, y, pts[i], p))));
export function fieldPropPlan() {
  const want = [["campfire", 1], ["pillar", 1], ["pillar_broken", 1], ["ruin_block", 1], ["stump", 4], ["rock_big", 3], ["rocks", 4], ["bush", 6], ["acorns", 5]];
  const out = []; let seed = 100;
  for (const [name, count] of want) {
    for (let n = 0; n < count; n++) for (let tries = 0; tries < 200; tries++, seed++) {
      const x = 20 + Math.floor(hash(seed, 1, 31) * (W - 40)), y = 34 + Math.floor(hash(seed, 2, 31) * (H - 50));
      if (roadDist(x, y) < 14 || Math.abs(x - waterCenter(y)) < waterHalf(y) + 20) continue;
      if (TREES.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 16) || out.some(([, ox, oy]) => Math.hypot(ox - x, oy - y) < 20)) continue;
      out.push([name, x, y]); break;
    }
  }
  return out;
}
export function drawFieldProps(scene) {
  const tex = scene.textures.exists("fieldTiles") ? scene.textures.get("fieldTiles") : null;
  if (!tex) return [];
  for (const [name, f] of Object.entries(fieldTiles.frames)) if (!tex.has(name)) tex.add(name, 0, f[0], f[1], f[2], f[3]);
  return fieldPropPlan().map(([name, x, y]) => scene.add.image(x * 2, y * 2, "fieldTiles", name).setOrigin(0.5, 1).setDepth(y * 2));
}
