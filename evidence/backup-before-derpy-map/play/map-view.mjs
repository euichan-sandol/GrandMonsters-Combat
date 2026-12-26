// maps.mjs 배치를 화면에 그린다. 바닥은 2.5배 캔버스 한 장, 물체는 y 순서로 겹치는 <img>.
import { ZONES, ARENA, ARENA_PORTAL, RIVER, BOSS_SPAWN } from '/maps.mjs';
import { paintField } from '/field-renderer.mjs';
import { W as FIELD_W, H as FIELD_H } from '/field-terrain.mjs';

const S = 2.5;
const images = {};
const load = name => images[name] ??= new Promise(resolve => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = '/map/' + name + '.png';
});
const hash = (x, y) => (Math.imul(x * 374761393 + y * 668265263 | 0, 1274126177) >>> 8) % 100;

async function paintVillage(g) {
  const [g0, g1, g2, path, stone, plaza, water, wood] = await Promise.all(
    ['grass_0', 'grass_1', 'grass_2', 'path_1', 'stone_0', 'plaza', 'water', 'bridge_wood'].map(load));
  const size = g0.width;
  for (let y = 0; y * size < g.canvas.height; y++) for (let x = 0; x * size < g.canvas.width; x++) {
    const h = hash(x + 3, y + 7);
    g.drawImage(h < 6 ? g2 : h < 18 ? g1 : g0, x * size, y * size);
  }
  // 흙길: 길 타일 가운데의 흙 무늬를 잘라 반복
  const dirt = document.createElement('canvas');
  dirt.width = dirt.height = 24;
  dirt.getContext('2d').drawImage(path, (path.width - 24) / 2, (path.height - 24) / 2, 24, 24, 0, 0, 24, 24);
  const roads = [
    [[240, 0], [240, 175]], [[240, 150], [480, 150]], [[210, 140], [124, 136]], [[270, 140], [350, 136]],
    [[220, 175], [110, 178], [108, 215]], [[260, 175], [336, 192], [338, 260], [390, 260]], [[200, 160], [158, 180]],
  ];
  g.lineCap = g.lineJoin = 'round';
  for (const [width, style] of [[25, '#9c7a4c'], [22, g.createPattern(dirt, 'repeat')]]) {
    g.lineWidth = width * S; g.strokeStyle = style;
    for (const road of roads) {
      g.beginPath();
      road.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * S, y * S));
      g.stroke();
    }
  }
  // 분수대 광장
  g.beginPath(); g.ellipse(240 * S, 146 * S, 68 * S, 46 * S, 0, 0, Math.PI * 2);
  g.fillStyle = g.createPattern(stone, 'repeat'); g.fill();
  g.lineWidth = 3 * S; g.strokeStyle = '#6f6a63'; g.stroke();
  g.save(); g.clip(); g.drawImage(plaza, 240 * S - plaza.width, 146 * S - plaza.height * .75, plaza.width * 2, plaza.height * 1.5); g.restore();
  // 훈련장 바닥
  g.fillStyle = 'rgba(176,138,82,.55)'; g.fillRect(24 * S, 188 * S, 140 * S, 76 * S);
  // 강과 다리(그림을 90도 돌려 가로 강, 세로 다리로 쓴다)
  const turned = img => {
    const c = document.createElement('canvas'); c.width = img.height; c.height = img.width;
    const t = c.getContext('2d'); t.translate(c.width, 0); t.rotate(Math.PI / 2); t.drawImage(img, 0, 0); return c;
  };
  const river = turned(water), deck = turned(wood), depth = RIVER.bottom * S;
  for (let x = 0; x < g.canvas.width; x += river.width) g.drawImage(river, x, 0, river.width, depth + 4);
  const left = RIVER.bridge.left * S, width = (RIVER.bridge.right - RIVER.bridge.left) * S;
  g.drawImage(deck, 0, deck.height * .12, deck.width, deck.height * .76, left, 0, width, depth + 8);
  g.fillStyle = '#4a2f18'; g.fillRect(left - 5, 0, 6, depth + 8); g.fillRect(left + width - 1, 0, 6, depth + 8);
}

async function paintBoss(g) {
  const dark = await Promise.all(['dark_0', 'dark_1', 'dark_2', 'dark_3'].map(load));
  const sigil = await Promise.all(['sigil_0', 'sigil_1', 'sigil_2', 'sigil_3'].map(load));
  g.fillStyle = '#100f17'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  const { x, y, rx, ry, gate } = ARENA, size = dark[0].width;
  g.save(); g.beginPath();
  g.ellipse(x * S, y * S, rx * S, ry * S, 0, 0, Math.PI * 2);
  g.rect(gate.left * S, gate.top * S, (gate.right - gate.left) * S, (270 - gate.top) * S);
  g.clip();
  for (let j = 0; j * size < g.canvas.height; j++) for (let i = 0; i * size < g.canvas.width; i++) g.drawImage(dark[(i % 2) + 2 * (j % 2)], i * size, j * size);
  // 중앙 보스 스폰 문양
  const cx = BOSS_SPAWN.x * 4.8 * S, cy = BOSS_SPAWN.y * 2.7 * S, q = sigil[0].width;
  sigil.forEach((img, i) => g.drawImage(img, cx + (i % 2 - 1) * q, cy + (Math.floor(i / 2) - 1) * q, q, q));
  g.restore();
  // 원형 성벽(남쪽 입구는 비움)
  g.lineWidth = 9 * S; g.strokeStyle = '#3d3b4a';
  const open = Math.asin((gate.right - gate.left) / 2 / rx);
  g.beginPath(); g.ellipse(x * S, y * S, (rx + 4) * S, (ry + 4) * S, 0, Math.PI / 2 + open, Math.PI * 2.5 - open); g.stroke();
  g.lineWidth = 2 * S; g.strokeStyle = '#6c6980'; g.setLineDash([12 * S, 2 * S]);
  g.beginPath(); g.ellipse(x * S, y * S, rx * S, ry * S, 0, Math.PI / 2 + open, Math.PI * 2.5 - open); g.stroke();
  g.setLineDash([]);
  // 북동쪽 사냥터(폐허) 포탈
  const p = ARENA_PORTAL;
  for (const [k, style] of [[1, 'rgba(150,90,255,.4)'], [.7, 'rgba(180,130,255,.65)'], [.35, 'rgba(240,225,255,.9)']]) {
    g.beginPath(); g.ellipse(p.x * S, p.y * S, p.rx * k * S, p.ry * k * S, 0, 0, Math.PI * 2); g.fillStyle = style; g.fill();
  }
}

const PAINT = { village: paintVillage, boss: paintBoss, field: async g => paintField(g) };
const grounds = {};
function ground(zone) {
  if (grounds[zone]) return grounds[zone];
  const c = document.createElement('canvas');
  // 사냥터는 화면보다 넓다(카메라가 따라간다). 1px = 논리 1px.
  if (zone === 'field') { c.width = FIELD_W; c.height = FIELD_H; c.style.width = FIELD_W / 4.8 + '%'; c.style.height = FIELD_H / 2.7 + '%'; }
  else { c.width = 480 * S; c.height = 270 * S; }
  c.className = 'ground';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  PAINT[zone](g).catch(e => console.warn('map ground unavailable', zone, e));
  return grounds[zone] = c;
}

const LABELS = {
  village: [['대장간', 94, 24], ['물약 상점', 382, 28], ['여관·창고', 390, 164], ['의뢰 게시판', 158, 138], ['훈련장', 96, 188],
    ['사냥터 →', 450, 98], ['↑ 보스 아레나', 298, 18]],
  field: [['← 마을', 44, 160], ['초원 Lv.1~3', 200, 30], ['숲 Lv.4~6', 600, 30], ['깊은 숲 Lv.7~9', 1000, 30], ['폐허 Lv.10+', 1300, 30], ['보스 아레나 →', 1540, 56]],
  boss: [['↓ 마을', 240, 236], ['사냥터 ↗', 418, 44]],
};

export function drawZone(world, zone) {
  if (PAINT[zone]) world.append(ground(zone));
  for (const { sprite, x, y, use } of ZONES[zone].objects) {
    const img = document.createElement('img');
    img.className = 'obj'; img.alt = '';
    img.style.left = x / 4.8 + '%'; img.style.top = y / 2.7 + '%';
    img.style.zIndex = Math.round(y / 2.7 * 10);
    img.onload = () => { img.style.width = img.naturalWidth / S / 4.8 + '%'; };
    img.src = '/map/' + sprite + '.png';
    if (use) img.dataset.use = use;
    world.append(img);
  }
  for (const [text, x, y] of LABELS[zone]) {
    const label = document.createElement('span');
    label.className = 'place'; label.textContent = text;
    label.style.left = x / 4.8 + '%'; label.style.top = y / 2.7 + '%';
    world.append(label);
  }
}
