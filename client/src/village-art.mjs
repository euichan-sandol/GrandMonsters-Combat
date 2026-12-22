// Village map, drawn from code (no image files, no external services).
// Painted once at HALF world resolution (640x360) with integer-pixel shapes, then shown
// 2x scaled with nearest filtering. Fixed seed => identical map every run.
// Geometry comes from shared/village.mjs so art and collision always agree.
import { WORLD, HALL, PLOTS, PLAZA, WELL, BELL, RIVER, BRIDGE } from "../../shared/village.mjs";
import villageTiles from "./village-tiles.json";

const S = 2; // world px per painted pixel
const KEY = "village-map";

const C = {
  outline: "#3b2514",
  grass: "#58804a", grassDark: "#4a6c3e", grassLight: "#678f54", tuft: "#375e31",
  path: "#c89b55", pathLight: "#d9b274", pathDark: "#a97c3f", pathEdge: "#8f6a35",
  stone: "#b8b2a3", stone2: "#a9a394", stoneLight: "#d2ccbc", stoneDark: "#7d786b",
  roof: "#b5442f", roofLight: "#d1593f", roofDark: "#8c3022",
  plaster: "#e6d3a8", plasterDark: "#cdb98b",
  wood: "#7a4e2d", woodLight: "#9a6a3a", woodDark: "#55341b", door: "#5c3a1e",
  glass: "#7fb2d8", glassLight: "#cfe8f5", shutter: "#3b6e6a",
  water: "#2f9aa0", waterDark: "#237a82", waterLight: "#5cc4c4", foam: "#bfe9e4",
  bridge: "#9a6a3a", bridgeDark: "#6e4824", bridgeLight: "#b88650",
  trunk: "#5a3a1e", leaf: "#2f6f34", leaf2: "#3f8a3f", leaf3: "#58a64a",
  dirt: "#b28a55", dirtDark: "#96713f", fence: "#a0703a", fenceTop: "#c18c4c", fenceDark: "#6b4423",
  gold: "#e0b13a", goldLight: "#f4d35e", lantern: "#f6dc78",
  flowers: ["#f2e268", "#f08fb0", "#ffffff", "#e8643c", "#9ab8f0"],
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Paints the whole map into `canvas` (sized WORLD/2). Exported so it can be tested without Phaser.
// `tiles` (optional) is the free Puny World tileset (CC0, Shade) as an image or canvas. With it the grass, roads, river, houses,
// well and trees use the pack's pixel art; without it everything is drawn from code as before.
// `vt` (optional) is the village-tiles atlas image (Gemini tileset, see art-src/village-tiles): the meadow uses its two grass tiles.
export function paintVillage(canvas, tiles = null, vt = null) {
  const W = WORLD.width / S;
  const H = WORLD.height / S;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  const rnd = mulberry32(0x47a11e);

  // --- primitives (world coords in, integer painted pixels out) ---
  const hrect = (x, y, w, h, c) => {
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    g.fillStyle = c;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  const rect = (x, y, w, h, c) => {
    const x0 = Math.floor(x / S), y0 = Math.floor(y / S);
    hrect(x0, y0, Math.ceil((x + w) / S) - x0, Math.ceil((y + h) / S) - y0, c);
  };
  const px = (x, y, c) => rect(x, y, S, S, c);
  const rr = (a, b) => a + Math.floor(rnd() * (b - a + 1));

  // painted-pixel ellipses (stair-stepped, no antialiasing)
  const halfWidth = (rx, ry, dy) => (Math.abs(dy) > ry ? -1 : Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2)));
  const ellipseFill = (cx, cy, rx, ry, c) => {
    for (let dy = -ry; dy <= ry; dy++) {
      const dx = halfWidth(rx, ry, dy);
      hrect(cx - dx, cy + dy, 2 * dx + 1, 1, c);
    }
  };
  const ellipseLine = (cx, cy, rx, ry, c) => {
    for (let dy = -ry; dy <= ry; dy++) {
      const dx = halfWidth(rx, ry, dy);
      const a = halfWidth(rx, ry, dy - 1);
      const b = halfWidth(rx, ry, dy + 1);
      const inner = a < 0 || b < 0 ? 0 : Math.min(a, b);
      hrect(cx - dx, cy + dy, dx - inner + 1, 1, c);
      hrect(cx + inner, cy + dy, dx - inner + 1, 1, c);
    }
  };
  const E = (v) => Math.round(v / S);

  // --- tileset helpers (painted pixels; the tileset is 16x16 tiles) ---
  const tile = (sx, sy, sw, sh, dx, dy) => { if (tiles) g.drawImage(tiles, sx, sy, sw, sh, Math.round(dx), Math.round(dy), sw, sh); };
  const GRASS = [[0, 0], [16, 0], [32, 0], [0, 16], [16, 16], [32, 16], [0, 32], [16, 32], [32, 32]];
  const DIRT = [[128, 16], [80, 16], [144, 16], [176, 16]];
  const fillTiles = (x, y, w, h, set) => { // world rect filled with random tiles, clipped to the rect
    const x0 = Math.floor(x / S), y0 = Math.floor(y / S), x1 = Math.ceil((x + w) / S), y1 = Math.ceil((y + h) / S);
    g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    for (let ty = Math.floor(y0 / 16) * 16; ty < y1; ty += 16) for (let tx = Math.floor(x0 / 16) * 16; tx < x1; tx += 16) {
      const [sx, sy] = set[Math.floor(rnd() * set.length)]; tile(sx, sy, 16, 16, tx, ty);
    }
    g.restore();
  };

  // --- 1. grass ---
  rect(0, 0, WORLD.width, WORLD.height, C.grass);
  if (vt) { // new 16x16 grass tiles (painted pixels), two variations, flowers on about one in five
    const [a, b] = [villageTiles.frames.grass1_16, villageTiles.frames.grass2_16];
    for (let ty = 0; ty < H; ty += 16) for (let tx = 0; tx < W; tx += 16) {
      const f = rnd() < 0.22 ? b : a; g.drawImage(vt, f[0], f[1], f[2], f[3], tx, ty, 16, 16);
    }
  } else if (tiles) fillTiles(0, 0, WORLD.width, WORLD.height, GRASS);
  for (let i = 0; !tiles && i < 3200; i++) px(rnd() * WORLD.width, rnd() * WORLD.height, C.grassDark);
  for (let i = 0; !tiles && i < 1800; i++) px(rnd() * WORLD.width, rnd() * WORLD.height, C.grassLight);
  for (let i = 0; !tiles && i < 420; i++) {
    const x = rnd() * WORLD.width, y = rnd() * WORLD.height;
    px(x, y, C.tuft); px(x - S, y - S, C.tuft); px(x + S, y - S, C.tuft);
  }

  // --- 2. roads (ochre, ragged edges) ---
  const road = (x, y, w, h) => {
    if (tiles) { fillTiles(x, y, w, h, DIRT); return; }
    rect(x, y, w, h, C.path);
    for (let i = 0; i < (w * h) / 70; i++) px(x + rnd() * w, y + rnd() * h, rnd() < 0.5 ? C.pathLight : C.pathDark);
    for (let t = 0; t < w; t += S) {
      if (rnd() < 0.6) px(x + t, y, C.pathEdge);
      if (rnd() < 0.6) px(x + t, y + h - S, C.pathEdge);
      if (rnd() < 0.3) px(x + t, y - S, C.pathEdge);
      if (rnd() < 0.3) px(x + t, y + h, C.pathEdge);
    }
    for (let t = 0; t < h; t += S) {
      if (rnd() < 0.6) px(x, y + t, C.pathEdge);
      if (rnd() < 0.6) px(x + w - S, y + t, C.pathEdge);
      if (rnd() < 0.3) px(x - S, y + t, C.pathEdge);
      if (rnd() < 0.3) px(x + w, y + t, C.pathEdge);
    }
  };
  road(0, 322, WORLD.width, 32); // east-west lane below the house plots
  road(BRIDGE.x + 6, HALL.y + HALL.h, BRIDGE.w - 12, RIVER.y - (HALL.y + HALL.h)); // hall -> bridge
  road(BRIDGE.x + 6, RIVER.y + RIVER.h, BRIDGE.w - 12, WORLD.height - (RIVER.y + RIVER.h)); // south landing

  // --- 3. plaza: staggered warm-beige paving inside the ellipse ---
  // Deterministic (no random speckle). Colours are local so the hall/well/bell stone is unaffected.
  {
    const P = { edge: "#6f5a3e", rim: "#c9b48a", joint: "#b39a6c", shades: ["#e4d4ae", "#d9c69d", "#d0bb90"] };
    const cx = E(PLAZA.cx), cy = E(PLAZA.cy), rx = E(PLAZA.rx), ry = E(PLAZA.ry);
    const px_ = rx - 3, py_ = ry - 3; // paving area; the outer 3px band is the rim
    ellipseFill(cx, cy, rx + 1, ry + 1, P.edge);
    ellipseFill(cx, cy, rx, ry, P.rim);
    for (let y = cy - py_; y <= cy + py_; y++) {
      const dx = halfWidth(px_, py_, y - cy);
      if (dx < 0) continue;
      const row = Math.floor((y - (cy - py_)) / 4); // stones are 8x4 painted px (16x8 world px)
      const ly = (y - (cy - py_)) % 4;
      const shift = (row % 2) * 4; // every other row is offset by half a stone
      let runStart = cx - dx;
      let runColor = null;
      for (let x = cx - dx; x <= cx + dx + 1; x++) {
        let color = null; // null past the right edge closes the last run
        if (x <= cx + dx) {
          const gx = x - (cx - px_) + shift;
          const stone = Math.floor(gx / 8);
          const lx = gx % 8;
          const h = (Math.imul(stone, 73856093) ^ Math.imul(row + 1, 19349663)) >>> 0;
          color = ly === 3 || lx === 7 ? P.joint : P.shades[h % 3];
        }
        if (color !== runColor) {
          if (runColor) hrect(runStart, y, x - runStart, 1, runColor);
          runStart = x;
          runColor = color;
        }
      }
    }
    ellipseLine(cx, cy, px_, py_, P.joint); // soft boundary between paving and rim
  }

  // --- 4. river (teal) + wooden bridge ---
  rect(0, RIVER.y, WORLD.width, RIVER.h, C.water);
  if (tiles) fillTiles(0, RIVER.y, WORLD.width, RIVER.h, [[128, 176]]);
  for (let y = RIVER.y + 8; !vt && y < RIVER.y + RIVER.h - 8; y += 8) { // no random wave streaks with the new atlas (clean repeat)
    for (let k = 0; k < 14; k++) {
      const x = rnd() * WORLD.width, len = rr(2, 6) * S;
      rect(x, y + rr(0, 3) * S, len, S, rnd() < 0.55 ? C.waterLight : C.waterDark);
    }
  }
  rect(0, RIVER.y, WORLD.width, 4, tiles ? "#1f6e8a" : C.outline);
  rect(0, RIVER.y + 4, WORLD.width, 2, C.waterDark);
  rect(0, RIVER.y + RIVER.h - 4, WORLD.width, 4, tiles ? "#1f6e8a" : C.outline);
  rect(0, RIVER.y + RIVER.h - 6, WORLD.width, 2, C.waterDark);
  for (let x = 0; !vt && x < WORLD.width; x += S) {
    if (rnd() < 0.25) px(x, RIVER.y + 6, C.foam);
    if (rnd() < 0.25) px(x, RIVER.y + RIVER.h - 8, C.foam);
  }
  {
    const { x, w } = BRIDGE;
    rect(x, RIVER.y, w, RIVER.h, C.bridgeDark);
    for (let y = RIVER.y, i = 0; y < RIVER.y + RIVER.h; y += 8, i++) {
      rect(x + 6, y, w - 12, 6, i % 2 ? C.bridge : C.bridgeLight);
      rect(x + 6, y + 6, w - 12, 2, C.bridgeDark);
      px(x + 10, y + 2, C.bridgeDark); px(x + w - 12, y + 2, C.bridgeDark); // nails
    }
    for (const rx of [x, x + w - 8]) { // side rails + posts
      rect(rx, RIVER.y - 2, 8, RIVER.h + 4, C.outline);
      rect(rx + 2, RIVER.y, 4, RIVER.h, C.woodLight);
      rect(rx + 2, RIVER.y, 1, RIVER.h, C.bridgeLight);
      for (let y = RIVER.y; y < RIVER.y + RIVER.h; y += 16) {
        rect(rx - 1, y, 10, 6, C.outline);
        rect(rx, y + 1, 8, 4, C.wood);
      }
    }
  }

  // --- 5. house plots: floor foundation + low fence (no houses yet) ---
  const fenceH = (x, y, w) => {
    rect(x, y + 4, w, 4, C.fenceDark);
    rect(x, y + 4, w, 2, C.fence);
    for (let i = x; i <= x + w - 4; i += 12) { rect(i, y, 4, 12, C.fenceDark); rect(i, y, 4, 2, C.fenceTop); }
  };
  const fenceV = (x, y, h) => {
    rect(x + 2, y, 4, h, C.fenceDark);
    rect(x + 2, y, 2, h, C.fence);
    for (let i = y; i <= y + h - 4; i += 12) { rect(x, i, 8, 4, C.fenceDark); rect(x, i, 8, 2, C.fenceTop); }
  };
  for (const p of PLOTS) {
    if (vt) continue; // with the new atlas each plot is plain grass plus a cottage sprite (drawVillageProps)
    rect(p.x, p.y, p.w, p.h, C.dirt);
    for (let i = 0; i < 70; i++) px(p.x + rnd() * p.w, p.y + rnd() * p.h, rnd() < 0.5 ? C.dirtDark : C.pathLight);
    const fx = p.x + 12, fy = p.y + 18, fw = p.w - 24, fh = 40; // house footprint
    rect(fx - 2, fy - 2, fw + 4, fh + 4, C.outline);
    rect(fx, fy, fw, fh, C.stone2);
    for (let yy = fy; yy < fy + fh; yy += 8) {
      rect(fx, yy, fw, 2, C.stoneDark);
      for (let xx = fx + ((yy / 8) % 2) * 8; xx < fx + fw; xx += 16) rect(xx, yy, 2, 8, C.stoneDark);
    }
    rect(fx, fy, fw, 2, C.stoneLight);
    rect(p.x + 34, p.y + 58, 20, 20, C.path); // gate path
    fenceH(p.x + 2, p.y + 2, p.w - 4);
    fenceV(p.x + 2, p.y + 8, p.h - 22);
    fenceV(p.x + p.w - 10, p.y + 8, p.h - 22);
    fenceH(p.x + 2, p.y + p.h - 14, 30);
    fenceH(p.x + p.w - 32, p.y + p.h - 14, 30);
    if (tiles) { // two free pack houses (one 16x16 tile each) on the foundation
      const hx = Math.round(p.x / S + (p.w / S - 36) / 2), hy = Math.round((p.y + p.h - 18) / S - 20);
      tile(112, 416, 16, 16, hx, hy); tile(144, 416, 16, 16, hx + 20, hy + 2);
    }
  }

  // --- 6. town hall: red tile roof, timber, windows, door, stairs ---
  {
    const { x, y, w } = HALL;
    const x1 = x + w;
    // stone foundation
    rect(x + 2, 262, w - 4, 23, C.outline);
    rect(x + 4, 264, w - 8, 19, C.stone2);
    for (let yy = 264; yy < 283; yy += 8) {
      rect(x + 4, yy, w - 8, 2, C.stoneDark);
      for (let xx = x + 4 + ((yy / 8) % 2) * 10; xx < x1 - 6; xx += 20) rect(xx, yy, 2, 8, C.stoneDark);
    }
    rect(x + 4, 264, w - 8, 2, C.stoneLight);
    // plaster walls
    rect(x + 6, 214, w - 12, 50, C.outline);
    rect(x + 8, 214, w - 16, 48, C.plaster);
    for (let i = 0; i < 260; i++) px(x + 8 + rnd() * (w - 16), 218 + rnd() * 44, C.plasterDark);
    // timber posts + beam
    for (const pxl of [x + 8, 589, 614, 658, 685, x1 - 16]) {
      rect(pxl, 214, 8, 48, C.wood);
      rect(pxl, 214, 2, 48, C.woodLight);
      rect(pxl + 6, 214, 2, 48, C.woodDark);
    }
    rect(x + 6, 214, w - 12, 6, C.woodDark);
    rect(x + 6, 214, w - 12, 2, C.woodLight);
    // windows with shutters
    const win = (wx, wy, ww, wh) => {
      rect(wx - 10, wy, 8, wh, C.shutter); rect(wx + ww + 2, wy, 8, wh, C.shutter);
      rect(wx - 2, wy - 2, ww + 4, wh + 4, C.outline);
      rect(wx, wy, ww, wh, C.wood);
      rect(wx + 3, wy + 3, ww - 6, wh - 6, C.glass);
      rect(wx + ww / 2 - 1, wy + 3, 2, wh - 6, C.wood);
      rect(wx + 3, wy + wh / 2 - 1, ww - 6, 2, C.wood);
      rect(wx + 5, wy + 5, 6, 2, C.glassLight);
      rect(wx - 4, wy + wh + 2, ww + 8, 4, C.stoneLight);
    };
    win(556, 228, 28, 24);
    win(696, 228, 28, 24);
    // door, lanterns, stairs
    rect(620, 228, 40, 42, C.outline);
    rect(622, 230, 36, 40, C.door);
    for (let xx = 630; xx < 658; xx += 9) rect(xx, 232, 2, 38, C.woodDark);
    rect(622, 230, 36, 3, C.woodLight);
    px(652, 252, C.gold);
    for (const lx of [604, 672]) { rect(lx, 236, 6, 10, C.outline); rect(lx + 1, 238, 4, 6, C.lantern); }
    [[270, 56], [275, 68], [280, 80]].forEach(([sy, sw], i) => {
      rect(640 - sw / 2 - 2, sy, sw + 4, 6, C.outline);
      rect(640 - sw / 2, sy, sw, 4, i % 2 ? C.stone : C.stoneLight);
    });
    // roof: trapezoid of tile rows
    const top = 142, bot = 214;
    const left = (yy) => Math.round(565 - (40 * (yy - top)) / (bot - top));
    const right = (yy) => Math.round(715 + (40 * (yy - top)) / (bot - top));
    for (let yy = top; yy < bot; yy += S) {
      const l = left(yy), r = right(yy), row = Math.floor((yy - top) / 8), k = (yy - top) % 8;
      rect(l, yy, r - l, S, row % 2 ? C.roof : C.roofLight);
      if (k >= 6) rect(l, yy, r - l, S, C.roofDark);
      else for (let xx = l + (row % 2) * 8; xx < r; xx += 16) px(xx, yy, C.roofDark);
      px(l - S, yy, C.outline); px(r, yy, C.outline);
    }
    rect(left(top) - 2, 140, right(top) - left(top) + 4, 4, C.outline);
    rect(left(top), 144, right(top) - left(top), 4, C.roofDark); // ridge cap
    rect(x, bot - 2, w, 2, C.outline);
    rect(x + 2, bot - 6, w - 4, 4, C.roofDark); // eave shadow
    // chimney + attic window
    rect(688, 150, 20, 34, C.outline);
    rect(690, 152, 16, 32, C.stone2);
    rect(690, 152, 4, 32, C.stoneLight);
    rect(686, 146, 24, 6, C.outline);
    rect(688, 148, 20, 4, C.stoneDark);
    ellipseFill(E(640), E(186), 8, 8, C.outline);
    ellipseFill(E(640), E(186), 6, 6, C.wood);
    ellipseFill(E(640), E(186), 4, 4, C.glass);
    hrect(E(640) - 2, E(186) - 2, 2, 1, C.glassLight);
  }

  // --- 7. well ---
  if (tiles) tile(64, 480, 16, 16, Math.round((WELL.x + WELL.w / 2) / S - 8), Math.round((WELL.y + WELL.h - 8) / S - 16));
  else {
    const { x, w } = WELL;
    const cx = x + w / 2;
    rect(x + 2, 366, 4, 28, C.outline); rect(x + w - 6, 366, 4, 28, C.outline); // posts
    rect(x + 3, 367, 2, 27, C.wood); rect(x + w - 5, 367, 2, 27, C.wood);
    rect(x, 386, w, 22, C.outline);
    rect(x + 2, 388, w - 4, 18, C.stone);
    for (let yy = 392; yy < 406; yy += 6) {
      rect(x + 2, yy, w - 4, 2, C.stoneDark);
      for (let xx = x + 4 + ((yy / 6) % 2) * 6; xx < x + w - 4; xx += 12) rect(xx, yy, 2, 6, C.stoneDark);
    }
    rect(x + 2, 388, 4, 18, C.stoneLight);
    ellipseFill(E(cx), E(386), 9, 4, C.outline);
    ellipseFill(E(cx), E(386), 8, 3, C.stoneLight);
    ellipseFill(E(cx), E(387), 6, 2, C.waterDark);
    for (let i = 0; i < 7; i++) { // little gable roof
      const hw = 6 + 2 * i;
      rect(cx - hw - 2, 366 + 2 * i, 2 * hw + 4, 2, C.outline);
      rect(cx - hw, 366 + 2 * i, 2 * hw, 2, i % 2 ? C.roof : C.roofLight);
    }
    rect(cx - 18, 378, 36, 2, C.roofDark);
    rect(cx - 1, 380, 2, 6, C.outline); // rope
  }

  // --- 8. bell post ---
  {
    const { x, y, w, h } = BELL;
    rect(x, y + h - 6, w, 6, C.outline);
    rect(x + 2, y + h - 4, w - 4, 3, C.stone);
    for (const bx of [x + 2, x + w - 6]) { rect(bx - 1, y + 2, 6, h - 6, C.outline); rect(bx, y + 3, 4, h - 8, C.wood); }
    rect(x, y, w, 6, C.outline);
    rect(x + 1, y + 1, w - 2, 4, C.woodLight);
    const bcx = x + w / 2;
    ellipseFill(E(bcx), E(y + 17), 5, 5, C.outline);
    ellipseFill(E(bcx), E(y + 17), 4, 4, C.gold);
    hrect(E(bcx) - 2, E(y + 17) - 2, 2, 2, C.goldLight);
    rect(bcx - 6, y + 20, 12, 4, C.outline);
    rect(bcx - 5, y + 21, 10, 2, C.gold);
    px(bcx - 1, y + 25, C.outline);
  }

  // --- 9. trees along the outer edge only (never on roads or the plaza) ---
  const tree = (x, y, r) => {
    if (tiles) { const t = rnd() < 0.6 ? [48, 416] : rnd() < 0.5 ? [0, 432] : [0, 464]; tile(t[0], t[1], 16, 16, E(x) - 8, E(y + r) - 15); return; }
    const cx = E(x), cy = E(y), rr_ = E(r);
    rect(x - 3, y + r - 6, 7, 14, C.outline);
    rect(x - 2, y + r - 6, 5, 14, C.trunk);
    ellipseFill(cx, cy, rr_ + 1, rr_ + 1, C.outline);
    ellipseFill(cx, cy, rr_, rr_, C.leaf);
    ellipseFill(cx - 1, cy - 1, rr_ - 2, rr_ - 2, C.leaf2);
    ellipseFill(cx - 2, cy - 2, Math.max(2, rr_ - 5), Math.max(2, rr_ - 5), C.leaf3);
    for (let i = 0; i < 6; i++) hrect(cx - rr_ + rr(2, rr_ * 2 - 3), cy - rr_ + rr(2, rr_ * 2 - 3), 2, 1, C.leaf);
  };
  for (const x of [30, 90, 150, 210, 270, 330, 390, 450, 820, 880, 940, 1000, 1060, 1120, 1180, 1244]) tree(x + rr(-6, 6), 20 + rr(-2, 4), 14);
  for (const y of [100, 170, 250, 410, 490, 560]) { tree(14, y, 13); tree(1266, y + 20, 13); }

  // --- 10. small details on plain grass only ---
  const near = (r, x, y, m) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
  const free = (x, y) => {
    if (x < 14 || y < 40 || x > WORLD.width - 14 || y > WORLD.height - 6) return false;
    if (near(HALL, x, y, 14) || PLOTS.some((p) => near(p, x, y, 10)) || near(WELL, x, y, 8) || near(BELL, x, y, 8)) return false;
    if (y > RIVER.y - 14 && y < RIVER.y + RIVER.h + 6) return false;
    if (y > 314 && y < 362) return false;
    if (x > BRIDGE.x - 6 && x < BRIDGE.x + BRIDGE.w + 6 && y > 280) return false;
    return ((x - PLAZA.cx) / (PLAZA.rx + 10)) ** 2 + ((y - PLAZA.cy) / (PLAZA.ry + 10)) ** 2 > 1;
  };
  for (let i = 0, n = 0; !vt && i < 900 && n < 190; i++) { // colour specks only on the old flat grass; the new tiles carry their own flowers
    const x = rnd() * WORLD.width, y = rnd() * WORLD.height;
    if (!free(x, y)) continue;
    n++;
    px(x, y + S, C.tuft);
    px(x, y, C.flowers[rr(0, C.flowers.length - 1)]);
  }
  for (let i = 0, n = 0; !vt && i < 500 && n < 90; i++) {
    const x = rnd() * WORLD.width, y = rnd() * WORLD.height;
    if (!free(x, y)) continue;
    n++;
    rect(x, y, 2 * S, S, C.stoneLight);
    rect(x, y + S, 2 * S, S, C.stoneDark);
  }
  return canvas;
}

// Call once from a Phaser 4 scene. Safe to call again (the texture is reused).
export function drawVillage(scene) {
  if (!scene.textures.exists(KEY)) {
    const tiles = scene.textures.exists("punyworld") ? scene.textures.get("punyworld").getSourceImage() : null;
    const vt = scene.textures.exists("villageTiles") ? scene.textures.get("villageTiles").getSourceImage() : null;
    const canvas = paintVillage(document.createElement("canvas"), tiles, vt);
    const tex = scene.textures.addCanvas(KEY, canvas);
    tex?.setFilter?.(1); // NEAREST: crisp 2x upscale (the game also sets pixelArt)
  }
  return scene.add.image(0, 0, KEY).setOrigin(0, 0).setDisplaySize(WORLD.width, WORLD.height).setDepth(-1000);
}

// Decor sprites from the village-tiles atlas (full resolution, 1:1 with the characters): fences in front of the plots, a market stall
// with crates and barrels, lamps and benches around the plaza, flower pots, signposts. Pure decoration, no collision.
// [frame, x, y] with (x, y) the bottom centre in world px; depth follows y so characters walk in front of or behind them.
const PROPS = (() => {
  const out = [];
  for (const p of PLOTS) {                                   // fence along the front of every plot, a flower pot at the left
    for (let i = 0; i < 3; i++) out.push(["fence_h", p.x + 16 + i * 32, p.y + p.h + 3]);
    out.push(["pot", p.x + 6, p.y + p.h + 12], ["house", p.x + p.w / 2, p.y + p.h - 6]);
  }
  out.push(["stall", 950, 430], ["crates", 1008, 440], ["crate", 1034, 446], ["barrels", 898, 448], ["barrel", 878, 440]);
  out.push(["lamp", 500, 438], ["lamp", 780, 438], ["lamp", 520, 332], ["lamp", 760, 332]);
  out.push(["bench", 512, 392], ["bench", 768, 392]);
  out.push(["sign", 690, 560], ["sign", 590, 300]);
  return out;
})();
export function drawVillageProps(scene) {
  const tex = scene.textures.exists("villageTiles") ? scene.textures.get("villageTiles") : null;
  if (!tex) return [];
  for (const [name, f] of Object.entries(villageTiles.frames)) if (!tex.has(name)) tex.add(name, 0, f[0], f[1], f[2], f[3]);
  return PROPS.map(([name, x, y]) => scene.add.image(x, y, "villageTiles", name).setOrigin(0.5, 1).setDepth(y));
}
