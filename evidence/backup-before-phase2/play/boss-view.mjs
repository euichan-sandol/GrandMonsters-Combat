// 꾸르탄 그리기: 바닥 예고, 보스 본체, 파티클, 상단 체력 바. 판정은 하지 않는다.
import { pose, jelly, flashing, shakeFor, tremble, stars, chargeAlert } from '/boss-juice.mjs';

const MAX_PARTS = 60;
const TITLE = { groggy: '그로기! 지금 때리세요', charge_windup: '돌진 준비', flop_windup: '배치기 준비', dead: '쓰러뜨렸습니다' };
let rigPromise = null;
function loadRig() {
  return rigPromise ??= fetch('/boss/boss_rig_v2.3.json').then(r => r.json()).then(async rig => {
    const images = {};
    await Promise.all(Object.entries(rig.frames).flatMap(([row, files]) => files.map((file, i) => new Promise(done => {
      const img = new Image();
      img.onload = () => { images[row + i] = img; done(); };
      img.onerror = done;
      img.src = '/boss/' + file;
    }))));
    return { ...rig, images };
  }).catch(e => { rigPromise = null; console.warn('boss rig unavailable', e); return null; });
}

export function createBossView(world, calm) {
  // 캔버스 한 칸 = 논리 0.5px. 바닥 예고는 캐릭터 아래, 본체는 발 위치 순서에 끼운다.
  const layer = (w, h, cls) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; c.className = cls; c.setAttribute('aria-hidden', 'true');
    return c;
  };
  const floor = layer(960, 540, 'boss-floor');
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

  let rig = null, state = null, latest = null, startedAt = 0, hitAt = -1e9, shownHp = null;
  let x = 0, y = 0, last = performance.now(), nextPuff = 0, alive = true;
  const parts = [];
  loadRig().then(r => { rig = r; });

  function puff(px, py, vx, vy, life, size, color) {
    if (calm.matches) return;
    if (parts.length >= MAX_PARTS) parts.shift();
    parts.push({ x: px, y: py, vx, vy, life, age: 0, size, color });
  }
  const shake = k => k && world.animate([{ translate: '0 0' }, { translate: `${k}px ${-k}px` }, { translate: `${-k}px ${k / 2}px` }, { translate: `${k / 2}px 0` }, { translate: '0 0' }], { duration: 140 });

  function sync(boss) {
    if (!boss) return;
    const now = performance.now();
    if (!latest) { x = boss.x * 4.8; y = boss.y * 2.7; }
    if (boss.seq !== state) {
      state = boss.seq; startedAt = now - boss.t;
      if (boss.t < 300) {
        shake(shakeFor(boss.state, calm.matches));
        if (boss.state === 'groggy') word('쿵!', boss);
        if (boss.state === 'flop_impact') {
          word('철퍼덕!', boss);
          for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; puff(boss.x * 4.8 + Math.cos(a) * 30, boss.y * 2.7 + Math.sin(a) * 14, Math.cos(a) * .07, Math.sin(a) * .035, 420, 4, '#d9c7a0'); }
        }
      }
    }
    latest = boss;
    if (shownHp === null || boss.hp > shownHp) shownHp = boss.hp;
    name.textContent = boss.name;
    meter.max = boss.maxHp; meter.value = boss.hp;
    meter.setAttribute('aria-label', boss.name + ' 체력');
    label.textContent = boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
    bar.dataset.state = boss.state;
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
    g.setTransform(2, 0, 0, 2, 0, 0);
    const k = Math.min(1, t / Math.max(1, latest.duration));
    if (latest.state === 'charge_windup') {
      g.lineCap = 'round';
      const line = (width, style, to) => { g.lineWidth = width; g.strokeStyle = style; g.beginPath(); g.moveTo(p.fromX, p.fromY); g.lineTo(p.fromX + (p.toX - p.fromX) * to, p.fromY + (p.toY - p.fromY) * to); g.stroke(); };
      const alert = chargeAlert(t, latest.duration, calm.matches);
      line(p.radius * 2 + 4, ['#ff7a5c', '#fff2a8', '#ff3b2e'][alert], 1);       // 테두리
      line(p.radius * 2, ['rgba(150,25,20,.55)', 'rgba(235,40,30,.75)', 'rgba(170,25,20,.65)'][alert], 1);
      line(p.radius * 2, 'rgba(255,90,60,.45)', k);                              // 차오르는 양 = 남은 시간
      // 진행 방향 화살표
      const dx = p.toX - p.fromX, dy = p.toY - p.fromY, len = Math.hypot(dx, dy);
      if (len > 1) {
        const ux = dx / len, uy = dy / len, s = p.radius * .45;
        g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = alert === 1 ? '#fff2a8' : '#ffd0a0';
        for (let d = 36 + (calm.matches ? 0 : t / 12 % 34); d < len; d += 34) {
          const x = p.fromX + ux * d, y = p.fromY + uy * d;
          g.beginPath(); g.moveTo(x - ux * s - uy * s, y - uy * s + ux * s); g.lineTo(x, y); g.lineTo(x - ux * s + uy * s, y - uy * s - ux * s); g.stroke();
        }
      }
    } else if (latest.state === 'flop_windup') {
      const circle = (r, fill, stroke) => { g.beginPath(); g.arc(p.toX, p.toY, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = 2; g.strokeStyle = stroke; g.stroke(); } };
      circle(p.radius, 'rgba(255,70,50,.20)', '#ff8a6a');
      circle(p.radius * k, 'rgba(255,70,50,.32)');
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
    const air = latest.state === 'flop_windup' && latest.plan && t >= latest.plan.crouchMs;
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
    g.setTransform(2, 0, 0, 2, 0, 0);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = 1 - p.age / p.life; g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size * (0.6 + p.age / p.life), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  function emit(now) {
    const dir = latest.flip ? -1 : 1;
    if (latest.state === 'charge_windup' || latest.state === 'charge') {
      if (now >= nextPuff) {
        nextPuff = now + 60;
        puff(x - dir * 24 + Math.random() * 10 - 5, y - 2, -dir * .03, -.012 - Math.random() * .01, 420, 3, '#cbb58a');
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
  function frame(now) {
    if (!alive || !body.isConnected) return;
    const dt = Math.min(50, now - last); last = now;
    if (latest) {
      const k = Math.min(1, dt / 70);
      x += (latest.x * 4.8 - x) * k; y += (latest.y * 2.7 - y) * k;
      const t = now - startedAt;
      drawFloor(t); emit(now); drawParticles(dt); drawBody(now, t);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {
    sync, hit,
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; floor.remove(); body.remove(); bar.remove(); parts.length = 0; },
  };
}
