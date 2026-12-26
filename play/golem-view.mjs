// 골렘 로드 그리기: 바닥 예고, 본체(5행 x 4열), 불티·룬 오라, 상단 체력 바. 판정은 하지 않는다.
const DIR = '/golem/';
const FRAMES = ['idle', 'walk', 'roar', 'slam', 'down'].flatMap(row => [0, 1, 2, 3].map(i => row + '_' + i));
const TITLE = { slam_windup: '마그마 피스트 슬램', summon_windup: '군단 소환 포효', rune_windup: '가슴의 룬이 깜빡입니다', crack_windup: '용암 균열!', core: '핵 노출! 지금 때리세요', roar: '룬 왕관이 빛납니다!', dead: '쓰러뜨렸습니다' };
const WORDS = { slam_impact: '콰아앙!', summon_impact: '나와라!', crack_impact: '쩌저적!', roar: '크오오오!' };
const images = {};
// 그림은 처음 필요할 때 받는다(그 구역에 들어설 때 preload)
export function preload() { if (!images[FRAMES[0]]) for (const name of FRAMES) { const img = new Image(); img.src = DIR + name + '.png?v=golem1'; images[name] = img; } }

// 상태 → 프레임 이름
import { drawTelegraph, circle as teleCircle, rect, lane } from '/telegraph.mjs';
import { halo } from '/glow-cache.mjs';
import { createPool } from '/pool.mjs';
import { lite, thinner } from '/lite.mjs';
export function golemPose(state, t, duration = 1) {
  const k = Math.min(1, t / Math.max(1, duration));
  if (state === 'walk') return { frame: 'walk_' + (Math.floor(t / 180) % 4) };
  if (state === 'slam_windup') return { frame: k < 0.45 ? 'slam_0' : 'slam_1' };
  if (state === 'slam_impact') return { frame: k < 0.4 ? 'slam_2' : 'slam_3' };
  if (state === 'summon_windup') return { frame: k < 0.3 ? 'roar_0' : k < 0.6 ? 'roar_1' : 'roar_2' };
  if (state === 'summon_impact') return { frame: 'roar_3' };
  if (state === 'rune_windup') return { frame: 'roar_1' };
  if (state === 'crack_windup') return { frame: k < 0.5 ? 'slam_0' : 'slam_1' };
  if (state === 'crack_impact') return { frame: 'slam_2' };
  if (state === 'core') return { frame: 'walk_' + (Math.floor(t / 360) % 4) };
  if (state === 'roar') return { frame: k < 0.2 ? 'down_0' : k < 0.45 ? 'roar_1' : 'roar_2' };
  if (state === 'dead') return { frame: 'down_' + Math.min(3, Math.floor(t / 320)) };
  return { frame: 'idle_' + (Math.floor(t / 280) % 4) };
}

export function createGolemView(world, calm) {
  preload();
  const layer = (w, h, cls) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; c.className = cls; c.setAttribute('aria-hidden', 'true');
    return c;
  };
  const floor = layer(1, 1, 'boss-floor');
  const body = layer(300, 200, 'golem-body');
  const bar = document.createElement('div');
  bar.className = 'boss-bar';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  body.dataset.monster = '400';
  body.setAttribute('role', 'img'); body.removeAttribute('aria-hidden');
  // 지형 크기(논리 px). CSS 의 % 는 480x270 기준이다.
  const W = 1440, H = 405, S = lite.on ? 1 : 2;
  floor.width = W * S; floor.height = H * S;
  floor.style.width = W / 4.8 + '%'; floor.style.height = H / 2.7 + '%';
  world.append(floor, body, bar);

  let latest = null, seq = null, startedAt = 0, orbSeen = 0, hitAt = -1e9, x = 0, y = 0, last = performance.now(), nextSpore = 0, alive = true;
  const thin = thinner();
  const parts = createPool(70, { x: 0, y: 0, vx: 0, vy: 0, life: 1, age: 0, size: 1, color: '' });
  let frameId = 0;
  const puff = (px, py, vx, vy, life, size, color) => {
    if (calm.matches || thin()) return;
    const p = parts.take();
    p.x = px; p.y = py; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.size = size; p.color = color;
  };
  const word = (text, boss) => {
    const n = document.createElement('b');
    n.className = 'dmg heavy'; n.textContent = text;
    n.style.left = boss.x + '%'; n.style.top = boss.y - 26 + '%';
    world.append(n); setTimeout(() => n.remove(), 600);
  };
  function sync(boss) {
    if (!boss) return;
    const now = performance.now();
    if (!latest) { x = boss.x * 4.8; y = boss.y * 2.7; }
    for (const orb of boss.orbs ?? []) if (orb.seq > orbSeen) {
      orbSeen = orb.seq;
      const n = document.createElement('b');
      n.className = 'dmg heal orb'; n.textContent = '🔮 +' + orb.heal + ' · 마정석 ' + orb.shards;
      n.style.left = orb.x + '%'; n.style.top = orb.y - 14 + '%';
      world.append(n); setTimeout(() => n.remove(), 900);
    }
    if (boss.seq !== seq) {
      seq = boss.seq; startedAt = now - boss.t;
      if (boss.t < 300 && WORDS[boss.state]) {
        word(WORDS[boss.state], boss);
        if (!calm.matches) world.animate([{ translate: '0 0' }, { translate: '3px -3px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 140, iterations: boss.state === 'roar' ? 5 : 2 });
        const p = boss.plan;
        if (boss.state === 'slam_impact' && p) for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2, v = .08 + Math.random() * .12; puff(p.toX + Math.cos(a) * 24, p.toY + Math.sin(a) * 18, Math.cos(a) * v, Math.sin(a) * v * .7, 520, 4 + Math.random() * 3, i % 3 ? '#ff7a1f' : '#ffd23f'); }
        if (boss.state === 'crack_impact' && p?.lines) for (const l of p.lines) for (let i = 1; i <= 8; i++) puff(p.fromX + (l.toX - p.fromX) * i / 8, p.fromY + (l.toY - p.fromY) * i / 8, 0, -.04, 440, 4, i % 2 ? '#ff7a1f' : '#ffd23f');
        if (boss.state === 'summon_impact') for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; puff(boss.x * 4.8 + Math.cos(a) * 46, boss.y * 2.7 + Math.sin(a) * 26, 0, -.05, 640, 4, i % 2 ? '#b46bff' : '#ff9a3c'); }
      }
    }
    latest = boss;
    name.textContent = boss.name;
    meter.max = boss.maxHp; meter.value = boss.hp;
    meter.setAttribute('aria-label', boss.name + ' 체력');
    label.textContent = (boss.enraged ? '👑2페이즈 ' : '') + boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
    bar.dataset.state = boss.state;
    bar.classList.toggle('enraged', Boolean(boss.enraged));
    body.setAttribute('aria-label', '보스 ' + boss.name);
  }
  function drawFloor(t, now) {
    const g = floor.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, floor.width, floor.height);
    g.setTransform(S, 0, 0, S, 0, 0);
    const p = latest.plan;
    if (!p) return;
    const k = Math.min(1, t / Math.max(1, latest.duration)), bright = !calm.matches && Math.floor(t / 90) % 2 === 0;
    const circle = r => { g.beginPath(); g.arc(p.toX, p.toY, r, 0, Math.PI * 2); };
    const tele = { k, left: latest.duration - t, now: t, still: calm.matches };
    if (p.lines && latest.state !== 'crack_impact') {
      for (const l of p.lines) {
        const way = lane(p.fromX, p.fromY, l.toX, l.toY, p.radius);
        drawTelegraph(g, rect(way.x, way.y, way.ux, way.uy, way.len, way.half), { ...tele, rgb: '255,100,30', flow: way });
      }
    } else if (p.lines) {
      // 용암 균열 3줄: 폭이 판정 그대로
      const hot = latest.state === 'crack_impact';
      g.lineCap = 'butt';
      for (const l of p.lines) {
        const line = (width, style, to) => { g.lineWidth = width; g.strokeStyle = style; g.beginPath(); g.moveTo(p.fromX, p.fromY); g.lineTo(p.fromX + (l.toX - p.fromX) * to, p.fromY + (l.toY - p.fromY) * to); g.stroke(); };
        line(p.radius * 2 + 4, hot || bright ? '#fff2a8' : '#ff5a1f', 1);
        line(p.radius * 2, hot ? '#ff7a1f' : 'rgba(90,20,10,.85)', 1);
        line(hot ? 5 : p.radius * 2, hot ? '#ffe34d' : 'rgba(255,120,30,.75)', hot ? 1 : k);
      }
    } else if (latest.state === 'slam_windup') {
      drawTelegraph(g, teleCircle(p.toX, p.toY, p.radius), { ...tele, rgb: '255,110,20' });
    } else if (latest.state === 'summon_windup') {
      // 주황·보라 룬 고리
      for (const [r, color, turn] of [[78, '#ff9a3c', 1], [56, '#b46bff', -1]]) {
        circle(r); g.lineWidth = 3; g.strokeStyle = color; g.setLineDash([14, 8]); g.lineDashOffset = calm.matches ? 0 : turn * t / 18; g.stroke();
      }
      g.setLineDash([]);
      // 룬 오라가 커진다
      g.beginPath(); g.ellipse(p.toX, p.toY - 46, 40 + 46 * k, 46 + 40 * k, 0, 0, Math.PI * 2); g.lineWidth = 6; g.strokeStyle = 'rgba(180,107,255,' + (0.25 + 0.4 * k) + ')'; g.stroke();
      circle(78 * k); g.fillStyle = 'rgba(160,80,255,.22)'; g.fill();
    }
  }
  function drawBody(now, t) {
    const g = body.getContext('2d');
    g.clearRect(0, 0, body.width, body.height);
    const look = golemPose(latest.state, t, latest.duration);
    const img = images[look.frame];
    if (!img.complete || !img.naturalWidth) return;
    body.style.left = x / 4.8 + '%'; body.style.top = y / 2.7 + '%';
    body.style.zIndex = Math.round(y / 2.7 * 10);
    g.save();
    g.imageSmoothingEnabled = false;
    g.translate(150, 190);
    if (latest.flip) g.scale(-1, 1);
    const k = Math.min(1, t / Math.max(1, latest.duration));
    if (!calm.matches) {
      if (latest.state === 'slam_windup') g.rotate(-0.16 * Math.sin(Math.PI / 2 * Math.min(1, k * 1.5)));   // 주먹을 뒤로 당기며 젖힌다
      else if (latest.state === 'slam_impact' && k < 0.4) g.rotate(0.1);
      else if (latest.state === 'summon_windup') g.scale(1 - 0.03 * k, 1 + 0.06 * k);                       // 팔을 치켜든다
    }
    if (latest.enraged && latest.state !== 'dead') {
      const beat = calm.matches ? 0 : Math.sin(now / 130);
      for (const [color, blur] of [['#ffd23f', 24 + beat * 7], ['#ff5a1f', 10 + beat * 3]]) {
        const glow = halo(img, color, blur, { step: 2 });
        if (glow) g.drawImage(glow.canvas, -150 - glow.pad, -190 - glow.pad);
      }
    }
    if (now - hitAt < 110) g.filter = 'brightness(2.2)';
    g.drawImage(img, -150, -190);
    g.filter = 'none';
    // 가슴의 룬: 점멸 → 핵이 열린 동안 크게 빛난다
    const open = latest.state === 'core';
    if (open || (latest.state === 'rune_windup' && (calm.matches || Math.floor(t / 150) % 2 === 0))) {
      const r = open ? 17 + (calm.matches ? 0 : Math.sin(now / 90) * 3) : 11;
      g.beginPath(); g.arc(0, -82, r + 8, 0, Math.PI * 2); g.fillStyle = open ? 'rgba(255,210,60,.4)' : 'rgba(180,107,255,.4)'; g.fill();
      g.beginPath(); g.moveTo(0, -82 - r); g.lineTo(r * 0.75, -82); g.lineTo(0, -82 + r); g.lineTo(-r * 0.75, -82); g.closePath();
      g.fillStyle = open ? '#fff6c0' : '#e3c4ff'; g.fill(); g.lineWidth = 3; g.strokeStyle = open ? '#ff7a1f' : '#7a32c9'; g.stroke();
    }
    g.restore();
  }
  function drawParticles(now, dt) {
    const g = floor.getContext('2d');
    g.setTransform(S, 0, 0, S, 0, 0);
    if (latest.state !== 'dead' && now >= nextSpore) {
      nextSpore = now + (latest.enraged ? 90 : 300);
      puff(x + Math.random() * 70 - 35, y - 20 - Math.random() * 40, Math.random() * .02 - .01, -.025, 700, 1.5 + Math.random() * 1.5, latest.enraged && Math.random() < .5 ? '#ffd23f' : '#ff7a1f');
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts.items[i];
      p.age += dt;
      if (p.age >= p.life) { parts.release(i); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = 0.85 * (1 - p.age / p.life); g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size * (0.6 + p.age / p.life), 0, Math.PI * 2); g.fill();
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
      const k = Math.min(1, dt / 70);
      x += (latest.x * 4.8 - x) * k; y += (latest.y * 2.7 - y) * k;
      const t = Math.max(0, now - startedAt);
      drawFloor(t, now); drawParticles(now, dt); drawBody(now, t);
    }
    frameId = requestAnimationFrame(frame);
  }
  cancelAnimationFrame(frameId);
  frameId = requestAnimationFrame(frame);
  return {
    sync,
    hold,
    hit: () => { hitAt = performance.now(); },
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); parts.clear(); },
  };
}
