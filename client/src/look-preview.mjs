// Character creation look: race, hair (style + colour), outfit and weapon, drawn live from the same layer sheets the game uses
// (body -> outfit -> weapon -> hair, weapon behind the body when facing away), with turn buttons.
// The choice is saved on this device ("gm-look") and read by the game for your own character; hair style and class style also go to the server with a new character.
import { assetUrl } from "./art-slots.mjs";
import { HAIRS, HAIR_LABEL } from "../../shared/look.mjs";
import { HAIR_COLORS, HAIR_COLOR_NAMES, recolorPixels } from "./hair-layer.mjs";
export const OUTFIT_CHOICES = Object.freeze(["none", "swordsman", "archer", "mage", "hooded"]);
export const WEAPON_CHOICES = Object.freeze(["none", "sword", "bow", "staff"]);
const LABEL = {
  race: { human: "인간", skeleton: "해골" },
  color: { brown: "갈색", black: "흑발", blond: "금발", red: "적발", white: "백발" },
  outfit: { none: "없음", swordsman: "전사", archer: "궁수", mage: "마법사", hooded: "해골 후드 로브" },
  weapon: { none: "없음", sword: "검", bow: "활", staff: "지팡이" },
};
export const DEFAULT_LOOK = Object.freeze({ race: "human", hair: "spiky", color: "brown", outfit: "swordsman", weapon: "sword" });
let cache = null;
export function loadLook() {
  if (cache) return cache;
  let raw = {}; try { raw = JSON.parse(globalThis.localStorage?.getItem("gm-look") ?? "{}") || {}; } catch { /* default */ }
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  cache = { race: pick(raw.race, ["human", "skeleton"], DEFAULT_LOOK.race), hair: pick(raw.hair, HAIRS, DEFAULT_LOOK.hair), color: pick(raw.color, HAIR_COLOR_NAMES, DEFAULT_LOOK.color),
    outfit: pick(raw.outfit, OUTFIT_CHOICES, DEFAULT_LOOK.outfit), weapon: pick(raw.weapon, WEAPON_CHOICES, DEFAULT_LOOK.weapon), saved: !!raw.saved };
  return cache;
}
export function saveLook(look) { cache = { ...look, saved: true }; try { globalThis.localStorage?.setItem("gm-look", JSON.stringify(cache)); } catch { /* private mode */ } return cache; }
// class style stored on the server (sword | bow | staff) from the chosen outfit / weapon
export const styleOf = look => ({ swordsman: "sword", archer: "bow", mage: "staff", hooded: "staff" })[look.outfit] ?? ({ sword: "sword", bow: "bow", staff: "staff" })[look.weapon] ?? "sword";
const DIR_ORDER = ["south", "southeast", "east", "northeast", "north", "northwest", "west", "southwest"];   // clockwise from the front
const SHEET_ROW = { east: 0, west: 1, north: 2, south: 3, southeast: 4, southwest: 5, northeast: 6, northwest: 7 };
const imgs = new Map();
function image(file) {
  if (!imgs.has(file)) { const im = new Image(); const rec = { im, ready: false }; im.onload = () => { rec.ready = true; rec.onready?.(); }; im.src = assetUrl("/assets/external/" + file); imgs.set(file, rec); }
  return imgs.get(file);
}
const tinted = new Map();
function hairImage(style, color) {
  const rec = image(`human-hair-${style}.png`); if (!rec.ready) return null; const key = style + color;
  if (!tinted.has(key)) {
    const c = document.createElement("canvas"); c.width = rec.im.width; c.height = rec.im.height; const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(rec.im, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height); recolorPixels(id.data, HAIR_COLORS[color] ?? null); g.putImageData(id, 0, 0); tinted.set(key, c);
  }
  return tinted.get(key);
}
// layers (back to front) for a look facing `dir`: [{ src, ready }]
export function layersFor(look, dir) {
  const skeleton = look.race === "skeleton", dressed = look.outfit !== "none", behind = dir === "north" || dir === "northeast" || dir === "northwest";
  const body = skeleton ? (dressed ? "human-skeleton-dressed.png" : "human-skeleton.png") : (dressed ? "human-body-dressed.png" : "human-sd.png");
  const out = [];
  if (look.weapon !== "none" && behind) out.push(`human-weapon-${look.weapon}.png`);
  out.push(body);
  if (dressed) out.push(`human-outfit-${look.outfit}.png`);
  if (look.weapon !== "none" && !behind) out.push(`human-weapon-${look.weapon}.png`);
  if (!skeleton) out.push({ hair: look.hair, color: look.color });
  return out;
}
export function drawLook(canvas, look, dir, frame = 0) {
  const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0, 0, canvas.width, canvas.height);
  const row = SHEET_ROW[dir] * 6;
  for (const l of layersFor(look, dir)) {
    const src = typeof l === "string" ? image(l) : null, hair = typeof l === "object" ? hairImage(l.hair, l.color) : null;
    const el = src ? (src.ready ? src.im : null) : hair; if (!el) { if (src) src.onready = () => canvas.dispatchEvent(new Event("gm-redraw")); continue; }
    g.drawImage(el, frame * 64, row * 64, 64, 64, 0, 0, 64, 64);
  }
}
export function mountLookPicker({ onChange } = {}) {
  const look = { ...loadLook() }; let dirIndex = 0, frame = 0;
  const canvas = document.getElementById("lookPreview"); if (!canvas) return look;
  const rows = [["raceRow", "race", ["human", "skeleton"], LABEL.race], ["hairRow", "hair", HAIRS, HAIR_LABEL], ["colorRow", "color", HAIR_COLOR_NAMES, LABEL.color], ["styleRow", "outfit", OUTFIT_CHOICES, LABEL.outfit], ["weaponRow", "weapon", WEAPON_CHOICES, LABEL.weapon]];
  const redraw = () => { drawLook(canvas, look, DIR_ORDER[dirIndex], frame); for (const [id, key] of rows) for (const b of document.querySelectorAll(`#${id} button`)) b.classList.toggle("on", b.dataset.v === look[key]);
    const hide = look.race === "skeleton"; for (const id of ["hairRow", "colorRow"]) document.getElementById(id)?.toggleAttribute("hidden", hide); };
  for (const [id, key, list, labels] of rows) {
    const row = document.getElementById(id); if (!row) continue; row.replaceChildren();
    for (const v of list) { const b = document.createElement("button"); b.type = "button"; b.textContent = labels[v]; b.dataset.v = v; b.addEventListener("click", () => { look[key] = v; saveLook(look); redraw(); onChange?.(look); }); row.append(b); }
  }
  for (const [id, d] of [["lookLeft", -1], ["lookRight", 1]]) document.getElementById(id)?.addEventListener("click", () => { dirIndex = (dirIndex + d + 8) % 8; redraw(); });
  canvas.addEventListener("gm-redraw", redraw);
  setInterval(() => { frame = 1 - frame; if (canvas.isConnected && canvas.offsetParent) redraw(); }, 420);   // idle breathing (frame 0 / 1 of the idle row)
  redraw(); saveLook(look);
  return look;
}
