// Village map GM-08, drawn from the 32x32 modular tileset (art-src/tile-unify, client/public/assets/external/village-tiles-v2.png) at 1:1 world px.
// Ground (grass, plaza, roads, farm, tree line) is painted once into a canvas; tall objects (hall, arch, smithy, well, lamps) are depth-sorted sprites
// so characters walk behind them. The collision rectangles live in shared/village.mjs and match these coordinates.
import meta from "./village-tiles-v2.json";
import { WORLD, HALL, WELL, SMITHY, FORGE, FARM, SOUTH_GATE, TREELINE } from "../../shared/village.mjs";

export const V2_ATLAS_KEY = "villageV2", V2_GRASS_KEYS = [1, 2, 3, 4].map((i) => `villageGrass${i}`);
const MAP_KEY = "village-map-v2", T = 32;

const mulberry32 = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const cut = (atlas, name) => { const f = meta.frames[name]; const c = document.createElement("canvas"); c.width = f[2]; c.height = f[3]; const g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(atlas, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]); return c; };
const rot = (c, quarter) => { const o = document.createElement("canvas"); o.width = c.height; o.height = c.width; const g = o.getContext("2d"); g.imageSmoothingEnabled = false; g.translate(o.width / 2, o.height / 2); g.rotate(quarter * Math.PI / 2); g.drawImage(c, -c.width / 2, -c.height / 2); return o; };
const flipX = (c) => { const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const g = o.getContext("2d"); g.imageSmoothingEnabled = false; g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); return o; };
const scaled = (c, k) => { const o = document.createElement("canvas"); o.width = c.width * k; o.height = c.height * k; const g = o.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, o.width, o.height); return o; };

// which tile edges of a (dirt road) tile are dirt: N, S, W, E
function openings(c) {
  const d = c.getContext("2d").getImageData(0, 0, T, T).data;
  const dirt = (x, y) => { const i = (y * T + x) * 4; return d[i] > 170 && d[i + 1] > 130 && d[i + 2] < 140 && d[i] - d[i + 2] > 50; };
  const set = []; if (dirt(16, 1) && dirt(15, 2)) set.push("N"); if (dirt(16, 30) && dirt(15, 29)) set.push("S"); if (dirt(1, 16) && dirt(2, 15)) set.push("W"); if (dirt(30, 16) && dirt(29, 15)) set.push("E");
  return set.sort().join("");
}
function roadBank(atlas) {
  const bank = new Map();
  for (const k of ["common_03", "common_04", "common_05", "common_13", "common_14", "common_15"]) for (const f of [false, true]) {
    let t = cut(atlas, k); if (f) t = flipX(t);
    for (let r = 0; r < 4; r++) { const tt = rot(t, r), key = openings(tt); if (!bank.has(key)) bank.set(key, tt); }
  }
  return bank;
}

export const ROADS = (() => {   // road cells (tile coords): north arch, smithy, farm
  const cells = new Set(); const add = (x, y) => cells.add(`${x},${y}`);
  for (let y = 4; y <= 7; y++) add(16, y);                                   // north: arch -> plaza top
  for (let x = 9; x <= 13; x++) add(x, 11);                                  // smithy: plaza west edge ...
  for (let y = 12; y <= 16; y++) add(9, y); for (let x = 4; x <= 8; x++) add(x, 16);   // ... down and along the smithy yard
  for (let x = 26; x <= 30; x++) add(x, 10); add(30, 11); add(30, 12);       // farm: plaza east edge -> gate
  return cells;
})();

// Paints the ground into `canvas` and returns the depth-sorted objects [{canvas, x, y (bottom-left), depth}].
export function paintVillageV2(canvas, atlas, grass) {
  canvas.width = WORLD.width; canvas.height = WORLD.height;
  const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false; const rnd = mulberry32(0x6a11);
  const put = (c, x, y) => g.drawImage(c, Math.round(x), Math.round(y));
  const tile = (name, tx, ty) => put(cut(atlas, name), tx * T, ty * T);
  for (let ty = 0; ty * T < WORLD.height; ty++) for (let tx = 0; tx * T < WORLD.width; tx++) g.drawImage(grass[(tx * 7 + ty * 13 + (rnd() * 2 | 0)) % 4], tx * T, ty * T);
  // plaza (stone border tiles pl_02..04 / pl_10..12 / pl_19..21)
  const rows = [["plaza_02", "plaza_03", "plaza_04"], ["plaza_10", "plaza_11", "plaza_12"], ["plaza_19", "plaza_20", "plaza_21"]];
  const px0 = 14, px1 = 25, py0 = 8, py1 = 13;
  for (let ty = py0; ty <= py1; ty++) for (let tx = px0; tx <= px1; tx++) tile(rows[ty === py0 ? 0 : ty === py1 ? 2 : 1][tx === px0 ? 0 : tx === px1 ? 2 : 1], tx, ty);
  // dirt roads, auto-tiled from the sheet's dirt pieces
  const bank = roadBank(atlas), inPlaza = (x, y) => x >= px0 && x <= px1 && y >= py0 && y <= py1;
  for (const key of ROADS) {
    const [x, y] = key.split(",").map(Number); const has = (dx, dy) => ROADS.has(`${x + dx},${y + dy}`) || inPlaza(x + dx, y + dy);
    const conn = [has(0, -1) && "N", has(0, 1) && "S", has(-1, 0) && "W", has(1, 0) && "E"].filter(Boolean).sort().join("");
    const t = bank.get(conn) ?? bank.get(/[NS]/.test(conn) && !/[WE]/.test(conn) ? "NS" : "EW") ?? [...bank.values()][0];
    put(t, x * T, y * T);
  }
  // south gate road: 2 tiles wide stone-curbed road from the plaza to the map edge
  const road = cut(atlas, "gate_06"); for (let y = (py1 + 1) * T; y < WORLD.height; y += road.height) put(road, SOUTH_GATE.x + 2, y);
  // farm: tilled plots, hay, trough, fence with a gate
  const crops = ["farm_01", "farm_02", "farm_03", "farm_04"];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) tile(crops[(c + r) % 4], 29 + c, 14 + r);
  put(cut(atlas, "farm_09"), 1096, 470); put(cut(atlas, "farm_16"), 1086, 548);
  const base = cut(atlas, "common_08"), fh = (() => { const c = document.createElement("canvas"); c.width = 28; c.height = 20; c.getContext("2d").drawImage(base, 3, 0, 28, 20, 0, 0, 28, 20); return c; })();
  const fv = (() => { const c = document.createElement("canvas"); c.width = 8; c.height = 32; c.getContext("2d").drawImage(base, 56, 0, 8, 32, 0, 0, 8, 32); return c; })();
  for (let x = FARM.x; x < FARM.x + FARM.w - 20; x += 28) { if (!(x > FARM.gate.x - 28 && x < FARM.gate.x + FARM.gate.w)) put(fh, x, FARM.y - 2); put(fh, x, FARM.y + FARM.h - 20); }
  for (let y = FARM.y; y < FARM.y + FARM.h - 8; y += 32) { put(fv, FARM.x, y); put(fv, FARM.x + FARM.w - 8, y); }
  put(cut(atlas, "farm_14"), FARM.gate.x, FARM.y - 2);
  // tree line along the south (the gate road stays open), plus a few trees and bushes at the edges
  const tree = cut(atlas, "common_18"), bush = cut(atlas, "common_19");
  for (let row = 0; row < 3; row++) for (let x = -6 + row * 10; x < WORLD.width; x += 26) {
    const bx = x + (rnd() * 8 | 0), by = TREELINE.y + 26 + row * 28 + (rnd() * 6 | 0);
    if (bx + 26 > SOUTH_GATE.x - 4 && bx < SOUTH_GATE.x + SOUTH_GATE.w + 4) continue; if (by > TREELINE.y + TREELINE.h + 30) continue;
    put(tree, bx, by - 32);
  }
  for (const [bx, by] of [[40, 70], [90, 240], [150, 120], [1120, 90], [1200, 200], [1010, 330], [60, 560], [1230, 640 - 60], [330, 330], [980, 300], [260, 90], [900, 110]]) put(rnd() < 0.5 ? tree : bush, bx, by);
  // depth-sorted objects
  const objs = [];
  const compose = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); return c; };
  const hall = [["plaza_05", "plaza_08", "plaza_06", "plaza_09", "plaza_07"], ["plaza_13", "plaza_14", "plaza_15", "plaza_16", "plaza_17"], ["plaza_22", "plaza_23", "plaza_24", "plaza_25", "plaza_26"], ["plaza_28", "plaza_29", "plaza_30", "plaza_31", "plaza_32"]];
  objs.push({ canvas: compose(160, 128, (c) => hall.forEach((row, r) => row.forEach((k, i) => c.drawImage(cut(atlas, k), i * T, r * T)))), x: HALL.x, y: HALL.y + HALL.h, depth: HALL.y + HALL.h });
  const arch = scaled(cut(atlas, "gate_01"), 2); objs.push({ canvas: arch, x: 528 - arch.width / 2, y: arch.height, depth: arch.height });
  objs.push({ canvas: cut(atlas, "plaza_27"), x: WELL.x + WELL.w / 2 - 32, y: WELL.y + WELL.h + 6, depth: WELL.y + WELL.h });
  const sm = compose(96, 64, (c) => { ["smithy_01", "smithy_02", "smithy_03"].forEach((k, i) => c.drawImage(cut(atlas, k), i * T, 0)); ["smithy_05", "smithy_06", "smithy_07"].forEach((k, i) => c.drawImage(cut(atlas, k), i * T, T)); });
  objs.push({ canvas: sm, x: SMITHY.x, y: SMITHY.y + SMITHY.h, depth: SMITHY.y + SMITHY.h });
  const fg = cut(atlas, "smithy_04"); objs.push({ canvas: fg, x: FORGE.x, y: FORGE.y + FORGE.h, depth: FORGE.y + FORGE.h + 1 });
  objs.push({ canvas: cut(atlas, "smithy_08"), x: 282, y: 474, depth: 474 }, { canvas: cut(atlas, "smithy_09"), x: 96, y: 484, depth: 484 }, { canvas: cut(atlas, "smithy_11"), x: 178, y: 508, depth: 508 });
  const lamp = cut(atlas, "common_07"); for (const [lx, ly] of [[452, 262], [828, 262], [452, 446], [828, 446]]) objs.push({ canvas: lamp, x: lx - 8, y: ly + 22, depth: ly + 22 });
  const bench = cut(atlas, "common_09"); objs.push({ canvas: bench, x: 540, y: 262 + 28, depth: 290 }, { canvas: flipX(bench), x: 720, y: 262 + 28, depth: 290 });
  objs.push({ canvas: cut(atlas, "common_10"), x: 600, y: 446, depth: 446 }, { canvas: cut(atlas, "common_10"), x: 660, y: 446, depth: 446 });
  return objs;
}

// Adds the ground image and the sprites to a Phaser scene; returns { ground, props }.
export function drawVillageV2(scene) {
  const atlas = scene.textures.get(V2_ATLAS_KEY)?.getSourceImage?.(); const grass = V2_GRASS_KEYS.map((k) => scene.textures.get(k)?.getSourceImage?.());
  if (!atlas || grass.some((x) => !x)) return null;
  let objs = [];
  if (!scene.textures.exists(MAP_KEY)) { const canvas = document.createElement("canvas"); objs = paintVillageV2(canvas, atlas, grass); scene.textures.addCanvas(MAP_KEY, canvas)?.setFilter?.(1); scene.__villageObjs = objs; }
  objs = scene.__villageObjs ?? objs;
  const ground = scene.add.image(0, 0, MAP_KEY).setOrigin(0, 0).setDepth(-1000);
  const props = objs.map((o, i) => { const key = `village-v2-obj-${i}`; if (!scene.textures.exists(key)) scene.textures.addCanvas(key, o.canvas)?.setFilter?.(1); return scene.add.image(o.x, o.y, key).setOrigin(0, 1).setDepth(o.depth); });
  return { ground, props };
}
