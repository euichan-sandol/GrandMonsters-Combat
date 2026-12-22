// Independent hair layer for the human: one sheet per style (same 8 directions x 6 motions x 8 columns of 64px cells as the body, with the
// body's whole-pixel motion offsets already applied), drawn as a second sprite on the same frame. Colours are a palette swap done once per
// (style, colour) on a canvas: lightness picks a step of the target ramp; the 1px outline stays black. No scaling or smoothing anywhere.
import { assetUrl } from "./art-slots.mjs";
import { HAIRS, OUTFITS, WEAPON_LAYERS } from "../../shared/look.mjs";
export const HAIR_COLORS = Object.freeze({
  brown: null,                                                  // the sheets are drawn in this neutral brown
  black: [[24, 20, 30], [48, 42, 58], [84, 76, 98]],
  blond: [[150, 108, 38], [214, 170, 66], [250, 228, 150]],
  red: [[104, 26, 22], [176, 50, 34], [232, 104, 64]],
  white: [[142, 142, 160], [206, 206, 222], [248, 248, 254]],
});
export const HAIR_COLOR_NAMES = Object.freeze(Object.keys(HAIR_COLORS));
export const hairSheetKey = style => "hair-src-" + style;
export const hairSheetUrl = style => assetUrl(`/assets/external/human-hair-${style}.png`);
export function preloadHair(scene) { for (const s of HAIRS) if (!scene.textures.exists(hairSheetKey(s))) scene.load.image(hairSheetKey(s), hairSheetUrl(s)); }
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
// pure function on RGBA bytes (tested without a browser)
export function recolorPixels(data, ramp, lo = 60, hi = 170) {
  if (!ramp) return data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const l = lum(data[i], data[i + 1], data[i + 2]); if (l < 40) continue;            // outline stays black
    const t = Math.min(1, Math.max(0, (l - lo) / (hi - lo))), k = t < 0.5 ? t * 2 : (t - 0.5) * 2, a = ramp[t < 0.5 ? 0 : 1], b = ramp[t < 0.5 ? 1 : 2];
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(a[c] + (b[c] - a[c]) * k);
  }
  return data;
}
// Texture key of a style in a colour, built on first use (frames numbered like the body sheet).
export function hairTexture(scene, style, color = "brown") {
  const src = scene.textures.get(hairSheetKey(style)); if (!src || src.key === "__MISSING") return null;
  const key = `hair-${style}-${color}`;
  if (scene.textures.exists(key)) return key;
  const img = src.getSourceImage(), c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height); recolorPixels(id.data, HAIR_COLORS[color] ?? null); g.putImageData(id, 0, 0);
  const tex = scene.textures.addCanvas(key, c); const cols = c.width / 64, rows = c.height / 64;
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) tex.add(r * cols + q, 0, q * 64, r * 64, 64, 64);
  return key;
}
// a style for characters without a saved one: from the id
export const hairFor = (hair, id = "") => HAIRS.includes(hair) ? hair : HAIRS[[...String(id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % HAIRS.length];

// Outfit layers: plain spritesheets (no recolour), drawn between the body and the hair.
export const outfitKey = name => "outfit-" + name;
export function preloadOutfits(scene) { for (const n of OUTFITS) if (!scene.textures.exists(outfitKey(n))) scene.load.spritesheet(outfitKey(n), assetUrl(`/assets/external/human-outfit-${n}.png`), { frameWidth: 64, frameHeight: 64 }); }
export const outfitTexture = (scene, name) => scene.textures.exists(outfitKey(name)) ? outfitKey(name) : null;

export const weaponKey = name => "weapon-" + name;
export const DRESSED_BODY = "human-body-dressed", SKEL_BODY = "skel-body", SKEL_DRESSED = "skel-dressed";
// Race skin of the human species: "human" or "skeleton". Only your own character reads the saved choice (client-side for now; the server does not store it).
export const RACES = Object.freeze(["human", "skeleton"]);
export const raceChoice = () => { try { const r = JSON.parse(globalThis.localStorage?.getItem("gm-look") ?? "{}")?.race; return RACES.includes(r) ? r : "human"; } catch { return "human"; } };
export function preloadWeapons(scene) {
  for (const n of WEAPON_LAYERS) if (!scene.textures.exists(weaponKey(n))) scene.load.spritesheet(weaponKey(n), assetUrl(`/assets/external/human-weapon-${n}.png`), { frameWidth: 64, frameHeight: 64 });
  for (const [k, f] of [[SKEL_BODY, "human-skeleton"], [SKEL_DRESSED, "human-skeleton-dressed"]]) if (!scene.textures.exists(k)) scene.load.spritesheet(k, assetUrl(`/assets/external/${f}.png`), { frameWidth: 64, frameHeight: 64 });
  if (!scene.textures.exists(DRESSED_BODY)) scene.load.spritesheet(DRESSED_BODY, assetUrl("/assets/external/human-body-dressed.png"), { frameWidth: 64, frameHeight: 64 });
}
