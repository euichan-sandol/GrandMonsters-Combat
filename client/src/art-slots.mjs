// External art slots: optional PNGs dropped into /assets/external/. Each slot is validated by reading the
// real PNG header (the dev server answers unknown paths with index.html, so status codes prove nothing).
// Anything missing, wrongly sized or slow (> timeoutMs) is ignored and the built-in art stays in use.
import slots from "./art-slots.json" with { type: "json" };
import palette from "../../art-src/palette.json" with { type: "json" };

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
export function readPngSize(bytes) {
  if (!bytes || bytes.length < 24 || SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}
export function validateSprite(spec, size) {
  if (!size) return "missing";
  return size.w === spec.frame * spec.columns && size.h === spec.frame * spec.rows ? "ok"
    : `size ${size.w}x${size.h}, expected ${spec.frame * spec.columns}x${spec.frame * spec.rows}`;
}
export function validateFrame(spec, size) {
  if (!size) return "missing";
  return size.w >= spec.minSize && size.h >= spec.minSize && size.w > spec.slice * 2 && size.h > spec.slice * 2 ? "ok"
    : `size ${size.w}x${size.h}, expected at least ${spec.minSize}x${spec.minSize}`;
}

// Cache-busting URL for an external art file (`?v=<build id>`, set by vite.config.mjs; "dev" when run outside Vite, e.g. in tests).
const BUILD_ID = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";
export const assetUrl = url => url + (url.includes("?") ? "&" : "?") + "v=" + BUILD_ID;
export const externalArt = { sprites: {}, hudFrames: {}, loaded: false, timedOut: false };

// Resolves to the PNG size, or null on any failure; never waits longer than ms.
async function probe(file, fetcher, ms) {
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  let timer;
  const limit = new Promise(resolve => { timer = setTimeout(() => { ctl?.abort(); externalArt.timedOut = true; resolve(null); }, ms); });
  const work = (async () => {
    try {
      const res = await fetcher(slots.dir + file, { cache: "no-cache", signal: ctl?.signal });
      return res.ok ? readPngSize(new Uint8Array(await res.arrayBuffer())) : null;
    } catch { return null; }
  })();
  try { return await Promise.race([work, limit]); } finally { clearTimeout(timer); }
}

export async function loadExternalArt(fetcher = globalThis.fetch?.bind(globalThis), { timeoutMs = slots.timeoutMs } = {}) {
  externalArt.sprites = {}; externalArt.hudFrames = {}; externalArt.timedOut = false;
  if (!fetcher) return externalArt;
  // All probes run in parallel, so the whole check is bounded by one timeout, not one per file.
  await Promise.all([
    ...Object.entries(slots.sprites).map(async ([id, spec]) => {
      const size = await probe(spec.file, fetcher, timeoutMs), status = validateSprite(spec, size);
      externalArt.sprites[id] = { ...spec, url: slots.dir + spec.file, size, status, active: status === "ok" };
    }),
    ...Object.entries(slots.hudFrames).map(async ([id, spec]) => {
      const size = await probe(spec.file, fetcher, timeoutMs), status = validateFrame(spec, size);
      externalArt.hudFrames[id] = { ...spec, url: slots.dir + spec.file, size, status, active: status === "ok" };
    }),
  ]);
  externalArt.loaded = true;
  applyHudFrames();
  return externalArt;
}

// Frame size (px) of the active external combat sheet for a species, or null. Frames larger than 48 (64, 96) are allowed per species;
// `figure` is the drawn figure height used to lift the name tag above the head (default 44, the 48px art).
export function externalFrameFor(speciesId) {
  const s = Object.values(externalArt.sprites).find(v => v.kind === "combat" && v.active && v.species === Number(speciesId));
  return s ? { frame: s.frame, figure: s.figure ?? 44 } : null;
}
// URL of an active external combat sheet for a species, or null.
export function externalSheetFor(speciesId) {
  return Object.values(externalArt.sprites).find(s => s.kind === "combat" && s.active && s.species === Number(speciesId))?.url ?? null;
}
// Frame size (px) of the active external combat sheet for a species, or null. Larger frames (e.g. 64) are allowed per
// species; `figure` is the drawn figure height used to lift the name tag above the head (default 44, the 48px art).
export function externalFrameFor(speciesId) {
  const s = Object.values(externalArt.sprites).find(v => v.kind === "combat" && v.active && v.species === Number(speciesId));
  return s ? { frame: s.frame, figure: s.figure ?? 44 } : null;
}
// Active external monster slot ("acorn", "kkureutan") or null.
export function externalMonster(id) {
  const s = externalArt.sprites[id];
  return s?.kind === "monster" && s.active ? s : null;
}
export const monsterTextureKey = id => "ext-" + id;
// Call from Scene.preload(): loads active external monster sheets as 48px/64px spritesheets.
export function preloadExternalMonsters(scene) {
  for (const id of Object.keys(externalArt.sprites)) {
    const m = externalMonster(id);
    if (m && !scene.textures.exists(monsterTextureKey(id))) {
      scene.load.spritesheet(monsterTextureKey(id), assetUrl(m.url), { frameWidth: m.frame, frameHeight: m.frame });
    }
  }
}

// Active HUD frames become CSS variables + a class; hud-theme.css switches the 9-slice on.
export function applyHudFrames(root = globalThis.document?.documentElement) {
  if (!root) return;
  for (const [id, f] of Object.entries(externalArt.hudFrames)) {
    root.classList.toggle("ext-frame-" + id, !!f.active);
    if (f.active) {
      root.style.setProperty(`--ext-${id}-image`, `url("${assetUrl(f.url)}")`);
      root.style.setProperty(`--ext-${id}-slice`, String(f.slice));
      root.style.setProperty(`--ext-${id}-bw`, String(f.borderPx ?? f.slice));
    } else {
      for (const k of ["image", "slice", "bw"]) root.style.removeProperty(`--ext-${id}-${k}`);
    }
  }
}
// ?debug=1 helpers: a plain summary (also in __GM_DEBUG__.snapshot().art) and a small overlay listing every slot.
export function artDebugSummary() {
  const status = m => Object.fromEntries(Object.entries(m).map(([id, v]) => [id, v.active ? "active" : v.status]));
  const sprites = status(externalArt.sprites), hudFrames = status(externalArt.hudFrames);
  return {
    loaded: externalArt.loaded, timedOut: externalArt.timedOut, timeoutMs: slots.timeoutMs, sprites, hudFrames,
    active: [...Object.entries(sprites), ...Object.entries(hudFrames)].filter(([, v]) => v === "active").map(([k]) => k),
  };
}
export function artDebugLines(sum = artDebugSummary()) {
  const row = (id, v) => `${v === "active" ? "●" : "○"} ${id}: ${v}`;
  return [
    `external art ${sum.loaded ? "checked" : "pending"}${sum.timedOut ? ` · TIMED OUT (${sum.timeoutMs}ms) → built-in art` : ""}`,
    ...Object.entries(sum.sprites).map(([k, v]) => row(k, v)),
    ...Object.entries(sum.hudFrames).map(([k, v]) => row("hud-" + k, v)),
  ];
}
export function mountArtDebug(doc = globalThis.document) {
  if (!doc) return null;
  let box = doc.getElementById("artDebug");
  if (!box) { box = doc.createElement("aside"); box.id = "artDebug"; box.setAttribute("aria-hidden", "true"); doc.body.append(box); }
  const sum = artDebugSummary();
  box.textContent = artDebugLines(sum).join("\n");
  box.dataset.active = sum.active.join(",");
  box.dataset.timedOut = String(sum.timedOut);
  return box;
}
export { slots as ART_SLOTS, palette as ART_PALETTE };
