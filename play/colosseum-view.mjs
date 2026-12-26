// 1v1 콜로세움 겉모습: 바닥은 쉼터 바닥 캔버스에 한 번만 굽고, 게이트·울타리·석주는 y 순서로 겹친다.
// 좌표·크기는 balance.mjs 의 COLOSSEUM, 충돌은 shore-layout.mjs 의 arenaWall.
import { COLOSSEUM as C } from '/balance.mjs';
import { SHORE } from '/shore-layout.mjs';

const ART = 2.5;
const load = name => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = '/colosseum/' + name + '.png'; });
const rad = d => d * Math.PI / 180;
const onOval = ({ rx, ry }, deg) => ({ x: SHORE.ring.x + Math.cos(rad(deg)) * rx, y: SHORE.ring.y + Math.sin(rad(deg)) * ry });

// g: 바닥 캔버스, S: 논리 px → 캔버스 px 배율
export async function paintColosseum(g, S) {
  const [sand, strip, emblem] = await Promise.all(['tile_sand', 'border_strip', 'tile_emblem'].map(load));
  const { x, y } = SHORE.ring;
  const oval = (t, rx, ry) => { t.beginPath(); t.ellipse(x * S, y * S, rx * S, ry * S, 0, 0, Math.PI * 2); };
  // 모래: 가장자리는 흐리게 풀어 돌 테두리와 섞는다
  const { rx, ry, tile, feather } = C.sand;
  const layer = document.createElement('canvas'); layer.width = Math.ceil((rx + feather) * 2 * S); layer.height = Math.ceil((ry + feather) * 2 * S);
  const t = layer.getContext('2d'), size = tile * S;
  for (let py = 0; py < layer.height; py += size) for (let px = 0; px < layer.width; px += size) t.drawImage(sand, px, py, size + 1, size + 1);
  t.globalCompositeOperation = 'destination-in';
  t.translate(layer.width / 2, layer.height / 2); t.scale(1, ry / rx);
  const fade = t.createRadialGradient(0, 0, (rx - feather) * S, 0, 0, (rx + feather) * S);
  fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  t.fillStyle = fade; t.beginPath(); t.arc(0, 0, (rx + feather) * S, 0, Math.PI * 2); t.fill();
  g.drawImage(layer, x * S - layer.width / 2, y * S - layer.height / 2);
  // 중앙 엠블럼(원형 모자이크)
  const e = C.emblem;
  g.save(); oval(g, e.rx, e.ry); g.clip();
  g.drawImage(emblem, (x - e.rx) * S, (y - e.ry) * S, e.rx * 2 * S, e.ry * 2 * S);
  g.restore();
  g.lineWidth = 2 * S; g.strokeStyle = 'rgba(92,68,44,.75)'; oval(g, e.rx, e.ry); g.stroke();
  // 돌 테두리: 타원 둘레를 따라 조각을 이어 붙인다
  const b = C.border, round = Math.PI * (3 * (b.rx + b.ry) - Math.sqrt((3 * b.rx + b.ry) * (b.rx + 3 * b.ry))), n = Math.round(round / b.segment) * 4;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, c = (i + 1) / n * Math.PI * 2;
    const x0 = x + Math.cos(a) * b.rx, y0 = y + Math.sin(a) * b.ry, x1 = x + Math.cos(c) * b.rx, y1 = y + Math.sin(c) * b.ry;
    const len = Math.hypot(x1 - x0, y1 - y0);
    g.save(); g.translate((x0 + x1) / 2 * S, (y0 + y1) / 2 * S); g.rotate(Math.atan2(y1 - y0, x1 - x0));
    g.drawImage(strip, (i % 4) * strip.width / 4, 0, strip.width / 4, strip.height, -len / 2 * S - 1, -b.width / 2 * S, len * S + 2, b.width * S);
    g.restore();
  }
  g.lineWidth = 1.5 * S; g.strokeStyle = '#4f453a';
  for (const d of [-b.width / 2, b.width / 2]) { oval(g, b.rx + d, b.ry + d); g.stroke(); }
  // 선수 시작 자리
  SHORE.starts.forEach(([sx, sy], i) => {
    g.lineWidth = 2.5 * S; g.strokeStyle = i ? '#2b5f8a' : '#96302c';
    g.beginPath(); g.ellipse(sx * S, (sy + 4) * S, 11 * S, 6 * S, 0, 0, Math.PI * 2); g.stroke();
  });
}

export async function decorColosseum(world) {
  // 그림을 받는 사이에 다른 구역으로 옮기면 덧붙이지 않는다
  const here = document.createElement('i'); here.hidden = true; world.append(here);
  const [gate, fence, pillar] = await Promise.all(['prop_gate', 'prop_fence_flat', 'prop_pillar'].map(load));
  if (!here.isConnected) return;
  here.remove();
  // (x, y): 그림 밑변 가운데(논리 px). w·h 논리 px
  const put = (node, x, y, w, h, z, name) => {
    node.className = 'colo ' + name; node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, { left: (x - w / 2) / 4.8 + '%', top: (y - h) / 2.7 + '%', width: w / 4.8 + '%', height: h / 2.7 + '%', zIndex: z });
    world.append(node); return node;
  };
  const depth = y => Math.round(y / 2.7 * 10);
  const sprite = (img, x, y, width, name) => {
    const node = img.cloneNode(); node.alt = '';
    put(node, x, y, width, width * img.height / img.width, depth(y), name);
  };
  for (const side of [-1, 1]) sprite(gate, SHORE.ring.x + side * C.gate.dx, SHORE.ring.y + C.gate.dy, C.gate.width, 'colo-gate');
  C.fence.degrees.forEach((deg, i) => {
    const { x, y } = onOval(C.fence, deg), a = rad(deg), k = C.fence.width * ART / fence.width;
    // 타원 접선 기울기만큼 세로로 밀어 담을 따라가게 한다
    const slope = Math.max(-C.fence.maxSlope, Math.min(C.fence.maxSlope, -(C.fence.ry * Math.cos(a)) / (C.fence.rx * Math.sin(a))));
    const w = C.fence.width, h = fence.height / ART * k, rise = Math.abs(slope) * w, lift = slope < 0 ? rise : 0;
    const canvas = document.createElement('canvas'); canvas.width = Math.round(w * ART); canvas.height = Math.round((h + rise) * ART);
    const t = canvas.getContext('2d'); t.imageSmoothingEnabled = false;
    t.setTransform(1, slope, 0, 1, 0, lift * ART); t.drawImage(fence, 0, 0, w * ART, h * ART);
    const top = y - h - rise / 2;
    put(canvas, x, y + rise / 2, w, h + rise, depth(y), 'colo-fence');
    const flame = document.createElement('span'), fx = C.flame.x * k;
    const px = x + fx, py = top + h + C.flame.y * k + lift + slope * (w / 2 + fx), s = C.flame.size;
    put(flame, px, py + s / 2, s, s, depth(y) + 1, 'colo-flame');
    flame.style.animationDelay = -(i * 137 % 900) + 'ms';
  });
  for (const deg of C.pillar.degrees) { const { x, y } = onOval(C.pillar, deg); sprite(pillar, x, y, C.pillar.width, 'colo-pillar'); }
}
