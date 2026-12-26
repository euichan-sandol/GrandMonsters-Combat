// 빙결 거인 그리기: 바닥 예고·얼음 장판, 본체(5행 x 4열), 얼음 감옥, 눈보라, 상단 체력 바. 판정은 하지 않는다.
import { drawTelegraph, circle as teleCircle, capsule, lane } from '/telegraph.mjs';
import { createPool } from '/pool.mjs';
import { lite, thinner, sight } from '/lite.mjs';
import { giantPose } from '/giant-view.pose.mjs';

const FRAMES = ['idle', 'walk', 'charge', 'slam', 'down'].flatMap(row => [0, 1, 2, 3].map(i => row + '_' + i));
const TITLE = { charge_windup: '빙결 돌진 준비!', charge: '돌진!', groggy: '그로기! 지금 때리세요', slam_windup: '서리 내려찍기!', prison_windup: '얼음 감옥 — 표식에서 벗어나세요',
  blizzard_windup: '눈보라가 온다! 모닥불 곁으로', blizzard: '눈보라! 모닥불 곁에서 버티세요', dead: '쓰러뜨렸습니다' };
const WORDS = { charge: '쿠오오!', groggy: '쾅!', slam_impact: '콰직!', prison_impact: '쩌정!', blizzard: '휘이이잉!' };
const images = {};
// 그림은 설원·얼음 왕좌에 들어설 때 미리 받는다(마을 접속에는 싣지 않는다)
export function preload() {
  if (images[FRAMES[0]]) return;
  for (const src of ['/snow/s_crystal.png', '/snow/frost_bolt.png']) new Image().src = src;
  for (const name of FRAMES) { const img = new Image(); img.src = '/giant/' + name + '.png?v=giant1'; images[name] = img; }
}

export function createGiantView(world, calm) {
  preload();
  const W = 1200, H = 405, S = lite.on ? 1 : 2;
  const floor = document.createElement('canvas');
  floor.className = 'boss-floor'; floor.setAttribute('aria-hidden', 'true');
  floor.width = W * S; floor.height = H * S;
  floor.style.width = W / 4.8 + '%'; floor.style.height = H / 2.7 + '%';
  const body = document.createElement('canvas');
  body.width = 300; body.height = 200; body.className = 'golem-body giant-body';
  body.dataset.monster = '500'; body.setAttribute('role', 'img'); body.setAttribute('aria-label', '보스 빙결 거인');
  const bar = document.createElement('div');
  bar.className = 'boss-bar giant';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  const storm = document.createElement('div');
  storm.id = 'blizzard'; storm.hidden = true; storm.setAttribute('aria-hidden', 'true');
  world.append(floor, body, bar);
  document.body.append(storm);

  let latest = null, seq = null, startedAt = 0, hitAt = -1e9, x = 0, y = 0, last = performance.now(), alive = true, frameId = 0;
  const cells = new Map();   // 얼음 감옥 id → 요소
  const thin = thinner();
  const flakes = createPool(90, { x: 0, y: 0, vx: 0, vy: 0, life: 1, age: 0, size: 1 });
  const puff = (px, py, vx, vy, life, size) => {
    if (calm.matches || thin()) return;
    const p = flakes.take();
    p.x = px; p.y = py; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.size = size;
  };
  const word = (text, boss) => {
    const n = document.createElement('b');
    n.className = 'dmg heavy'; n.textContent = text;
    n.style.left = boss.x + '%'; n.style.top = boss.y - 28 + '%';
    world.append(n); setTimeout(() => n.remove(), 700);
  };
  function syncPrisons(list) {
    const seen = new Set();
    for (const c of list) {
      seen.add(c.id);
      let el = cells.get(c.id);
      if (!el) {
        el = document.createElement('span'); el.className = 'ice-prison'; el.dataset.monster = c.id;
        const img = document.createElement('img'); img.src = '/snow/s_crystal.png'; img.alt = '얼음 감옥';
        el.append(img, document.createElement('i'), document.createElement('b'));
        cells.set(c.id, el); world.append(el);
      }
      el.style.left = c.x + '%'; el.style.top = c.y + '%'; el.style.zIndex = Math.round(c.y * 10) + 5;
      el.querySelector('i').textContent = '◆'.repeat(c.hp) + '◇'.repeat(c.maxHp - c.hp);
    }
    for (const [id, el] of cells) if (!seen.has(id)) {
      // 깨지는 조각
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; puff(parseFloat(el.style.left) * 4.8, parseFloat(el.style.top) * 2.7 - 20, Math.cos(a) * .09, Math.sin(a) * .09, 420, 3); }
      el.remove(); cells.delete(id);
    }
  }
  function sync(boss) {
    if (!boss) return;
    const now = performance.now();
    if (!latest) { x = boss.x * 4.8; y = boss.y * 2.7; }
    if (boss.seq !== seq) {
      seq = boss.seq; startedAt = now - boss.t;
      if (boss.t < 300 && WORDS[boss.state]) {
        word(WORDS[boss.state], boss);
        if (!calm.matches && !lite.on && boss.state !== 'blizzard') world.animate([{ translate: '0 0' }, { translate: '3px -3px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 140, iterations: 2 });
        const p = boss.plan;
        if (boss.state === 'slam_impact' && p) for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2, v = .07 + Math.random() * .11; puff(p.toX + Math.cos(a) * 24, p.toY + Math.sin(a) * 18, Math.cos(a) * v, Math.sin(a) * v * .7, 520, 2.5 + Math.random() * 3); }
        if (boss.state === 'groggy') for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; puff(boss.x * 4.8, boss.y * 2.7 - 30, Math.cos(a) * .12, Math.sin(a) * .1, 480, 3); }
      }
    }
    latest = boss;
    syncPrisons(boss.prisons ?? []);
    name.textContent = boss.name;
    meter.max = boss.maxHp; meter.value = boss.hp;
    meter.setAttribute('aria-label', boss.name + ' 체력');
    label.textContent = boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
    bar.dataset.state = boss.state;
    const blowing = boss.state === 'blizzard';
    storm.hidden = !blowing;
    storm.classList.toggle('still', lite.on || calm.matches);
  }
  function drawFloor(t) {
    const g = floor.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, floor.width, floor.height);
    g.setTransform(S, 0, 0, S, 0, 0);
    const bright = !calm.matches && Math.floor(t / 90) % 2 === 0;
    const circle = (cx, cy, r) => { g.beginPath(); g.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2); };
    for (const f of latest.ice ?? []) {
      circle(f.x, f.y, f.r); g.fillStyle = 'rgba(120,200,255,' + (f.left < 1200 ? .2 : .36) + ')'; g.fill();
      g.lineWidth = 2.5; g.strokeStyle = '#d8f4ff'; g.stroke();
      g.beginPath();
      for (let i = 0; i < 7; i++) { const a = i * .9 + f.id, r = f.r * (.25 + (i * 37 % 60) / 100); const sx = f.x + Math.cos(a) * r, sy = f.y + Math.sin(a) * r; g.moveTo(sx - 6, sy); g.lineTo(sx + 6, sy); g.moveTo(sx, sy - 6); g.lineTo(sx, sy + 6); }
      g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke();
    }
    if (latest.state === 'blizzard_windup' || latest.state === 'blizzard') {
      const [fx, fy] = latest.fire;
      circle(fx, fy, 62); g.fillStyle = 'rgba(255,160,60,.34)'; g.fill(); g.lineWidth = 3; g.strokeStyle = bright ? '#fff2a8' : '#ff9a3c'; g.stroke();
    }
    const p = latest.plan;
    if (!p) return;
    const k = Math.min(1, t / Math.max(1, latest.duration));
    const tele = { k, left: latest.duration - t, now: t, still: calm.matches };
    if (latest.state === 'charge_windup') {
      // 돌진 길: 폭이 판정 그대로
      drawTelegraph(g, capsule(p.fromX, p.fromY, p.toX, p.toY, p.radius), { ...tele, rgb: '255,90,90', flow: lane(p.fromX, p.fromY, p.toX, p.toY, p.radius) });
    } else if (latest.state === 'slam_windup') {
      drawTelegraph(g, teleCircle(p.toX, p.toY, p.radius), { ...tele, rgb: '90,190,255' });
    } else if (latest.state === 'prison_windup') {
      for (const m of p.marks ?? []) drawTelegraph(g, teleCircle(m.x, m.y, p.radius), { ...tele, rgb: '90,200,255' });
    }
  }
  let drawnBody = '', floorDirty = true;
  function drawBody(now, t) {
    const pose = giantPose(latest.state, t, latest.duration), img = images[pose];
    if (!img.complete || !img.naturalWidth) return;
    body.style.left = x / 4.8 + '%'; body.style.top = y / 2.7 + '%';
    body.style.zIndex = Math.round(y / 2.7 * 10);
    // 자세·방향·떨림·피격이 바뀔 때만 다시 그린다
    const shake = !calm.matches && latest.state === 'charge_windup' ? (Math.floor(t / 60) % 2 ? 2 : -2) : 0, lit = now - hitAt < 110;
    const key = pose + latest.flip + shake + lit;
    if (key === drawnBody) return;
    drawnBody = key;
    const g = body.getContext('2d');
    g.clearRect(0, 0, body.width, body.height);
    g.save();
    g.imageSmoothingEnabled = false;
    g.translate(150, 190);
    if (latest.flip) g.scale(-1, 1);
    if (shake) g.translate(shake, 0);
    if (lit) g.filter = 'brightness(1.6)';
    g.drawImage(img, -150, -190);
    g.restore();
  }
  function drawFlakes(now, dt) {
    const g = floor.getContext('2d');
    g.setTransform(S, 0, 0, S, 0, 0);
    if (latest.state === 'blizzard' || latest.state === 'blizzard_windup') {
      const windup = latest.state === 'blizzard_windup', dir = latest.flip ? -1 : 1;
      for (let i = 0; i < (windup ? 1 : 4); i++) puff(x + dir * 30 + (Math.random() - .5) * (windup ? 40 : 360), y - 60 + (Math.random() - .5) * (windup ? 30 : 220), dir * (.08 + Math.random() * .14), .02 + Math.random() * .03, 700, 1.5 + Math.random() * 2);
    }
    g.fillStyle = '#ffffff';
    for (let i = flakes.length - 1; i >= 0; i--) {
      const p = flakes.items[i];
      p.age += dt;
      if (p.age >= p.life) { flakes.release(i); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (!sight.has(p.x, p.y)) continue;   // 화면 밖 눈송이는 위치만 옮긴다
      g.globalAlpha = 0.9 * (1 - p.age / p.life);
      g.fillRect(p.x, p.y, p.size, p.size);
    }
    g.globalAlpha = 1;
  }
  let holdFrom = 0, holdUntil = 0;   // 히트스톱: 흰 플래시 한 프레임을 그린 뒤 그리기만 멈춘다
  const hold = ms => { holdFrom = performance.now() + 17; holdUntil = holdFrom + ms; };
  function frame(now) {
    if (!alive || !body.isConnected) return;
    if (now > holdFrom && now < holdUntil) { last = now; frameId = requestAnimationFrame(frame); return; }
    const dt = Math.min(50, now - last); last = now;
    if (latest) {
      const k = Math.min(1, dt / 60);
      x += (latest.x * 4.8 - x) * k; y += (latest.y * 2.7 - y) * k;
      const t = Math.max(0, now - startedAt);
      // 바닥에 그릴 것이 없으면 큰 캔버스를 지우지도 않는다
      const busy = Boolean(latest.plan || latest.ice?.length || flakes.length || latest.state === 'blizzard' || latest.state === 'blizzard_windup');
      if (busy || floorDirty) { drawFloor(t); drawFlakes(now, dt); floorDirty = busy; }
      drawBody(now, t);
    }
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);
  return {
    sync,
    hold,
    hit: () => { hitAt = performance.now(); },
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); storm.remove(); for (const el of cells.values()) el.remove(); cells.clear(); flakes.clear(); },
  };
}
