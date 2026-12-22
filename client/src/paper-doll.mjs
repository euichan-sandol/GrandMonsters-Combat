// Paper-doll layers drawn in code on top of the base body, frame by frame: shadow/aura (jobAura), base body (the sheet), armor, helmet, weapon.
// The overlay shapes are fitted to the body's own pixels of the CURRENT frame (head and torso extents measured once per sheet),
// and mirrored when the sprite is flipped, so they bob, turn and flip together with the body in every facing.
// Temporary pixel parts: simple shaded silhouettes coloured per item until real part art exists.
const ARMOR_LOOKS = {
  "cloth-tunic": { base: 0x6f93c9, light: 0x9bb8e6, dark: 0x45639a, trim: 0xdfe8f7, kind: "cloth" },
  "chain-mail": { base: 0x9aa4b2, light: 0xc9d0da, dark: 0x606a78, trim: 0xe9eef5, kind: "chain" },
  "boss-plate": { base: 0xc23a63, light: 0xe8678a, dark: 0x7a1f3c, trim: 0xffd45a, kind: "plate" },
};
const HELM_LOOKS = {
  "leather-cap": { base: 0x8a5a2b, light: 0xb07d44, dark: 0x573616, trim: 0xd9b377, kind: "cap" },
  "iron-helm": { base: 0x9aa4b2, light: 0xc9d0da, dark: 0x606a78, trim: 0xe9eef5, kind: "helm" },
  "kkureutan-crown": { base: 0xffd24a, light: 0xfff0a0, dark: 0xb8862a, trim: 0xff6b9a, kind: "crown" },
};
const SHIELD_LOOKS = {
  "wood-shield": { base: 0x9a6a36, light: 0xc79a5e, dark: 0x5e3b1a, trim: 0xb9c2cf, kind: "round" },
};
const FALLBACK = { base: 0x8d8d99, light: 0xbdbdc9, dark: 0x5a5a66, trim: 0xe0e0e8, kind: "cloth" };
export const shieldLook = (id) => (id ? SHIELD_LOOKS[id] ?? { ...FALLBACK, base: 0x8a6a3a, kind: "round" } : null);
export const armorLook = (id) => (id ? ARMOR_LOOKS[id] ?? FALLBACK : null);
export const helmLook = (id) => (id ? HELM_LOOKS[id] ?? { ...FALLBACK, kind: "helm" } : null);

const cache = new Map(); // texture key -> per-frame measurements
// Per frame: figure top/height, head x-range (top third) and torso x-range (rows of the chest), from the sheet's own alpha.
export function frameBounds(scene, key) {
  if (cache.has(key)) return cache.get(key);
  const tex = scene.textures.get(key), src = tex?.getSourceImage?.();
  if (!src || !src.width) return null;
  const canvas = document.createElement("canvas"); canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(src, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data, W = canvas.width;
  const F = tex.get(0).width;
  const cols = Math.floor(W / F), rows = Math.floor(canvas.height / F), out = [];
  const span = (cx, cy, y0, y1) => { let l = F, r = -1; for (let y = y0; y <= y1; y++) for (let x = 0; x < F; x++) if (data[((cy + y) * W + cx + x) * 4 + 3] > 0) { if (x < l) l = x; if (x > r) r = x; } return r < 0 ? null : [l, r]; };
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const cx = col * F, cy = row * F; let top = -1, bottom = -1;
    for (let y = 0; y < F; y++) { let any = false; for (let x = 0; x < F && !any; x++) any = data[((cy + y) * W + cx + x) * 4 + 3] > 0; if (any) { if (top < 0) top = y; bottom = y; } }
    if (top < 0) { out.push(null); continue; }
    const H = bottom - top + 1, head = span(cx, cy, top, top + Math.floor(H * 0.34)), torso = span(cx, cy, top + Math.floor(H * 0.58), top + Math.floor(H * 0.78));
    out.push({ top, H, F, head, torso: torso ?? head });
  }
  cache.set(key, out); return out;
}

const mirror = (r, F) => (r ? [F - 1 - r[1], F - 1 - r[0]] : r);
// Draws the armor, helmet and shield layers of one actor for its current frame, following the body's facing.
// dir = "east" | "west" | "north" | "south" (the sheet row); `face` below is -1 / 0 / +1 on screen after flipping (0 = front or back view).
export function drawGearLayers(g, b, { flipX, dir = "south", ox, oy, armor, helm, shield }) {
  g.clear();
  if (!b || (!armor && !helm && !shield)) return;
  const F = b.F, head = flipX ? mirror(b.head, F) : b.head, torso = flipX ? mirror(b.torso, F) : b.torso;
  const face = (dir === "east" ? 1 : dir === "west" ? -1 : 0) * (flipX ? -1 : 1), back = dir === "north";
  const px = (x, y, w, h, c) => g.fillStyle(c, 1).fillRect(ox + x, oy + y, w, h);
  const K = 0x000000;
  // A shaded block with rounded corners (rows inset by `inset[i]`) and a 1px black outline, drawn row by row.
  const shape = (x0, y0, w, h, inset, c) => {
    for (let i = 0; i < h; i++) { const n = inset[i] ?? 0, rx = x0 + n, rw = w - 2 * n;
      px(rx - 1, y0 + i, 1, 1, K); px(rx + rw, y0 + i, 1, 1, K);
      px(rx, y0 + i, rw, 1, i === 0 ? c.light : i >= h - 1 ? c.dark : c.base); }
    const top = inset[0] ?? 0, bot = inset[h - 1] ?? 0; px(x0 + top, y0 - 1, w - 2 * top, 1, K); px(x0 + bot, y0 + h, w - 2 * bot, 1, K);
  };
  if (armor && torso) { // chest piece: collar, pauldrons, belt; chain gets a mesh, plate a gold crest
    const w = torso[1] - torso[0] + 1, x0 = torso[0], y0 = b.top + Math.floor(b.H * 0.58), h = Math.max(6, Math.floor(b.H * 0.24));
    shape(x0, y0, w, h, [1, 0, 0, 0, 0, 1], armor);
    px(x0 + 1, y0 + h - 2, w - 2, 1, armor.dark); px(x0 + Math.floor(w / 2) - 1, y0 + h - 2, 3, 1, armor.trim); // belt + buckle
    if (armor.kind === "chain") for (let x = x0 + 2; x < x0 + w - 2; x += 2) for (let y = y0 + 2; y < y0 + h - 2; y += 2) px(x + (((y - y0) >> 1) & 1), y, 1, 1, armor.dark);
    else if (face === 0 && !back) px(x0 + Math.floor(w / 2), y0 + 1, 1, h - 3, armor.dark); // front seam
    if (armor.kind === "plate") px(x0 + Math.floor(w / 2) - 1, y0 + 2, 3, 2, armor.trim);
    if (!back || true) { // pauldrons stick out at the shoulders (one only from the side)
      const pauld = (x) => { shape(x, y0 - 1, 4, 3, [1, 0, 0], armor); };
      if (face === 0) { pauld(x0 - 3); pauld(x0 + w - 1); } else pauld(face > 0 ? x0 + Math.floor(w / 2) - 2 : x0 + Math.floor(w / 2) - 1);
    }
  }
  if (shield && torso) { // round shield on the arm: left of the body in front view, right in back view, in front of the torso from the side
    const r = shield, d = 9, cy = b.top + Math.floor(b.H * 0.62);
    const cx = face === 0 ? (back ? torso[1] - 3 : torso[0] - 6) : (face > 0 ? torso[0] + Math.floor((torso[1] - torso[0]) / 2) + 3 : torso[0] + Math.floor((torso[1] - torso[0]) / 2) - 8);
    shape(cx, cy - 4, d, d, [3, 1, 0, 0, 0, 0, 0, 1, 3], r);
    px(cx + 2, cy - 2, d - 4, d - 4, r.base); px(cx + 3, cy - 1, d - 6, d - 6, r.light); px(cx + 4, cy, 1, 1, r.trim); // boss
    px(cx + 1, cy - 3, 1, 1, r.trim); px(cx + d - 2, cy - 3, 1, 1, r.trim);
  }
  if (helm && head) { // helmet: dome over the hair, face left open (front/side), neck guard at the back, cheek plates, nose guard
    const l = head[0] + 3, r = head[1] - 3, w = r - l + 1, y0 = b.top, dome = Math.max(helm.kind === "crown" ? 3 : 5, Math.floor(b.H * (helm.kind === "cap" ? 0.22 : helm.kind === "crown" ? 0.13 : 0.28)));
    shape(l + 1, y0, w - 2, dome, [4, 2, 1, 1, 0, 0, 0, 0], helm);
    px(l + 4, y0 + 1, 3, 1, helm.light);
    if (helm.kind === "helm" || helm.kind === "cap") px(l + 1, y0 + dome - 1, w - 2, 1, helm.dark); // brim
    const down = helm.kind === "crown" ? y0 + dome : y0 + Math.floor(b.H * 0.5);
    if (back && helm.kind !== "crown") shape(l + 2, y0 + dome, w - 4, down - y0 - dome, [0, 0, 1, 1, 2, 2], helm); // neck guard
    else if (helm.kind === "crown") { /* a band only: the face and hair stay visible */ }
    else if (face === 0) { // cheek plates either side of the face and a nose bar
      for (const x of [l + 1, r - 3]) shape(x, y0 + dome, 3, down - y0 - dome, [0, 0, 0, 1, 1, 1], helm);
      if (helm.kind === "helm") px(Math.floor((l + r) / 2), y0 + dome, 1, 5, helm.trim);
    } else { // side view: covers the back of the head, a small cheek plate on the face side
      const bx = face > 0 ? l + 1 : r - 9, fx = face > 0 ? r - 4 : l + 2;
      shape(bx, y0 + dome, 9, down - y0 - dome, [0, 0, 1, 1, 2, 3], helm); shape(fx, y0 + dome, 3, Math.max(2, down - y0 - dome - 3), [0, 0, 1], helm);
    }
    if (helm.kind === "crown") for (let i = 0; i < 3; i++) { const x = l + 3 + Math.floor(i * (w - 9) / 2); px(x - 1, y0 - 4, 3, 4, K); px(x, y0 - 3, 1, 3, helm.trim); }
    if (helm.kind === "helm") px(Math.floor((l + r) / 2), y0 + 1, 1, dome - 2, helm.trim);
  }
}

// ---- sprite parts (Gemini-made pixel art, cut and scaled by art-src/gear-parts/build.py) ----
// Items that have a drawn part: item id -> part family. Everything else keeps the code-drawn silhouette above.
const ARMOR_PARTS = { "chain-mail": "mail", "cloth-tunic": "leather" };
const HELM_PARTS = { "iron-helm": "helm" };
export const armorPartOf = (id) => ARMOR_PARTS[id] ?? null;
export const helmPartOf = (id) => HELM_PARTS[id] ?? null;
// Where to put a part image for the current frame: which atlas frame, its top-left in the frame's cell, and whether to flip it.
// Parts are centred on the measured head / torso of THIS frame, so they move with the body in every facing.
export function partPlacement(b, kind, family, { flipX, dir }, size) {
  if (!b) return null;
  const F = b.F, head = flipX ? mirror(b.head, F) : b.head, torso = flipX ? mirror(b.torso, F) : b.torso;
  const face = (dir === "east" ? 1 : dir === "west" ? -1 : 0) * (flipX ? -1 : 1);
  const view = dir === "north" ? "back" : face === 0 ? "front" : "side", name = `${family}_${view}`, [w, h] = size(name) ?? [0, 0];
  if (!w) return null;
  const span = kind === "helm" ? head : torso; if (!span) return null;
  const cx = Math.round((span[0] + span[1]) / 2) + (view === "side" ? 0 : 0);
  const y = kind === "helm" ? b.top + (view === "front" ? 1 : 3) : b.top + Math.floor(b.H * 0.58) - 3; // the front helm sits 2px higher so the eyes read clearly
  return { name, x: cx - Math.floor(w / 2), y, flip: view === "side" && face < 0 };
}

// ---- hair masking under a helmet ----
// With a helmet on, hair pixels of the head that stick out beyond the helmet's silhouette (spikes above it, strands behind or beside it) are
// removed from a copy of the body sheet. The silhouette is "filled" row by row, so hair seen through the open visor stays. One copy per sheet and helmet family.
const HAIR_MAX_ROW = 0.5; // only the head zone is touched, and only exact hair colours: skin, shadow skin and black outlines of face and neck stay
const HAIR = new Set(["a05732", "99522e", "69341b", "542c16", "844c27", "794023", "915c2c", "593a1c", "31170b"]);
const TOP_ONLY = new Set(["ab5f37", "ae813c", "e9b863", "d7864f", "000000"]); // hair highlights and outlines: removed only in the upper rows, never at the face and neck
const hex = (r, g, b) => ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
const isHair = (r, g, b, upper) => HAIR.has(hex(r, g, b)) || (upper && TOP_ONLY.has(hex(r, g, b)));
export function helmedTexture(scene, baseKey, family, atlasKey, atlasMeta) {
  const key = `${baseKey}-helm-${family}`;
  if (scene.textures.exists(key)) return key;
  const bounds = frameBounds(scene, baseKey), base = scene.textures.get(baseKey)?.getSourceImage?.(), atlas = scene.textures.get(atlasKey)?.getSourceImage?.();
  if (!bounds || !base || !atlas) return null;
  const F = bounds.find(Boolean)?.F ?? 64, W = base.width, H = base.height, cols = Math.floor(W / F);
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const ac = document.createElement("canvas"); ac.width = atlas.width; ac.height = atlas.height; const actx = ac.getContext("2d", { willReadFrequently: true }); actx.drawImage(atlas, 0, 0);
  const dirs = ["east", "west", "north", "south"], perDir = 6;
  bounds.forEach((b, idx) => {
    if (!b) return;
    const row = Math.floor(idx / cols), col = idx % cols, dir = dirs[Math.min(3, Math.floor(row / perDir))];
    const place = partPlacement(b, "helm", family, { flipX: false, dir }, (n) => atlasMeta.frames[n]?.slice(2)); if (!place) return;
    const fr = atlasMeta.frames[place.name], hd = actx.getImageData(fr[0], fr[1], fr[2], fr[3]).data;
    const spans = []; // per helmet row: [min x, max x] of its opaque pixels (mirrored when the part is flipped)
    for (let y = 0; y < fr[3]; y++) { let l = -1, r = -1; for (let x = 0; x < fr[2]; x++) if (hd[(y * fr[2] + x) * 4 + 3] > 0) { if (l < 0) l = x; r = x; } spans.push(l < 0 ? null : place.flip ? [fr[2] - 1 - r, fr[2] - 1 - l] : [l, r]); }
    const maxY = b.top + Math.floor(b.H * HAIR_MAX_ROW);
    for (let y = b.top; y <= maxY; y++) for (let x = 0; x < F; x++) {
      const i = ((row * F + y) * W + col * F + x) * 4; if (d[i + 3] === 0 || !isHair(d[i], d[i + 1], d[i + 2], y < b.top + Math.floor(b.H * 0.3))) continue;
      const s = spans[y - place.y], rx = x - place.x;
      if (!s || rx < s[0] || rx > s[1]) d[i + 3] = 0; // outside the helmet's filled silhouette: strands and spikes disappear
    }
  });
  ctx.putImageData(img, 0, 0);
  const tex = scene.textures.addCanvas(key, canvas); tex?.setFilter?.(1);
  for (let idx = 0; idx < cols * Math.floor(H / F); idx++) tex.add(idx, 0, (idx % cols) * F, Math.floor(idx / cols) * F, F, F);
  return key;
}
