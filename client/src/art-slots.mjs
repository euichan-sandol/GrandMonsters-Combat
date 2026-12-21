// External art slots: optional PNGs dropped into /assets/external/. Each slot is validated by reading the
// real PNG header (the dev server answers unknown paths with index.html, so status codes prove nothing).
// Anything missing or wrongly sized is ignored and the built-in art stays in use.
import slots from "./art-slots.json" with { type: "json" };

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

export const externalArt = { sprites: {}, hudFrames: {}, loaded: false };

async function probe(file, fetcher) {
  try {
    const res = await fetcher(slots.dir + file, { cache: "no-cache" });
    return res.ok ? readPngSize(new Uint8Array(await res.arrayBuffer())) : null;
  } catch { return null; }
}

export async function loadExternalArt(fetcher = globalThis.fetch?.bind(globalThis)) {
  externalArt.sprites = {}; externalArt.hudFrames = {};
  if (!fetcher) return externalArt;
  for (const [id, spec] of Object.entries(slots.sprites)) {
    const size = await probe(spec.file, fetcher), status = validateSprite(spec, size);
    externalArt.sprites[id] = { ...spec, url: slots.dir + spec.file, size, status, active: status === "ok" };
  }
  for (const [id, spec] of Object.entries(slots.hudFrames)) {
    const size = await probe(spec.file, fetcher), status = validateFrame(spec, size);
    externalArt.hudFrames[id] = { ...spec, url: slots.dir + spec.file, size, status, active: status === "ok" };
  }
  externalArt.loaded = true;
  applyHudFrames();
  return externalArt;
}

// URL of an active external combat sheet for a species, or null.
export function externalSheetFor(speciesId) {
  return Object.values(externalArt.sprites).find(s => s.active && s.species === Number(speciesId))?.url ?? null;
}

// Active HUD frames become CSS variables + a class; hud-theme.css switches the 9-slice on.
export function applyHudFrames(root = globalThis.document?.documentElement) {
  if (!root) return;
  for (const [id, f] of Object.entries(externalArt.hudFrames)) {
    root.classList.toggle("ext-frame-" + id, !!f.active);
    if (f.active) {
      root.style.setProperty(`--ext-${id}-image`, `url("${f.url}")`);
      root.style.setProperty(`--ext-${id}-slice`, String(f.slice));
    } else {
      root.style.removeProperty(`--ext-${id}-image`); root.style.removeProperty(`--ext-${id}-slice`);
    }
  }
}
export { slots as ART_SLOTS };
