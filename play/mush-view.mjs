// 버섯킹 그리기: 바닥 예고·독 장판, 본체(20프레임), 포자 입자, 상단 체력 바. 판정은 하지 않는다.
const DIR = '/mush/';
const FRAMES = ['idle', 'walk', 'breath', 'slam', 'down'].flatMap(row => [0, 1, 2, 3].map(i => row + '_' + i));
const TITLE = { breath_windup: '독 포자 브레스 준비', slam_windup: '점프 내려찍기', ring_windup: '포자 고리! 몸 가까이 붙으세요', roar: '포효!', dead: '쓰러뜨렸습니다' };
const WORDS = { breath_impact: '푸화악!', slam_impact: '쿠웅!', ring_impact: '퍼엉!', roar: '포오오!' };
const images = {};
// 그림은 처음 필요할 때 받는다(그 구역에 들어설 때 preload)
export function preload() { if (!images[FRAMES[0]]) for (const name of FRAMES) { const img = new Image(); img.src = DIR + name + '.png?v=mush1'; images[name] = img; } }

import { drawTelegraph, circle as teleCircle, cone as teleCone, ring } from '/telegraph.mjs';
import { halo } from '/glow-cache.mjs';
import { createPool } from '/pool.mjs';
import { lite, thinner } from '/lite.mjs';
export const BREATH_AT = [30, 3];   // 입 위치(발 기준 논리 px)
// 상태 → 프레임 이름과 뜀 높이
export function mushPose(state, t, duration = 1) {
  const k = Math.min(1, t / Math.max(1, duration));
  if (state === 'walk') return { frame: 'walk_' + (Math.floor(t / 150) % 4), lift: 0 };
  if (state === 'breath_windup') return { frame: k < 0.55 ? 'breath_0' : 'breath_1', lift: 0 };
  if (state === 'breath_impact') return { frame: k < 0.65 ? 'breath_2' : 'breath_3', lift: 0 };
  if (state === 'slam_windup') return k < 0.35 ? { frame: 'slam_0', lift: 0 } : { frame: 'slam_1', lift: Math.sin((k - 0.35) / 0.65 * Math.PI) * 60 };
  if (state === 'slam_impact') return { frame: k < 0.55 ? 'slam_2' : 'slam_3', lift: 0 };
  if (state === 'ring_windup') return { frame: 'breath_0', lift: 0 };
  if (state === 'ring_impact') return { frame: 'breath_2', lift: 0 };
  if (state === 'roar') return { frame: k < 0.3 ? 'breath_0' : 'slam_1', lift: 0 };
  if (state === 'dead') return { frame: 'down_' + Math.min(3, Math.floor(t / 260)), lift: 0 };
  return { frame: 'idle_' + (Math.floor(t / 260) % 4), lift: 0 };
}

export function createMushView(world, calm) {
  preload();
  const layer = (w, h, cls) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; c.className = cls; c.setAttribute('aria-hidden', 'true');
    return c;
  };
  const floor = layer(1, 1, 'boss-floor');
  const body = layer(252, 180, 'mush-body');   // 위쪽 26px 은 몸을 부풀리는 여유
  const bar = document.createElement('div');
  bar.className = 'boss-bar';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  body.dataset.monster = '300';
  body.setAttribute('role', 'img'); body.removeAttribute('aria-hidden');
  // 지형 크기(논리 px). CSS 의 % 는 480x270 기준이다.
  const W = 1200, H = 405, S = lite.on ? 1 : 2;
  floor.width = W * S; floor.height = H * S;
  floor.style.width = W / 4.8 + '%'; floor.style.height = H / 2.7 + '%';
  world.append(floor, body, bar);

  let latest = null, seq = null, startedAt = 0, poolsAt = 0, hitAt = -1e9, x = 0, y = 0, last = performance.now(), nextSpore = 0, alive = true;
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
    poolsAt = now;
    if (boss.seq !== seq) {
      seq = boss.seq; startedAt = now - boss.t;
      if (boss.t < 300 && WORDS[boss.state]) {
        word(WORDS[boss.state], boss);
        if (!calm.matches) world.animate([{ translate: '0 0' }, { translate: '3px -3px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 140, iterations: boss.state === 'roar' ? 5 : 2 });
        const p = boss.plan;
        if (boss.state === 'breath_impact' && p) {
          const spread = p.halfAngle * Math.PI / 180, aim = Math.atan2(p.uy, p.ux);
          for (let i = 0; i < 44; i++) {
            const a = aim + (Math.random() - 0.5) * 2 * spread, v = 0.12 + Math.random() * 0.14;
            puff(p.fromX + Math.cos(a) * 24, p.fromY - 10 + Math.sin(a) * 24, Math.cos(a) * v, Math.sin(a) * v, 620, 5 + Math.random() * 4, i % 3 ? '#8d4fc4' : '#7cc54a');
          }
        }
        if (boss.state === 'ring_impact' && p) for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, r = p.inner + 10 + (i % 4) * 28; puff(p.fromX + Math.cos(a) * r, p.fromY + Math.sin(a) * r, Math.cos(a) * .03, -.03, 520, 5, i % 3 ? '#8d4fc4' : '#7cc54a'); }
        if (boss.state === 'slam_impact') for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; puff(boss.x * 4.8 + Math.cos(a) * 30, boss.y * 2.7 + Math.sin(a) * 18, Math.cos(a) * .09, Math.sin(a) * .06, 440, 4, i % 2 ? '#d9c7a0' : '#9ad06a'); }
      }
    }
    latest = boss;
    name.textContent = boss.name;
    meter.max = boss.maxHp; meter.value = boss.hp;
    meter.setAttribute('aria-label', boss.name + ' 체력');
    label.textContent = (boss.enraged ? '☠️2페이즈 ' : '') + boss.hp + ' / ' + boss.maxHp + (TITLE[boss.state] ? ' · ' + TITLE[boss.state] : '');
    bar.dataset.state = boss.state;
    bar.classList.toggle('enraged', Boolean(boss.enraged));
    body.setAttribute('aria-label', '보스 ' + boss.name);
  }
  function drawFloor(t, now) {
    const g = floor.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, floor.width, floor.height);
    g.setTransform(S, 0, 0, S, 0, 0);
    for (const pool of latest.pools ?? []) {
      const age = pool.age + (now - poolsAt);
      if (age >= pool.ms) continue;
      const fade = Math.min(1, (pool.ms - age) / 500), wave = calm.matches ? 0 : Math.sin(now / 160 + pool.id) * 2;
      g.globalAlpha = fade;
      g.beginPath(); g.arc(pool.x, pool.y, pool.r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(120,45,160,.5)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#9fe05a'; g.stroke();
      g.fillStyle = 'rgba(150,215,80,.55)';
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + pool.id, r = pool.r * (0.2 + (i % 4) * 0.2);
        g.beginPath(); g.arc(pool.x + Math.cos(a) * r, pool.y + Math.sin(a) * r, 5 + wave + i % 3, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    }
    const p = latest.plan;
    if (!p) return;
    const k = Math.min(1, t / Math.max(1, latest.duration)), bright = !calm.matches && Math.floor(t / 90) % 2 === 0;
    const tele = { k, left: latest.duration - t, now: t, still: calm.matches };
    if (latest.state === 'ring_windup' || latest.state === 'ring_impact') {
      // 도넛: 바깥 반지름 안에서 몸 가까이(inner)만 안전
      if (latest.state === 'ring_windup') drawTelegraph(g, ring(p.fromX, p.fromY, p.radius, p.inner), { ...tele, rgb: '190,80,230' });
      else { g.beginPath(); g.arc(p.fromX, p.fromY, p.radius, 0, Math.PI * 2); g.arc(p.fromX, p.fromY, p.inner, 0, Math.PI * 2, true); g.fillStyle = 'rgba(160,230,90,.6)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff2a8'; g.stroke(); }
      g.beginPath(); g.arc(p.fromX, p.fromY, p.inner, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = '#7dffa0'; g.stroke();
    } else if (latest.state === 'breath_windup') {
      drawTelegraph(g, teleCone(p.fromX, p.fromY, p.radius, Math.atan2(p.uy, p.ux), p.halfAngle * Math.PI / 180), { ...tele, rgb: '190,80,230' });
    } else if (latest.state === 'slam_windup') {
      drawTelegraph(g, teleCircle(p.toX, p.toY, p.radius), tele);
    }
  }
  function drawBody(now, t) {
    const g = body.getContext('2d');
    g.clearRect(0, 0, body.width, body.height);
    const look = mushPose(latest.state, t, latest.duration);
    const img = images[look.frame];
    if (!img.complete || !img.naturalWidth) return;
    // 도약 중에는 출발점에서 착지점으로 포물선
    let bx = x, by = y;
    if (latest.state === 'slam_windup' && latest.plan) {
      const k = Math.max(0, Math.min(1, (t / latest.duration - 0.35) / 0.65));
      bx = latest.plan.fromX + (latest.plan.toX - latest.plan.fromX) * k; by = latest.plan.fromY + (latest.plan.toY - latest.plan.fromY) * k;
    }
    const lift = calm.matches ? 0 : look.lift;
    body.style.left = bx / 4.8 + '%'; body.style.top = (by - lift) / 2.7 + '%';
    body.style.zIndex = Math.round(by / 2.7 * 10);
    g.save();
    g.imageSmoothingEnabled = false;
    g.translate(126, 180);
    if (latest.flip) g.scale(-1, 1);
    const k = Math.min(1, t / Math.max(1, latest.duration));
    if (!calm.matches) {
      if (latest.state === 'breath_windup') g.rotate(-0.14 * Math.min(1, k * 1.7));            // 갓을 뒤로 젖힌다
      else if (latest.state === 'slam_windup' && k < 0.35) { const s = Math.sin(Math.PI / 2 * k / 0.35); g.scale(1 + 0.14 * s, 1 - 0.2 * s); }   // 무릎 굽히고
      else if (latest.state === 'slam_windup' && k < 0.55) g.scale(0.92, 1.12);                 // 튀어 오른다
      else if (latest.state === 'ring_windup') g.scale(1 + 0.14 * k, 1 + 0.1 * k);              // 갓이 부푼다
    }
    if (latest.enraged && latest.state !== 'dead') {
      const beat = calm.matches ? 0 : Math.sin(now / 130);
      for (const [color, blur] of [['#b01cff', 22 + beat * 6], ['#ff2a3c', 9 + beat * 3]]) {
        const glow = halo(img, color, blur, { step: 2 });
        if (glow) g.drawImage(glow.canvas, -img.naturalWidth / 2 - glow.pad, -img.naturalHeight - glow.pad);
      }
    }
    if (now - hitAt < 110) g.filter = 'brightness(2.2)';
    g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight);
    if (latest.state === 'ring_windup') {   // 갓에 도는 반짝임
      g.filter = 'none'; g.fillStyle = '#fff6c0';
      for (let i = 0; i < 4; i++) {
        const gx = -48 + i * 32, gy = -118 + (i % 2) * 22, r = calm.matches ? 4 : 2 + 5 * Math.abs(Math.sin(t / 110 + i * 1.3));
        g.fillRect(gx - r, gy - 1, r * 2, 2); g.fillRect(gx - 1, gy - r, 2, r * 2);
      }
    }
    g.restore();
  }
  function drawParticles(now, dt) {
    const g = floor.getContext('2d');
    g.setTransform(S, 0, 0, S, 0, 0);
    if (latest.state !== 'dead' && now >= nextSpore) {
      nextSpore = now + (latest.enraged ? 100 : 420);
      puff(x + Math.random() * 70 - 35, y - 20 - Math.random() * 40, Math.random() * .02 - .01, -.025, 700, 1.5 + Math.random() * 1.5, latest.enraged && Math.random() < .5 ? '#ff4a6a' : '#b7e86a');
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
