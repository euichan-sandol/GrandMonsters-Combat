// Tiny integer pixel rasteriser for the SD sprites. No anti-aliasing, no resampling.
export const BLACK = '#000000';
export class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Array(w * h).fill(null); }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.px[y * this.w + x]; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  ellipse(cx, cy, rx, ry, c) {
    for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) for (let x = Math.ceil(cx - rx); x <= Math.floor(cx + rx); x++)
      if (((x - cx) / (rx + .4)) ** 2 + ((y - cy) / (ry + .4)) ** 2 <= 1) this.set(x, y, c);
  }
  line(x0, y0, x1, y1, t, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), o = Math.floor((t - 1) / 2);
    for (let k = 0; k <= n; k++) this.rect(Math.round(x0 + (x1 - x0) * k / n) - o, Math.round(y0 + (y1 - y0) * k / n) - o, t, t, c);
  }
  poly(pts, c) {
    const ys = pts.map(p => p[1]);
    for (let y = Math.ceil(Math.min(...ys)); y <= Math.floor(Math.max(...ys)); y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x <= Math.round(xs[i + 1]); x++) this.set(x, y, c);
    }
  }
  // 1px outer outline in `color` (pure black by default), 4-neighbour.
  outline(color = BLACK) {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.get(x, y) &&
      (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1))) add.push([x, y]);
    for (const [x, y] of add) this.set(x, y, color);
    return this;
  }
  blit(o, dx = 0, dy = 0) { for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const c = o.get(x, y); if (c) this.set(x + dx, y + dy, c); } }
  mirror() { const g = new Grid(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) g.px[y * this.w + (this.w - 1 - x)] = this.get(x, y); return g; }
  // Replace every opaque non-outline pixel (used for the hit flash).
  tint(color) { for (let i = 0; i < this.px.length; i++) if (this.px[i] && this.px[i] !== BLACK) this.px[i] = color; return this; }
  clipped() { return 0; }
  toRgba() {
    const out = new Uint8Array(this.w * this.h * 4);
    this.px.forEach((c, i) => { if (!c) return; const n = parseInt(c.slice(1), 16); out[i * 4] = n >> 16; out[i * 4 + 1] = (n >> 8) & 255; out[i * 4 + 2] = n & 255; out[i * 4 + 3] = 255; });
    return out;
  }
}
// Copy a 48px (or any) frame into a larger sheet grid.
export function blitSheet(sheet, frame, col, row, size) { sheet.blit(frame, col * size, row * size); }
