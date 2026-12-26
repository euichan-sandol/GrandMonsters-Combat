import { W, H, MAIN_ROAD, WEST_BRANCH, EAST_BRANCH, TREES, DECOR, BRIDGE, hash, waterCenter, waterHalf, CLIFF } from './field-terrain.mjs';

const world = document.querySelector('#world');
const SPRITES = { tree:[435,8,137,158], bush:[778,269,91,55], flower:[542,177,98,61], rock:[437,186,70,45], mushroom:[1484,402,85,64] };

function smooth(pts, per = 12) {
  const out = [], p = [pts[0], ...pts, pts.at(-1)];
  for (let i = 1; i < p.length - 2; i++) for (let k = 0; k < per; k++) {
    const t = k / per, t2 = t * t, t3 = t2 * t;
    out.push([0, 1].map(c => 0.5 * (2 * p[i][c] + (-p[i-1][c] + p[i+1][c]) * t + (2 * p[i-1][c] - 5 * p[i][c] + 4 * p[i+1][c] - p[i+2][c]) * t2 + (-p[i-1][c] + 3 * p[i][c] - 3 * p[i+1][c] + p[i+2][c]) * t3)));
  }
  out.push(pts.at(-1));
  return out;
}
const ROADS = [[smooth(MAIN_ROAD), 9], [smooth(WEST_BRANCH), 6.5], [smooth(EAST_BRANCH), 6.5]];
function roadDist(x, y) {
  let best = 1e9;
  for (const [pts, w] of ROADS) for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)) : 0;
    const d = Math.hypot(x - ax - vx * t, y - ay - vy * t) - w;
    if (d < best) best = d;
  }
  return best;
}
// 부드러운 값 노이즈(격자 경계 없음)
const fade = t => t * t * (3 - 2 * t);
function smoothNoise(x, y, cell, seed) {
  const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = fade(gx - x0), fy = fade(gy - y0);
  const a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed), c = hash(x0, y0 + 1, seed), e = hash(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy;
}

const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
const GRASS = [0x8dc04e, 0x94c654, 0x88ba4a, 0x9bcb5a].map(hex);
const DIRT = [0xc4a574, 0xbb9b69, 0xcaae7e].map(hex);
const WATER = [0x3fa7a8, 0x4db5b3, 0x378f93].map(hex);

function paintGround(ctx) {
  const img = ctx.createImageData(W, H), d = img.data;
  const set = (i, c) => { d[i] = c[0]; d[i+1] = c[1]; d[i+2] = c[2]; d[i+3] = 255; };
  const grassMask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const wd = Math.abs(x - waterCenter(y)) - waterHalf(y);
    if (wd < 0) {
      let c = WATER[0];
      if (wd > -2) c = WATER[2];
      else if (hash(x >> 3, y >> 2, 3) < 0.07 && y % 4 === 0 && (x & 7) >= 2 && (x & 7) <= 4) c = [0xc8, 0xee, 0xea];
      set(i, c); continue;
    }
    if (wd < CLIFF) {
      const t = wd / CLIFF;
      let c = t < 0.35 ? [0x8a, 0x6a, 0x45] : t > 0.8 ? [0x9c, 0xc9, 0x5a] : [0xa2, 0x7d, 0x50];
      set(i, c); continue;
    }
    const rd = roadDist(x, y) + (hash(x, y, 6) - 0.5) * 3.2;
    if (rd < 0) {
      const dn = smoothNoise(x, y, 28, 7);
      let c = DIRT[dn < 0.3 ? 1 : dn > 0.7 ? 2 : 0];
      if (rd > -1.3) c = [0xa6, 0x85, 0x58];
      else if (hash(x, y, 9) < 0.006) c = [0x97, 0x78, 0x4e];
      set(i, c); continue;
    }
    const gn = smoothNoise(x, y, 40, 1) - 0.5;
    let c = [0x91 + Math.round(gn * 8), 0xc4 + Math.round(gn * 8), 0x51 + Math.round(gn * 6)];
    if (rd < 1.5) c = c.map(v => v * 0.94 | 0);
    set(i, c);
    grassMask[y * W + x] = 1;
  }
  ctx.putImageData(img, 0, 0);
  // 드문 풀 무늬(잔디 위에만)
  ctx.fillStyle = '#76a842';
  for (let y = 2; y < H - 3; y += 3) for (let x = 2; x < W - 4; x += 3) {
    if (hash(x, y, 12) < 0.02 && grassMask[y * W + x] && grassMask[(y + 1) * W + x + 2]) {
      ctx.fillRect(x, y, 1, 2); ctx.fillRect(x + 2, y + 1, 1, 1);
    }
  }
  // 다리
  const x0 = Math.floor(waterCenter((BRIDGE.top + BRIDGE.bottom) / 2) - 28), x1 = x0 + 56;
  for (let x = x0; x < x1; x++) {
    ctx.fillStyle = x % 4 === 0 ? '#6b4423' : x % 2 ? '#a57c46' : '#b58a52';
    ctx.fillRect(x, BRIDGE.top + 1, 1, BRIDGE.bottom - BRIDGE.top - 1);
  }
  ctx.fillStyle = '#5a3a1e'; ctx.fillRect(x0, BRIDGE.top, x1 - x0, 2); ctx.fillRect(x0, BRIDGE.bottom - 1, x1 - x0, 2);
  ctx.fillStyle = '#d0a56a';
  for (let x = x0; x < x1; x += 8) { ctx.fillRect(x, BRIDGE.top - 2, 2, 4); ctx.fillRect(x, BRIDGE.bottom - 1, 2, 4); }
}

// 소품: 가장자리에서 이어진 배경색을 제거해 사각형 잔디 조각이 남지 않게 한다.
function cutSprite(src, [sx, sy, sw, sh], isTree) {
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  const img = g.getImageData(0, 0, sw, sh), d = img.data;
  const corners = [[0,0],[sw-1,0],[0,sh-1],[sw-1,sh-1]].map(([x,y]) => [d[(y*sw+x)*4], d[(y*sw+x)*4+1], d[(y*sw+x)*4+2]]);
  const close = i => corners.some(c0 => Math.abs(d[i]-c0[0]) + Math.abs(d[i+1]-c0[1]) + Math.abs(d[i+2]-c0[2]) < 60) || (!isTree && d[i]+d[i+1]+d[i+2] < 90);
  const seen = new Uint8Array(sw * sh), stack = [];
  const push = (x, y) => { if (x < 0 || y < 0 || x >= sw || y >= sh) return; const k = y * sw + x; if (seen[k] || !close(k * 4)) return; seen[k] = 1; stack.push(k); };
  for (let x = 0; x < sw; x++) { push(x, 0); push(x, sh - 1); }
  for (let y = 0; y < sh; y++) { push(0, y); push(sw - 1, y); }
  while (stack.length) { const k = stack.pop(), x = k % sw, y = (k / sw) | 0; push(x+1,y); push(x-1,y); push(x,y+1); push(x,y-1); }
  for (let k = 0; k < sw * sh; k++) if (seen[k]) d[k * 4 + 3] = 0;
  // 가장자리 한 겹 침식으로 잔디 테두리 제거
  const a = new Uint8Array(sw * sh); for (let k = 0; k < sw * sh; k++) a[k] = d[k*4+3];
  for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) { const k = y * sw + x; if (a[k] && (!a[k-1] || !a[k+1] || !a[k-sw] || !a[k+sw])) d[k*4+3] = 0; }
  if (isTree) { // 나무 윤곽 마스크: 수관 타원 + 줄기 사각형만 남긴다
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const e = ((x - sw / 2) / (sw * 0.5)) ** 2 + ((y - sh * 0.4) / (sh * 0.42)) ** 2 <= 1;
      const tr = x >= sw * 0.38 && x <= sw * 0.62 && y > sh * 0.6;
      if (!e && !tr) d[(y * sw + x) * 4 + 3] = 0;
    }
  }
  // 가장 큰 연결 요소만 유지
  const lab = new Int32Array(sw * sh); let best = 0, bestN = 0, n = 0;
  for (let s = 0; s < sw * sh; s++) {
    if (lab[s] || !d[s * 4 + 3]) continue;
    n++; let cnt = 0; const st = [s]; lab[s] = n;
    while (st.length) {
      const k = st.pop(); cnt++; const x = k % sw, y = (k / sw) | 0;
      for (const [nx, ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
        if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
        const q = ny * sw + nx; if (!lab[q] && d[q * 4 + 3]) { lab[q] = n; st.push(q); }
      }
    }
    if (cnt > bestN) { bestN = cnt; best = n; }
  }
  for (let k = 0; k < sw * sh; k++) if (lab[k] !== best) d[k * 4 + 3] = 0;
  g.putImageData(img, 0, 0);
  return c;
}

function paintProps(ctx, source) {
  const cut = {};
  for (const k in SPRITES) cut[k] = cutSprite(source, SPRITES[k], k === 'tree');
  const items = [
    ...DECOR.map(([k, x, y]) => ({ k, x, y, s: k === 'bush' ? 0.36 : 0.32, f: hash(x, y, 20) < 0.5 })),
    ...TREES.map(([x, y, s, f]) => ({ k: 'tree', x, y: y + 2, s, f })),
  ].sort((a, b) => a.y - b.y);
  for (const { k, x, y, s, f } of items) {
    const sp = cut[k], w = Math.max(1, Math.round(sp.width * s)), h = Math.max(1, Math.round(sp.height * s));
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (f) ctx.scale(-1, 1);
    ctx.drawImage(sp, -(w >> 1), -h, w, h);
    ctx.restore();
  }
}

const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d', { willReadFrequently: true });
ctx.imageSmoothingEnabled = false;
const publish = () => world.style.setProperty('--field-bg', 'url(' + canvas.toDataURL('image/png') + ')');
paintGround(ctx);
publish();
const sheet = new Image();
sheet.onload = () => { try { paintProps(ctx, sheet); publish(); } catch { /* 소품 없이 지형만 유지 */ } };
sheet.src = '/field-sprites.png';
