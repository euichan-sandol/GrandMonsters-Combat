// maps.mjs 배치를 화면에 그린다. 바닥은 2.5배 캔버스 한 장, 물체는 y 순서로 겹치는 <img>.
import { INN, ZONES, ARENA, RIVER, BOSS_SPAWN, PORTALS, VOLCANO, SNOW, VOLCANO_DOOR } from '/maps.mjs';
import { mushroom, altar, throne } from '/rooms.mjs';
import { DESERT_AREAS } from '/desert-terrain.mjs';
import { paintDesert, decorDesert } from '/desert-view.mjs';
import { paintSky } from '/sky-view.mjs';
import { paintAbyssal, decorAbyssal, paintLair, decorLair } from '/abyssal-view.mjs';
import { ICE as THRONE_ICE, FIRES as THRONE_FIRES, FIRE_RADIUS as THRONE_FIRE_RADIUS, OBJECTS as THRONE_OBJECTS } from '/throne-terrain.mjs';
import { paintField } from '/field-renderer.mjs';
import { surface, material, ground as floorFill, scatter, road, stones, water, cliff, paint, bank, noise, glow, contact, mottle, decals, seeded, all, rect, oval, union, minus, wavy, rand, path as path_, grow as shape_ } from '/ground.mjs';
import { mapScale } from '/lite.mjs';
import { SHORE, crowdSeats } from '/shore-layout.mjs';
import { CAMPPROPS } from '/balance.mjs';
import { addPortals } from '/portal-fx.mjs';
import { paintColosseum, decorColosseum } from '/colosseum-view.mjs';
import { paintDark } from '/dark-renderer.mjs';
import { W as DARK_W, H as DARK_H, LAIR } from '/dark-terrain.mjs';
import { W as FIELD_W, H as FIELD_H, X as FX } from '/field-terrain.mjs';

const ART = 2.5;   // 물체 그림의 원본 배율
let S = ART;       // 마을 바닥 캔버스 배율
const images = {};
const load = name => images[name] ??= new Promise(resolve => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = '/map/' + name + '.png';
});
const hash = (x, y) => (Math.imul(x * 374761393 + y * 668265263 | 0, 1274126177) >>> 8) % 100;

const TILE = 32;   // 바닥 타일 한 칸(논리 px)
const loadAll = (name, count) => Promise.all(Array.from({ length: count }, (_, i) => load(name + '_' + i)));
// 타일 1장 또는 2x2 를 화면 배율로 키운 무늬판
function sheetOf(tiles) {
  const n = tiles.length > 1 ? 2 : 1, c = document.createElement('canvas'), q = TILE * S;
  c.width = c.height = n * q;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  tiles.forEach((img, i) => g.drawImage(img, (i % n) * q, Math.floor(i / n) * q, q, q));
  return c;
}

// 완성한 도트 바닥(1px = 논리 1px)을 화면 배율로 키워 붙인다
function blit(g, art) { g.imageSmoothingEnabled = false; g.drawImage(art.canvas, 0, 0, g.canvas.width, g.canvas.height); }

// 넓은 풀밭의 반복을 가리는 옅은 색 얼룩과 잔무늬(저사양은 절반)
function meadowDetail(g, W, scale, inside) {
  g.save(); g.scale(scale, scale);
  const H = g.canvas.height / scale;
  mottle(g, W, H, ['60,110,30', '236,232,130', '30,90,60'], { seed: 12, alpha: .11 });
  decals(g, W, H, [['tuft', 'rgba(84,128,40,.55)'], ['speck', 'rgba(232,226,140,.4)']], { seed: 13, count: W * H / 5200 / (mapScale(viewZoom) === 1 ? 2 : 1), inside });
  g.restore();
}
async function paintVillage(g) {
  const [grass, flower, [path, soil, water_, wood]] = await Promise.all(
    [loadAll('grass', 6), loadAll('flower', 3), Promise.all(['path_1', 'dirt', 'water', 'bridge_wood'].map(load))]);
  const art = surface(480, 270), green = material(grass), dirt = material([path]);
  floorFill(art, all(480, 270), green);
  scatter(art, all(480, 270), green, { cell: 15, chance: .6 });
  scatter(art, all(480, 270), material(flower), { cell: 38, chance: .2, seed: 9, clump: 1 });
  // 흙길(한 덩어리로 합쳐 갈림길에 이음매가 없다)
  const roads = [
    [[240, 0], [240, 175]], [[240, 150], [494, 150]], [[240, 182], [240, 290]], [[210, 140], [124, 136]], [[270, 140], [350, 136]],
    [[220, 175], [110, 178], [108, 215]], [[260, 175], [336, 192], [338, 260], [390, 260]], [[200, 160], [158, 180]],
  ];
  road(art, wavy(union(...roads.map(r => path_(r, 24))), 3.5, 7), dirt, { tufts: green, lip: '#bd9160' });
  // 훈련장 바닥
  road(art, wavy(rect(28, 192, 134, 70), 5, 11), material([soil]), { rim: '#7d6540', tufts: green, seed: 13, pebbles: .4 });
  // 분수대 광장: 둥근 자갈돌
  const plaza = wavy(oval(240, 146, 68, 46), 2.5, 16);
  stones(art, plaza, { size: 9, colors: ['#b9ab97', '#a89986', '#c4b7a2', '#9f9283'], mortar: '#75685a', rim: '#82745c', moss: '#6f8f3c' });
  scatter(art, shape_(plaza, 4, 6), green, { cell: 7, chance: .55, seed: 17, margin: .5, clump: .4 });
  // 강: 북쪽 물길과 풀 둑
  const river = wavy(rect(-30, -30, 540, RIVER.bottom + 30), 3, 19);
  bank(art, river, ['#c9b47a', '#628a34']);
  water(art, river, { wobble: 0 });
  blit(g, art);
  const lanes = union(...roads.map(r => path_(r, 24)), plaza, rect(28, 192, 134, 70));
  meadowDetail(g, 480, S, (x, y) => y > RIVER.bottom + 12 && lanes(x, y) < -7);
  // 물가·건물 밑 접촉 그림자
  g.save(); g.scale(S, S);
  contact(g, 0, RIVER.bottom + 5, 480, 12, .2, '24,40,8');
  const standing = ZONES.village.objects.filter(o => !o.hidden && !o.flat && !o.lift);
  const sizes = await Promise.all(standing.map(o => load(o.sprite)));
  standing.forEach((o, i) => { if (sizes[i]) { const w = sizes[i].naturalWidth / ART; glow(g, o.x, o.y - 1, w * .56, Math.min(12, w * .18), '26,30,8', .26, .45); } });
  g.restore();
  // 다리(그림을 90도 돌려 세로로)
  const turned = img => {
    const c = document.createElement('canvas'); c.width = img.height; c.height = img.width;
    const t = c.getContext('2d'); t.translate(c.width, 0); t.rotate(Math.PI / 2); t.drawImage(img, 0, 0); return c;
  };
  const deck = turned(sheetOf([wood])), depth = RIVER.bottom * S;
  const left = RIVER.bridge.left * S, width = (RIVER.bridge.right - RIVER.bridge.left) * S;
  g.drawImage(deck, 0, deck.height * .12, deck.width, deck.height * .76, left, 0, width, depth + 8);
  g.fillStyle = '#4a2f18'; g.fillRect(left - 5, 0, 6, depth + 8); g.fillRect(left + width - 1, 0, 6, depth + 8);
}

// 남쪽 축제 쉼터: 왼쪽 콜로세움, 가운데 모닥불 돌바닥, 오른쪽 호숫가 데크
// 쉼터 바닥: 풀밭 · 흙길 · 돌광장 · 해자를 두른 원형 결투장 · 호숫가. 1px = 논리 1px
async function paintShore(g) {
  const [grass, flower, [path, wood]] = await Promise.all(
    [loadAll('grass', 6), loadAll('flower', 3), Promise.all(['path_1', 'bridge_wood'].map(load))]);
  const { W, H, ring, arena, starts, fire, lake, deck, entry, board } = SHORE, { inner, seats, outer } = arena;
  const art = surface(W, H), green = material(grass), dirt = material([path]), blooms = material(flower);
  const at = (e, grow_ = 0) => oval(ring.x, ring.y, e.rx + grow_, e.ry + grow_);
  floorFill(art, all(W, H), green);
  scatter(art, all(W, H), green, { cell: 16, chance: .55 });
  scatter(art, all(W, H), blooms, { cell: 46, chance: .22, seed: 9, clump: 1 });
  const roads = [[[entry[0], -20], [entry[0], 100], [490, 150], [490, 270], [fire.x, 300], [fire.x, fire.y]],
    [[490, 270], [486, ring.y], [ring.x + outer.rx - 6, ring.y]], [[fire.x, fire.y], [724, 412], [deck.x + 10, deck.y + 22]]];
  road(art, wavy(union(...roads.map(r => path_(r, 24))), 3.5, 21), dirt, { tufts: green, lip: '#bd9160' });
  // 게시판 앞 광장과 모닥불 돌마당
  const paving = { size: 9, colors: ['#b9ab97', '#a89986', '#c4b7a2', '#9f9283'], mortar: '#75685a', rim: '#62574d', moss: '#6f8f3c' };
  stones(art, wavy(rect(board.x - 108, board.y - 6, 216, 38), 3, 23), { ...paving, seed: 24 });
  stones(art, wavy(oval(fire.x, fire.y - 4, 76, 58), 3, 25), { ...paving, seed: 26 });
  stones(art, oval(fire.x, fire.y - 6, 34, 24), { ...paving, size: 7, colors: ['#8f8376', '#837869', '#9a8e80'], seed: 27 });

  // ── 해자 ──
  const moat = minus(at(outer), at(seats));
  bank(art, at(outer), ['#cdbfa6', '#6d6252']);
  water(art, moat, { deep: '#2f7fae', shallow: '#56b4d4', foam: '#e6fbff', wobble: 0 });
  for (let i = 0; i < 46; i++) {   // 연잎과 연꽃
    const a = (i * 137.5) * Math.PI / 180, r = .3 + (i * 7 % 10) / 25;
    const x = ring.x + Math.cos(a) * (seats.rx + (outer.rx - seats.rx) * r), y = ring.y + Math.sin(a) * (seats.ry + (outer.ry - seats.ry) * r);
    if (i % 3 === 0 || Math.abs(y - ring.y) < 30 || (y > ring.y && Math.abs(x - ring.x) < 40)) continue;
    paint(art, oval(x, y, 5, 3.2), (px, py, d) => px > x && Math.abs(py - y) < 1 ? null : d < 1 ? [38, 96, 48] : [86, 160, 70]);
    if (i % 5 === 1) paint(art, oval(x - 1, y - 1, 2, 1.6), (px, py, d) => d < .6 ? [226, 120, 150] : [255, 216, 228]);
  }
  // ── 관중석: 바깥에서 안으로 내려오는 돌계단 ──
  stones(art, minus(at(seats), at(inner)), { size: 12, square: 1, colors: ['#c3b59c', '#b8a98f', '#cdc0a8'], mortar: '#7d705f', rim: '#4f453a', seed: 31 });
  const steps = [[190, 145], [168, 126], [146, 108]];
  for (const [rx, ry] of steps) {
    paint(art, minus(oval(ring.x, ring.y, rx + 4, ry + 4), oval(ring.x, ring.y, rx, ry)), () => [106, 92, 76]);
    paint(art, minus(oval(ring.x, ring.y, rx, ry), oval(ring.x, ring.y, rx - 5, ry - 5)), (x, y) => (x + y) % 19 < 2 ? [92, 56, 32] : [168, 110, 62]);
  }
  for (const k of [.25, .75, 1.25, 1.75]) {   // 통로 계단
    const c = Math.cos(k * Math.PI), s = Math.sin(k * Math.PI);
    stones(art, path_([[ring.x + c * inner.rx, ring.y + s * inner.ry], [ring.x + c * seats.rx, ring.y + s * seats.ry]], 16), { size: 8, square: 1, colors: ['#e8dcc0', '#ded0b3'], mortar: '#8d7c66', rim: '#6e6054', seed: 33 });
  }
  // 결투 무대(모래·엠블럼·돌 테두리)는 바닥을 다 그린 뒤 colosseum-view.mjs 가 올린다
  // 출입구 돌길과 해자 다리
  const walk = { size: 8, square: 1, colors: ['#c9bba2', '#bcae95', '#d4c8b0'], mortar: '#7a6d5c', rim: '#4f453a', seed: 47 };
  for (const d of [-1, 1]) {
    stones(art, rect(ring.x + d * (ring.rx - 2) - (d > 0 ? 0 : 18), ring.y - arena.gate + 2, 18, arena.gate * 2 - 4), walk);
    stones(art, rect(ring.x + d * (seats.rx - 4) - (d > 0 ? 0 : outer.rx - seats.rx + 10), ring.y - arena.gate + 2, outer.rx - seats.rx + 10, arena.gate * 2 - 4), walk);
  }
  stones(art, rect(ring.x - arena.south + 3, ring.y + seats.ry - 4, arena.south * 2 - 6, outer.ry - seats.ry + 12), walk);
  // 귀빈석(북쪽): 단상 · 붉은 차양
  const bx = ring.x, by = ring.y - seats.ry, box_ = (x, y, w, h, c) => paint(art, rect(x, y, w, h), () => c);
  box_(bx - 42, by + 6, 84, 44, [58, 40, 30]); box_(bx - 40, by + 4, 80, 42, [150, 104, 62]); box_(bx - 36, by + 34, 72, 14, [216, 199, 166]);
  box_(bx - 9, by + 16, 18, 24, [232, 184, 60]); box_(bx - 6, by + 22, 12, 18, [122, 31, 43]);
  for (const x of [-40, 35]) box_(bx + x, by - 4, 5, 50, [91, 64, 48]);
  for (let i = 0; i < 8; i++) {
    const c = i % 2 ? [242, 230, 200] : [195, 59, 53];
    box_(bx - 44 + i * 11, by - 16, 11, 16, c); paint(art, oval(bx - 38.5 + i * 11, by, 5.5, 5.5), () => c);
  }
  // 오른쪽 호숫가
  const pool = wavy(rect(lake.x, lake.y, W, H), 4, 51);
  bank(art, pool, ['#d8c48e', '#8a7648']);
  water(art, pool, { deep: '#2f7fae', shallow: '#56b4d4', foam: '#e6fbff', wobble: 0 });
  blit(g, art);
  await paintColosseum(g, S);
  const lanes = union(...roads.map(r => path_(r, 24)), rect(board.x - 108, board.y - 6, 216, 38), oval(fire.x, fire.y - 4, 76, 58), rect(deck.x, deck.y, deck.w, deck.h));
  meadowDetail(g, W, S, (x, y) => x < lake.x - 14 && lanes(x, y) < -7 && ((x - ring.x) / (outer.rx + 10)) ** 2 + ((y - ring.y) / (outer.ry + 10)) ** 2 > 1);
  // 나무 데크
  g.fillStyle = '#4a2f18';
  for (let x = deck.x + 14; x <= deck.x + deck.w; x += 22) g.fillRect((x - 2) * S, (deck.y + deck.h - 2) * S, 5 * S, 9 * S);
  g.fillStyle = g.createPattern(sheetOf([wood]), 'repeat'); g.fillRect(deck.x * S, deck.y * S, deck.w * S, deck.h * S);
  g.lineWidth = 2 * S; g.strokeStyle = '#4a2f18'; g.strokeRect(deck.x * S, deck.y * S, deck.w * S, deck.h * S);
  g.lineWidth = S; for (let x = deck.x + 10; x < deck.x + deck.w; x += 10) { g.beginPath(); g.moveTo(x * S, deck.y * S); g.lineTo(x * S, (deck.y + deck.h) * S); g.stroke(); }
}

// 쉼터 장식 그림(10번 시트). 아직 못 받았거나 서버가 모르면 아래의 도형 그림을 쓴다
const SHELTER = typeof Image === 'undefined' ? {} : Object.fromEntries(['fan_a0', 'fan_a1', 'fan_b0', 'fan_b1', 'banner', 'stall', 'bunting', 'sign'].map(n => [n, Object.assign(new Image(), { src: '/pack2-v1/shelter/' + n + '.png' })]));
const ready = (...names) => names.every(n => SHELTER[n]?.complete && SHELTER[n].naturalWidth);
// [이름, 가운데 x, 밑변 y, 폭]: 구경거리라 충돌은 없다
const SHELTER_PROPS = [['bunting', 600, 112, 104], ['stall', 530, 112, 54], ['stall', 690, 122, 54], ['sign', 544, 158, 30]];

// 쉼터 장식: 구경 온 사람들 · 성벽 깃발 · 노점 · 만국기. 작은 캔버스로 한 번만 그린다.
function decorShore(world) {
  const piece = (x, y, w, h, z, cls, draw) => {   // (x,y): 왼쪽 위 논리 px
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; c.className = cls; c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', left: x / 4.8 + '%', top: y / 2.7 + '%', width: w / 4.8 + '%', height: h / 2.7 + '%', zIndex: z, pointerEvents: 'none' });
    const g = c.getContext('2d'); g.scale(2, 2); world.append(c);
    const paint = () => { g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = false; draw(g); };
    paint();
    for (const img of Object.values(SHELTER)) if (!img.complete) img.addEventListener('load', () => c.isConnected && paint(), { once: true });
    return c;
  };
  const box = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const dot = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  const COAT = ['#d9534f', '#3f8fd0', '#56a85a', '#e2a23a', '#8a68c0', '#e06f9c', '#3aa89c', '#a9745a'], HAIR = ['#3a2a22', '#8a5a2b', '#d9a441', '#6b3f56', '#2d3350'], SKIN = ['#f4c9a0', '#e9b088', '#cfe3a0', '#e8e6dc'];
  const { ring } = SHORE, all = crowdSeats();
  for (let part = 0; part < 4; part++) {   // 네 구역을 엇박자로 들썩인다
    const mine = all.filter(p => (p.y < ring.y ? 0 : 2) + (p.x < ring.x ? 0 : 1) === part);
    if (!mine.length) continue;
    const x0 = Math.min(...mine.map(p => p.x)) - 14, y0 = Math.min(...mine.map(p => p.y)) - 24;
    mine.sort((a, b) => a.y - b.y);
    for (const frame of [0, 1]) piece(x0, y0, Math.max(...mine.map(p => p.x)) + 18 - x0, Math.max(...mine.map(p => p.y)) + 4 - y0, 1, 'crowd crowd-' + part + ' fan-f' + frame, g => {
      if (ready('fan_a0', 'fan_a1', 'fan_b0', 'fan_b1')) {
        for (const p of mine) g.drawImage(SHELTER[(p.n % 2 ? 'fan_b' : 'fan_a') + ((frame + (p.n % 3 === 0)) % 2)], p.x - x0 - 12, p.y - y0 - 22, 24, 24);
        return;
      }
      if (frame) return;   // 도형 그림은 한 장만
      for (const p of mine) {
        const x = p.x - x0, y = p.y - y0;
        const coat = COAT[p.n % COAT.length], skin = SKIN[p.n % SKIN.length], hair = HAIR[p.n % HAIR.length], up = p.n % 3 === 0;
        box(g, x - 6, y - 8, 12, 10, '#2a1a14'); box(g, x - 5, y - 7, 10, 8, coat);
        box(g, x - 5, y - 2, 10, 1.5, 'rgba(0,0,0,.22)'); box(g, x - 1.5, y - 7, 3, 2.5, '#fff1d0');   // 허리띠와 옷깃
        for (const d of [-1, 1]) {   // 팔: 셋 중 하나는 두 손을 번쩍 든다
          const ax = d < 0 ? x - 8 : x + 5, top = up ? y - 15 : y - 6;
          box(g, ax - 0.5, top - 0.5, 4, up ? 10 : 7, '#2a1a14'); box(g, ax, top, 3, up ? 9 : 6, coat);
          box(g, ax, up ? top : top + 4, 3, 2.5, skin);
        }
        dot(g, x, y - 11, 6, '#2a1a14'); dot(g, x, y - 11, 5, skin);
        g.beginPath(); g.arc(x, y - 12, 5.2, Math.PI, 0); g.fillStyle = hair; g.fill();
        if (p.n % 4 === 1) { box(g, x - 6, y - 12, 2, 6, hair); box(g, x + 4, y - 12, 2, 6, hair); }   // 긴 머리
        if (p.n % 5 === 2) { box(g, x - 7, y - 15, 14, 2, '#2a1a14'); box(g, x - 4, y - 19, 8, 4, COAT[(p.n + 2) % COAT.length]); box(g, x - 4, y - 16, 8, 1, '#ffd166'); }   // 축제 모자
        box(g, x - 2.5, y - 11, 1.5, 2, '#2a1a14'); box(g, x + 1, y - 11, 1.5, 2, '#2a1a14');
        dot(g, x - 3.5, y - 8.5, 1, 'rgba(230,80,90,.55)'); dot(g, x + 3.5, y - 8.5, 1, 'rgba(230,80,90,.55)');
        if (up) box(g, x - 1.5, y - 8.5, 3, 2, '#7a2a22'); else box(g, x - 1, y - 8, 2, 1, '#7a2a22');   // 함성
        if (p.n % 7 === 0) { box(g, x + 8, y - 22, 1.5, 16, '#5b4030'); box(g, x + 9.5, y - 22, 7, 5, COAT[(p.n + 3) % COAT.length]); }   // 응원 깃발
      }
    });
  }
  // 성벽 위 깃발
  const edge = SHORE.arena.seats;
  [200, 222, 246, 294, 318, 340, 20, 45, 135, 160].forEach((deg, i) => {
    const a = deg * Math.PI / 180, x = ring.x + Math.cos(a) * (edge.rx - 3), y = ring.y + Math.sin(a) * (edge.ry - 3);
    const color = i % 2 ? '#2b5f8a' : '#b8332e';
    piece(x - 3, y - 46, 30, 50, Math.round(y / 2.7 * 10), 'flag', g => {
      if (ready('banner')) {
        const art = SHELTER.banner, w = 24, h = w * art.height / art.width;
        box(g, 13, 6, 3, 40, '#3c2a20'); g.drawImage(art, 2.5, 3, w, h);
        return;
      }
      box(g, 2, 2, 3, 46, '#3c2a20'); dot(g, 3.5, 3, 3, '#f2c14e');
      g.beginPath(); g.moveTo(5, 5); g.lineTo(28, 7); g.lineTo(21, 15); g.lineTo(28, 23); g.lineTo(5, 25); g.closePath(); g.fillStyle = color; g.fill(); g.strokeStyle = '#2a1a14'; g.lineWidth = 1; g.stroke();
      dot(g, 13, 15, 4, '#f2e6c8');
    });
  });
  for (const [name, x, y, w] of SHELTER_PROPS) {
    const art = SHELTER[name], h = ready(name) ? w * art.height / art.width : w;
    piece(x - w / 2, y - h, w, h, Math.round(y / 2.7 * 10), 'shelter-prop', g => { if (ready(name)) g.drawImage(SHELTER[name], 0, h - w * SHELTER[name].height / SHELTER[name].width, w, w * SHELTER[name].height / SHELTER[name].width); });
  }
}

async function paintBoss(g) {
  const medallion = await load('medallion');
  const art = surface(480, 270), { x, y, rx, ry, gate } = ARENA;
  paint(art, all(480, 270), (px, py) => noise(px, py, 40, 2) > .62 ? [22, 20, 30] : [16, 15, 23]);
  const hall = union(oval(x, y, rx + 10, ry + 10), rect(gate.left - 9, gate.top - 20, gate.right - gate.left + 18, 290 - gate.top));
  stones(art, hall, { size: 11, square: 1, colors: ['#4a4757', '#53505f', '#413e4d'], mortar: '#23202c', rim: '#191721', seed: 3 });
  const floor = union(oval(x, y, rx, ry), rect(gate.left, gate.top - 20, gate.right - gate.left, 290 - gate.top));
  stones(art, floor, { size: 27, square: 1, gap: 1.2, colors: ['#726379', '#6d5f76', '#77687d', '#685a72'], mortar: '#453a52', rim: '#2e2739', seed: 8 });
  // 제단 둘레의 둥근 판석 고리
  const cx = BOSS_SPAWN.x * 4.8, cy = BOSS_SPAWN.y * 2.7;
  stones(art, minus(oval(cx, cy, 66, 46), oval(cx, cy, 48, 33)), { size: 9, colors: ['#857590', '#7a6b86', '#8e7e98'], mortar: '#3f354c', rim: '#38304a', seed: 12 });
  blit(g, art);
  g.drawImage(medallion, cx * S - medallion.width / 2, cy * S - medallion.height / 2);
}

// 화산 고대 유적 바닥: 1px = 논리 1px
// 바닥 그림 원본은 한 번만 받아 둔다(바닥 캔버스는 구역을 옮길 때 버리고 다시 굽는다)
const tileCache = new Map();
const cached = src => tileCache.get(src) ?? tileCache.set(src, new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = e => { tileCache.delete(src); fail(e); }; i.src = src; })).get(src);
const lavaImage = name => cached('/volcano/' + name + '.png?v=volcano1');
const lavaSet = (name, n) => Promise.all(Array.from({ length: n }, (_, i) => lavaImage(name + '_' + i)));
const LAVA = { deep: '#8f2b0b', shallow: '#d4591a', foam: '#ffc04d' };
// 화산 바닥의 빛과 질감. 바닥을 구울 때 한 번만 그린다(충돌·판정과 무관).
// 빛 번짐: 밝기를 더해서 용암 곁의 돌이 붉게 물든다
function heat(g, x, y, rx, ry, alpha, color = '255,96,24') {
  g.save(); g.globalCompositeOperation = 'lighter'; glow(g, x, y, rx, ry, color, alpha); g.restore();
}
// 네모난 그림의 가장자리를 둥글게 풀어 바닥에 스며들게 한다
function rounded(img) {
  const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const p = c.getContext('2d');
  p.drawImage(img, 0, 0);
  p.globalCompositeOperation = 'destination-in';
  glow(p, c.width / 2, c.height / 2, c.width / 2, c.height / 2, '0,0,0', 1, .38);
  return c;
}
// 지그재그로 뻗는 불씨 틈
function fissure(g, x, y, rnd) {
  let a = rnd() * Math.PI * 2;
  const points = [[x, y]];
  for (let i = 0; i < 3 + (rnd() * 3 | 0); i++) { a += (rnd() - .5) * 1.5; const [px, py] = points.at(-1), len = 6 + rnd() * 10; points.push([px + Math.cos(a) * len, py + Math.sin(a) * len * .6]); }
  const stroke = (width, color) => { g.lineWidth = width; g.strokeStyle = color; g.beginPath(); points.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.stroke(); };
  const mid = points[points.length >> 1];
  heat(g, mid[0], mid[1], 24, 14, .2);
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  stroke(3, '#1d0f10'); stroke(1.1, '#b8401a'); stroke(.4, '#f09a48');
  g.restore();
}
// 용암 위에 떠 있는 식은 껍질
function crust(g, x, y, r, rnd) {
  const points = Array.from({ length: 7 }, (_, i) => { const a = i / 7 * Math.PI * 2, k = .65 + rnd() * .55; return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k * .62]; });
  const shape = () => { g.beginPath(); points.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath(); };
  heat(g, x, y, r * 2, r * 1.35, .22, '255,120,30');
  shape(); g.fillStyle = '#2b120d'; g.fill(); g.lineWidth = 3.4; g.strokeStyle = 'rgba(214,82,18,.45)'; g.stroke(); g.lineWidth = .9; g.strokeStyle = '#e8701f'; g.stroke();
  g.save(); shape(); g.clip(); g.fillStyle = 'rgba(120,60,42,.55)'; g.fillRect(x - r, y - r, r * 2, r * .75); g.restore();
}
function volcanoFloor(g, { W, H, FLOOR, RIVER: flow, BRIDGE, LAIR: lair, WALLS }) {
  const rnd = seeded(6121), wide = flow.left;
  g.save();
  g.beginPath(); g.rect(0, FLOOR.top, wide - 4, FLOOR.bottom - FLOOR.top); g.clip();
  // 넓은 얼룩: 그을음·붉은 열기·푸른 재로 격자 반복을 가린다
  mottle(g, W, H, ['14,6,10', '140,62,40', '104,104,132', '24,12,14'], { seed: 41, count: 190, alpha: .2 });
  decals(g, wide, H, [['crack', 'rgba(20,12,18,.7)'], ['pebble', 'rgba(34,28,36,.75)'], ['pebble', 'rgba(142,128,140,.6)'], ['speck', 'rgba(255,150,70,.5)']], { seed: 42, count: 420 });
  // 돌길 가장자리에 쌓인 재
  for (let x = 12; x < wide - 20; x += 26) for (const y of [BRIDGE.top, BRIDGE.bottom])
    glow(g, x + rnd() * 18, y + (rnd() - .5) * 8, 14 + rnd() * 12, 5 + rnd() * 3, '22,14,18', .5);
  g.restore();
  for (let i = 0; i < 22; i++) {
    const x = 40 + rnd() * (wide - 110), y = rnd() < .5 ? FLOOR.top + 14 + rnd() * (BRIDGE.top - FLOOR.top - 34) : BRIDGE.bottom + 16 + rnd() * (FLOOR.bottom - BRIDGE.bottom - 30);
    if (!WALLS.some(w => x > w.x - 40 && x < w.x + w.w + 40 && y > w.y - 20 && y < w.y + w.h + 20)) fissure(g, x, y, rnd);
  }
}
function volcanoLava(g, { W, H, FLOOR, RIVER: flow, BRIDGE, LAIR: lair }) {
  const rnd = seeded(733), mid = (flow.left + flow.right) / 2;
  // 물길: 흐름을 따라 밝은 결, 그 위에 식은 껍질
  for (let y = 10; y < H; y += 24) heat(g, mid + (rnd() - .5) * 60, y, 16 + rnd() * 22, 22 + rnd() * 18, .28, '255,170,50');
  for (let i = 0; i < 16; i++) {
    const x = flow.left + 16 + rnd() * (flow.right - flow.left - 32), y = 8 + rnd() * (H - 16);
    if (y < BRIDGE.top - 40 || y > BRIDGE.bottom + 40) crust(g, x, y, 5 + rnd() * 9, rnd);
  }
  // 제단을 둘러싼 용암: 떠다니는 바위와 달아오른 테두리
  const out = (x, y, pad) => ((x - lair.x) / (lair.rx + pad)) ** 2 + ((y - lair.y) / (lair.ry + pad)) ** 2 > 1;
  for (let i = 0, placed = 0; i < 260 && placed < 34; i++) {
    const x = flow.right + 14 + rnd() * (W - flow.right - 24), y = 8 + rnd() * (H - 16);
    if (!out(x, y, 34) || (x < 960 && y > BRIDGE.top - 30 && y < BRIDGE.bottom + 30)) continue;
    crust(g, x, y, 6 + rnd() * 13, rnd); placed++;
  }
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2;
    heat(g, lair.x + Math.cos(a) * (lair.rx + 16), lair.y + Math.sin(a) * (lair.ry + 14), 30, 20, .2);
  }
  // 물길 양옆 돌에 비치는 붉은 빛
  for (let y = 0; y <= H; y += 30) for (const x of [flow.left - 2, flow.right + 2]) {
    if (y > BRIDGE.top - 16 && y < BRIDGE.bottom + 16) continue;
    heat(g, x, y, 46, 30, .2);
  }
}
function volcanoAltar(g, { x, y, rx, ry }) {
  // 바깥 자갈 마당: 그을음 얼룩
  g.save(); g.beginPath(); g.ellipse(x, y, rx + 2, ry + 2, 0, 0, Math.PI * 2); g.ellipse(x, y, 152, 94, 0, 0, Math.PI * 2); g.clip('evenodd');
  const rnd = seeded(52);
  for (let i = 0; i < 46; i++) { const a = rnd() * Math.PI * 2, k = .62 + rnd() * .36; glow(g, x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k, 26 + rnd() * 34, 14 + rnd() * 18, i % 3 ? '22,10,14' : '150,66,36', .3); }
  g.restore();
  g.save(); g.beginPath(); g.ellipse(x, y, 150, 92, 0, 0, Math.PI * 2); g.clip();
  mottle(g, x + 160, y + 100, ['20,8,10', '150,70,40'], { seed: 51, count: 60, alpha: .2 });
  g.restore();
  heat(g, x, y, 170, 104, .2, '255,120,36');
  g.save(); g.translate(x, y);
  const ring = (rx, width, color) => { g.lineWidth = width; g.strokeStyle = color; g.beginPath(); g.ellipse(0, 0, rx, rx * .61, 0, 0, Math.PI * 2); g.stroke(); };
  ring(112, 4, 'rgba(40,16,14,.8)'); ring(112, 1.6, '#e8802a'); ring(84, 1, 'rgba(232,128,42,.6)');
  // 고리에서 바깥으로 뻗는 용암 홈 8줄
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a) * .61;
    for (const [width, color] of [[5, '#24100f'], [2.4, '#d4581c'], [.8, '#ffc45a']]) {
      g.lineWidth = width; g.strokeStyle = color; g.beginPath(); g.moveTo(c * 114, s * 114); g.lineTo(c * 144, s * 144); g.stroke();
    }
  }
  g.restore();
}
async function paintVolcano(g) {
  const [crack, sigil] = await Promise.all([['v_crack', 3], ['v_sigil', 3]].map(([n, c]) => lavaSet(n, c)));
  const [wall, rune, seam, bridge] = await Promise.all(['v_wall', 'v_wall_rune', 'v_wall_lava', 'v_bridge'].map(lavaImage));
  const { W, H, FLOOR, RIVER: flow, BRIDGE, LAIR: lair, WALLS } = VOLCANO;
  const hash = (i, j) => Math.abs((i * 73 + j * 151 + i * j * 17) % 97);
  const art = surface(W, H);
  // 바깥은 어두운 용암
  water(art, all(W, H), { deep: '#3c1206', shallow: '#5c1d09', foam: '#8a3410', wobble: 0 });
  const basalt = { size: 24, square: 1, colors: ['#55505c', '#4f4b57', '#5b5561', '#4a4652'], mortar: '#2a2630', seed: 5 };
  stones(art, rect(-4, FLOOR.top, flow.left + 4, FLOOR.bottom - FLOOR.top), basalt);
  const cobbles = { size: 9, colors: ['#6a6370', '#5f5966', '#746c78'], mortar: '#2f2b36', rim: '#27232e', seed: 9 };
  stones(art, wavy(rect(-10, BRIDGE.top, flow.left + 8, 64), 3, 4), cobbles);
  // 벽 아래 재·그을음
  paint(art, rect(0, FLOOR.top, flow.left, FLOOR.bottom - FLOOR.top), (x, y) => { const v = noise(x, y, 34, 6); return v + (rand(x, y, 3) - .5) * .12 > .72 ? [20, 14, 18, .12] : null; });
  // 용암 물길(밝게)
  const stream = wavy(rect(flow.left, -20, flow.right - flow.left, H + 40), 6, 8);
  bank(art, stream, ['#3a2118', '#1c1216']);
  water(art, stream, { ...LAVA, wobble: 0 });
  // 제단: 금빛 문양 고리와 판석
  stones(art, oval(lair.x, lair.y, lair.rx + 10, lair.ry + 10), { ...cobbles, rim: '#17141c' });
  stones(art, oval(lair.x, lair.y, 150, 92), { ...basalt, size: 20, colors: ['#625a66', '#6a616d', '#58515e'], rim: '#c98a35', seed: 14 });
  // 돌다리 건너편 발판
  stones(art, rect(flow.right - 4, BRIDGE.top, 924 - flow.right, 64), cobbles);
  g.drawImage(art.canvas, 0, 0);
  volcanoFloor(g, VOLCANO);
  volcanoLava(g, VOLCANO);
  for (let x = 40; x < flow.left - 40; x += 112) {
    const cx = x, cy = FLOOR.top + 40 + hash(x, 3) * 2, tile = rounded(crack[x % 3]);
    heat(g, cx + 16, cy + 16, 36, 24, .24);
    g.drawImage(tile, cx - 4, cy - 4, tile.width + 8, tile.height + 8);
  }
  // 위·아래 성벽
  g.save(); g.beginPath(); g.rect(0, 0, flow.left - 2, H); g.clip();
  for (let x = 0, i = 0; x < flow.left; x += 40, i++) {
    const art_ = i % 7 === 3 ? rune : i % 5 === 4 ? seam : wall;
    g.drawImage(art_, x, 0, 40, FLOOR.top + 4);
    g.drawImage(wall, x, FLOOR.bottom, 40, H - FLOOR.bottom);
  }
  g.restore();
  volcanoAltar(g, lair);
  for (const [dx, dy] of [[-48, -48], [16, -48], [-48, 16], [16, 16]]) g.drawImage(sigil[(dx + dy + 96) % 3 ? 1 : 0], lair.x + dx, lair.y + dy);
  g.lineWidth = 6; g.strokeStyle = '#4a4552'; g.beginPath(); g.ellipse(lair.x, lair.y, lair.rx + 5, lair.ry + 5, 0, 0, Math.PI * 2); g.stroke();
  g.drawImage(bridge, flow.left - 14, BRIDGE.top - 22, flow.right - flow.left + 28, BRIDGE.bottom - BRIDGE.top + 46);
  contact(g, 0, FLOOR.top + 3, flow.left - 3, 20, .55, '8,2,4');
  contact(g, 0, FLOOR.bottom, flow.left - 3, -14, .4, '8,2,4');
  // 성벽의 용암 틈에서 바닥으로 번지는 빛
  for (let x = 0, i = 0; x < flow.left - 40; x += 40, i++) if (i % 5 === 4 || i % 7 === 3) heat(g, x + 20, FLOOR.top + 6, 34, i % 5 === 4 ? 40 : 22, i % 5 === 4 ? .3 : .16);
  // 회랑의 끊어진 성벽
  for (const w of WALLS) {
    contact(g, w.x - 2, w.y + w.h, w.w + 4, 12, .5, '8,2,4');
    g.save(); g.beginPath(); g.rect(w.x, w.y, w.w, w.h); g.clip();
    for (let y = w.y; y < w.y + w.h; y += 40) g.drawImage(wall, w.x, y, w.w + 4, 44);
    g.restore();
    g.lineWidth = 3; g.strokeStyle = '#17141c'; g.strokeRect(w.x, w.y, w.w, w.h);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(w.x, w.y, w.w, 5);
  }
}
// 여관 내부: 나무 바닥, 북쪽 벽(창·랜턴), 깔개, 남쪽 문
async function paintInn(g) {
  const [floor, rug, mat, wall, brace, window_, candle, board] = await Promise.all(
    ['floor', 'rug', 'mat', 'wall', 'wall_brace', 'window', 'candle', 'board'].map(n => load('inn_' + n)));
  const put = (img, x, y, w, h) => img && g.drawImage(img, x * S, y * S, w * S, (h ?? w * img.height / img.width) * S);
  g.fillStyle = '#8a5a34'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  for (let y = 88; y < 270; y += 64) for (let x = 0; x < 480; x += 64) put(floor, x, y, 64, 64);
  [brace, window_, wall, wall, window_, brace].forEach((img, i) => put(img, i * 80, 0, 80.5, 96));
  g.fillStyle = 'rgba(30,14,4,.28)'; g.fillRect(0, 94 * S, 480 * S, 6 * S);
  put(candle, 188, 40, 9); put(candle, 284, 40, 9); put(board, 410, 34, 36);
  // 가운데 깔개
  if (rug) { g.fillStyle = g.createPattern(sheetOfSize(rug, 32 * S), 'repeat'); g.fillRect(168 * S, 126 * S, 144 * S, 92 * S); }
  g.lineWidth = 3 * S; g.strokeStyle = '#d9a441'; g.strokeRect(171 * S, 129 * S, 138 * S, 86 * S);
  // 옆·남쪽 벽과 문
  g.fillStyle = '#4a2c17'; g.fillRect(0, 96 * S, 10 * S, 174 * S); g.fillRect(470 * S, 96 * S, 10 * S, 174 * S);
  g.fillRect(0, 262 * S, 480 * S, 8 * S);
  g.fillStyle = '#171008'; g.fillRect((INN.door.x - INN.door.half) * S, 260 * S, INN.door.half * 2 * S, 10 * S);
  put(mat, INN.door.x - 34, 242, 68);
}
function sheetOfSize(img, size) {
  const c = document.createElement('canvas'); c.width = c.height = Math.round(size);
  const t = c.getContext('2d'); t.imageSmoothingEnabled = false; t.drawImage(img, 0, 0, c.width, c.height); return c;
}
// 독립 보스방: 바깥은 어둡게, 전투장은 타원 돌바닥, 서쪽에 귀환 포탈
async function paintRoom(g, room, look, rim) {
  const { W, H, LAIR } = room, art = surface(W, H);
  const field = union(oval(LAIR.x, LAIR.y, LAIR.rx, LAIR.ry), rect(20, LAIR.y - 34, LAIR.x - LAIR.rx + 24, 68));
  await look.back(art);
  const edge = union(oval(LAIR.x, LAIR.y, LAIR.rx + 9, LAIR.ry + 9), rect(12, LAIR.y - 42, LAIR.x - LAIR.rx + 32, 84));
  cliff(art, edge, { height: 14, ...look.cliff });
  stones(art, edge, { size: 10, colors: look.ledge, mortar: '#1d1824', rim: '#141019', seed: 23 });
  await look.floor(art, field);
  g.drawImage(art.canvas, 0, 0);
  g.beginPath(); g.ellipse(LAIR.x, LAIR.y, LAIR.rx - 6, LAIR.ry - 6, 0, 0, Math.PI * 2);
  g.lineWidth = 2; g.strokeStyle = rim; g.setLineDash([10, 8]); g.stroke(); g.setLineDash([]);
}
const ROOMS = {
  mushroom: {
    back: async art => {
      const [grass, forest] = await Promise.all([loadAll('grass', 6), loadAll('forest', 3)]);
      floorFill(art, all(art.W, art.H), material(grass), { tint: [22, 10, 40, .72] });
      scatter(art, all(art.W, art.H), material(forest), { cell: 20, chance: .7 });
      paint(art, all(art.W, art.H), () => [18, 4, 34, .55]);
    },
    floor: (art, area) => stones(art, area, { size: 13, colors: ['#655a78', '#5c526f', '#6e6282', '#554b68'], mortar: '#2e2540', rim: '#1b1220', moss: '#5d3f7a', seed: 6 }),
    ledge: ['#4a3f5c', '#423852'], cliff: { top: '#3d2c4a', bottom: '#22172e', grass: '#4d3a63' },
  },
  altar: {
    back: async art => { water(art, all(art.W, art.H), { ...LAVA, wobble: 0 }); paint(art, all(art.W, art.H), () => [30, 4, 0, .45]); },
    floor: (art, area) => stones(art, area, { size: 23, square: 1, colors: ['#6a5b5c', '#625456', '#736365', '#5a4d50'], mortar: '#2f2226', rim: '#1b1220', seed: 16 }),
    ledge: ['#55464a', '#4b3d42'], cliff: { top: '#4a2a22', bottom: '#24120e', grass: '#6a4038' },
  },
  throne: {
    back: async art => { water(art, all(art.W, art.H), { deep: '#12233f', shallow: '#1c3358', foam: '#54729c', wobble: 0 }); },
    floor: async (art, area) => {
      const [snow, tracks] = await Promise.all(['snow', 'tracks'].map(n => cached('/snow/s_' + n + '.png')));
      const white = material([snow]);
      floorFill(art, area, white, { rim: '#9fc0dc', lip: '#cfe2f0', shade: .016 });
      scatter(art, area, white, { cell: 19, chance: .4, margin: 6 });
      scatter(art, area, material([tracks]), { cell: 60, chance: .2, margin: 12, seed: 8 });
    },
    ledge: ['#8ea8c4', '#829cba'], cliff: { top: '#5b7ca6', bottom: '#2c446a', grass: '#c4d8ea' },
  },
};
// 장식: [그림, 논리 x, 밑변 y, 폭]
const DECOR = {
  volcano: [
    ...VOLCANO.PILLARS.map(([x, y]) => ['v_pillar', x, y, 30]),
    ['v_brazier', 130, 96, 26], ['v_brazier', 330, 92, 26], ['v_brazier', 660, 96, 26], ['v_brazier', 752, 178, 24], ['v_brazier', 752, 286, 24],
    ['v_brazier', 900, 172, 24], ['v_brazier', 900, 288, 24], ['v_gate', 1372, 190, 52],
    ['v_pillar_broken', 208, 90, 26], ['v_tomb', 430, 344, 24], ['v_rubble', 250, 352, 34], ['v_rock', 620, 84, 32], ['v_crystal', 540, 82, 30],
    ['v_chest', 1150, 74, 34], ['v_crystal', 1064, 86, 32], ['v_crystal', 1238, 86, 32], ['v_mound', 960, 340, 34], ['v_rubble', 1330, 330, 36],
  ],
  altar: [['v_pillar', 150, 92, 30], ['v_pillar', 570, 92, 30], ['v_brazier', 130, 320, 26], ['v_brazier', 590, 320, 26]],
  dark: [['v_gate', VOLCANO_DOOR.x - 6, VOLCANO_DOOR.y + 30, 48]],
};

// 골렘 로드 방: 바닥에 구워 넣는 데칼 [균열0·웅덩이1·재2, x, y, 폭], 가장자리에 세우는 소품 [이름, x, 밑변 y, 폭]
const VOLCANO_DECALS = [[0, 236, 138, 74], [0, 470, 300, 86], [0, 544, 176, 52], [0, 170, 258, 46], [1, 252, 344, 62], [1, 488, 70, 56], [2, 148, 150, 34], [2, 556, 282, 38]];
const VOLCANO_PROPS = [['obsidian', 214, 72, 34], ['basalt', 530, 84, 40], ['rubble', 196, 372, 44], ['obsidian', 566, 344, 30], ['pillar', 452, 388, 36], ['chain', 112, 120, 40], ['chain', 618, 148, 40], ['ash', 300, 52, 30]];

// 얼음판: 옅은 얼음색에 비스듬한 윤기와 금
function icePatch(art, x, y, rx, ry) {
  const area = wavy(oval(x, y, rx, ry), 4, x | 0);
  bank(art, area, ['#8fb4cf', '#d2e4f1']);
  paint(art, area, (px, py, d) => {
    if (d < 1.6) return [236, 250, 255];
    if (((px + py * 2) % 47 < 3 && noise(px, py, 18, 3) > .5) || ((px + py * 2) % 47 === 9 && noise(px, py, 11, 4) > .6)) return [226, 248, 255];
    if (Math.abs(noise(px, py, 21, 12) - .5) < .012) return [138, 190, 214];
    return noise(px, py, 34, 5) + d / 160 > .72 ? [156, 208, 226] : [178, 222, 234];
  });
}
// 서리바람 고개 바닥: 눈밭, 눈길, 얼음, 모닥불 둘레의 녹은 자리. 1px = 논리 1px
async function paintSnow(g) {
  const image = name => cached('/snow/s_' + name + '.png');
  const [snow, tracks, road_] = await Promise.all(['snow', 'tracks', 'road'].map(image));
  const { W, H, FLOOR, ICE, FIRES, FIRE_RADIUS, EXIT } = SNOW;
  const art = surface(W, H), white = material([snow]);
  floorFill(art, all(W, H), white, { shade: .016 });
  scatter(art, all(W, H), white, { cell: 21, chance: .45 });
  scatter(art, all(W, H), material([tracks]), { cell: 70, chance: .25, seed: 8 });
  // 위는 얼어붙은 절벽, 아래는 차가운 물
  const peak = wavy(rect(-30, -30, W + 60, FLOOR.top + 22), 6, 2);
  paint(art, peak, (x, y, d) => d < 3 ? [196, 216, 234] : noise(x, y, 26, 7) > .55 ? [150, 172, 200] : [163, 186, 212]);
  cliff(art, peak, { height: 12, top: '#7f9cc0', bottom: '#56739c', grass: '#eef6ff' });
  const sea = wavy(rect(-30, FLOOR.bottom + 10, W + 60, H), 4, 9);
  bank(art, sea, ['#7f9cc0', '#dcebf6']);
  water(art, sea, { deep: '#4a86ad', shallow: '#66a5c6', foam: '#eaf8ff', wobble: 0 });
  const trail = []; for (let x = W + 20; x >= 20; x -= 12) trail.push([x, EXIT.y + Math.sin((W - x) / 110) * 18]);
  road(art, wavy(path_(trail, 28), 4, 15), material([road_]), { rim: '#aab9cc', pebbles: .3, tufts: white });
  for (const [x, y] of FIRES) {   // 녹은 자리
    road(art, wavy(oval(x, y, FIRE_RADIUS * .72, FIRE_RADIUS * .52), 6, x | 0), { base: [196, 186, 170], details: material([road_]).details }, { rim: '#c3d2e0', tufts: white });
  }
  for (const [x, y, rx, ry] of ICE) icePatch(art, x, y, rx, ry);
  g.drawImage(art.canvas, 0, 0);
  mottle(g, W, H, ['120,160,210', '255,255,255'], { seed: 5, alpha: .12 });
  contact(g, 0, FLOOR.top + 1, W, 18, .3, '40,70,120');
  // 얼음 왕좌로 들어가는 문 앞의 푸른 마법진
  const { x: gx, y: gy } = SNOW.GATE;
  g.fillStyle = 'rgba(90,150,230,.28)'; g.beginPath(); g.ellipse(gx, gy, 58, 36, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(80,130,200,.8)'; g.lineWidth = 2; g.setLineDash([10, 8]); g.stroke(); g.setLineDash([]);
  for (const [x, y] of FIRES) {
    g.strokeStyle = 'rgba(230,130,40,.5)'; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.ellipse(x, y, FIRE_RADIUS, FIRE_RADIUS * 0.8, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  }
}
// 얼음 왕좌: 눈보라 치는 밤의 바깥, 타원 눈밭 전투장, 얼음판, 모닥불
async function paintThrone(g) {
  await paintRoom(g, throne, ROOMS.throne, '#8fd4ff');
  const art = surface(throne.W, throne.H);
  for (const [x, y, rx, ry] of THRONE_ICE) icePatch(art, x, y, rx, ry);
  g.drawImage(art.canvas, 0, 0);
  for (const [x, y] of THRONE_FIRES) {
    glow(g, x, y, THRONE_FIRE_RADIUS, THRONE_FIRE_RADIUS * 0.8, '255,170,70', .42, .35);
    g.beginPath(); g.ellipse(x, y, THRONE_FIRE_RADIUS, THRONE_FIRE_RADIUS * 0.8, 0, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(230,130,40,.6)'; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
  }
}
const snowArt = (world, name, x, y, flat) => {
  const img = document.createElement('img');
  img.className = 'obj'; img.alt = '';
  Object.assign(img.style, { left: x / 4.8 + '%', top: y / 2.7 + '%', zIndex: flat ? 0 : Math.round(y / 2.7 * 10) });
  img.onload = () => { img.style.width = img.naturalWidth / 2 / 4.8 + '%'; };
  img.src = '/snow/s_' + name + '.png';
  world.append(img);
};
const PAINT = { snow: paintSnow, throne: paintThrone, volcano: async g => {
  await paintVolcano(g);
}, mushroom: g => paintRoom(g, mushroom, ROOMS.mushroom, '#9b5fd0'),
altar: async g => {
  await paintRoom(g, altar, ROOMS.altar, '#c98a35');
  // 화산 바닥 데칼(14번 시트). 못 불러오면 돌바닥만 둔다
  const art = await Promise.all(['crack', 'pool', 'ash'].map(n => cached('/pack2-v1/volcano/' + n + '.png'))).catch(() => null);
  if (!art) return;
  g.imageSmoothingEnabled = false;
  for (const [i, x, y, w] of VOLCANO_DECALS) { const img = art[i], h = w * img.height / img.width; g.drawImage(img, x - w / 2, y - h / 2, w, h); }
},
inn: paintInn, shore: paintShore, village: paintVillage, boss: paintBoss, dark: async g => {
  const [grass, forest, dirt] = await Promise.all([loadAll('grass', 6), loadAll('forest', 3), load('dirt')]);
  paintDark(g, { grass, forest, dirt });
}, field: async g => {
  const [pond, stones] = await Promise.all([load('pond'), load('stepping_stones')]);
  const sets = await Promise.all([['meadow', 3], ['flower', 3], ['grass', 6], ['forest', 3], ['ruins', 4]].map(([n, c]) => loadAll(n, c)));
  const [meadow, flower, grass, forest, ruins] = sets;
  paintField(g, { meadow, flower, grass, forest, ruins, dirt: await load('dirt'), ponds: [pond, stones] });
} };
for (const zone of Object.keys(DESERT_AREAS)) PAINT[zone] = g => paintDesert(g, zone);
PAINT.abyssal_sanctum = paintAbyssal;
PAINT.abyssal_lair = paintLair;
PAINT.sky_citadel = paintSky;
const grounds = {};
let viewZoom = 2;
// 저사양 모드를 바꾸면 마을 바닥만 다시 굽는다
export function repaintGround(world, zone, zoom = viewZoom) {
  viewZoom = zoom; delete grounds.village; delete grounds.inn; delete grounds.shore;
  if (zone === 'village' || zone === 'inn' || zone === 'shore') world.querySelector('.ground')?.replaceWith(ground(zone));
}
function ground(zone) {
  if (grounds[zone]) return grounds[zone];
  const c = document.createElement('canvas');
  // 사냥터는 화면보다 넓다(카메라가 따라간다). 1px = 논리 1px.
  if (zone === 'field') { c.width = FIELD_W; c.height = FIELD_H; c.style.width = FIELD_W / 4.8 + '%'; c.style.height = FIELD_H / 2.7 + '%'; }
  else if (zone === 'dark') { c.width = DARK_W; c.height = DARK_H; c.style.width = DARK_W / 4.8 + '%'; c.style.height = DARK_H / 2.7 + '%'; }
  else if (zone === 'volcano') { c.width = VOLCANO.W; c.height = VOLCANO.H; c.style.width = VOLCANO.W / 4.8 + '%'; c.style.height = VOLCANO.H / 2.7 + '%'; }
  else if (DESERT_AREAS[zone]) { const a = DESERT_AREAS[zone]; c.width = a.W; c.height = a.H; c.style.width = a.W / 4.8 + '%'; c.style.height = a.H / 2.7 + '%'; }
  else if (zone === 'abyssal_sanctum') { c.width = 960; c.height = 540; c.style.width = 960 / 4.8 + '%'; c.style.height = 540 / 2.7 + '%'; }
  else if (zone === 'abyssal_lair') { c.width = 720; c.height = 405; c.style.width = 720 / 4.8 + '%'; c.style.height = 405 / 2.7 + '%'; }
  else if (zone === 'sky_citadel') { c.width = 720; c.height = 405; c.style.width = 720 / 4.8 + '%'; c.style.height = 405 / 2.7 + '%'; }
  else if (zone === 'snow') { c.width = SNOW.W; c.height = SNOW.H; c.style.width = SNOW.W / 4.8 + '%'; c.style.height = SNOW.H / 2.7 + '%'; }
  else if (zone === 'mushroom' || zone === 'altar' || zone === 'throne') { const r = { mushroom, altar, throne }[zone]; c.width = r.W; c.height = r.H; c.style.width = r.W / 4.8 + '%'; c.style.height = r.H / 2.7 + '%'; }
  else if (zone === 'shore') { S = Math.min(2, mapScale(viewZoom)); c.width = SHORE.W * S; c.height = SHORE.H * S; c.style.width = SHORE.W / 4.8 + '%'; c.style.height = SHORE.H / 2.7 + '%'; }
  else { S = mapScale(viewZoom); c.width = 480 * S; c.height = 270 * S; }
  c.className = 'ground';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  PAINT[zone](g).catch(e => console.warn('map ground unavailable', zone, e));
  return grounds[zone] = c;
}

// 포탈 안내판(PORTALS)은 따로 눈에 띄게 그린다
const LABELS = {
  desert: [['태양의 사막 Lv.5', 530, 60]],
  oasis: [['오아시스', 360, 66]],
  canyon: [['모래바람의 협곡', 550, 64], ['고대의 유물 →', 960, 210]],
  sphinx: [['스핑크스의 제단', 360, 66]],
  anubis: [['아누비스의 신전', 400, 40]],
  shore: [['⚔️ 콜로세움', SHORE.ring.x, 98], ['모닥불 캠핑존', SHORE.fire.x, 304], ['호숫가 낚시터', 870, 372]],
  inn: [['보관 상자', 96, 112]],
  village: [['대장간', 94, 24], ['물약 상점', 382, 28], ['여관·창고', 390, 164], ['❗ 의뢰', 158, 138, 'quest'], ['훈련장', 96, 188], ['공용 상자', 322, 176], ['우편함', 356, 148], ['제작 의뢰', 66, 122], ['🐱 외형 상점 → 남쪽 쉼터', 296, 108, 'moved']],
  field: [['초원', FX(200), 30], ['숲', FX(600), 30], ['깊은 숲', FX(1000), 30], ['폐허', FX(1300), 30]],
  dark: [['어두운 숲 Lv.2', 320, 40], ['길목 1', 530, 64], ['길목 2', 900, 250], ['길목 3', 1350, 72], ['보스방 입구', LAIR.x, 62]],
  boss: [],
  abyssal_sanctum: [['심해 신전', 360, 50], ['조류의 눈동자', 356, 214], ['심연의 성배', 700, 214], ['해저 석판', 640, 388], ['버블 존', 180, 446], ['심연의 문', 520, 100]],
  abyssal_lair: [['심연의 방', 390, 62], ['버블 존', 250, 344]],
  sky_citadel: [['천공 성채', 360, 44]],
  mushroom: [['버섯킹의 공터', mushroom.LAIR.x, 62]],
  altar: [['심연의 제단', altar.LAIR.x, 50]],
  throne: [['얼음 왕좌', throne.LAIR.x, 58], ['모닥불 (눈보라 피난처)', 415, 368]],
  snow: [['서리바람 고개 Lv.4', 1050, 44], ['모닥불 (안전)', 985, 96], ['모닥불', 600, 262], ['모닥불', 235, 116]],
  volcano: [['화산 유적 Lv.3', 250, 44], ['용암 돌다리', 825, 150], ['보스방 입구', VOLCANO.LAIR.x, 260]],
};

// 숏컷 관문 그림을 해금 상태에 맞춘다
export function setShortcut(world, open) {
  for (const img of world.querySelectorAll('img[data-unlocked]')) {
    const src = '/map/' + img.dataset[open ? 'unlocked' : 'locked'] + '.png';
    if (img.getAttribute('src') !== src) img.src = src;
  }
}

// 최근에 들른 세 구역의 바닥은 남겨 둔다(오갈 때 다시 그리느라 멈추지 않게). 그보다 오래된 캔버스는 크기를 0 으로 만들어 메모리를 돌려준다.
let recent = [];
function release(keep) {
  recent = [keep, ...recent.filter(n => n !== keep)].slice(0, 3);
  for (const name of Object.keys(grounds)) if (!recent.includes(name)) { grounds[name].width = grounds[name].height = 0; delete grounds[name]; }
}
export function drawZone(world, zone, zoom = viewZoom) {
  viewZoom = zoom;
  release(zone);
  if (PAINT[zone]) world.append(ground(zone));
  for (const [name, x, y, width] of DECOR[zone] ?? []) {
    const img = document.createElement('img');
    img.className = 'decor'; img.alt = '';
    Object.assign(img.style, { left: x / 4.8 + '%', top: y / 2.7 + '%', width: width / 4.8 + '%', zIndex: Math.round(y / 2.7 * 10) });
    img.src = '/volcano/' + name + '.png?v=volcano1';
    world.append(img);
  }
  if (zone === 'altar') for (const [name, x, y, width] of VOLCANO_PROPS) {
    const img = document.createElement('img');
    img.className = 'decor'; img.alt = ''; img.onerror = () => img.remove();
    Object.assign(img.style, { left: x / 4.8 + '%', top: y / 2.7 + '%', width: width / 4.8 + '%', zIndex: Math.round(y / 2.7 * 10), imageRendering: 'pixelated' });
    img.src = '/pack2-v1/volcano/' + name + '.png';
    world.append(img);
  }
  for (const { sprite, x, y, use, hidden, lift = 0, flat, unlocked } of ZONES[zone].objects) {
    if (hidden) continue;
    const img = document.createElement('img');
    img.className = 'obj'; img.alt = '';
    img.style.left = x / 4.8 + '%'; img.style.top = (y - lift) / 2.7 + '%';
    img.style.zIndex = flat ? 0 : Math.round(y / 2.7 * 10);
    img.onload = () => { img.style.width = img.naturalWidth / ART / 4.8 + '%'; };
    img.src = '/map/' + sprite + '.png';
    if (unlocked) Object.assign(img.dataset, { locked: sprite, unlocked });
    if (use) img.dataset.use = use;
    if (zone === 'dark' && !flat) img.style.filter = 'hue-rotate(35deg) brightness(.72) saturate(1.15)';
    world.append(img);
  }
  if (zone === 'snow') for (const o of SNOW.OBJECTS) snowArt(world, o.sprite, o.x, o.y);
  if (zone === 'throne') for (const o of THRONE_OBJECTS) snowArt(world, o.sprite, o.x, o.y);
  if (zone === 'village') snowArt(world, 'arch', 24, 158, true);   // 서리바람 고개 관문(캐릭터가 늘 앞에 보인다)
  if (zone === 'inn') {   // 벽난로 불빛(저사양 모드는 고정 빛: index.html 의 body.lite)
    const glow = document.createElement('span');
    glow.className = 'inn-glow'; glow.setAttribute('aria-hidden', 'true');
    glow.style.left = INN.fire[0] / 4.8 + '%'; glow.style.top = INN.fire[1] / 2.7 + '%';
    world.append(glow);
  }
  if (zone === 'shore') { decorShore(world); decorColosseum(world); }
  if (zone === 'shore') {   // 모닥불(연출은 shore-ui.mjs 의 CSS)
    const at = (node, spot) => { node.setAttribute('aria-hidden', 'true'); node.style.left = spot.x / 4.8 + '%'; node.style.top = spot.y / 2.7 + '%'; world.append(node); return node; };
    const pit = CAMPPROPS.objects.find(o => o.sprite === 'prop_campfire');
    const spot = { x: pit.x + CAMPPROPS.fire.offsetX, y: pit.y + CAMPPROPS.fire.offsetY };
    at(document.createElement('span'), spot).className = 'camp-glow';
    // 그림 속 불꽃을 같은 크기·같은 밑변의 흔들리는 불꽃이 덮는다
    const fire = at(document.createElement('span'), spot); fire.className = 'campfire'; fire.style.width = CAMPPROPS.fire.width / 4.8 + '%'; fire.style.zIndex = Math.round(spot.y / 2.7 * 10);
    const img = document.createElement('img'); img.alt = ''; img.src = '/map/flame_0.png'; fire.append(img);
    for (let i = 0; i < 6; i++) { const ember = document.createElement('i'); ember.style.setProperty('--x', 30 + i * 8 + '%'); ember.style.setProperty('--d', -i * 0.29 + 's'); ember.style.setProperty('--drift', (i % 2 ? 1 : -1) * (80 + i * 30) + '%'); fire.append(ember); }
  }
  if (DESERT_AREAS[zone]) decorDesert(world, zone);
  if (zone === 'abyssal_sanctum') decorAbyssal(world);
  if (zone === 'abyssal_lair') decorLair(world);
  addPortals(world, zone);
  for (const [x, y, text, kind, risk] of PORTALS[zone]) {
    const chip = document.createElement('span');
    chip.className = 'place portal ' + kind + (risk ? ' risk-' + risk : ''); chip.textContent = text;
    // 포탈마다 다른 박자로 흔들린다
    chip.style.setProperty('--phase', -([...text].reduce((n, c) => n + c.charCodeAt(0), 0) * 397 % 3200) + 'ms');
    // 보스 안내판에는 리젠 카운트다운 줄을 붙인다
    if (zone === 'village' && text.includes('원정 포탈')) chip.dataset.travel = '1';
    const boss = kind === 'boss' && (text.includes('꾸르탄') ? 'boss' : text.includes('버섯킹') ? 'mushroom' : text.includes('얼음 왕좌') ? 'throne' : text.includes('아누비스') ? 'anubis' : text.includes('심해') ? 'abyssal_lair' : 'altar');
    if (boss) { chip.dataset.boss = boss; chip.append(document.createElement('small')); }
    chip.style.left = x / 4.8 + '%'; chip.style.top = y / 2.7 + '%';
    world.append(chip);
  }
  for (const [text, x, y, mark] of LABELS[zone]) {
    const label = document.createElement('span');
    label.className = 'place' + (mark ? ' ' + mark : ''); label.textContent = text;
    label.style.left = x / 4.8 + '%'; label.style.top = y / 2.7 + '%';
    world.append(label);
  }
}
