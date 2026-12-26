// 바닥 그리기 공용 도구. 32x32 타일을 그대로 깔지 않는다.
// 바탕색 위에 타일에서 떼어 낸 풀·돌 무늬를 흩뿌리고, 재질 경계는 노이즈로 구불구불하게 잘라 낸다.
// 돌바닥·물은 코드 도트라 반복 격자가 생기지 않는다. 1px = 논리 1px (화면에는 확대해서 붙인다).

const rand = (x, y, s = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export { rand };
export function noise(x, y, scale, seed = 0) {
  const fx = x / scale, fy = y / scale, ix = Math.floor(fx), iy = Math.floor(fy);
  const ux = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), uy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
  const a = rand(ix, iy, seed), b = rand(ix + 1, iy, seed), c = rand(ix, iy + 1, seed), d = rand(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// ── 모양: (x,y) 에서 경계까지의 거리. 안이면 양수 ──
const shape = (fn, box) => Object.assign(fn, { box });
export const all = (W, H) => shape(() => 99, [0, 0, W, H]);
export const rect = (x0, y0, w, h) => shape((x, y) => Math.min(x - x0, x0 + w - x, y - y0, y0 + h - y), [x0, y0, x0 + w, y0 + h]);
export const oval = (cx, cy, rx, ry) => shape((x, y) => (1 - Math.hypot((x - cx) / rx, (y - cy) / ry)) * Math.min(rx, ry), [cx - rx, cy - ry, cx + rx, cy + ry]);
// 점마다 모든 구간을 재면 큰 바닥에서 몇 초씩 걸린다. 칸마다 가까운 구간만 적어 두고 그것만 잰다.
// 길에서 FAR px 넘게 떨어진 점은 -FAR 로 본다(경계 흔들림·테두리 폭은 모두 그보다 좁다).
const CELL = 32, FAR = 40;
export function path(points, width) {
  const r = width / 2, xs = points.map(p => p[0]), ys = points.map(p => p[1]), reach = r + FAR;
  const cells = new Map();
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], dx = bx - ax, dy = by - ay, seg = [ax, ay, dx, dy, dx * dx + dy * dy || 1];
    for (let cx = Math.floor((Math.min(ax, bx) - reach) / CELL); cx <= Math.floor((Math.max(ax, bx) + reach) / CELL); cx++)
      for (let cy = Math.floor((Math.min(ay, by) - reach) / CELL); cy <= Math.floor((Math.max(ay, by) + reach) / CELL); cy++) {
        const key = cx * 8192 + cy, list = cells.get(key);
        if (list) list.push(seg); else cells.set(key, [seg]);
      }
  }
  return shape((x, y) => {
    const list = cells.get(Math.floor(x / CELL) * 8192 + Math.floor(y / CELL));
    if (!list) return -FAR;
    let best = reach * reach;
    for (let i = 0; i < list.length; i++) {
      const g = list[i], px = x - g[0], py = y - g[1];
      let t = (px * g[2] + py * g[3]) / g[4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - g[2] * t, ey = py - g[3] * t, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return r - Math.sqrt(best);
  }, [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r]);
}
export const union = (...shapes) => shape((x, y) => {
  let best = -1e9;
  for (const s of shapes) if (x >= s.box[0] - 8 && x <= s.box[2] + 8 && y >= s.box[1] - 8 && y <= s.box[3] + 8) best = Math.max(best, s(x, y));
  return best;
}, [Math.min(...shapes.map(s => s.box[0])), Math.min(...shapes.map(s => s.box[1])), Math.max(...shapes.map(s => s.box[2])), Math.max(...shapes.map(s => s.box[3]))]);
export const minus = (a, b) => shape((x, y) => Math.min(a(x, y), -b(x, y)), a.box);

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function surface(W, H) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false;
  return { W, H, canvas, g };
}

// 모양 안의 픽셀을 color(x,y,d) 로 칠한다. wobble: 경계가 흔들리는 폭(px)
export function paint(s, area, color, { wobble = 0, seed = 1 } = {}) {
  const x0 = Math.max(0, Math.floor(area.box[0] - wobble)), y0 = Math.max(0, Math.floor(area.box[1] - wobble));
  const x1 = Math.min(s.W, Math.ceil(area.box[2] + wobble)), y1 = Math.min(s.H, Math.ceil(area.box[3] + wobble));
  if (x1 <= x0 || y1 <= y0) return;
  const data = s.g.getImageData(x0, y0, x1 - x0, y1 - y0), px = data.data;
  for (let y = y0, i = 0; y < y1; y++) for (let x = x0; x < x1; x++, i += 4) {
    let d = area(x + .5, y + .5);
    if (d < -wobble) continue;
    if (wobble && d < wobble) d += ((noise(x, y, 13, seed) - .5) * 1.5 + (noise(x, y, 4, seed + 1) - .5) * .5) * wobble;
    if (d <= 0) continue;
    const c = color(x, y, d);
    if (!c) continue;
    const a = c[3] ?? 1;
    for (let k = 0; k < 3; k++) px[i + k] = a === 1 ? c[k] : px[i + k] * (1 - a) + c[k] * a;
    px[i + 3] = 255;
  }
  s.g.putImageData(data, x0, y0);
}

// 타일들에서 바탕색과 무늬 조각(풀 포기·덤불·돌멩이)을 떼어 낸다
export function material(images) {
  const sum = [0, 0, 0], details = [];
  let n = 0;
  for (const img of images.filter(Boolean)) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const t = c.getContext('2d', { willReadFrequently: true }); t.drawImage(img, 0, 0);
    const { width: w, height: h } = c, px = t.getImageData(0, 0, w, h).data, count = new Map();
    for (let i = 0; i < px.length; i += 4) { const k = (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3; count.set(k, (count.get(k) ?? 0) + 1); }
    const k = [...count].sort((a, b) => b[1] - a[1])[0][0], mode = [(k >> 10) * 8 + 4, (k >> 5 & 31) * 8 + 4, (k & 31) * 8 + 4];
    const far = i => Math.abs(px[i] - mode[0]) + Math.abs(px[i + 1] - mode[1]) + Math.abs(px[i + 2] - mode[2]) > 34;
    const seen = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) {
      if (!far(p * 4)) { sum[0] += px[p * 4]; sum[1] += px[p * 4 + 1]; sum[2] += px[p * 4 + 2]; n++; continue; }
      if (seen[p]) continue;
      const todo = [p], found = []; seen[p] = 1;
      while (todo.length) {
        const q = todo.pop(), x = q % w, y = q / w | 0; found.push([x, y]);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, m = ny * w + nx;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[m] && far(m * 4)) { seen[m] = 1; todo.push(m); }
        }
      }
      if (found.length < 3 || found.length > 520) continue;
      const bx = Math.min(...found.map(f => f[0])), by = Math.min(...found.map(f => f[1]));
      const piece = document.createElement('canvas');
      piece.width = Math.max(...found.map(f => f[0])) - bx + 1; piece.height = Math.max(...found.map(f => f[1])) - by + 1;
      // 타일 끝에서 잘린 덩어리·네모에 가까운 덩어리는 네모 자국이 남으므로 쓰지 않는다
      if (piece.width > 22 || piece.height > 22 || (found.length > 60 && found.length > piece.width * piece.height * .72)) continue;
      if (found.length > 24 && found.some(([x, y]) => x === 0 || y === 0 || x === w - 1 || y === h - 1)) continue;
      const pg = piece.getContext('2d'), out = pg.createImageData(piece.width, piece.height);
      for (const [x, y] of found) out.data.set(px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), ((y - by) * piece.width + x - bx) * 4);
      pg.putImageData(out, 0, 0); details.push(piece);
    }
  }
  return { base: n ? sum.map(v => Math.round(v / n)) : [128, 128, 128], details };
}

// 넓은 얼룩: 밝기 세 단계를 점 섞기로 이어 붙인다
const tone = (x, y, seed, strength) => {
  const v = noise(x, y, 68, seed) * .72 + noise(x, y, 23, seed + 9) * .28;
  const level = Math.floor(v * 4 + (rand(x >> 1, y >> 1, seed) - .5) * .35);
  return 1 + (level - 1.5) * strength;
};

// 바탕을 칠한다. rim: 가장자리 어두운 선, lip: 그 안쪽 밝은 선
// color 함수의 가장자리 width px 를 점점 투명하게
export const soft = (color, width) => !width ? color : (x, y, d) => {
  const c = color(x, y, d);
  if (!c || d >= width) return c;
  const t = d / width;
  return [c[0], c[1], c[2], (c[3] ?? 1) * t * t * (3 - 2 * t)];
};

export function ground(s, area, mat, { wobble = 0, seed = 1, shade = .028, rim, lip, tint, feather = 0 } = {}) {
  const base = tint ? mat.base.map((v, k) => v * (1 - tint[3]) + tint[k] * tint[3]) : mat.base;
  const edge = rim && rgb(rim), light = lip && rgb(lip);
  paint(s, area, soft((x, y, d) => {
    if (edge && d < 1.8) return edge;
    if (light && d < 3.4) return light;
    const t = tone(x, y, seed, shade);
    return [base[0] * t, base[1] * t, base[2] * t];
  }, feather), { wobble, seed });
}

// 무늬 조각 흩뿌리기. 칸 안에서 위치·좌우를 섞고, 뭉치고 비는 곳이 생기게 밀도를 노이즈로 흔든다
export function scatter(s, area, mat, { cell = 17, chance = .55, seed = 5, margin = 3, clump = .7, filter } = {}) {
  if (!mat.details.length) return;
  const g = s.g;
  for (let cy = Math.floor(area.box[1] / cell); cy * cell < Math.min(s.H, area.box[3]); cy++)
    for (let cx = Math.floor(area.box[0] / cell); cx * cell < Math.min(s.W, area.box[2]); cx++) {
      const density = chance * (1 - clump + clump * 2 * noise(cx * cell, cy * cell, 90, seed));
      if (rand(cx, cy, seed) > density) continue;
      const x = Math.round((cx + rand(cx, cy, seed + 1)) * cell), y = Math.round((cy + rand(cx, cy, seed + 2)) * cell);
      if (area(x, y) < margin) continue;
      const piece = mat.details[rand(cx, cy, seed + 3) * mat.details.length | 0];
      if (filter && !filter(piece, x, y)) continue;
      if (rand(cx, cy, seed + 4) < .5) { g.save(); g.translate(x, 0); g.scale(-1, 1); g.drawImage(piece, -piece.width >> 1, y - (piece.height >> 1)); g.restore(); }
      else g.drawImage(piece, x - (piece.width >> 1), y - (piece.height >> 1));
    }
}

// 흙길: 구불구불한 가장자리 + 어두운 테 + 자갈. tufts 를 주면 풀이 길 가장자리를 덮는다
export function road(s, area, mat, { rim = '#94703f', lip, wobble = 4, seed = 21, tufts, pebbles = .25 } = {}) {
  ground(s, area, mat, { wobble, seed, rim, lip, shade: .03 });
  scatter(s, area, mat, { cell: 15, chance: pebbles, seed: seed + 3, margin: 6 });
  if (tufts) scatter(s, shape((x, y) => 4 - Math.abs(area(x, y)), area.box), tufts, { cell: 9, chance: .42, seed: seed + 7, margin: 1, clump: .4 });
}

// 코드 도트 돌바닥. size: 돌 크기, square: 1 이면 네모난 판석, 0 이면 둥근 자갈 배치
export function stones(s, area, { size = 10, colors, mortar, square = 0, gap = 1.1, wobble = 0, seed = 31, rim, moss }) {
  const fills = colors.map(rgb), joint = rgb(mortar), edge = rim && rgb(rim), green = moss && rgb(moss);
  const rowH = square ? size * .82 : size * .86;
  const site = (cx, cy) => [(cx + (cy & 1) * .5 + .5 + (rand(cx, cy, seed) - .5) * (square ? .28 : .7)) * size, (cy + .5 + (rand(cx, cy, seed + 1) - .5) * (square ? .12 : .6)) * rowH];
  const sites = new Map(), at = (cx, cy) => { const k = cx * 8192 + cy; let v = sites.get(k); if (!v) sites.set(k, v = site(cx, cy)); return v; };
  paint(s, area, (x, y, d) => {
    if (edge && d < 2) return edge;
    const cy = Math.floor(y / rowH);
    let d1 = 1e9, d2 = 1e9, hit = 0, hy = 0, sx = 0, sy = 0;
    for (let j = cy - 1; j <= cy + 1; j++) {
      const cx = Math.floor(x / size - (j & 1) * .5);
      for (let i = cx - 1; i <= cx + 1; i++) {
        const [px, py] = at(i, j), dx = Math.abs(x + .5 - px), dy = Math.abs(y + .5 - py);
        const dist = square ? Math.max(dx, dy * 1.18) : Math.hypot(dx, dy * 1.12);
        if (dist < d1) { d2 = d1; d1 = dist; hit = i; hy = j; sx = px; sy = py; } else if (dist < d2) d2 = dist;
      }
    }
    if (d2 - d1 < gap) return green && noise(x, y, 26, seed + 4) > .66 ? green : joint;
    const base = fills[rand(hit, hy, seed + 2) * fills.length | 0];
    const bevel = d2 - d1 < gap + 1.8 ? (y - sy + (x - sx) * .5 < 0 ? 1.13 : .86) : 1;
    const speck = rand(x, y, seed + 3) < .045 ? .9 : 1;
    return [base[0] * bevel * speck, base[1] * bevel * speck, base[2] * bevel * speck];
  }, { wobble, seed });
}

// 물: 깊이 얼룩 + 짧은 물결 + 가장자리 거품
export function water(s, area, { deep = '#2f8fae', shallow = '#4fb3c4', foam = '#c9f2ee', wobble = 4, seed = 41 } = {}) {
  const a = rgb(deep), b = rgb(shallow), c = rgb(foam);
  const wet = a.map((v, k) => (v + b[k]) / 2);
  paint(s, area, (x, y, d) => {
    // 가장자리는 1px 선 대신 거품 두 겹: 바깥은 끊기며 밝게, 안쪽은 옅게
    if (d < 2.4) return noise(x, y, 7, seed + 5) > .34 ? c.map((v, k) => v * .8 + b[k] * .2) : b;
    if (d > 4.6 && d < 6.4 && noise(x, y, 9, seed + 6) > .48) return c.map((v, k) => v * .45 + wet[k] * .55);
    if (rand(x >> 3, y >> 1, seed) < .035 && (x & 7) < 5 && !(y & 1)) return c.map((v, k) => (v + b[k]) / 2);
    const t = d < 7 || noise(x, y, 30, seed) + (rand(x >> 1, y >> 1, seed) - .5) * .25 > .62;
    return t ? b : a;
  }, { wobble, seed });
}

// 낭떠러지: area 아래쪽 가장자리에 흙벽을 내려 그린다(물가·단 차이)
export function cliff(s, area, { height = 11, top = '#7b5334', bottom = '#4a2f22', grass = '#6fa33c', wobble = 4, seed = 1 } = {}) {
  const t = rgb(top), b = rgb(bottom), g = rgb(grass);
  const drop = shape((x, y) => {
    for (let k = 1; k <= height; k++) if (area(x, y - k) > 0) return area(x, y) > 0 ? -1 : height - k + 1;
    return -1;
  }, [area.box[0], area.box[1], area.box[2], area.box[3] + height]);
  paint(s, drop, (x, y, d) => {
    const depth = height - d, stripe = (x + (rand(x >> 3, 0, seed) * 5 | 0)) % 7;
    if (depth < 2) return g;
    const base = depth > height * .55 ? b : t;
    return stripe === 0 ? b : stripe === 1 ? base.map(v => v * 1.14) : base;
  });
}

// 모양의 가장자리를 미리 흔들어 둔다(바닥·테두리·낭떠러지가 같은 선을 쓰게)
export const wavy = (area, amp = 5, seed = 3) => shape((x, y) => {
  const d = area(x, y);
  if (d < -amp || d > amp) return d;
  return d + ((noise(x, y, 15, seed) - .5) * 1.5 + (noise(x, y, 5, seed + 1) - .5) * .5) * amp;
}, [area.box[0] - amp, area.box[1] - amp, area.box[2] + amp, area.box[3] + amp]);

// 가장자리에서 안쪽 in, 바깥 out 만큼의 띠
export const grow = (area, out, inner) => shape((x, y) => { const d = area(x, y); return Math.min(d + out, inner - d); }, [area.box[0] - out, area.box[1] - out, area.box[2] + out, area.box[3] + out]);
// 물가 둑: 모양 바깥으로 [안쪽 색, 바깥 색] 띠를 두른다
export function bank(s, area, [near, far]) {
  const a = rgb(near), b = rgb(far);
  paint(s, shape((x, y) => { const d = area(x, y); return d > 0 ? -1 : d + 4; }, [area.box[0] - 4, area.box[1] - 4, area.box[2] + 4, area.box[3] + 4]), (x, y, d) => d > 1.8 ? a : b);
}

// ── 경계를 풀어 주는 캔버스 도구. 바닥을 구울 때 한 번만 부른다(매 프레임 비용 없음) ──
export const seeded = seed => { let n = 0; return () => rand(n++, seed, 97); };
const layer = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// 가장자리가 사라지는 타원 점. core: 꽉 찬 부분의 비율
export function glow(g, x, y, rx, ry, rgbText, alpha = 1, core = 0) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const f = g.createRadialGradient(0, 0, rx * core, 0, 0, rx);
  f.addColorStop(0, `rgba(${rgbText},${alpha})`); f.addColorStop(1, `rgba(${rgbText},0)`);
  g.fillStyle = f; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
}
// 타일 안쪽을 둥글게 오려 어긋나게 겹쳐 찍은 바닥: 네모 칸·마름모 반복이 생기지 않는다
// wrap: 가장자리를 맞물리게 구워 작은 판 한 장을 반복해 쓴다(굽는 시간을 줄인다)
export function quilted(tile, W, H, { size = 44, seed = 1, flip = false, scale = .75, wrap = false } = {}) {
  const out = layer(W, H), g = out.getContext('2d'), rnd = seeded(seed);
  const one = layer(1, 1).getContext('2d'); one.drawImage(tile, 0, 0, 1, 1);
  const [r, gr, b] = one.getImageData(0, 0, 1, 1).data;
  g.fillStyle = `rgb(${r},${gr},${b})`; g.fillRect(0, 0, W, H);
  const cut = Math.min(tile.width, size / scale), stamp = layer(size, size), p = stamp.getContext('2d'), step = size * .52;
  const endX = wrap ? W : W + step, endY = wrap ? H : H + step;
  for (let y = 0; y < endY; y += step) for (let x = 0; x < endX; x += step) {
    p.globalCompositeOperation = 'source-over'; p.clearRect(0, 0, size, size);
    p.drawImage(tile, rnd() * (tile.width - cut), rnd() * (tile.height - cut), cut, cut, 0, 0, size, size);
    p.globalCompositeOperation = 'destination-in';
    glow(p, size / 2, size / 2, size / 2, size / 2, '0,0,0', 1, .5);
    const px = x + (rnd() - .5) * step * .6, py = y + (rnd() - .5) * step * .6, mirror = flip && rnd() < .5;
    for (const ox of wrap ? [-W, 0, W] : [0]) for (const oy of wrap ? [-H, 0, H] : [0]) {
      if (px + ox < -size || px + ox > W + size || py + oy < -size || py + oy > H + size) continue;
      g.save(); g.translate(px + ox, py + oy); if (mirror) g.scale(-1, 1); g.drawImage(stamp, -size / 2, -size / 2); g.restore();
    }
  }
  return out;
}
// 칸이 있는 돌바닥: 격자는 두고 칸마다 뒤집기·밝기를 시드로 바꾼다
export function tiled(g, tile, W, H, { size = 48, seed = 1, flip = true, shade = .12 } = {}) {
  const rnd = seeded(seed);
  for (let y = 0; y < H; y += size) for (let x = 0; x < W; x += size) {
    const fx = flip && rnd() < .5 ? -1 : 1, fy = flip && rnd() < .5 ? -1 : 1;
    g.save(); g.translate(x + size / 2, y + size / 2); g.scale(fx, fy); g.drawImage(tile, -size / 2, -size / 2, size, size); g.restore();
    const v = rnd() - .5;
    g.fillStyle = v < 0 ? `rgba(0,0,10,${-v * shade * 2})` : `rgba(255,250,235,${v * shade})`; g.fillRect(x, y, size, size);
  }
}
// 얼룩 모양대로 fill 을 깔되 가장자리를 불규칙하게 풀어 준다. blobs: [[x, y, rx, ry]]
export function feathered(g, fill, blobs, { seed = 1, core = .6 } = {}) {
  const rnd = seeded(seed);
  for (const [x, y, rx, ry] of blobs) {
    const x0 = Math.floor(x - rx * 1.45), y0 = Math.floor(y - ry * 1.45), c = layer(rx * 2.9 + 2, ry * 2.9 + 2), p = c.getContext('2d');
    glow(p, x - x0, y - y0, rx * 1.12, ry * 1.12, '0,0,0', 1, core);
    for (let i = 0; i < 11; i++) {
      const a = (i + rnd() * .7) / 11 * Math.PI * 2, k = .22 + rnd() * .22;
      glow(p, x - x0 + Math.cos(a) * rx * .84, y - y0 + Math.sin(a) * ry * .84, rx * k, ry * k * 1.1, '0,0,0', .9, .25);
    }
    p.globalCompositeOperation = 'source-in'; p.translate(-x0, -y0); p.fillStyle = fill; p.fillRect(x0, y0, c.width, c.height);
    g.drawImage(c, x0, y0);
  }
}
// 넓고 옅은 색 얼룩(반복을 가리는 미세 색조 변화)
export function mottle(g, W, H, colors, { seed = 3, count = W * H / 9000, alpha = .14 } = {}) {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) { const rx = 30 + rnd() * 60; glow(g, rnd() * W, rnd() * H, rx, rx * (.45 + rnd() * .3), colors[i % colors.length], alpha * (.5 + rnd())); }
}
// 반투명 잔무늬. kinds: [종류, 색] — pebble·tuft·crack·bubble·ripple·speck
export function decals(g, W, H, kinds, { seed = 7, count = W * H / 4200, inside } = {}) {
  const rnd = seeded(seed);
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = rnd() * W, y = rnd() * H, [kind, color] = kinds[rnd() * kinds.length | 0], s = .7 + rnd() * .8;
    if (inside && !inside(x, y)) continue;
    g.fillStyle = g.strokeStyle = color; g.lineWidth = 1;
    g.beginPath();
    if (kind === 'pebble') {
      glow(g, x + 1, y + 1.5 * s, 4.5 * s, 2.6 * s, '0,0,0', .28);
      g.fillStyle = color; g.beginPath(); g.ellipse(x, y, 3 * s, 2 * s, rnd() - .5, 0, Math.PI * 2); g.fill();
    } else if (kind === 'tuft') {
      for (const k of [-1, 0, 1]) { g.moveTo(x + k * 2, y); g.lineTo(x + k * 3.5 * s, y - (k ? 4 : 6) * s); } g.stroke();
    } else if (kind === 'crack') {
      let px = x, py = y; g.moveTo(px, py);
      for (let n = 0; n < 4; n++) { px += (rnd() * 8 + 2) * s; py += (rnd() - .5) * 9 * s; g.lineTo(px, py); } g.stroke();
    } else if (kind === 'bubble') { g.arc(x, y, 1.2 + 1.8 * s, 0, Math.PI * 2); g.stroke();
    } else if (kind === 'ripple') {
      for (const k of [0, 1]) { g.beginPath(); g.ellipse(x + k * 5, y + k * 4, (13 - k * 4) * s, 4 * s, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    } else { for (let n = 0; n < 6; n++) g.fillRect(x + (rnd() - .5) * 14 * s, y + (rnd() - .5) * 8 * s, 2, 1.5); }
  }
  g.restore();
}
// 물가: 젖은 띠 + 흔들리는 반투명 거품 두 겹
export function foamEdge(g, x, y, rx, ry, { seed = 1, wet = '40,60,60' } = {}) {
  const ring = (grow, amp, width, color, dash = []) => {
    g.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = i / 96 * Math.PI * 2, w = (noise(i % 96, grow, 5, seed) - .5) * amp * 2;
      g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * (rx + grow + w), y + Math.sin(a) * (ry + grow + w));
    }
    g.lineWidth = width; g.strokeStyle = color; g.setLineDash(dash); g.stroke();
  };
  g.save(); g.lineCap = g.lineJoin = 'round';
  ring(4, 1.5, 8, `rgba(${wet},.16)`);
  ring(0, 1.6, 4.5, 'rgba(226,250,255,.30)');
  ring(.5, 1.6, 2, 'rgba(244,254,255,.55)', [17, 5, 9, 4]);
  ring(-6, 2, 1.6, 'rgba(214,248,255,.34)', [13, 9]);
  g.restore();
}
// 벽·절벽 밑 접촉 그림자. h 가 음수면 위로 번진다
export function contact(g, x, y, w, h, alpha = .35, color = '20,10,8') {
  const f = g.createLinearGradient(0, y, 0, y + h);
  f.addColorStop(0, `rgba(${color},${alpha})`); f.addColorStop(.45, `rgba(${color},${alpha * .4})`); f.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = f; g.fillRect(x, Math.min(y, y + h), w, Math.abs(h));
}
