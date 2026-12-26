// 심해 신전 화면: 바닥·소품, 봉인 진행, 파편·소용돌이·발판, 해류·수압, 회피 잔상, 심해 감시자. 판정은 하지 않는다.
import { drawTelegraph, circle, rect, lane } from '/telegraph.mjs';
import * as AREA from '/abyssal-terrain.mjs';
import { abyss_lair } from '/rooms.mjs';
import { quilted, tiled, feathered, mottle, decals, foamEdge, contact, glow, noise } from '/ground.mjs';
import { lite } from '/lite.mjs';

const url = name => '/abyssal/' + name + '.png?v=abyss1';
const load = name => new Promise((ok, fail) => { const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = url(name); });
const oval = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
export const LOOK = { abyss_scout: ['해구 정찰병', 66], abyss_squid: ['촉수병', 66], coral_golem: ['산호 골렘', 82], abyss_jelly: ['심해 해파리', 56], abyss_core: ['촉수 코어', 40] };

const DECALS = [['crack', 'rgba(4,16,30,.55)'], ['pebble', 'rgba(70,112,124,.8)'], ['bubble', 'rgba(170,240,250,.35)'], ['ripple', 'rgba(130,220,235,.20)'], ['tuft', 'rgba(64,168,140,.6)'], ['speck', 'rgba(130,200,190,.28)']];
// 버블 존: 판정 자리(52x30)는 그대로, 테두리만 거품 두 겹
function bubbleZone(g, x, y, seed) {
  glow(g, x, y, 60, 36, '160,240,255', .34, .55);
  foamEdge(g, x, y, 52, 30, { seed, wet: '6,30,46' });
  decals(g, 960, 540, [['bubble', 'rgba(225,255,255,.7)']], { seed, count: 900, inside: (px, py) => ((px - x) / 44) ** 2 + ((py - y) / 25) ** 2 < 1 });
}
const layerOf = (tile, W, H, seed, shade = .12) => { const c = document.createElement('canvas'); c.width = W; c.height = H; tiled(c.getContext('2d'), tile, W, H, { seed, shade }); return c; };

export async function paintAbyssal(g) {
  const { W, H, LAIR } = AREA, thin = lite.on ? 2 : 1;
  const [slab, sand, moss, water, rune] = await Promise.all(['t_slab', 't_sand', 't_moss', 't_water', 't_rune'].map(load));
  const fill = (c, repeat = 'no-repeat') => g.createPattern(c, repeat);
  tiled(g, slab, W, H, { seed: 61 });
  mottle(g, W, H, ['4,24,48', '50,150,150', '36,40,96'], { seed: 62, alpha: .2 });
  const patch = (tile, spots, seed, core, alpha = 1) => { g.globalAlpha = alpha; feathered(g, fill(quilted(tile, 320, 320, { seed, wrap: true }), 'repeat'), spots, { seed: seed + 1, core }); g.globalAlpha = 1; };
  patch(sand, [[120, 450, 96, 40], [860, 320, 76, 48], [420, 84, 96, 28]], 63, .35, .82);
  patch(moss, [[250, 210, 62, 34], [600, 505, 86, 28], [890, 160, 56, 38]], 65, .3, .88);
  const pools = [[60, 70, 58, 32], [920, 450, 42, 58], [180, 420, 50, 25], [884, 370, 44, 23]];
  patch(water, pools.map(([x, y, rx, ry]) => [x, y, rx + 9, ry + 8]), 67, .62);
  for (const [x, y, rx, ry] of pools.slice(0, 2)) foamEdge(g, x, y, rx, ry, { seed: x, wet: '4,22,40' });
  feathered(g, fill(layerOf(rune, W, H, 69, .06)), [[LAIR.x, LAIR.y, 128, 80]], { seed: 70, core: .74 });
  decals(g, W, H, DECALS, { seed: 71, count: W * H / 4400 / thin, inside: (x, y) => y > 66 });
  g.fillStyle = 'rgba(8,40,74,.28)'; g.fillRect(0, 0, W, H);
  for (const o of AREA.objects) if (o.sprite !== 'door_sealed') glow(g, o.x, o.y - 2, o.oval[2] * 1.6, Math.max(8, o.oval[3]), '0,8,18', .55, .3);
  // 뒤쪽 벽과 바닥으로 번지는 그늘
  contact(g, 0, 40, W, 46, .65, '2,14,24');
  const top = g.createLinearGradient(0, 0, 0, 56);
  top.addColorStop(0, '#04141f'); top.addColorStop(1, '#0a2c42');
  g.fillStyle = top; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0);
  for (let x = W; x >= -8; x -= 8) g.lineTo(x, 48 + (noise(x, 0, 30, 73) - .5) * 12);
  g.closePath(); g.fill();
  contact(g, 0, H, W, -26, .45, '2,14,24');
  for (const r of [150, 96]) { oval(g, LAIR.x, LAIR.y, r * 1.4, r * 0.86); g.lineWidth = 2; g.strokeStyle = 'rgba(120,230,240,.24)'; g.stroke(); }
  AREA.BUBBLES.forEach(([x, y], i) => bubbleZone(g, x, y, 75 + i));
}

// 보스방 '심연의 방': 어둠 속 타원 제단과 서쪽 입구 발판, 버블 존
export async function paintLair(g) {
  const { W, H, LAIR, BUBBLES } = abyss_lair, thin = lite.on ? 2 : 1;
  const [slab, rune, water] = await Promise.all(['t_slab', 't_rune', 't_water'].map(load));
  g.drawImage(quilted(water, W, H, { seed: 81, size: 56 }), 0, 0);
  g.fillStyle = 'rgba(2,12,24,.72)'; g.fillRect(0, 0, W, H);
  mottle(g, W, H, ['0,6,14', '30,110,130'], { seed: 82, alpha: .2 });
  // 바닥과 입구 통로를 한 덩어리로: 같은 테두리를 두르고 안쪽을 덮어 이음매를 없앤다
  const floor = grow => { g.beginPath(); g.ellipse(LAIR.x, LAIR.y, LAIR.rx + 14 + grow, LAIR.ry + 12 + grow, 0, 0, Math.PI * 2); g.rect(14 - grow, LAIR.y - 46 - grow, LAIR.x - LAIR.rx + 40 + grow, 92 + grow * 2); };
  glow(g, LAIR.x, LAIR.y + 12, LAIR.rx + 62, LAIR.ry + 52, '0,4,10', .8, .72);
  floor(5); g.fillStyle = '#0c2134'; g.fill();
  g.save(); floor(0); g.clip(); tiled(g, slab, W, H, { seed: 83 });
  mottle(g, W, H, ['4,24,48', '50,150,150', '36,40,96'], { seed: 84, alpha: .18 });
  g.fillStyle = 'rgba(8,36,70,.34)'; g.fillRect(0, 0, W, H);
  feathered(g, g.createPattern(layerOf(rune, W, H, 85, .06), 'no-repeat'), [[LAIR.x, LAIR.y, 140, 86]], { seed: 86, core: .76 });
  decals(g, W, H, DECALS, { seed: 87, count: W * H / 4600 / thin });
  for (const [inset, alpha] of [[3, .3], [12, .16], [24, .08]]) { const open = Math.asin(46 / (LAIR.ry + 12)); g.beginPath(); g.ellipse(LAIR.x, LAIR.y, LAIR.rx + 14 - inset / 2, LAIR.ry + 12 - inset / 2, 0, Math.PI + open, Math.PI * 3 - open); g.lineWidth = inset + 3; g.strokeStyle = `rgba(0,8,20,${alpha})`; g.stroke(); }
  g.restore();
  const mouth = Math.asin(46 / (LAIR.ry + 12));   // 바깥 테두리는 통로 입구에서 끊는다
  g.beginPath(); g.ellipse(LAIR.x, LAIR.y, LAIR.rx + 14, LAIR.ry + 12, 0, Math.PI + mouth, Math.PI * 3 - mouth); g.lineWidth = 3; g.strokeStyle = 'rgba(120,230,240,.5)'; g.stroke();
  for (const [rx, ry, a] of [[220, 130, .22], [132, 80, .3]]) { oval(g, LAIR.x, LAIR.y, rx, ry); g.lineWidth = 3; g.strokeStyle = 'rgba(120,230,240,' + a + ')'; g.stroke(); }
  BUBBLES.forEach(([x, y], i) => bubbleZone(g, x, y, 90 + i));
}

const sized = (img, name, scale = 2) => { img.onload = () => { img.style.width = img.naturalWidth / scale / 4.8 + '%'; }; img.src = url(name); return img; };
const place = (node, x, y, z = Math.round(y / 2.7 * 10)) => { node.style.left = x / 4.8 + '%'; node.style.top = y / 2.7 + '%'; node.style.zIndex = z; return node; };
function art(world, name, x, y, cls = 'obj', z) {
  const img = document.createElement('img'); img.className = cls; img.alt = '';
  world.append(sized(place(img, x, y, z), name));
  return img;
}
export function decorLair(world) {
  for (const [x, y] of [[118, 92], [660, 96], [662, 368], [126, 366]]) art(world, 'obelisk', x, y);
}
export function decorAbyssal(world) {
  for (const o of AREA.objects) { const img = art(world, o.sprite, o.x, o.y); if (o.sprite === 'door_sealed') img.dataset.abyssDoor = 'sealed'; }
  AREA.LAMPS.forEach(([x, y], i) => { art(world, 'lamp', x, y).dataset.lamp = i; });
}

// ── 진행 표시 ──
let ui = null;
function build() {
  const hud = document.createElement('div'), pressure = document.createElement('i'), alarm = document.createElement('div');
  hud.id = 'abyss-hud'; alarm.id = 'abyss-alarm'; alarm.hidden = true;
  const head = document.createElement('b'), seals = document.createElement('span'), meter = document.createElement('span');
  meter.className = 'meter'; meter.append(pressure);
  hud.append(head, seals, meter);
  const ignite = document.createElement('strong');
  ignite.id = 'abyss-ignite'; ignite.hidden = true;
  hud.insertBefore(ignite, seals);
  document.body.append(hud, alarm);
  return { hud, head, seals, ignite, pressure, alarm, rings: [], tide: createTide(), shards: new Map(), whirls: [], plates: [], slows: [], ghosts: new Map(), noticeSeq: 0, flash: '', flashUntil: 0 };
}
const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
export function syncAbyssal(world, data, toast, shake) {
  if (!data) {
    if (ui) { ui.tide.destroy(); ui.hud.remove(); ui.alarm.remove(); ui = null; }
    return;
  }
  ui ??= build();
  const s = data.seals, mark = on => on ? '✔' : '○';
  write(ui.head, (data.part === 'lair' ? '심연의 방 · ' : '심해 신전 · ') + data.modeName);
  ui.hud.classList.toggle('challenge', data.mode === 'challenge');
  const lair = data.part === 'lair';
  write(ui.seals, lair ? data.defeated ? '🔱 심해 감시자를 물리쳤어요' : '🔱 심해 감시자와 전투 중'
    : data.open ? '🔱 북쪽 심연의 문이 열렸습니다!'
    : mark(s.eye) + ' 눈동자 ' + (s.eye ? '' : data.lamps.filter(Boolean).length + '/2 (' + data.lampWindow / 1000 + '초 안)') + '\n'
      + mark(s.chalice) + ' 성배 ' + data.chalice.got + '/' + data.chalice.goal + '\n'
      + mark(s.tablet) + ' 석판 ' + (s.tablet ? '' : '발판 ' + data.tablet.held + ' · 파도 ' + Math.ceil(data.tablet.in / 1000) + '초'));
  ui.pressure.style.width = data.pressure + '%';
  ui.pressure.parentElement.title = '수압 ' + data.pressure + '%';
  const tide = data.current, arrow = tide.dir > 0 ? '→' : '←';
  const warn = tide.pushing ? '🌊 조류! ' + arrow.repeat(3) : tide.warn ? '⚠ 강한 조류가 몰려옵니다! ' + arrow : !data.awake && !s.tablet && data.tablet.in < data.tablet.warn && data.tablet.held ? '⚠ 촉수 파도!' : '';
  if (data.notice && data.notice.seq !== ui.noticeSeq) {
    ui.noticeSeq = data.notice.seq;
    // 동시 점화 안내는 아래 알림이 이모티콘 줄에 가리므로, 조류 예고가 없으면 가운데 알림에 띄운다
    if (data.notice.age < 2500) {
      if ((data.notice.text.startsWith('동시 점화') || data.notice.text.includes('심연의 문')) && !warn) { ui.flash = data.notice.text; ui.flashUntil = performance.now() + 2500 - data.notice.age; }
      else toast(data.notice.text);
    }
  }
  // 봉인이 모두 풀리면 북쪽 문 그림이 열린 포탈로 바뀐다
  const door = world.querySelector('img[data-abyss-door]');
  if (door && door.dataset.abyssDoor !== (data.open ? 'open' : 'sealed')) { door.dataset.abyssDoor = data.open ? 'open' : 'sealed'; sized(door, data.open ? 'portal_open' : 'door_sealed'); }
  const banner = warn || (performance.now() < ui.flashUntil ? ui.flash : '');
  write(ui.alarm, banner); ui.alarm.hidden = !banner;
  for (const lamp of world.querySelectorAll('img[data-lamp]')) lamp.classList.toggle('abyss-lit', s.eye || data.lamps[lamp.dataset.lamp] > 0);
  // 동시 점화: 남은 시간, 켜진 등불의 빛무리, 아직 꺼진 등불의 유도 링
  const left = data.igniteLeftSec ?? 0, urgent = left > 0 && left <= data.igniteUrgentSec;
  write(ui.ignite, left ? '동시 점화까지 ' + left + '초 남았습니다' : ''); ui.ignite.hidden = !left;
  ui.head.hidden = Boolean(left);   // 제목 자리에 띄워 HUD 높이를 늘리지 않는다(세로 화면에서 퀘스트 줄과 겹침)
  ui.ignite.classList.toggle('urgent', urgent);
  if (!lair && !ui.rings[0]?.isConnected) ui.rings = AREA.LAMPS.map(([x, y]) => { const n = document.createElement('i'); n.className = 'abyss-ring'; n.style.left = x / 4.8 + '%'; n.style.top = y / 2.7 + '%'; world.append(n); return n; });
  ui.rings.forEach((ring, i) => {
    const lit = s.eye || data.lamps[i] > 0;
    ring.hidden = data.awake || (s.eye && !lit);
    ring.classList.toggle('lit', lit); ring.classList.toggle('guide', !lit); ring.classList.toggle('urgent', !lit && urgent);
  });
  ui.tide.set(tide, shake);
  // 성배 파편
  const live = new Set(data.chalice.shards.map(p => p.join()));
  for (const [key, node] of ui.shards) if (!live.has(key) || !node.isConnected) { node.remove(); ui.shards.delete(key); }
  for (const [x, y] of data.chalice.shards) if (!ui.shards.has(x + ',' + y)) ui.shards.set(x + ',' + y, art(world, 'vfx_core0', x, y, 'abyss-shard'));
  // 소용돌이
  while (ui.whirls.length > data.vortexes.length) ui.whirls.pop().remove();
  data.vortexes.forEach(([x, y], i) => {
    if (!ui.whirls[i]?.isConnected) ui.whirls[i] = art(world, 'whirl', x, y, 'abyss-whirl', 1);
    ui.whirls[i].style.left = x / 4.8 + '%'; ui.whirls[i].style.top = y / 2.7 + '%';
  });
  // 공명 발판
  if (!lair && !ui.plates[0]?.isConnected) ui.plates = AREA.PLATES.map(([name, x, y]) => art(world, name, x, y, 'abyss-plate', 1));
  const waving = !data.awake && !s.tablet && data.tablet.in < data.tablet.warn;
  for (const node of ui.plates) { node.classList.toggle('done', s.tablet); node.classList.toggle('wave', waving); }
  // 해파리 감속 장판
  while (ui.slows.length > data.slows.length) ui.slows.pop().remove();
  data.slows.forEach(([x, y, r], i) => {
    if (!ui.slows[i]?.isConnected) { const n = document.createElement('i'); n.className = 'abyss-slow'; world.append(n); ui.slows[i] = n; }
    const n = ui.slows[i]; n.style.left = x / 4.8 + '%'; n.style.top = y / 2.7 + '%'; n.style.width = r * 2 / 4.8 + '%'; n.style.height = r * 1.3 / 2.7 + '%';
  });
  // 회피 잔상: 서버가 알려 준 자리에 옅게 남긴다
  const seen = new Set();
  for (const g of data.ghosts) {
    const key = g.id + ':' + Math.round(g.x * 10) + ':' + Math.round(g.y * 10);
    seen.add(key);
    if (ui.ghosts.has(key)) continue;
    const img = art(world, g.type + '_dodge', g.x * 4.8, g.y * 2.7, 'abyss-ghost');
    img.style.scale = g.facing < 0 ? '-1 1' : '1 1';
    ui.ghosts.set(key, img);
    setTimeout(() => img.remove(), Math.max(80, 450 - g.age));
  }
  for (const [key, img] of ui.ghosts) if (!seen.has(key) && !img.isConnected) ui.ghosts.delete(key);
}

// ── 조류: 화면 전체 연출. 예고는 느린 물줄기·화살표와 위아래 물거품, 넉백 중에는 속도선·떠밀리는 기포·흔들림 ──
function createTide() {
  const canvas = document.createElement('canvas');
  canvas.id = 'abyss-tide'; canvas.hidden = true; canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const g = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let state = null, frameId = 0, shookAt = 0, shake = null;
  const wrap = (v, span) => ((v % span) + span) % span;
  function frame(now) {
    if (!state) return;
    const w = innerWidth, h = innerHeight, push = Boolean(state.pushing), dir = state.dir, fx = state.fx;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const lite = document.body.classList.contains('lite'), t = calm.matches ? 0 : now / 1000;
    g.clearRect(0, 0, w, h);
    g.fillStyle = push ? 'rgba(40,190,210,.16)' : 'rgba(40,190,210,.09)'; g.fillRect(0, 0, w, h);
    // 물결 띠
    g.lineCap = 'round';
    for (let row = 0; row < 4; row++) {
      const y = h * (0.17 + row * 0.22);
      g.beginPath();
      for (let x = -20; x <= w + 20; x += 20) { const dy = Math.sin((x - dir * t * (push ? 520 : 120)) / 46 + row) * 9; if (x < 0) g.moveTo(x, y + dy); else g.lineTo(x, y + dy); }
      g.lineWidth = push ? 16 : 11; g.strokeStyle = push ? 'rgba(120,235,250,.24)' : 'rgba(120,235,250,.17)'; g.stroke();
    }
    // 밀려가는 방향 화살표
    const span = w + 120, size = Math.max(12, Math.min(22, w / 32));
    g.lineWidth = 5; g.lineJoin = 'round';
    g.strokeStyle = 'rgba(205,255,255,' + (push ? .72 : .45 + .25 * Math.abs(Math.sin(now / 180))) + ')';
    for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++) {
      const x = wrap(i * span / 3 + row * 70 + dir * t * (push ? 420 : 70), span) - 60, y = h * (0.28 + row * 0.22);
      for (let k = 0; k < 2; k++) { const ax = x + dir * k * size * .8; g.beginPath(); g.moveTo(ax - dir * size * .5, y - size); g.lineTo(ax + dir * size * .5, y); g.lineTo(ax - dir * size * .5, y + size); g.stroke(); }
    }
    if (push) {   // 속도선
      const n = lite ? fx.liteStreaks : fx.streaks;
      for (let i = 0; i < n; i++) {
        const len = 50 + (i * 37) % 120, x = wrap(i * 173 + dir * t * (900 + (i * 53) % 600), w + len * 2) - len, y = wrap(i * 61.8, 101) / 101 * h;
        g.lineWidth = 1 + i % 3; g.strokeStyle = i % 4 ? 'rgba(190,250,255,.55)' : 'rgba(255,255,255,.8)';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      }
    }
    // 기포·물거품: 예고 때는 위아래 가장자리에서 흔들리고, 넉백 때는 화면 전체로 떠밀린다
    const n = lite ? fx.liteBubbles : fx.bubbles;
    g.fillStyle = 'rgba(220,255,255,.34)'; g.strokeStyle = 'rgba(235,255,255,.8)'; g.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const r = 2.5 + (i * 7) % 6;
      const x = push ? wrap(i * 97 + dir * t * (380 + (i * 29) % 260), w + 40) - 20 : wrap(i * 97, w) + Math.sin(t * 9 + i) * 6;
      const edge = (i % 2 ? h - 8 - (i * 11) % 34 : 8 + (i * 13) % 34) + Math.sin(t * 7 + i * 2) * 4;
      const y = push ? wrap(i * 43.7, h) + Math.sin(t * 8 + i) * 8 : edge;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (push && shake && now - shookAt >= fx.shakeEveryMs) { shookAt = now; shake({ px: fx.shakePx, ms: fx.shakeEveryMs }); }
    frameId = requestAnimationFrame(frame);
  }
  const stop = () => { cancelAnimationFrame(frameId); state = null; canvas.hidden = true; };
  return {
    set(tide, shaker) {
      shake = shaker;
      if (!tide.pushing && !tide.warn) { if (state) stop(); return; }
      const idle = !state;
      state = tide; canvas.hidden = false;
      if (idle) frameId = requestAnimationFrame(frame);
    },
    destroy() { stop(); canvas.remove(); },
  };
}

// ── 심해 감시자 ──
const TITLE = { vortex: '소용돌이!', trident: '삼지창 돌진!', slam: '내려찍기!', beam: '심연 광선!', shell: '껍질 보호막 — 촉수 코어를 부수세요', stun: '그로기! 지금 때리세요', dead: '쓰러뜨렸습니다' };
function frameOf(boss, t) {
  const loop = (name, n, ms) => name + (Math.floor(t / ms) % n);
  if (boss.state === 'dead') return t < 600 ? 'fall' + Math.min(2, Math.floor(t / 200)) : loop('down', 2, 700);
  if (boss.state === 'stun') return loop('stun', 4, 220);
  if (boss.state === 'walk') return loop('walk', 2, 260);
  if (boss.state === 'shell') return loop('shell', 2, 420);
  if (boss.state === 'vortex') return 'cast' + Math.min(3, Math.floor(t / 280));
  if (boss.state === 'trident') return t < 650 ? 'ready' + Math.min(2, Math.floor(t / 220)) : 'thrust' + Math.min(2, Math.floor((t - 650) / 90));
  if (boss.state === 'slam') return t < 450 ? 'jump0' : t < 850 ? 'jump1' : 'land';
  if (boss.state === 'beam') return t < 1300 ? 'charge' : loop('beam', 2, 120);
  return loop('idle', 4, 320);
}
export function createWardenView(world, calm) {
  for (const n of ['idle0', 'idle1', 'idle2', 'idle3', 'walk0', 'walk1', 'cast0', 'ready0', 'thrust0', 'jump0', 'land', 'charge', 'beam0', 'beam1', 'shell0', 'shell1', 'stun0', 'hit0', 'fall0', 'down0']) new Image().src = url('warden_' + n);
  const floor = document.createElement('canvas');
  floor.className = 'boss-floor'; floor.setAttribute('aria-hidden', 'true');
  floor.width = AREA.W; floor.height = AREA.H; floor.style.width = AREA.W / 4.8 + '%'; floor.style.height = AREA.H / 2.7 + '%';
  const body = document.createElement('img');
  body.className = 'anubis-body warden-body'; body.alt = '보스 심해 감시자'; body.dataset.monster = '690'; body.style.width = 172 / 4.8 + '%';
  const bar = document.createElement('div');
  bar.className = 'boss-bar abyssal';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  world.append(floor, body, bar);
  const g = floor.getContext('2d');
  let latest = null, startedAt = 0, seq = null, hitAt = -1e9, frameId = 0, alive = true, x = 0, y = 0, shown = '', painted = false, seenAt = 0;
  const wrote = {}, put = (key, value) => { if (wrote[key] !== value) body.style[key] = wrote[key] = value; };
  function draw(now) {
    const busy = latest.marks.length > 0;
    if (!busy && !painted) return;
    painted = busy;
    g.clearRect(0, 0, floor.width, floor.height);
    const bright = !calm.matches && Math.floor(now / 110) % 2 === 0;
    for (const m of latest.marks) {
      const color = m.look === 'vortex' ? '80,200,255' : m.look === 'beam' ? '170,250,255' : '255,90,90';
      // 서버 값 뒤로 흐른 시간을 더해 게이지를 잇는다
      const left = Math.max(0, (m.left ?? 0) - (now - seenAt)), k = m.left > 0 ? Math.min(1, 1 - left * (1 - m.p) / m.left) : 1;
      const straight = m.shape !== 'circle';
      drawTelegraph(g, straight ? rect(m.x, m.y, m.ux, m.uy, m.r, m.halfWidth) : circle(m.x, m.y, m.r), { k, left, rgb: color, now, still: calm.matches, flow: straight ? lane(m.x, m.y, m.x + m.ux * m.r, m.y + m.uy * m.r, m.halfWidth) : null });
    }
  }
  function frame(now) {
    if (!alive || !body.isConnected) return;
    if (latest) {
      x += (latest.x * 4.8 - x) * .25; y += (latest.y * 2.7 - y) * .25;
      const t = Math.max(0, now - startedAt), pose = now - hitAt < 110 && ['idle', 'walk'].includes(latest.state) ? 'hit0' : frameOf(latest, t);
      if (pose !== shown) { shown = pose; body.src = url('warden_' + pose); }
      put('left', (x / 4.8).toFixed(2) + '%'); put('top', (y / 2.7).toFixed(2) + '%'); put('zIndex', String(Math.round(y / 2.7 * 10)));
      put('scale', latest.flip ? '-1 1' : '1 1');
      put('filter', now - hitAt < 110 ? 'brightness(1.6)' : latest.invincible ? 'drop-shadow(0 0 6px #7ff)' : '');
      draw(now);
    }
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);
  return {
    sync(boss) {
      if (!boss) return;
      if (!latest) { x = boss.x * 4.8; y = boss.y * 2.7; }
      if (boss.seq !== seq) { seq = boss.seq; startedAt = performance.now() - boss.t; }
      latest = boss; seenAt = performance.now();
      name.textContent = boss.name + (boss.invincible ? ' 🛡' : '');
      meter.max = boss.maxHp; meter.value = boss.hp; meter.setAttribute('aria-label', boss.name + ' 체력');
      label.textContent = boss.hp + ' / ' + boss.maxHp + (boss.invincible ? ' · 코어 ' + boss.cores + '/' + boss.coreNeed : '') + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
      bar.dataset.state = boss.state;
    },
    hit: () => { hitAt = performance.now(); },
    hold: () => {},
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); },
  };
}
