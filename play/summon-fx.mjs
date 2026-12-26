// 마을 첫 소환 연출. 0~0.5초 마법진, 0.5~0.85초 빛기둥과 낙하, 0.85~1.5초 착지 충격.
export const SUMMON_TIME = { circle: 500, land: 850, total: 1500 };
// 캔버스는 논리 px(480×270 월드) 기준 160×300, 발밑 기준점은 (80,262)
const W = 160, H = 300, FX = 80, FY = 262, S = 3;
const GOLD = '#ffd76a', SKY = '#8fe3ff', VIOLET = '#c39bff';
// 13번 시트의 4프레임 띠(128px×4). 못 받으면 코드 연출만 보인다(새 모듈로 빼면 재시작 전 서버에서 import 가 깨진다)
const STRIP = typeof Image === 'undefined' ? null : Object.assign(new Image(), { src: '/pack2-v1/vfx/ult.png' });
const ease = t => 1 - (1 - t) ** 3, clamp = t => Math.max(0, Math.min(1, t));

function layer(world, x, y, z) {
  const c = document.createElement('canvas');
  c.className = 'summon-fx';
  c.width = W * S; c.height = H * S;
  Object.assign(c.style, { position: 'absolute', pointerEvents: 'none', left: x - FX / 480 * 100 + '%', top: y - FY / 270 * 100 + '%', width: W / 480 * 100 + '%', height: H / 270 * 100 + '%', zIndex: z });
  world.append(c);
  return c;
}
function circle(g, t) {
  const grow = ease(clamp(t / SUMMON_TIME.circle)), alpha = t < 1100 ? 1 : clamp((SUMMON_TIME.total - t) / 400);
  g.save();
  g.translate(FX, FY); g.scale(1, 0.46);
  g.globalAlpha = alpha; g.globalCompositeOperation = 'lighter';
  const glow = g.createRadialGradient(0, 0, 4, 0, 0, 72 * grow + 1);
  glow.addColorStop(0, 'rgba(255,230,160,.55)'); glow.addColorStop(0.6, 'rgba(143,227,255,.22)'); glow.addColorStop(1, 'rgba(195,155,255,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 72 * grow, 0, 7); g.fill();
  const ring = (r, color, width, dash, spin) => {
    g.save(); g.rotate(spin); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
    g.beginPath(); g.arc(0, 0, r * grow, 0, 7); g.stroke(); g.restore();
  };
  const spin = t / 420;
  ring(66, GOLD, 2.6, [], 0); ring(59, SKY, 1.6, [9, 5], spin); ring(46, VIOLET, 2, [], 0); ring(27, GOLD, 1.4, [4, 3], -spin * 1.6);
  // 겹친 두 삼각형(별)과 사각별
  const poly = (n, r, turn, color) => {
    g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i <= n; i++) { const a = turn + i * Math.PI * 2 / n; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * grow, Math.sin(a) * r * grow); }
    g.stroke();
  };
  poly(3, 45, spin, GOLD); poly(3, 45, spin + Math.PI / 3, GOLD); poly(4, 27, -spin, SKY); poly(4, 27, -spin + Math.PI / 4, VIOLET);
  // 룬 문자
  g.fillStyle = '#fff4c8';
  for (let i = 0; i < 12; i++) {
    g.save(); g.rotate(-spin * 0.7 + i * Math.PI / 6); g.translate(0, -52.5 * grow);
    g.fillRect(-1, -3.5, 2, 7); if (i % 2) g.fillRect(-3, -1, 6, 2); else { g.fillRect(-3, -3.5, 4, 1.6); g.fillRect(-1, 2, 4, 1.6); }
    g.restore();
  }
  // 바깥으로 번지는 파동
  for (const [from, color] of [[120, SKY], [320, VIOLET]]) {
    const k = clamp((t - from) / 520);
    if (k > 0 && k < 1) { g.globalAlpha = alpha * (1 - k); g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 50 + 30 * k, 0, 7); g.stroke(); }
  }
  g.restore();
}
function air(g, t, sparks) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  // 솟구치는 픽셀 입자
  for (const p of sparks.rise) {
    const k = clamp((t - p.at) / p.life);
    if (k <= 0 || k >= 1) continue;
    g.globalAlpha = 1 - k; g.fillStyle = p.color;
    g.fillRect(Math.round(FX + p.x), Math.round(FY + p.y - p.up * ease(k)), p.size, p.size);
  }
  // 빛기둥
  if (t > SUMMON_TIME.circle - 60 && t < 1250) {
    const drop = clamp((t - SUMMON_TIME.circle + 60) / 180), fade = t < 950 ? 1 : clamp((1250 - t) / 300);
    const half = 26 * (t < 950 ? 1 : 0.35 + 0.65 * fade), bottom = FY * ease(drop);
    const beam = g.createLinearGradient(FX - half, 0, FX + half, 0);
    beam.addColorStop(0, 'rgba(195,155,255,0)'); beam.addColorStop(0.25, 'rgba(143,227,255,.55)'); beam.addColorStop(0.5, 'rgba(255,250,225,.95)');
    beam.addColorStop(0.75, 'rgba(255,215,106,.55)'); beam.addColorStop(1, 'rgba(195,155,255,0)');
    g.globalAlpha = fade; g.fillStyle = beam; g.fillRect(FX - half, 0, half * 2, bottom);
  }
  // 착지 충격파, 먼지, 금빛 별
  const k = clamp((t - SUMMON_TIME.land) / 420);
  if (t >= SUMMON_TIME.land && k < 1) {
    g.save(); g.translate(FX, FY); g.scale(1, 0.46); g.globalAlpha = 1 - k;
    g.strokeStyle = '#fff8dc'; g.lineWidth = 7 * (1 - k) + 1; g.beginPath(); g.arc(0, 0, 12 + 66 * ease(k), 0, 7); g.stroke();
    g.restore();
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = (1 - k) * 0.8; g.fillStyle = '#e8d9b8';
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = 10 + 40 * ease(k); g.beginPath(); g.arc(FX + Math.cos(a) * r, FY + Math.sin(a) * r * 0.4 - 6 * k, 5 * (1 - k) + 1.5, 0, 7); g.fill(); }
    g.globalAlpha = 1 - k * k;
    for (const s of sparks.stars) {
      const x = FX + Math.cos(s.a) * s.d * ease(k), y = FY - 10 + Math.sin(s.a) * s.d * 0.6 * ease(k) - 22 * k + 34 * k * k;
      g.fillStyle = s.color; g.fillRect(x - s.size * 1.5, y - s.size / 2, s.size * 3, s.size); g.fillRect(x - s.size / 2, y - s.size * 1.5, s.size, s.size * 3);
    }
  }
  g.restore();
  if (t >= SUMMON_TIME.land && STRIP?.naturalWidth) {   // 착지 충격파: 4프레임 링
    const i = Math.min(3, Math.floor((t - SUMMON_TIME.land) / (SUMMON_TIME.total - SUMMON_TIME.land) * 4));
    g.save(); g.imageSmoothingEnabled = false;
    g.drawImage(STRIP, i * 128, 0, 128, 128, FX - 75, FY - 117, 150, 150);
    g.restore();
  }
}
function makeSparks() {
  const pick = () => [GOLD, SKY, VIOLET, '#fff'][Math.random() * 4 | 0];
  return {
    rise: Array.from({ length: 42 }, () => ({ at: Math.random() * 800, life: 420 + Math.random() * 380, x: (Math.random() - 0.5) * 100, y: (Math.random() - 0.5) * 30, up: 30 + Math.random() * 80, size: 2 + (Math.random() * 2 | 0), color: pick() })),
    stars: Array.from({ length: 16 }, (_, i) => ({ a: i / 16 * Math.PI * 2 + Math.random() * 0.3, d: 34 + Math.random() * 34, size: 1.6 + Math.random() * 1.4, color: i % 3 ? GOLD : '#fff6c0' })),
  };
}
// age(ms)만큼 지난 상태에서 시작한다. onLand 는 착지 순간 한 번.
export function playSummon(world, actor, { x, y, age = 0, onLand } = {}) {
  const z = Math.round(y * 10);
  const floor = layer(world, x, y, z - 1), sky = layer(world, x, y, z + 1), sparks = makeSparks();
  const fall = SUMMON_TIME.land - SUMMON_TIME.circle;
  const at = ms => ms / SUMMON_TIME.total;
  actor.style.transformOrigin = '50% 100%';
  const drop = actor.animate([
    { offset: 0, opacity: 0, translate: '0 -320%', scale: '.8 1.25' },
    { offset: at(SUMMON_TIME.circle), opacity: 0, translate: '0 -320%', scale: '.8 1.25' },
    { offset: at(SUMMON_TIME.circle + fall * 0.25), opacity: 1, translate: '0 -270%', scale: '.82 1.22', easing: 'ease-in' },
    { offset: at(SUMMON_TIME.land), opacity: 1, translate: '0 0', scale: '.85 1.2' },
    { offset: at(SUMMON_TIME.land + 60), translate: '0 0', scale: '1.35 .65' },
    { offset: at(SUMMON_TIME.land + 190), translate: '0 -10%', scale: '.9 1.12' },
    { offset: at(SUMMON_TIME.land + 330), translate: '0 0', scale: '1.06 .95' },
    { offset: at(SUMMON_TIME.land + 420), translate: '0 0', scale: '1 1' },
    { offset: 1, opacity: 1, translate: '0 0', scale: '1 1' },
  ], { duration: SUMMON_TIME.total });
  drop.currentTime = age;
  const started = performance.now() - age;
  let landed = age > SUMMON_TIME.land + 100;
  const frame = () => {
    const t = performance.now() - started;
    if (t >= SUMMON_TIME.total || !floor.isConnected) { floor.remove(); sky.remove(); return; }
    for (const [canvas, draw] of [[floor, g => circle(g, t)], [sky, g => air(g, t, sparks)]]) {
      const g = canvas.getContext('2d');
      g.setTransform(S, 0, 0, S, 0, 0); g.clearRect(0, 0, W, H); draw(g);
    }
    if (!landed && t >= SUMMON_TIME.land) { landed = true; onLand?.(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
