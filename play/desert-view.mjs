// 태양의 사막 화면: 바닥·소품, 진행 표시, 저주, 모래폭풍, 스핑크스 퀴즈, 아누비스. 판정은 하지 않는다.
import { drawTelegraph, circle, cone, rect, lane } from '/telegraph.mjs';
import { DESERT_AREAS, SEAL } from '/desert-terrain.mjs';
import { quilted, tiled, feathered, mottle, decals, foamEdge, contact, glow, noise } from '/ground.mjs';
import { lite } from '/lite.mjs';

const url = name => '/desert/' + name + '.png?v=desert1';
const load = name => new Promise((ok, fail) => { const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = url(name); });
const BOSS_SCALE = 0.68;

const oval = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
// 칸이 있는 바닥(벽돌)은 격자를 지키고, 모래·풀·갈라진 땅은 어긋나게 겹쳐 찍는다
const DECALS = {
  sand: [['ripple', 'rgba(190,120,50,.30)'], ['pebble', 'rgba(176,128,78,.75)'], ['speck', 'rgba(150,100,50,.35)'], ['crack', 'rgba(160,100,50,.22)']],
  grass: [['tuft', 'rgba(78,122,40,.75)'], ['tuft', 'rgba(150,176,66,.8)'], ['pebble', 'rgba(188,160,110,.7)'], ['speck', 'rgba(230,200,120,.45)']],
  cracked: [['crack', 'rgba(110,60,30,.45)'], ['pebble', 'rgba(170,112,68,.8)'], ['speck', 'rgba(120,76,40,.35)']],
  brick: [['crack', 'rgba(120,72,34,.40)'], ['pebble', 'rgba(196,146,86,.7)'], ['speck', 'rgba(245,205,130,.55)']],
};
function floorLayer(tile, name, W, H, seed, wrap = false) {
  if (name !== 'brick') return quilted(tile, W, H, { seed, flip: name === 'grass', wrap });
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  tiled(c.getContext('2d'), tile, W, H, { seed, flip: false, shade: .14 });
  return c;
}

export async function paintDesert(g, zone) {
  const a = DESERT_AREAS[zone], { W, H } = a, seed = [...zone].reduce((n, c) => n + c.charCodeAt(0), 0);
  const names = ['t_' + a.floor, ...(a.patch ? ['t_' + a.patch] : []), 't_water', 't_sand'];
  const [floor, ...rest] = await Promise.all(names.map(load));
  const sand = rest.at(-1), water = rest.at(-2), patch = a.patch ? rest[0] : null;
  const thin = lite.on ? 2 : 1;
  // 얼룩·물가에 쓰는 무늬는 작은 판 하나를 맞물려 반복한다
  const fill = (tile, name, seed) => g.createPattern(floorLayer(tile, name, 320, 320, seed, true), 'repeat');
  if (a.lair) {
    const l = a.lair;
    const shape = () => { g.beginPath(); g.ellipse(l.x, l.y, l.rx, l.ry, 0, 0, Math.PI * 2); g.rect(20, l.y - 34, l.x - l.rx + 20, 68); };
    g.fillStyle = '#2a1a10'; g.fillRect(0, 0, W, H);
    mottle(g, W, H, ['90,52,24', '10,4,2'], { seed, alpha: .22 });
    oval(g, l.x, l.y, l.rx + 14, l.ry + 14); g.fillStyle = '#c9a15a'; g.fill();
    g.fillStyle = '#c9a15a'; g.fillRect(14, l.y - 41, l.x - l.rx + 26, 82);
    g.save(); shape(); g.clip('nonzero');
    g.drawImage(floorLayer(floor, a.floor, W, H, seed), 0, 0);
    mottle(g, W, H, ['120,60,20', '255,220,140'], { seed: seed + 1 });
    g.fillStyle = 'rgba(60,30,10,.16)'; g.fillRect(0, 0, W, H);
    decals(g, W, H, DECALS[a.floor], { seed: seed + 2, count: W * H / 3600 / thin });
    // 테두리 안쪽 접촉 그림자
    for (const [grow, alpha] of [[2, .22], [9, .13], [18, .07]]) { oval(g, l.x, l.y, l.rx - grow / 2, l.ry - grow / 2); g.lineWidth = grow + 4; g.strokeStyle = `rgba(40,18,4,${alpha})`; g.stroke(); }
    g.restore();
    for (const r of [150, 96]) { oval(g, l.x, l.y, r * 1.5, r); g.lineWidth = 3; g.strokeStyle = 'rgba(255,205,90,.45)'; g.stroke(); }
    const plates = await Promise.all(a.PLATES.map(([name]) => load(name)));
    a.PLATES.forEach(([, x, y], i) => { const img = plates[i], w = a.PLATE_R * 2, h = w * img.height / img.width; glow(g, x, y + h * .12, w * .72, h * .62, '45,20,4', .42, .5); g.globalAlpha = .75; g.drawImage(img, x - w / 2, y - h / 2, w, h); g.globalAlpha = 1; });
    return;
  }
  g.drawImage(floorLayer(floor, a.floor, W, H, seed), 0, 0);
  mottle(g, W, H, a.floor === 'grass' ? ['40,90,30', '230,220,120', '20,70,50'] : ['170,96,36', '255,232,170', '140,80,40'], { seed: seed + 1 });
  if (patch) {   // 얼룩 몇 군데(자리는 구역마다 늘 같다). 가장자리는 풀어 섞는다
    const blobs = [];
    for (let i = 0; i < W / 90; i++) blobs.push([(i * 233 + 70) % W, 80 + (i * 149) % (H - 110), 50 + i % 3 * 16, 23 + i % 2 * 10]);
    feathered(g, fill(patch, a.patch, seed + 5), blobs, { seed: seed + 6, core: a.patch === 'dune' ? .25 : .55 });
  }
  const dry = (x, y) => y > 62 && !a.water.some(([wx, wy, rx, ry]) => ((x - wx) / (rx + 12)) ** 2 + ((y - wy) / (ry + 12)) ** 2 < 1);
  decals(g, W, H, DECALS[a.floor], { seed: seed + 2, count: W * H / 4600 / thin, inside: dry });
  if (a.water.length) {
    const beach = fill(sand, 'sand', seed + 7), wet = fill(water, 'water', seed + 8);
    feathered(g, beach, a.water.map(([x, y, rx, ry]) => [x, y, rx + 15, ry + 13]), { seed: seed + 9, core: .72 });
    for (const [x, y, rx, ry] of a.water) {
      g.save(); oval(g, x, y, rx + 1, ry + 1); g.fillStyle = wet; g.fill(); g.clip();
      glow(g, x, y + ry * .12, rx * .9, ry * .8, '6,60,110', .28, .2);
      g.restore();
      foamEdge(g, x, y, rx, ry, { seed: seed + x, wet: '120,82,36' });
    }
  }
  // 발밑 접촉 그림자
  for (const o of a.objects) glow(g, o.x, o.y - 2, o.oval[2] * 1.5, Math.max(7, o.oval[3] * .9), '60,34,8', .26, .35);
  // 뒤쪽 절벽: 지층, 울퉁불퉁한 아랫선, 바닥으로 번지는 그늘(절벽보다 먼저 깔아 직선이 남지 않게)
  contact(g, 0, 38, W, 34, .46, '70,38,10');
  const sky = g.createLinearGradient(0, 0, 0, 56);
  sky.addColorStop(0, '#7d5028'); sky.addColorStop(1, '#bd8445');
  g.fillStyle = sky; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0);
  for (let x = W; x >= -8; x -= 8) g.lineTo(x, 46 + (noise(x, 0, 34, seed) - .5) * 12);
  g.closePath(); g.fill(); g.save(); g.clip();
  decals(g, W, 46, [['crack', 'rgba(80,44,18,.55)'], ['ripple', 'rgba(232,180,106,.35)'], ['speck', 'rgba(90,52,22,.45)']], { seed: seed + 11, count: W / 14 });
  g.restore();
  contact(g, 0, H, W, -18, .34, '70,38,10');
}

export function decorDesert(world, zone) {
  for (const o of DESERT_AREAS[zone].objects) {
    const img = document.createElement('img');
    img.className = 'obj'; img.alt = ''; img.dataset.desert = o.sprite;
    img.style.left = o.x / 4.8 + '%'; img.style.top = o.y / 2.7 + '%'; img.style.zIndex = Math.round(o.y / 2.7 * 10);
    img.onload = () => { img.style.width = img.naturalWidth / 2 / 4.8 + '%'; };
    img.src = url(o.sprite);
    world.append(img);
  }
  if (zone === 'desert') {   // 가운데 봉인문
    const img = document.createElement('img');
    img.className = 'obj'; img.id = 'seal-gate'; img.alt = '봉인된 문'; img.dataset.look = 'portal_sealed';
    img.style.left = SEAL.x / 4.8 + '%'; img.style.top = (SEAL.y + 14) / 2.7 + '%'; img.style.zIndex = Math.round((SEAL.y - 20) / 2.7 * 10);
    img.style.width = '14%'; img.src = url('portal_sealed');
    world.append(img);
  }
}

// ── 진행 표시·퀴즈·저주·폭풍 ──
let ui = null;
function build(post) {
  const el = (tag, id, parent = document.body) => { const n = document.createElement(tag); n.id = id; n.hidden = true; parent.append(n); return n; };
  const hud = el('div', 'desert-hud'), storm = el('div', 'desert-storm'), quiz = el('div', 'desert-quiz'), begin = el('button', 'desert-begin');
  begin.type = 'button'; begin.textContent = '🗿 스핑크스의 문제 듣기';
  begin.onclick = () => post({ action: 'quiz' });
  storm.setAttribute('aria-hidden', 'true');
  quiz.setAttribute('role', 'dialog'); quiz.setAttribute('aria-label', '스핑크스의 문제');
  const head = document.createElement('small'), text = document.createElement('b'), list = document.createElement('div');
  quiz.append(head, text, list);
  const buttons = [0, 1, 2, 3].map(choice => {
    const b = document.createElement('button'); b.type = 'button';
    b.onclick = () => post({ action: 'answer', choice, question: Number(quiz.dataset.seq) });
    list.append(b); return b;
  });
  return { hud, storm, quiz, begin, head, text, buttons, bolts: new Map(), lastSeq: 0, faceUntil: 0, face: 'sphinx_idle' };
}
const show = (node, on) => { if (node.hidden === on) node.hidden = !on; };
const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// 진행 줄의 '눈물'·'유물' 앞에 아이템 그림을 끼운다(글자는 그대로다)
const HUD_ICON = { 눈물: 'item_tear', 유물: 'item_relic' };
function paintHud(node, line) {
  if (node.dataset.line === line) return;
  node.dataset.line = line;
  node.replaceChildren(...line.split(/(눈물|유물)/).map((part, i) => {
    if (i % 2 === 0 || i > 3) return part;
    const span = document.createElement('span'), img = document.createElement('img');
    img.alt = ''; img.src = url(HUD_ICON[part]); img.onerror = () => img.remove();
    img.style.cssText = 'width:18px;height:18px;vertical-align:-4px;margin-right:2px;image-rendering:pixelated';
    span.append(img, part); return span;
  }));
}
export function syncDesert(world, data, post) {
  if (!data && !ui) return;
  ui ??= build(post);
  show(ui.hud, Boolean(data));
  if (!data) {
    for (const n of [ui.storm, ui.quiz, ui.begin]) show(n, false);
    for (const img of ui.bolts.values()) img.remove(); ui.bolts.clear();
    return;
  }
  const mark = (on, name) => (on ? '✔ ' : '○ ') + name;
  let line = mark(data.tear, '눈물' + (data.tear ? '' : ' ' + data.kills + '/' + data.need)) + '  ' + mark(data.relic, '유물') + '  ' + mark(data.quiz, '시험');
  if (data.curse) line += '\n😾 스핑크스의 저주 ' + data.curse.stacks + '단계 · HP -' + Math.round(data.curse.hp * 100) + '% · 속도 -' + Math.round(data.curse.move * 100) + '% · 피해 -' + Math.round(data.curse.damage * 100) + '% · 치명 -' + Math.round(data.curse.crit * 100) + '%p';
  const s = data.storm;
  if (s) line += '\n' + (s.phase === 'storm' ? (s.hit ? '🌪 모래폭풍! 바위나 골렘 뒤로!' : '🌪 모래폭풍 — 잘 숨었어요') : s.phase === 'warn' ? '⚠ ' + Math.ceil(s.left / 1000) + '초 뒤 모래폭풍' : '바위 위치를 기억해 두세요');
  paintHud(ui.hud, line);
  ui.hud.classList.toggle('cursed', Boolean(data.curse));
  show(ui.storm, s?.phase === 'storm'); ui.storm.classList.toggle('hit', Boolean(s?.hit));

  const q = data.question;
  show(ui.quiz, Boolean(q));
  show(ui.begin, Boolean(data.nearStatue && !q && !data.quiz));
  if (q) {
    ui.quiz.dataset.seq = q.seq;
    write(ui.head, '스핑크스의 문제 ' + (q.step + 1) + ' / ' + q.of + (q.last ? (q.last.correct ? ' · ' + q.last.by + ' 정답!' : ' · ' + q.last.by + ' 오답… 저주!') : ''));
    write(ui.text, q.text);
    q.choices.forEach((c, i) => write(ui.buttons[i], c));
    if (q.last && q.last.seq !== ui.lastSeq) { ui.lastSeq = q.last.seq; ui.face = q.last.correct ? 'sphinx_happy' : 'sphinx_curse'; ui.faceUntil = performance.now() + 2200; }
  }
  const statue = world.querySelector('img[data-desert="sphinx_idle"]');
  if (statue) {
    const face = performance.now() < ui.faceUntil ? ui.face : data.quiz ? 'sphinx_happy' : 'sphinx_idle';
    if (statue.dataset.look !== face) { statue.dataset.look = face; statue.src = url(face); }
  }
  const beam = world.querySelector('.portal-fx.seal');
  if (beam) beam.hidden = !data.open;
  const gate = world.querySelector('#seal-gate');
  if (gate) {
    const look = data.open ? 'portal_open' : 'portal_sealed';
    if (gate.dataset.look !== look) { gate.dataset.look = look; gate.src = url(look); gate.alt = data.open ? '아누비스의 신전 입구' : '봉인된 문'; }
  }
  // 전갈 독침
  const live = new Set((data.shots ?? []).map(b => b.id));
  for (const [id, n] of ui.bolts) if (!live.has(id) || !n.isConnected) { n.remove(); ui.bolts.delete(id); }
  for (const b of data.shots ?? []) {
    let n = ui.bolts.get(b.id);
    if (!n) { n = document.createElement('i'); n.className = 'sting'; ui.bolts.set(b.id, n); world.append(n); }
    n.style.left = b.x + '%'; n.style.top = b.y + '%';
  }
}

// ── 아누비스 ──
const TITLE = { melee: '연속 참격!', wave: '모래 파도!', thrust: '창 찌르기!', teleport: '순간이동', summon: '태양 문양 — 장판을 피하세요', beam: '태양 광선! (무적)', storm: '모래폭풍! 기둥 뒤로 (무적)',
  roar: '포효!', brand: '파라오의 낙인 — 파티원이 곁에서 나눠 받거나 협동 기술!', barrier: '무적! 두 사람이 발판에 올라서세요', stun: '그로기! 지금 때리세요', dead: '쓰러뜨렸습니다' };
function frameOf(boss, t) {
  if (boss.state === 'dead') return 'down';
  if (boss.state === 'stun') return 'stun';
  if (boss.state === 'barrier') return 'barrier';
  if (boss.state === 'walk') return 'walk' + (Math.floor(t / 260) % 2);
  if (boss.state === 'melee') return 'melee' + boss.combo;
  const same = { wave: 'wave', thrust: 'thrust', teleport: 'teleport', summon: 'summon', beam: 'beam', storm: 'storm', roar: 'roar', brand: 'summon' }[boss.state];
  return same ?? 'idle' + (Math.floor(t / 520) % 2);
}
export function createAnubisView(world, calm) {
  for (const n of ['idle0', 'idle1', 'walk0', 'walk1', 'teleport', 'melee0', 'melee1', 'melee2', 'wave', 'thrust', 'summon', 'beam', 'storm', 'roar', 'barrier', 'hit', 'stun', 'down']) new Image().src = url('anubis_' + n);
  const a = DESERT_AREAS.anubis;
  const floor = document.createElement('canvas');
  floor.className = 'boss-floor'; floor.setAttribute('aria-hidden', 'true');
  floor.width = a.W; floor.height = a.H; floor.style.width = a.W / 4.8 + '%'; floor.style.height = a.H / 2.7 + '%';
  const body = document.createElement('img');
  body.className = 'anubis-body'; body.alt = '보스 태양신 아누비스'; body.dataset.monster = '600'; body.style.width = 248 * BOSS_SCALE / 4.8 + '%';
  const bar = document.createElement('div');
  bar.className = 'boss-bar anubis';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  const sand = document.createElement('div'); sand.id = 'temple-storm'; sand.hidden = true; sand.setAttribute('aria-hidden', 'true');
  world.append(floor, body, bar); document.body.append(sand);
  const g = floor.getContext('2d');
  let latest = null, startedAt = 0, seq = null, hitAt = -1e9, frameId = 0, alive = true, x = 0, y = 0, shown = '', painted = false, seenAt = 0;
  // 값이 바뀔 때만 스타일을 쓴다(매 프레임 다시 쓰면 배치 계산이 반복된다)
  const wrote = {}, put = (key, value) => { if (wrote[key] !== value) body.style[key] = wrote[key] = value; };
  function draw(now) {
    const busy = latest.plates.length > 0 || latest.marks.length > 0;
    if (!busy && !painted) return;   // 그릴 것도 지울 것도 없다
    painted = busy;
    g.clearRect(0, 0, floor.width, floor.height);
    const bright = !calm.matches && Math.floor(now / 110) % 2 === 0;
    for (const p of latest.plates) { oval(g, p.x, p.y, 40, 27); g.lineWidth = 4; g.strokeStyle = bright ? '#fff6b0' : '#ffb21e'; g.stroke(); g.fillStyle = 'rgba(255,200,50,.28)'; g.fill(); }
    for (const m of latest.marks) {
      const color = m.look === 'brand' ? '190,60,255' : m.look === 'sand' ? '230,170,80' : '255,80,60';
      // 서버 값 뒤로 흐른 시간을 더해 게이지를 잇는다
      const left = Math.max(0, (m.left ?? 0) - (now - seenAt)), k = m.left > 0 ? Math.min(1, 1 - left * (1 - m.p) / m.left) : 1;
      const at = Math.atan2(m.uy ?? 0, m.ux ?? 1);
      const shape = m.shape === 'circle' ? circle(m.x, m.y, m.r) : m.shape === 'cone' ? cone(m.x, m.y, m.r, at, m.halfAngle * Math.PI / 180) : rect(m.x, m.y, m.ux, m.uy, m.r, m.halfWidth);
      const flow = m.shape === 'circle' || m.shape === 'cone' ? null : lane(m.x, m.y, m.x + m.ux * m.r, m.y + m.uy * m.r, m.halfWidth);
      drawTelegraph(g, shape, { k, left, rgb: color, now, still: calm.matches, flow });
      if (m.look === 'beam' && m.p > .8) { g.fillStyle = 'rgba(255,230,140,.6)'; g.fillRect(m.x - m.r * .5, 0, m.r, m.y); }
      if (m.look === 'brand') { g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('☥', m.x, m.y - 46); }
    }
  }
  function frame(now) {
    if (!alive || !body.isConnected) return;
    if (latest) {
      x += (latest.x * 4.8 - x) * .25; y += (latest.y * 2.7 - y) * .25;
      const t = Math.max(0, now - startedAt), pose = now - hitAt < 110 && ['idle', 'walk'].includes(latest.state) ? 'hit' : frameOf(latest, t);
      if (pose !== shown) { shown = pose; body.src = url('anubis_' + pose); }
      put('left', (x / 4.8).toFixed(2) + '%'); put('top', (y / 2.7).toFixed(2) + '%'); put('zIndex', String(Math.round(y / 2.7 * 10)));
      put('scale', latest.flip ? '-1 1' : '1 1');
      put('filter', now - hitAt < 110 ? 'brightness(1.6)' : '');
      put('opacity', String(latest.state === 'teleport' ? Math.max(.25, 1 - t / 700).toFixed(2) : 1));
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
      label.textContent = boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
      bar.dataset.state = boss.state;
      sand.hidden = boss.state !== 'storm';
    },
    hit: () => { hitAt = performance.now(); },
    hold: () => {},
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); sand.remove(); },
  };
}
