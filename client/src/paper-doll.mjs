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
const FALLBACK = { base: 0x8d8d99, light: 0xbdbdc9, dark: 0x5a5a66, trim: 0xe0e0e8, kind: "cloth" };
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
// Draws the armor and helmet layers of one actor for its current frame. Pass looks as null to hide a layer.
export function drawGearLayers(g, b, { flipX, ox, oy, armor, helm }) {
  g.clear();
  if (!b || (!armor && !helm)) return;
  const F = b.F, head = flipX ? mirror(b.head, F) : b.head, torso = flipX ? mirror(b.torso, F) : b.torso;
  const px = (x, y, w, h, c) => g.fillStyle(c, 1).fillRect(ox + x, oy + y, w, h);
  // A shaded block with rounded corners (rows inset by `inset[i]`) and a 1px black outline, drawn row by row.
  const shape = (x0, y0, w, h, inset, c) => {
    for (let i = 0; i < h; i++) { const n = inset[i] ?? 0, rx = x0 + n, rw = w - 2 * n;
      px(rx - 1, y0 + i, 1, 1, 0x000000); px(rx + rw, y0 + i, 1, 1, 0x000000); // left and right edge of this row
      px(rx, y0 + i, rw, 1, i === 0 ? c.light : i >= h - 1 ? c.dark : c.base); }
    const top = inset[0] ?? 0, bot = inset[h - 1] ?? 0; px(x0 + top, y0 - 1, w - 2 * top, 1, 0x000000); px(x0 + bot, y0 + h, w - 2 * bot, 1, 0x000000);
  };
  if (armor && torso) { // chest piece with shoulders: shoulders stick out one pixel at the top, a belt line near the bottom
    const w = torso[1] - torso[0] + 1, x0 = torso[0], y0 = b.top + Math.floor(b.H * 0.58), h = Math.max(5, Math.floor(b.H * 0.22));
    shape(x0, y0, w, h, [1, 0, 0, 0, 1], armor);
    px(x0 + 1, y0 + h - 2, w - 2, 1, armor.dark); // belt
    if (armor.kind === "chain") for (let x = x0 + 2; x < x0 + w - 2; x += 2) for (let y = y0 + 1; y < y0 + h - 2; y += 2) px(x, y, 1, 1, armor.dark);
    else px(x0 + Math.floor(w / 2), y0 + 1, 1, h - 3, armor.light);
    if (armor.kind === "plate") { px(x0, y0, 2, 2, armor.trim); px(x0 + w - 2, y0, 2, 2, armor.trim); px(x0 + Math.floor(w / 2) - 1, y0 + h - 2, 3, 1, armor.trim); }
  }
  if (helm && head) { // helmet: a rounded dome on the top of the head; the brim line sits just above the eyes, the crown adds points
    const w = head[1] - head[0] - 3, x0 = head[0] + 2, y0 = b.top, h = Math.max(4, Math.floor(b.H * (helm.kind === "cap" ? 0.19 : 0.24)));
    shape(x0, y0, w, h, [3, 1, 1, 0, 0, 0], helm);
    px(x0, y0 + h - 1, w, 1, helm.dark);
    if (helm.kind === "crown") for (let i = 0; i < 3; i++) { const x = x0 + 3 + Math.floor(i * (w - 7) / 2); px(x - 1, y0 - 4, 3, 4, 0x000000); px(x, y0 - 3, 1, 3, helm.trim); }
    if (helm.kind === "helm") { px(x0 + Math.floor(w / 2), y0 + 1, 1, h - 2, helm.trim); px(x0 + 2, y0 + 1, 2, 1, helm.trim); }
    if (helm.kind === "cap") px(x0 + 3, y0 + 1, w - 6, 1, helm.trim);
  }
}
