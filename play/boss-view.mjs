// 꾸르탄 그리기: 바닥 예고, 보스 본체, 파티클, 상단 체력 바. 판정은 하지 않는다.
import { drawTelegraph, circle, capsule, lane } from '/telegraph.mjs';
import { SCRAPE_MS, pose, jelly, flashing, shakeFor, tremble, stars } from '/boss-juice.mjs';
import { halo } from '/glow-cache.mjs';
import { createPool } from '/pool.mjs';
import { lite, thinner } from '/lite.mjs';

const MAX_PARTS = 60;
const TITLE = { groggy: '그로기! 지금 때리세요', charge_windup: '돌진 준비', flop_windup: '배치기 준비', roar: '광폭화!', leap_windup: '연속 내려찍기', spikes_windup: '가시 3갈래', dead: '쓰러뜨렸습니다' };
let rigPromise = null;
function loadRig() {
  return rigPromise ??= fetch('/boss/boss_rig_v2.3.json?v=crown1').then(r => r.json()).then(async rig => {
    const images = {};
    await Promise.all(Object.entries(rig.frames).flatMap(([row, files]) => files.map((file, i) => new Promise(done => {
      const img = new Image();
      img.onload = () => { images[row + i] = img; done(); };
      img.onerror = done;
      img.src = '/boss/' + file + '?v=crown1';
    }))));
    return { ...rig, images };
  }).catch(e => { rigPromise = null; console.warn('boss rig unavailable', e); return null; });
}

// 13번 시트의 4프레임 띠(128px×4). 못 받으면 코드 연출만 보인다(새 모듈로 빼면 재시작 전 서버에서 import 가 깨진다)
const STRIP = typeof Image === 'undefined' ? null : Object.assign(new Image(), { src: '/pack2-v1/vfx/ult.png' });
export function createBossView(world, calm) {
  // 캔버스 한 칸 = 논리 0.5px. 바닥 예고는 캐릭터 아래, 본체는 발 위치 순서에 끼운다.
  const layer = (w, h, cls) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; c.className = cls; c.setAttribute('aria-hidden', 'true');
    return c;
  };
  const FS = lite.on ? 1 : 2;   // 저사양: 바닥 예고 해상도 절반
  const floor = layer(480 * FS, 270 * FS, 'boss-floor');
  const body = layer(400, 360, 'boss-body');          // 논리 200x180, 발 = (100,150)
  const white = layer(280, 200, '');
  const bar = document.createElement('div');
  bar.className = 'boss-bar';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  const call = document.createElement('em');
  call.textContent = '💫 기절! 딜 타임';
  bar.append(name, meter, label, call);
  body.dataset.monster = '200';
  body.setAttribute('role', 'img'); body.removeAttribute('aria-hidden');
  world.append(floor, body, bar);

  let rig = null, state = null, latest = null, startedAt = 0, hitAt = -1e9, shownHp = null, nextEmber = 0;
  let x = 0, y = 0, last = performance.now(), nextPuff = 0, alive = true;
  const thin = thinner();
  const parts = createPool(MAX_PARTS, { x: 0, y: 0, vx: 0, vy: 0, life: 1, age: 0, size: 1, color: '' });
  let frameId = 0;
  loadRig().then(r => { rig = r; });

  function puff(px, py, vx, vy, life, size, color) {
    if (calm.matches || thin()) return;
    const p = parts.take();
    p.x = px; p.y = py; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.size = size; p.color = color;
  }
  const shake = (k, times = 1) => k && world.animate([{ translate: '0 0' }, { translate: `${k}px ${-k}px` }, { translate: `${-k}px ${k / 2}px` }, { translate: `${k / 2}px 0` }, { translate: '0 0' }], { duration: 140, iterations: times });

  function sync(boss) {
    if (!boss) return;
    const now = performance.now();
    if (!latest) { x = boss.x * 4.8; y = boss.y * 2.7; }
    if (boss.seq !== state) {
      state = boss.seq; startedAt = now - boss.t;
      if (boss.t < 300) {
        shake(shakeFor(boss.state, calm.matches), boss.state === 'roar' ? 5 : 1);
        if (boss.state === 'groggy') word('쿵!', boss);
        if (boss.state === 'roar') word('크아아!', boss);
        if (boss.state === 'spikes_impact' && boss.plan) {
          word('콰직!', boss);
          for (const l of boss.plan.lines) for (let i = 1; i <= 7; i++) puff(boss.plan.fromX + (l.toX - boss.plan.fromX) * i / 7, boss.plan.fromY + (l.toY - boss.plan.fromY) * i / 7, 0, -.03, 360, 4, i % 2 ? '#ff6a2a' : '#ffd07a');
        }
        if (boss.state === 'flop_impact' || boss.state === 'leap_impact') {
          word(boss.state === 'leap_impact' ? '쾅!' : '철퍼덕!', boss);
          for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; puff(boss.x * 4.8 + Math.cos(a) * 30, boss.y * 2.7 + Math.sin(a) * 14, Math.cos(a) * .07, Math.sin(a) * .035, 420, 4, i % 3 === 0 ? '#ffd07a' : i % 3 === 1 ? '#ff7a1f' : '#e8361c'); }
        }
      }
    }
    latest = boss;
    if (shownHp === null || boss.hp > shownHp) shownHp = boss.hp;
    name.textContent = boss.name;
    meter.max = boss.maxHp; meter.value = boss.hp;
    meter.setAttribute('aria-label', boss.name + ' 체력');
    label.textContent = (boss.enraged ? '🔥2페이즈 ' : '') + boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
    bar.dataset.state = boss.state;
    bar.classList.toggle('enraged', Boolean(boss.enraged));
    body.setAttribute('aria-label', '보스 ' + boss.name);
  }
  function word(text, boss) {
    const n = document.createElement('b');
    n.className = 'dmg heavy'; n.textContent = text;
    n.style.left = boss.x + '%'; n.style.top = boss.y - 22 + '%';
    world.append(n); setTimeout(() => n.remove(), 600);
  }
  const hit = () => { hitAt = performance.now(); };

  function drawFloor(t) {
    const g = floor.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, floor.width, floor.height);
    const p = latest.plan;
    if (!p) return;
    g.setTransform(FS, 0, 0, FS, 0, 0);
    const k = Math.min(1, t / Math.max(1, latest.duration));
    const tele = { k, left: latest.duration - t, now: t, still: calm.matches };
    if (latest.state === 'charge_windup') {
      drawTelegraph(g, capsule(p.fromX, p.fromY, p.toX, p.toY, p.radius), { ...tele, flow: lane(p.fromX, p.fromY, p.toX, p.toY, p.radius) });
    } else if (latest.state === 'spikes_windup') {
      for (const l of p.lines) drawTelegraph(g, capsule(p.fromX, p.fromY, l.toX, l.toY, p.radius), { ...tele, flow: lane(p.fromX, p.fromY, l.toX, l.toY, p.radius) });
    } else if (latest.state === 'spikes_impact') {
      g.lineCap = 'round';
      for (const l of p.lines) for (const [width, style] of [[p.radius * 2 + 4, '#fff2a8'], [p.radius * 2, '#ff7a1f']]) { g.lineWidth = width; g.strokeStyle = style; g.beginPath(); g.moveTo(p.fromX, p.fromY); g.lineTo(l.toX, l.toY); g.stroke(); }
    } else if (latest.state === 'leap_windup' || latest.state === 'flop_windup') {
      drawTelegraph(g, circle(p.toX, p.toY, p.radius), tele);
    }
  }
  function drawBody(now, t) {
    const g = body.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, body.width, body.height);
    const look = pose(latest.state, t, { plan: latest.plan, duration: latest.duration, calm: calm.matches });
    const img = rig?.images[look.frame[0] + look.frame[1]];
    if (!img) return;
    const wob = jelly(now - hitAt, calm.matches);
    // 도약 중에는 출발점 기준으로 그린다
    const air = (latest.state === 'flop_windup' || latest.state === 'leap_windup') && latest.plan && t >= latest.plan.crouchMs;
    const bx = air ? latest.plan.fromX : x, by = air ? latest.plan.fromY : y;
    body.style.left = bx / 4.8 + '%'; body.style.top = by / 2.7 + '%';
    // 도약 중에는 요소를 함께 옮긴다
    if (air) { body.style.left = (bx + look.ox) / 4.8 + '%'; body.style.top = (by + look.oy) / 2.7 + '%'; }
    body.style.zIndex = Math.round((air ? latest.plan.toY : by) / 2.7 * 10);
    let source = img;
    if (flashing(now - hitAt)) {
      const w = white.getContext('2d');
      w.clearRect(0, 0, white.width, white.height); w.globalCompositeOperation = 'source-over'; w.drawImage(img, 0, 0);
      w.globalCompositeOperation = 'source-atop'; w.fillStyle = 'rgba(255,255,255,.85)'; w.fillRect(0, 0, white.width, white.height);
      source = white;
    }
    g.save();
    g.imageSmoothingEnabled = true;
    g.translate(200 + (air ? 0 : look.ox * 2) + tremble(now - hitAt, calm.matches) * 2, 300 + (air ? 0 : look.oy * 2));
    g.scale((latest.flip ? -1 : 1) * 2 * rig.scale * look.sx * wob.sx, 2 * rig.scale * look.sy * wob.sy);
    if (latest.enraged && latest.state !== 'dead') {
      // 붉은·주황 테두리 광
      const beat = calm.matches ? 0 : Math.sin(now / 130);
      const k = 2 * rig.scale;
      for (const [color, blur] of [['#ff2a12', 26 + beat * 6], ['#ff9a1f', 10 + beat * 3]]) {
        const glow = halo(img, color, blur, { k, step: 2, smooth: true });
        if (glow) g.drawImage(glow.canvas, -rig.pivot[0] - glow.pad / k, -rig.pivot[1] - glow.pad / k, glow.canvas.width / k, glow.canvas.height / k);
      }
    }
    g.drawImage(source, -rig.pivot[0], -rig.pivot[1]);
    g.restore();
    if (latest.state === 'groggy') drawStars(g, t);
  }
  function drawStars(g, t) {
    for (const s of stars(t, calm.matches)) {
      const cx = 200 + s.x * 2, cy = 150 + s.y * 2;
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 5 : 12; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.closePath();
      g.fillStyle = '#ffe34d'; g.strokeStyle = '#5a3a00'; g.lineWidth = 3; g.stroke(); g.fill();
    }
  }
  function drawParticles(dt) {
    const g = floor.getContext('2d');
    g.setTransform(FS, 0, 0, FS, 0, 0);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts.items[i];
      p.age += dt;
      if (p.age >= p.life) { parts.release(i); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = 1 - p.age / p.life; g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size * (0.6 + p.age / p.life), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  let scraped = -1, scrapeSeq = null;
  function emit(now) {
    const dir = latest.flip ? -1 : 1;
    // 긁을 때마다 뒤로 튀는 흙먼지
    if (latest.state === 'charge_windup') {
      if (scrapeSeq !== latest.seq) { scrapeSeq = latest.seq; scraped = -1; }
      const n = Math.floor((now - startedAt) / SCRAPE_MS);
      if (n !== scraped && n >= 0 && n < 3) {
        scraped = n;
        for (let i = 0; i < 7; i++) puff(x - dir * (22 + i * 2), y - 1, -dir * (.02 + i * .008), -.015 - (i % 3) * .008, 420, 3, i % 2 ? '#c9a878' : '#a9855a');
      }
    }
    if (latest.enraged && latest.state !== 'dead' && now >= nextEmber) {
      nextEmber = now + (latest.state === 'roar' ? 18 : 90);      // 불티
      puff(x + Math.random() * 64 - 32, y - Math.random() * 30, Math.random() * .02 - .01, -.035 - Math.random() * .025, 520, 2 + Math.random() * 1.5, Math.random() < .5 ? '#ff4a1c' : '#ffb02e');
    }
    if (latest.state === 'charge_windup' || latest.state === 'charge') {
      if (now >= nextPuff) {
        nextPuff = now + 60;
        puff(x - dir * 24 + Math.random() * 10 - 5, y - 2, -dir * .03, -.012 - Math.random() * .01, 420, 3.5, Math.random() < .5 ? '#ff5a1c' : '#ffb02e');
        if (latest.state === 'charge_windup') puff(x + dir * 38, y - 26, dir * .045, -.008, 300, 2.5, '#eef6ff');
      }
    } else if ((latest.state === 'idle' || latest.state === 'walk') && now >= nextPuff) {
      // 콧김 두 덩이와 땀 한 방울
      nextPuff = now + 1800;
      puff(x + dir * 38, y - 27, dir * .022, -.006, 650, 2.5, '#eef6ff');
      puff(x + dir * 36, y - 24, dir * .018, .004, 550, 2, '#eef6ff');
      puff(x + dir * 10, y - 50, dir * .01, .03, 500, 1.8, '#8fd0ff');
    }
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
      const t = Math.max(0, now - startedAt);   // rAF 시각이 상태 수신보다 살짝 이를 수 있다
      drawFloor(t); emit(now);
      if (latest.state === 'roar' && t < 800 && STRIP?.naturalWidth) {   // 광폭화 충격파
        const g = floor.getContext('2d');
        g.setTransform(FS, 0, 0, FS, 0, 0); g.imageSmoothingEnabled = false;
        g.drawImage(STRIP, Math.floor(t / 200) * 128, 0, 128, 128, x - 80, y - 125, 160, 160);
      }
      drawParticles(dt); drawBody(now, t);
    }
    frameId = requestAnimationFrame(frame);
  }
  cancelAnimationFrame(frameId);
  frameId = requestAnimationFrame(frame);
  return {
    sync, hold, hit,
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); parts.clear(); },
  };
}
